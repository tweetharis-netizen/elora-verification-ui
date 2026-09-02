/**
 * src/utils/safeStorage.ts
 *
 * Production-hardened defense layer for browser Storage (localStorage/sessionStorage).
 * Protects against:
 * 1. Unavailable storage (SSR, iframe security restrictions, Incognito mode disabled storage)
 * 2. QuotaExceededError (e.g. large canvas artifacts or offline caches)
 * 3. Malformed / corrupted JSON
 * 4. Unexpected non-string or cyclic values
 */

function isStorageAvailable(): boolean {
  try {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
      return false;
    }
    const testKey = '__elora_storage_test__';
    window.localStorage.setItem(testKey, testKey);
    window.localStorage.removeItem(testKey);
    return true;
  } catch {
    return false;
  }
}

// In-memory fallback if localStorage is blocked or unavailable
const memoryFallback: Record<string, string> = {};

export const safeStorage = {
  getItem(key: string): string | null {
    try {
      if (typeof localStorage !== 'undefined') {
        const val = localStorage.getItem(key);
        if (val !== null) return val;
      }
    } catch (e) {
      console.warn(`[safeStorage] Failed to read key "${key}" from localStorage:`, e);
    }
    return memoryFallback[key] ?? null;
  },

  setItem(key: string, value: string): boolean {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(key, value);
        delete memoryFallback[key];
        return true;
      }
    } catch (e: any) {
      // Handle QuotaExceededError or SecurityError gracefully
      console.warn(`[safeStorage] Failed to write key "${key}" to localStorage:`, e);
      try {
        // Attempt cleanup of old temporary keys if quota exceeded
        if (e?.name === 'QuotaExceededError' || e?.code === 22) {
          safeStorage.pruneOldDrafts();
          localStorage.setItem(key, value);
          return true;
        }
      } catch {
        // Fall back to in-memory store
      }
    }
    memoryFallback[key] = value;
    return false;
  },

  removeItem(key: string): boolean {
    let success = true;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(key);
      }
    } catch (e) {
      console.warn(`[safeStorage] Failed to remove key "${key}" from localStorage:`, e);
      success = false;
    }
    delete memoryFallback[key];
    return success;
  },

  getJson<T>(key: string, fallback: T): T {
    const raw = this.getItem(key);
    if (!raw) return fallback;
    try {
      const parsed = JSON.parse(raw);
      return (parsed !== null && parsed !== undefined) ? parsed : fallback;
    } catch (e) {
      console.warn(`[safeStorage] Corrupted JSON for key "${key}", using fallback:`, e);
      return fallback;
    }
  },

  setJson<T>(key: string, value: T): boolean {
    try {
      const serialized = JSON.stringify(value);
      return this.setItem(key, serialized);
    } catch (e) {
      console.warn(`[safeStorage] Failed to serialize JSON for key "${key}":`, e);
      return false;
    }
  },

  pruneOldDrafts(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && (key.startsWith('elora_assignment_draft_') || key.startsWith('elora_temp_'))) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach(k => localStorage.removeItem(k));
    } catch {
      // Ignore prune errors
    }
  },

  clear(): void {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.clear();
      }
    } catch (e) {
      console.warn('[safeStorage] Failed to clear localStorage:', e);
    }
    for (const key of Object.keys(memoryFallback)) {
      delete memoryFallback[key];
    }
  },

  isAvailable(): boolean {
    return isStorageAvailable();
  }
};

