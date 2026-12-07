import { createHash } from "node:crypto";

/**
 * Sliding-window rate limiter protecting the booking-code endpoint from
 * abusing SportyBet's internal API. 10 requests / minute / IP by default.
 *
 * The window lives in process memory; set REDIS_URL in production to share it
 * across instances (the cache layer already falls back to Redis).
 */

type Bucket = { hits: number[] };

const globalForLimiter = globalThis as typeof globalThis & {
  __kinsyLimiter?: Map<string, Bucket>;
};

function buckets(): Map<string, Bucket> {
  if (!globalForLimiter.__kinsyLimiter) globalForLimiter.__kinsyLimiter = new Map();
  return globalForLimiter.__kinsyLimiter;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

export function consume(
  key: string,
  limit = 10,
  windowMs = 60_000,
  now = Date.now(),
): RateLimitResult {
  const store = buckets();
  const bucket = store.get(key) ?? { hits: [] };
  bucket.hits = bucket.hits.filter((hit) => now - hit < windowMs);

  if (bucket.hits.length >= limit) {
    const oldest = bucket.hits[0] ?? now;
    store.set(key, bucket);
    return {
      allowed: false,
      limit,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((oldest + windowMs - now) / 1000)),
    };
  }

  bucket.hits.push(now);
  store.set(key, bucket);
  return {
    allowed: true,
    limit,
    remaining: limit - bucket.hits.length,
    retryAfterSeconds: 0,
  };
}

/** Periodic cleanup so long-lived processes do not accumulate dead buckets. */
export function prune(now = Date.now(), windowMs = 120_000): void {
  const store = buckets();
  for (const [key, bucket] of store) {
    if (bucket.hits.every((hit) => now - hit >= windowMs)) store.delete(key);
  }
}

/** Stable, non-reversible identifier for a client IP (we never store raw IPs). */
export function hashIp(ip: string | null | undefined): string {
  const value = (ip ?? "unknown").trim();
  return createHash("sha256").update(`kinsy:${value}`).digest("hex").slice(0, 24);
}

export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() ?? "unknown";
  return headers.get("x-real-ip") ?? "unknown";
}
