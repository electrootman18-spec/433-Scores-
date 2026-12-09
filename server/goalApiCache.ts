import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

interface CacheRecord<T> {
  fetchedAt: number;
  data: T;
}

const CACHE_DIR = path.join(os.tmpdir(), 'goalapi-cache');
const memoryCache = new Map<string, CacheRecord<unknown>>();
const inFlightMap = new Map<string, Promise<unknown>>();
let globalRateLimitUntil = 0;

function ensureCacheDir(): void {
  try {
    if (!fs.existsSync(CACHE_DIR)) {
      fs.mkdirSync(CACHE_DIR, { recursive: true });
    }
  } catch {
    // Ignore disk permission issues and fall back to memory cache
  }
}

function sanitizeKey(key: string): string {
  return key.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function getCacheFilePath(key: string): string {
  return path.join(CACHE_DIR, `${sanitizeKey(key)}.json`);
}

export function getGoalCacheEntry<T>(
  key: string,
  freshTtlMs: number,
  maxStaleMs = 7 * 24 * 60 * 60 * 1000
): { fresh: T | null; stale: T | null; fetchedAt: number | null } {
  const now = Date.now();
  let rec = memoryCache.get(key) as CacheRecord<T> | undefined;

  if (!rec) {
    try {
      const filePath = getCacheFilePath(key);
      if (fs.existsSync(filePath)) {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as CacheRecord<T>;
        if (parsed && typeof parsed.fetchedAt === 'number' && 'data' in parsed) {
          rec = parsed;
          memoryCache.set(key, rec);
        }
      }
    } catch {
      // Ignore corrupt cache files
    }
  }

  if (!rec) {
    return { fresh: null, stale: null, fetchedAt: null };
  }

  const age = now - rec.fetchedAt;
  if (age <= freshTtlMs) {
    return { fresh: rec.data, stale: rec.data, fetchedAt: rec.fetchedAt };
  }
  if (age <= maxStaleMs) {
    return { fresh: null, stale: rec.data, fetchedAt: rec.fetchedAt };
  }
  return { fresh: null, stale: null, fetchedAt: null };
}

export function setGoalCacheEntry<T>(key: string, data: T): void {
  const rec: CacheRecord<T> = {
    fetchedAt: Date.now(),
    data,
  };
  memoryCache.set(key, rec);

  void (async () => {
    try {
      await fs.promises.mkdir(CACHE_DIR, { recursive: true });
      await fs.promises.writeFile(getCacheFilePath(key), JSON.stringify(rec), 'utf8');
    } catch {
      // Ignore disk write failure
    }
  })();
}

export function deleteGoalCacheEntry(key: string): void {
  memoryCache.delete(key);
  try {
    const filePath = getCacheFilePath(key);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // Ignore disk deletion failure
  }
}

export function invalidateGoalCachePrefix(prefix: string): number {
  let removed = 0;
  for (const key of Array.from(memoryCache.keys())) {
    if (key.startsWith(prefix)) {
      memoryCache.delete(key);
      removed += 1;
    }
  }
  try {
    if (fs.existsSync(CACHE_DIR)) {
      const sanitizedPrefix = sanitizeKey(prefix);
      for (const file of fs.readdirSync(CACHE_DIR)) {
        if (file.startsWith(sanitizedPrefix) && file.endsWith('.json')) {
          try {
            fs.unlinkSync(path.join(CACHE_DIR, file));
            removed += 1;
          } catch {
            // Ignore single-file unlink error
          }
        }
      }
    }
  } catch {
    // Ignore directory read error
  }
  return removed;
}

export function runDeduplicated<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inFlightMap.get(key) as Promise<T> | undefined;
  if (existing) {
    return existing;
  }
  const promise = fn().finally(() => {
    inFlightMap.delete(key);
  });
  inFlightMap.set(key, promise);
  return promise;
}

export function markRateLimited(retryAfterHeader: string | null): number {
  let retrySeconds = 30;
  if (retryAfterHeader) {
    const asNum = Number(retryAfterHeader.trim());
    if (Number.isFinite(asNum) && asNum > 0) {
      retrySeconds = Math.min(Math.max(Math.ceil(asNum), 10), 900);
    }
  }
  globalRateLimitUntil = Math.max(globalRateLimitUntil, Date.now() + retrySeconds * 1000);
  return retrySeconds;
}

export function clearRateLimitCooldown(): void {
  globalRateLimitUntil = 0;
}

export function getRateLimitRemainingSeconds(): number {
  const diff = globalRateLimitUntil - Date.now();
  return diff > 0 ? Math.ceil(diff / 1000) : 0;
}

export function buildRateLimitArabicMessage(retrySeconds?: number | null): string {
  const waitHint =
    retrySeconds && retrySeconds > 0
      ? retrySeconds >= 60
        ? ` يُنصح بالانتظار نحو ${Math.ceil(retrySeconds / 60)} دقيقة ثم المحاولة مجدداً.`
        : ` يُنصح بالانتظار نحو ${retrySeconds} ثانية ثم المحاولة مجدداً.`
      : ' يُنصح بالانتظار قليلاً ثم المحاولة مجدداً، أو مراجعة رصيد مفتاح API في حساب Goalapi.com.';
  return `تم تجاوز حد الطلبات المسموح به من مزوّد البيانات Goalapi.com مؤقتاً (رمز 429 - Rate limit exceeded).${waitHint}`;
}
