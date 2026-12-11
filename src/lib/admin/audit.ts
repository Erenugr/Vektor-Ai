import { Redis } from "@upstash/redis";

export interface AdminAuditLogEntry {
  id: string;
  timestamp: string;
  actorEmail: string;
  action: string;
  targetEmail: string;
  details: string;
}

const AUDIT_REDIS_KEY = "vektor:admin:audit_logs";
const MAX_LOGS = 100;

// In-memory fallback when Upstash Redis is not configured
const memoryAuditLogs: AdminAuditLogEntry[] = [];

function getRedisClient(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;
  return new Redis({ url, token });
}

export async function recordAdminAuditLog(input: {
  actorEmail: string;
  action: string;
  targetEmail: string;
  details: string;
}): Promise<AdminAuditLogEntry> {
  const entry: AdminAuditLogEntry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    actorEmail: input.actorEmail,
    action: input.action,
    targetEmail: input.targetEmail,
    details: input.details,
  };

  memoryAuditLogs.unshift(entry);
  if (memoryAuditLogs.length > MAX_LOGS) {
    memoryAuditLogs.length = MAX_LOGS;
  }

  const redis = getRedisClient();
  if (redis) {
    try {
      const pipe = redis.pipeline();
      pipe.lpush(AUDIT_REDIS_KEY, JSON.stringify(entry));
      pipe.ltrim(AUDIT_REDIS_KEY, 0, MAX_LOGS - 1);
      await pipe.exec();
    } catch {
      // Non-blocking audit persistence
    }
  }

  return entry;
}

export async function listAdminAuditLogs(
  limit = 40
): Promise<AdminAuditLogEntry[]> {
  const redis = getRedisClient();
  if (redis) {
    try {
      const raw = await redis.lrange<string>(AUDIT_REDIS_KEY, 0, limit - 1);
      const parsed: AdminAuditLogEntry[] = [];
      for (const item of raw) {
        if (typeof item === "string") {
          try {
            parsed.push(JSON.parse(item) as AdminAuditLogEntry);
          } catch {
            // Skip corrupted item
          }
        } else if (item && typeof item === "object") {
          parsed.push(item as unknown as AdminAuditLogEntry);
        }
      }
      return parsed;
    } catch {
      // Fallback to in-memory list
    }
  }

  return memoryAuditLogs.slice(0, limit);
}
