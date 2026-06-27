import { logger } from './logger.js';

// In-memory cache (no Redis dependency)
const memoryCache = new Map<string, { value: string; expiresAt?: number }>();

function cleanExpiredMemoryCache(): void {
  const now = Date.now();
  for (const [key, entry] of memoryCache) {
    if (entry.expiresAt && entry.expiresAt < now) {
      memoryCache.delete(key);
    }
  }
}

// Cache helpers — pure in-memory implementation
export const cache = {
  async get<T>(key: string): Promise<T | null> {
    cleanExpiredMemoryCache();
    const entry = memoryCache.get(key);
    if (!entry) return null;
    if (entry.expiresAt && entry.expiresAt < Date.now()) {
      memoryCache.delete(key);
      return null;
    }
    try { return JSON.parse(entry.value) as T; } catch { return entry.value as unknown as T; }
  },

  async set(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
    const serialized = JSON.stringify(value);
    memoryCache.set(key, {
      value: serialized,
      expiresAt: ttlSeconds ? Date.now() + ttlSeconds * 1000 : undefined,
    });
  },

  async del(key: string): Promise<void> {
    memoryCache.delete(key);
  },

  async delPattern(pattern: string): Promise<void> {
    const regex = new RegExp('^' + pattern.replace(/\*/g, '.*') + '$');
    for (const key of memoryCache.keys()) {
      if (regex.test(key)) memoryCache.delete(key);
    }
  },

  async exists(key: string): Promise<boolean> {
    cleanExpiredMemoryCache();
    return memoryCache.has(key);
  },

  async ttl(key: string): Promise<number> {
    const entry = memoryCache.get(key);
    if (!entry) return -2;
    if (!entry.expiresAt) return -1;
    return Math.max(0, Math.floor((entry.expiresAt - Date.now()) / 1000));
  },

  async increment(key: string, by = 1): Promise<number> {
    const entry = memoryCache.get(key);
    const current = entry ? parseInt(entry.value, 10) || 0 : 0;
    const newVal = current + by;
    memoryCache.set(key, { value: String(newVal), expiresAt: entry?.expiresAt });
    return newVal;
  },

  async setWithExpiry(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    return this.set(key, value, ttlSeconds);
  },
};

// Cache key builders
export const cacheKeys = {
  user: (userId: string) => `user:${userId}`,
  tenant: (tenantId: string) => `tenant:${tenantId}`,
  tenantFeatures: (tenantId: string) => `tenant:${tenantId}:features`,
  refreshToken: (tokenId: string) => `rt:${tokenId}`,
  otpAttempts: (identifier: string) => `otp:attempts:${identifier}`,
  rateLimitAuth: (ip: string) => `ratelimit:auth:${ip}`,
  patientSearch: (tenantId: string, query: string) => `search:patients:${tenantId}:${query}`,
  dashboardStats: (tenantId: string, date: string) => `stats:dashboard:${tenantId}:${date}`,
};

// No-ops for backward compatibility (previously Redis lifecycle)
export function createRedisClient(): null { return null; }
export function closeRedis(): void { logger.info('Cache cleanup complete'); }
