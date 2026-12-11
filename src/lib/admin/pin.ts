import crypto from "node:crypto";
import { cookies } from "next/headers";
import { Redis } from "@upstash/redis";

export const ADMIN_PIN_COOKIE_NAME = "vektor_admin_unlock";
const PIN_SESSION_TTL_SECONDS = 60 * 60 * 4; // 4 hours
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_SECONDS = 15 * 60; // 15 minutes

const FORBIDDEN_SLUGS = new Set([
  "admin",
  "administrator",
  "panel",
  "dashboard",
  "wp-admin",
  "manage",
  "root",
  "login",
  "auth",
  "codex",
  "studio",
  "youtube",
  "plus",
  "status",
  "api",
]);

// In-memory brute-force tracker fallback when Upstash Redis is unavailable
const memoryAttempts = new Map<string, { count: number; expiresAt: number }>();

function getRedisClient(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;
  return new Redis({ url, token });
}

export function normalizeSlug(raw: string): string {
  return raw
    .trim()
    .replace(/^\/+|\/+$/g, "")
    .toLowerCase();
}

/**
 * Returns the configured secret admin panel slug from `ADMIN_PANEL_SLUG`.
 * Rejects predictable names like "admin", "panel", "dashboard" or short slugs (< 6 chars).
 */
export function getConfiguredAdminSlug(): string | null {
  const raw = process.env.ADMIN_PANEL_SLUG?.trim();
  if (!raw) return null;
  const slug = normalizeSlug(raw);
  if (slug.length < 6 || slug.length > 64) return null;
  if (!/^[a-z0-9][a-z0-9_-]*[a-z0-9]$/.test(slug)) return null;
  if (FORBIDDEN_SLUGS.has(slug)) return null;
  return slug;
}

export function getAdminPanelPath(): string | null {
  const slug = getConfiguredAdminSlug();
  return slug ? `/${slug}` : null;
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    // Compare against dummy buffer to keep constant-time work
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function isMatchingAdminSlug(candidate: string): boolean {
  const expected = getConfiguredAdminSlug();
  if (!expected) return false;
  return timingSafeStringEqual(normalizeSlug(candidate), expected);
}

export function getConfiguredAdminPin(): string | null {
  const pin = process.env.ADMIN_ACCESS_PIN?.trim();
  if (!pin || pin.length < 6) return null;
  return pin;
}

export function isAdminPinEnabled(): boolean {
  return getConfiguredAdminPin() !== null;
}

function getPinSigningSecret(): string {
  const pin = getConfiguredAdminPin() ?? "vektor-no-pin";
  const serverEntropy =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.SMS_OTP_SECRET?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    "vektor-local-fallback";
  return crypto
    .createHash("sha256")
    .update(`vektor-admin-pin-v1:${pin}:${serverEntropy}`)
    .digest("hex");
}

function signPinPayload(userId: string, expiresAtMs: number): string {
  return crypto
    .createHmac("sha256", getPinSigningSecret())
    .update(`${userId}.${expiresAtMs}`)
    .digest("hex");
}

export function createAdminPinCookieToken(userId: string): {
  token: string;
  maxAgeSeconds: number;
} {
  const expiresAtMs = Date.now() + PIN_SESSION_TTL_SECONDS * 1000;
  const sig = signPinPayload(userId, expiresAtMs);
  return {
    token: `${userId}.${expiresAtMs}.${sig}`,
    maxAgeSeconds: PIN_SESSION_TTL_SECONDS,
  };
}

export function verifyAdminPinCookieToken(
  token: string | undefined | null,
  expectedUserId: string
): boolean {
  if (!isAdminPinEnabled()) return true;
  if (!token) return false;

  const parts = token.split(".");
  if (parts.length !== 3) return false;

  const [userId, expStr, providedSig] = parts;
  if (!userId || userId !== expectedUserId) return false;

  const expiresAtMs = Number(expStr);
  if (!Number.isFinite(expiresAtMs) || expiresAtMs <= Date.now()) {
    return false;
  }

  const expectedSig = signPinPayload(userId, expiresAtMs);
  return timingSafeStringEqual(providedSig, expectedSig);
}

export async function hasValidAdminPinCookie(
  expectedUserId: string
): Promise<boolean> {
  if (!isAdminPinEnabled()) return true;
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_PIN_COOKIE_NAME)?.value;
  return verifyAdminPinCookieToken(token, expectedUserId);
}

export function verifySubmittedAdminPin(submittedPin: string): boolean {
  const expected = getConfiguredAdminPin();
  if (!expected) return false;
  return timingSafeStringEqual(submittedPin.trim(), expected);
}

export async function checkPinLockout(key: string): Promise<{
  locked: boolean;
  attemptsUsed: number;
  retryAfterSeconds: number;
}> {
  const redis = getRedisClient();
  const redisKey = `vektor:admin:pinfail:${key}`;

  if (redis) {
    try {
      const count = Number((await redis.get<number | null>(redisKey)) ?? 0);
      if (count >= MAX_FAILED_ATTEMPTS) {
        const ttl = Number((await redis.ttl(redisKey)) ?? LOCKOUT_SECONDS);
        return {
          locked: true,
          attemptsUsed: count,
          retryAfterSeconds: ttl > 0 ? ttl : LOCKOUT_SECONDS,
        };
      }
      return { locked: false, attemptsUsed: count, retryAfterSeconds: 0 };
    } catch {
      // Fall back to memory tracker
    }
  }

  const now = Date.now();
  const rec = memoryAttempts.get(key);
  if (!rec || rec.expiresAt <= now) {
    memoryAttempts.delete(key);
    return { locked: false, attemptsUsed: 0, retryAfterSeconds: 0 };
  }
  if (rec.count >= MAX_FAILED_ATTEMPTS) {
    return {
      locked: true,
      attemptsUsed: rec.count,
      retryAfterSeconds: Math.max(1, Math.ceil((rec.expiresAt - now) / 1000)),
    };
  }
  return { locked: false, attemptsUsed: rec.count, retryAfterSeconds: 0 };
}

export async function recordFailedPinAttempt(key: string): Promise<{
  attemptsUsed: number;
  remainingAttempts: number;
  lockedNow: boolean;
}> {
  const redis = getRedisClient();
  const redisKey = `vektor:admin:pinfail:${key}`;

  if (redis) {
    try {
      const count = await redis.incr(redisKey);
      if (count === 1 || count >= MAX_FAILED_ATTEMPTS) {
        await redis.expire(redisKey, LOCKOUT_SECONDS);
      }
      return {
        attemptsUsed: count,
        remainingAttempts: Math.max(0, MAX_FAILED_ATTEMPTS - count),
        lockedNow: count >= MAX_FAILED_ATTEMPTS,
      };
    } catch {
      // Fallback
    }
  }

  const now = Date.now();
  const prev = memoryAttempts.get(key);
  const nextCount = prev && prev.expiresAt > now ? prev.count + 1 : 1;
  memoryAttempts.set(key, {
    count: nextCount,
    expiresAt: now + LOCKOUT_SECONDS * 1000,
  });
  return {
    attemptsUsed: nextCount,
    remainingAttempts: Math.max(0, MAX_FAILED_ATTEMPTS - nextCount),
    lockedNow: nextCount >= MAX_FAILED_ATTEMPTS,
  };
}

export async function clearFailedPinAttempts(key: string): Promise<void> {
  memoryAttempts.delete(key);
  const redis = getRedisClient();
  if (redis) {
    try {
      await redis.del(`vektor:admin:pinfail:${key}`);
    } catch {
      // Ignore
    }
  }
}
