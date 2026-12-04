const memoryCache = new Map<string, { value: unknown; expiresAt: number }>();

const DEFAULT_TTL_MS = 1000 * 60 * 30; // 30 minutes
const STORAGE_PREFIX = 'cp_cache_v2_';

export function getCached<T>(key: string): T | null {
  const now = Date.now();
  const memHit = memoryCache.get(key);
  if (memHit) {
    if (memHit.expiresAt > now) {
      return memHit.value as T;
    }
    memoryCache.delete(key);
  }

  if (typeof window === 'undefined' || !window.sessionStorage) return null;
  try {
    const raw = sessionStorage.getItem(`${STORAGE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { value: T; expiresAt: number };
    if (parsed && parsed.expiresAt > now) {
      memoryCache.set(key, parsed);
      return parsed.value;
    }
    sessionStorage.removeItem(`${STORAGE_PREFIX}${key}`);
  } catch {
    // Ignore storage parse / access errors
  }
  return null;
}

export function setCached<T>(key: string, value: T, ttlMs: number = DEFAULT_TTL_MS): void {
  const entry = { value, expiresAt: Date.now() + ttlMs };
  memoryCache.set(key, entry);

  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    sessionStorage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(entry));
  } catch {
    // Evict older entries if sessionStorage quota is tight
    try {
      const keysToClear: string[] = [];
      for (let i = 0; i < sessionStorage.length; i++) {
        const k = sessionStorage.key(i);
        if (k && k.startsWith(STORAGE_PREFIX)) keysToClear.push(k);
      }
      keysToClear.slice(0, Math.ceil(keysToClear.length / 2)).forEach((k) => {
        sessionStorage.removeItem(k);
      });
      sessionStorage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(entry));
    } catch {
      // Memory cache still holds it cleanly
    }
  }
}
