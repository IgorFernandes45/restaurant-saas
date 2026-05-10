import { Injectable, Logger } from '@nestjs/common';
import Redis from 'ioredis';

type MemoryEntry = {
  value: string;
  expiresAt: number;
};

@Injectable()
export class CacheService {
  private readonly logger = new Logger(CacheService.name);
  private readonly memory = new Map<string, MemoryEntry>();
  private readonly inflight = new Map<string, Promise<unknown>>();
  private readonly l1TtlMs = Math.max(Number(process.env.CACHE_L1_TTL_MS || 5000), 500);
  private readonly prefix = process.env.CACHE_PREFIX || 'restaurant-saas';
  private readonly redisEnabled = Boolean(process.env.REDIS_URL);
  private redis: Redis | null = null;
  private redisReady = false;

  constructor() {
    if (!this.redisEnabled) return;

    try {
      this.redis = new Redis(process.env.REDIS_URL as string, {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
      });

      this.redis.on('ready', () => {
        this.redisReady = true;
      });
      this.redis.on('error', (error) => {
        this.redisReady = false;
        this.logger.warn(`Redis indisponivel, usando cache local: ${error.message}`);
      });
      void this.redis.connect().catch((error) => {
        this.redisReady = false;
        this.logger.warn(`Falha ao conectar no Redis, usando cache local: ${error.message}`);
      });
    } catch (error: any) {
      this.redis = null;
      this.redisReady = false;
      this.logger.warn(`Erro ao inicializar Redis, usando cache local: ${error?.message || 'erro desconhecido'}`);
    }
  }

  async getJson<T>(key: string): Promise<T | null> {
    const fullKey = this.fullKey(key);
    const memoryHit = this.readMemory<T>(fullKey);
    if (memoryHit !== null) {
      return memoryHit;
    }

    if (this.redis && this.redisReady) {
      try {
        const raw = await this.redis.get(fullKey);
        if (!raw) return null;
        this.writeMemory(fullKey, raw, this.l1TtlMs);
        return JSON.parse(raw) as T;
      } catch {
        return null;
      }
    }

    return null;
  }

  async setJson(key: string, value: unknown, ttlSeconds: number) {
    if (ttlSeconds <= 0) return;
    const fullKey = this.fullKey(key);
    const raw = JSON.stringify(value);
    this.writeMemory(fullKey, raw, ttlSeconds * 1000);

    if (this.redis && this.redisReady) {
      try {
        await this.redis.set(fullKey, raw, 'EX', ttlSeconds);
        return;
      } catch {
        // fallback local cache
      }
    }

    if (this.memory.size > 10_000) this.pruneMemory();
  }

  async getOrSetJson<T>(key: string, ttlSeconds: number, loader: () => Promise<T>): Promise<T> {
    const cached = await this.getJson<T>(key);
    if (cached !== null) return cached;

    const fullKey = this.fullKey(key);
    const existing = this.inflight.get(fullKey);
    if (existing) {
      return existing as Promise<T>;
    }

    const pending = (async () => {
      const value = await loader();
      await this.setJson(key, value, ttlSeconds);
      return value;
    })().finally(() => {
      this.inflight.delete(fullKey);
    });

    this.inflight.set(fullKey, pending as Promise<unknown>);
    return pending;
  }

  async del(key: string) {
    const fullKey = this.fullKey(key);
    this.memory.delete(fullKey);

    if (this.redis && this.redisReady) {
      try {
        await this.redis.del(fullKey);
      } catch {
        // noop
      }
    }
  }

  async delByPrefix(prefix: string, limit = 5000) {
    const fullPrefix = this.fullKey(prefix);

    for (const key of this.memory.keys()) {
      if (key.startsWith(fullPrefix)) {
        this.memory.delete(key);
      }
    }

    if (!(this.redis && this.redisReady)) return;

    try {
      let cursor = '0';
      const keys: string[] = [];
      do {
        const [nextCursor, batch] = await this.redis.scan(cursor, 'MATCH', `${fullPrefix}*`, 'COUNT', 200);
        cursor = nextCursor;
        keys.push(...batch);
        if (keys.length >= limit) break;
      } while (cursor !== '0');

      if (keys.length) {
        await this.redis.del(...keys.slice(0, limit));
      }
    } catch {
      // noop
    }
  }

  private fullKey(key: string) {
    return `${this.prefix}:${key}`;
  }

  private readMemory<T>(fullKey: string): T | null {
    const entry = this.memory.get(fullKey);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.memory.delete(fullKey);
      return null;
    }
    try {
      return JSON.parse(entry.value) as T;
    } catch {
      this.memory.delete(fullKey);
      return null;
    }
  }

  private writeMemory(fullKey: string, raw: string, ttlMs: number) {
    if (ttlMs <= 0) return;
    this.memory.set(fullKey, {
      value: raw,
      expiresAt: Date.now() + ttlMs,
    });
    if (this.memory.size > 10_000) this.pruneMemory();
  }

  private pruneMemory() {
    const now = Date.now();
    for (const [key, entry] of this.memory.entries()) {
      if (entry.expiresAt <= now) this.memory.delete(key);
    }
    if (this.memory.size <= 10_000) return;
    const keep = Array.from(this.memory.entries())
      .sort((a, b) => a[1].expiresAt - b[1].expiresAt)
      .slice(-8_000);
    this.memory.clear();
    for (const [key, entry] of keep) this.memory.set(key, entry);
  }
}
