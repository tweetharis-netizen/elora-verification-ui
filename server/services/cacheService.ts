/**
 * A simple, robust, in-memory LRU cache.
 */
export class LRUCache<K, V> {
  private cache: Map<K, { value: V; expiresAt: number }>;
  private readonly maxSize: number;
  private readonly ttlMs: number;

  constructor(maxSize: number, ttlMs: number) {
    this.cache = new Map();
    this.maxSize = maxSize;
    this.ttlMs = ttlMs;
  }

  get(key: K): V | undefined {
    const item = this.cache.get(key);
    if (!item) return undefined;
    if (Date.now() > item.expiresAt) {
      this.cache.delete(key);
      return undefined;
    }
    // Refresh position to implement LRU behavior
    this.cache.delete(key);
    this.cache.set(key, item);
    return item.value;
  }

  set(key: K, value: V): void {
    if (this.cache.size >= this.maxSize) {
      // Map preserves insertion order, so the first item is the oldest/least recently used.
      const firstKey = this.cache.keys().next().value;
      if (firstKey !== undefined) {
        this.cache.delete(firstKey);
      }
    }
    this.cache.set(key, { value, expiresAt: Date.now() + this.ttlMs });
  }

  clear(): void {
    this.cache.clear();
  }
}

// Global instance for hybrid search RAG caching
// 10-minute TTL, 500 items max
const TEN_MINUTES_MS = 10 * 60 * 1000;
export const hybridSearchCache = new LRUCache<string, any[]>(500, TEN_MINUTES_MS);

export function getCacheKey(queryText: string, classId?: string): string {
  // Hash or stringify the key components to maintain strict multi-tenant isolation
  return `rag:${classId || 'global'}:${queryText.trim().toLowerCase()}`;
}
