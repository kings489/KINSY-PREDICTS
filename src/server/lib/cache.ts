import { eq, lt } from "drizzle-orm";

import { db } from "@/db";
import { cacheEntries } from "@/db/schema";

/**
 * Three-tier cache used to keep bookmaker and provider endpoints quiet:
 *   1. process memory (fastest, per-instance)
 *   2. Redis when REDIS_URL is configured (shared across instances)
 *   3. PostgreSQL `cache_entries` (durable fallback, always available)
 *
 * Odds are cached aggressively (5-10 minute TTL). We never hit a bookmaker
 * endpoint on a page load.
 */

type MemoryEntry = { value: unknown; expiresAt: number };

interface RedisLike {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, mode: "EX", ttl: number): Promise<unknown>;
  del(key: string): Promise<unknown>;
}

const globalForCache = globalThis as typeof globalThis & {
  __kinsyMemory?: Map<string, MemoryEntry>;
  __kinsyInflight?: Map<string, Promise<unknown>>;
  __kinsyRedis?: RedisLike | null;
  __kinsyRedisInit?: Promise<RedisLike | null>;
};

function memory(): Map<string, MemoryEntry> {
  if (!globalForCache.__kinsyMemory) globalForCache.__kinsyMemory = new Map();
  return globalForCache.__kinsyMemory;
}

function inflight(): Map<string, Promise<unknown>> {
  if (!globalForCache.__kinsyInflight) globalForCache.__kinsyInflight = new Map();
  return globalForCache.__kinsyInflight;
}

async function redis(): Promise<RedisLike | null> {
  const url = process.env.REDIS_URL;
  if (!url) return null;
  if (globalForCache.__kinsyRedis !== undefined) return globalForCache.__kinsyRedis;
  if (!globalForCache.__kinsyRedisInit) {
    globalForCache.__kinsyRedisInit = (async () => {
      try {
        const mod = await import("ioredis");
        const Redis = mod.default ?? (mod as unknown as { Redis: typeof mod.default }).Redis;
        const client = new Redis(url, { maxRetriesPerRequest: 1, lazyConnect: false });
        client.on("error", () => {
          /* degrade silently to Postgres/memory */
        });
        return client as unknown as RedisLike;
      } catch {
        return null;
      }
    })();
  }
  const client = await globalForCache.__kinsyRedisInit;
  globalForCache.__kinsyRedis = client;
  return client;
}

export async function cacheGet<T>(key: string): Promise<T | null> {
  const store = memory();
  const hit = store.get(key);
  if (hit) {
    if (hit.expiresAt > Date.now()) return hit.value as T;
    store.delete(key);
  }

  const client = await redis();
  if (client) {
    try {
      const raw = await client.get(key);
      if (raw) return JSON.parse(raw) as T;
    } catch {
      /* fall through to Postgres */
    }
  }

  try {
    const rows = await db
      .select()
      .from(cacheEntries)
      .where(eq(cacheEntries.key, key))
      .limit(1);
    const row = rows[0];
    if (row && row.expiresAt.getTime() > Date.now()) return row.payload as T;
  } catch {
    /* database unavailable — behave as a cache miss */
  }
  return null;
}

export async function cacheSet<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000);
  memory().set(key, { value, expiresAt: expiresAt.getTime() });

  const client = await redis();
  if (client) {
    try {
      await client.set(key, JSON.stringify(value), "EX", Math.max(1, ttlSeconds));
    } catch {
      /* ignore */
    }
  }

  try {
    await db
      .insert(cacheEntries)
      .values({ key, payload: value as never, expiresAt })
      .onConflictDoUpdate({
        target: cacheEntries.key,
        set: { payload: value as never, expiresAt, updatedAt: new Date() },
      });
  } catch {
    /* ignore */
  }
}

export async function cacheDelete(key: string): Promise<void> {
  memory().delete(key);
  const client = await redis();
  if (client) {
    try {
      await client.del(key);
    } catch {
      /* ignore */
    }
  }
  try {
    await db.delete(cacheEntries).where(eq(cacheEntries.key, key));
  } catch {
    /* ignore */
  }
}

/** Cache-aside helper with in-flight de-duplication (prevents stampedes). */
export async function getOrSet<T>(
  key: string,
  ttlSeconds: number,
  producer: () => Promise<T>,
): Promise<{ value: T; cached: boolean }> {
  const existing = await cacheGet<T>(key);
  if (existing !== null && existing !== undefined) return { value: existing, cached: true };

  const pending = inflight();
  const running = pending.get(key) as Promise<T> | undefined;
  if (running) return { value: await running, cached: true };

  const task = (async () => {
    const value = await producer();
    await cacheSet(key, value, ttlSeconds);
    return value;
  })();

  pending.set(key, task);
  try {
    const value = await task;
    return { value, cached: false };
  } finally {
    pending.delete(key);
  }
}

export async function purgeExpiredCache(): Promise<number> {
  try {
    const removed = await db.delete(cacheEntries).where(lt(cacheEntries.expiresAt, new Date()));
    return Array.isArray(removed) ? removed.length : 0;
  } catch {
    return 0;
  }
}

export const CACHE_TTL = {
  odds: 300, // 5 minutes — bookmaker prices
  fixtures: 600, // 10 minutes — fixture lists
  sportybetEvents: 600,
  accuracy: 900,
} as const;
