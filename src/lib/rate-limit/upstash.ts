import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

export type RateLimitScope = "chat" | "image";
export type RateLimitTier = "user" | "guest";

export interface RateLimitResult {
  allowed: boolean;
  unlimited: boolean;
  limit: number;
  remaining: number;
  reset: number;
  retryAfterSeconds: number;
  enforced: boolean;
  tier: RateLimitTier;
  windowLabel: string;
  reason?: "user_limit" | "global_daily_cap";
}

export interface QuotaBucket {
  limit: number;
  remaining: number;
  reset: number;
  windowLabel: string;
}

export interface QuotaSnapshot {
  tier: RateLimitTier;
  enforced: boolean;
  unlimited: boolean;
  requireAuth: boolean;
  redis: {
    configured: boolean;
    connected: boolean;
    latencyMs: number | null;
  };
  chat: QuotaBucket;
  image: QuotaBucket;
  todayStats: {
    date: string;
    userChatCount: number;
    userImageCount: number;
  };
}

const LIMITS = {
  chat: {
    user: { count: 120, window: "10 m" as const, label: "10 dk" },
    guest: { count: 60, window: "10 m" as const, label: "10 dk" },
  },
  image: {
    user: { count: 60, window: "60 m" as const, label: "1 saat" },
    guest: { count: 30, window: "60 m" as const, label: "1 saat" },
  },
};

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? Math.floor(num) : fallback;
}

function getGlobalDailyCap(scope: RateLimitScope): number {
  return scope === "chat"
    ? parsePositiveInt(process.env.DAILY_GLOBAL_CHAT_CAP, 10000)
    : parsePositiveInt(process.env.DAILY_GLOBAL_IMAGE_CAP, 1000);
}

/**
 * Unlimited generation by default. Set ENABLE_RATE_LIMITS=true in env
 * if you ever want to re-enable strict Upstash sliding-window caps.
 */
export function isRateLimitingEnabled(): boolean {
  return process.env.ENABLE_RATE_LIMITS?.trim().toLowerCase() === "true";
}

export function isAuthRequired(): boolean {
  return process.env.REQUIRE_AUTH?.trim().toLowerCase() === "true";
}

let cachedRedis: Redis | null | undefined;
let cachedLimiters: {
  chatUser: Ratelimit;
  chatGuest: Ratelimit;
  imageUser: Ratelimit;
  imageGuest: Ratelimit;
} | null = null;

export function isUpstashConfigured(): boolean {
  return Boolean(
    process.env.UPSTASH_REDIS_REST_URL?.trim() &&
      process.env.UPSTASH_REDIS_REST_TOKEN?.trim()
  );
}

function getRedis(): Redis | null {
  if (cachedRedis !== undefined) return cachedRedis;

  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();

  if (!url || !token) {
    cachedRedis = null;
    return null;
  }

  cachedRedis = new Redis({ url, token });
  return cachedRedis;
}

function getLimiters() {
  if (cachedLimiters) return cachedLimiters;
  const redis = getRedis();
  if (!redis) return null;

  cachedLimiters = {
    chatUser: new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(
        LIMITS.chat.user.count,
        LIMITS.chat.user.window
      ),
      prefix: "vektor:rl:chat:user",
      analytics: false,
    }),
    chatGuest: new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(
        LIMITS.chat.guest.count,
        LIMITS.chat.guest.window
      ),
      prefix: "vektor:rl:chat:guest",
      analytics: false,
    }),
    imageUser: new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(
        LIMITS.image.user.count,
        LIMITS.image.user.window
      ),
      prefix: "vektor:rl:image:user",
      analytics: false,
    }),
    imageGuest: new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(
        LIMITS.image.guest.count,
        LIMITS.image.guest.window
      ),
      prefix: "vektor:rl:image:guest",
      analytics: false,
    }),
  };

  return cachedLimiters;
}

export function extractClientIp(request: Request): string {
  const vercelIp = request.headers.get("x-vercel-forwarded-for")?.trim();
  if (vercelIp) {
    const first = vercelIp.split(",")[0]?.trim();
    if (first) return first;
  }

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  if (process.env.TRUST_CLOUDFLARE_PROXY?.trim().toLowerCase() === "true") {
    const cfIp = request.headers.get("cf-connecting-ip")?.trim();
    if (cfIp) return cfIp;
  }

  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }

  return "local-dev";
}

export function resolveRequestIdentity(
  request: Request,
  userId?: string | null
): { identifier: string; tier: RateLimitTier } {
  if (userId) {
    return { identifier: `u:${userId}`, tier: "user" };
  }
  const ip = extractClientIp(request);
  return { identifier: `ip:${ip}`, tier: "guest" };
}

function getTodayUtcDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function secondsUntilNextUtcDay(): number {
  const now = new Date();
  const tomorrow = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1
  );
  return Math.max(60, Math.ceil((tomorrow - now.getTime()) / 1000));
}

export async function enforceRateLimit(
  scope: RateLimitScope,
  request: Request,
  userId?: string | null
): Promise<RateLimitResult> {
  const { identifier, tier } = resolveRequestIdentity(request, userId);
  const spec = LIMITS[scope][tier];

  // Production limit removed by default (unlimited mode)
  if (!isRateLimitingEnabled()) {
    return {
      allowed: true,
      unlimited: true,
      limit: 0,
      remaining: 999_999,
      reset: Date.now() + 3_600_000,
      retryAfterSeconds: 0,
      enforced: false,
      tier,
      windowLabel: "Sınırsız",
    };
  }

  const redis = getRedis();
  const limiters = getLimiters();

  if (!redis || !limiters) {
    return {
      allowed: true,
      unlimited: true,
      limit: 0,
      remaining: 999_999,
      reset: Date.now() + 60_000,
      retryAfterSeconds: 0,
      enforced: false,
      tier,
      windowLabel: "Sınırsız",
    };
  }

  const limiter =
    scope === "chat"
      ? tier === "user"
        ? limiters.chatUser
        : limiters.chatGuest
      : tier === "user"
        ? limiters.imageUser
        : limiters.imageGuest;

  try {
    const globalCap = getGlobalDailyCap(scope);
    const today = getTodayUtcDate();
    const globalCount = Number(
      (await redis.get<number | null>(`vektor:stats:${today}:${scope}`)) ?? 0
    );

    if (globalCount >= globalCap) {
      const retrySec = secondsUntilNextUtcDay();
      return {
        allowed: false,
        unlimited: false,
        limit: spec.count,
        remaining: 0,
        reset: Date.now() + retrySec * 1000,
        retryAfterSeconds: retrySec,
        enforced: true,
        tier,
        windowLabel: spec.label,
        reason: "global_daily_cap",
      };
    }

    const res = await limiter.limit(identifier);
    const retryAfterSeconds = res.success
      ? 0
      : Math.max(1, Math.ceil((res.reset - Date.now()) / 1000));

    return {
      allowed: res.success,
      unlimited: false,
      limit: res.limit,
      remaining: Math.max(0, res.remaining),
      reset: res.reset,
      retryAfterSeconds,
      enforced: true,
      tier,
      windowLabel: spec.label,
      reason: res.success ? undefined : "user_limit",
    };
  } catch {
    return {
      allowed: true,
      unlimited: true,
      limit: 0,
      remaining: 999_999,
      reset: Date.now() + 60_000,
      retryAfterSeconds: 0,
      enforced: false,
      tier,
      windowLabel: "Sınırsız",
    };
  }
}

export function buildRateLimitHeaders(
  result: RateLimitResult
): Record<string, string> {
  if (result.unlimited) {
    return {
      "X-RateLimit-Mode": "unlimited",
      "X-RateLimit-Tier": result.tier,
    };
  }

  const headers: Record<string, string> = {
    "X-RateLimit-Mode": "enforced",
    "X-RateLimit-Limit": String(result.limit),
    "X-RateLimit-Remaining": String(result.remaining),
    "X-RateLimit-Reset": String(result.reset),
    "X-RateLimit-Tier": result.tier,
  };
  if (!result.allowed && result.retryAfterSeconds > 0) {
    headers["Retry-After"] = String(result.retryAfterSeconds);
  }
  return headers;
}

export async function recordUsageMetric(
  scope: RateLimitScope,
  request: Request,
  userId?: string | null
): Promise<void> {
  const redis = getRedis();
  if (!redis) return;

  const { identifier } = resolveRequestIdentity(request, userId);
  const today = getTodayUtcDate();
  const ttlSeconds = 60 * 60 * 24 * 7;

  const globalKey = `vektor:stats:${today}:${scope}`;
  const personalKey = `vektor:usage:${today}:${identifier}:${scope}`;

  try {
    const pipe = redis.pipeline();
    pipe.incr(globalKey);
    pipe.expire(globalKey, ttlSeconds);
    pipe.incr(personalKey);
    pipe.expire(personalKey, ttlSeconds);
    await pipe.exec();
  } catch {
    // Non-blocking telemetry
  }
}

export async function pingUpstashRedis(): Promise<{
  configured: boolean;
  connected: boolean;
  latencyMs: number | null;
}> {
  const redis = getRedis();
  if (!redis) {
    return { configured: false, connected: false, latencyMs: null };
  }

  const start = Date.now();
  try {
    const res = await redis.ping();
    return {
      configured: true,
      connected: res === "PONG",
      latencyMs: Date.now() - start,
    };
  } catch {
    return { configured: true, connected: false, latencyMs: null };
  }
}

export async function getQuotaSnapshot(
  request: Request,
  userId?: string | null
): Promise<QuotaSnapshot> {
  const { identifier, tier } = resolveRequestIdentity(request, userId);
  const today = getTodayUtcDate();
  const unlimited = !isRateLimitingEnabled();
  const chatSpec = LIMITS.chat[tier];
  const imageSpec = LIMITS.image[tier];

  const redis = getRedis();
  const limiters = getLimiters();

  if (!redis || !limiters) {
    return {
      tier,
      enforced: false,
      unlimited: true,
      requireAuth: isAuthRequired(),
      redis: { configured: false, connected: false, latencyMs: null },
      chat: {
        limit: 0,
        remaining: 999_999,
        reset: Date.now() + 3_600_000,
        windowLabel: "Sınırsız",
      },
      image: {
        limit: 0,
        remaining: 999_999,
        reset: Date.now() + 3_600_000,
        windowLabel: "Sınırsız",
      },
      todayStats: {
        date: today,
        userChatCount: 0,
        userImageCount: 0,
      },
    };
  }

  try {
    const pingStart = Date.now();

    if (unlimited) {
      const [pingRes, counts] = await Promise.all([
        redis.ping(),
        redis.mget<(number | null)[]>(
          `vektor:usage:${today}:${identifier}:chat`,
          `vektor:usage:${today}:${identifier}:image`
        ),
      ]);
      const latencyMs = Date.now() - pingStart;

      return {
        tier,
        enforced: false,
        unlimited: true,
        requireAuth: isAuthRequired(),
        redis: {
          configured: true,
          connected: pingRes === "PONG",
          latencyMs,
        },
        chat: {
          limit: 0,
          remaining: 999_999,
          reset: Date.now() + 3_600_000,
          windowLabel: "Sınırsız",
        },
        image: {
          limit: 0,
          remaining: 999_999,
          reset: Date.now() + 3_600_000,
          windowLabel: "Sınırsız",
        },
        todayStats: {
          date: today,
          userChatCount: Number(counts?.[0] ?? 0),
          userImageCount: Number(counts?.[1] ?? 0),
        },
      };
    }

    const chatLimiter = tier === "user" ? limiters.chatUser : limiters.chatGuest;
    const imageLimiter =
      tier === "user" ? limiters.imageUser : limiters.imageGuest;

    const [pingRes, chatRem, imageRem, counts] = await Promise.all([
      redis.ping(),
      chatLimiter.getRemaining(identifier),
      imageLimiter.getRemaining(identifier),
      redis.mget<(number | null)[]>(
        `vektor:usage:${today}:${identifier}:chat`,
        `vektor:usage:${today}:${identifier}:image`
      ),
    ]);
    const latencyMs = Date.now() - pingStart;

    return {
      tier,
      enforced: true,
      unlimited: false,
      requireAuth: isAuthRequired(),
      redis: {
        configured: true,
        connected: pingRes === "PONG",
        latencyMs,
      },
      chat: {
        limit: chatRem.limit,
        remaining: Math.max(0, chatRem.remaining),
        reset: chatRem.reset,
        windowLabel: chatSpec.label,
      },
      image: {
        limit: imageRem.limit,
        remaining: Math.max(0, imageRem.remaining),
        reset: imageRem.reset,
        windowLabel: imageSpec.label,
      },
      todayStats: {
        date: today,
        userChatCount: Number(counts?.[0] ?? 0),
        userImageCount: Number(counts?.[1] ?? 0),
      },
    };
  } catch {
    return {
      tier,
      enforced: false,
      unlimited,
      requireAuth: isAuthRequired(),
      redis: { configured: true, connected: false, latencyMs: null },
      chat: {
        limit: unlimited ? 0 : chatSpec.count,
        remaining: unlimited ? 999_999 : chatSpec.count,
        reset: Date.now() + 600_000,
        windowLabel: unlimited ? "Sınırsız" : chatSpec.label,
      },
      image: {
        limit: unlimited ? 0 : imageSpec.count,
        remaining: unlimited ? 999_999 : imageSpec.count,
        reset: Date.now() + 3_600_000,
        windowLabel: unlimited ? "Sınırsız" : imageSpec.label,
      },
      todayStats: {
        date: today,
        userChatCount: 0,
        userImageCount: 0,
      },
    };
  }
}
