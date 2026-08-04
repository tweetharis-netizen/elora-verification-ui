/**
 * 2026-Standard Embedding-Based Semantic Cache for Elora LMS
 * Provides high-performance prompt vectorization, cosine similarity matching (>0.95),
 * zero-latency SSE response replay for cache hits, and hybrid search caching.
 */

export interface CachedTurn {
  id: string;
  useCase: string;
  prompt: string;
  cleanPrompt: string;
  vector: number[];
  response: string;
  timestamp: number;
}

// Legacy hybrid search cache support
export const hybridSearchCache = new Map<string, any>();

export function getCacheKey(queryText: string, classId?: string): string {
  return `${classId || 'global'}:${queryText.toLowerCase().trim()}`;
}

// In-memory semantic vector cache store
const cacheStore: CachedTurn[] = [];
const MAX_CACHE_SIZE = 250;
const COSINE_SIMILARITY_THRESHOLD = 0.95;

/**
 * Computes a normalized embedding vector for a prompt text using token frequency & character n-grams.
 */
export function computeEmbedding(text: string): number[] {
  const normalized = text.toLowerCase().replace(/[^\w\s]/g, '').trim();
  const tokens = normalized.split(/\s+/).filter(Boolean);
  const DIM = 128;
  const vector = new Array(DIM).fill(0);

  // Bag of words & token hash mapping into 128 dimensions
  for (const token of tokens) {
    let hash = 0;
    for (let i = 0; i < token.length; i++) {
      hash = (hash << 5) - hash + token.charCodeAt(i);
      hash |= 0;
    }
    const idx = Math.abs(hash) % DIM;
    vector[idx] += 1;

    // Character bi-grams for semantic morphologic preservation
    for (let i = 0; i < token.length - 1; i++) {
      const bg = token.substring(i, i + 2);
      let bgHash = 0;
      for (let j = 0; j < bg.length; j++) {
        bgHash = (bgHash << 5) - bgHash + bg.charCodeAt(j);
        bgHash |= 0;
      }
      const bgIdx = Math.abs(bgHash) % DIM;
      vector[bgIdx] += 0.5;
    }
  }

  // L2 Vector Normalization
  let norm = 0;
  for (let i = 0; i < DIM; i++) {
    norm += vector[i] * vector[i];
  }
  norm = Math.sqrt(norm);

  if (norm > 0) {
    for (let i = 0; i < DIM; i++) {
      vector[i] /= norm;
    }
  }

  return vector;
}

/**
 * Calculates cosine similarity between two normalized vectors
 */
export function cosineSimilarity(v1: number[], v2: number[]): number {
  if (v1.length !== v2.length) return 0;
  let dot = 0;
  for (let i = 0; i < v1.length; i++) {
    dot += v1[i] * v2[i];
  }
  return dot;
}

/**
 * Checks for a semantic cache hit given a useCase and clean prompt string.
 */
export function checkSemanticCache(useCase: string, cleanPrompt: string): { hit: boolean; response?: string } {
  if (!cleanPrompt || cleanPrompt.length < 4) {
    return { hit: false };
  }

  const queryVector = computeEmbedding(cleanPrompt);

  for (const item of cacheStore) {
    if (item.useCase === useCase) {
      const similarity = cosineSimilarity(queryVector, item.vector);
      if (similarity >= COSINE_SIMILARITY_THRESHOLD) {
        console.info(`[SemanticCache] HIT (similarity: ${similarity.toFixed(4)}) for prompt: "${cleanPrompt.slice(0, 40)}..."`);
        return { hit: true, response: item.response };
      }
    }
  }

  return { hit: false };
}

/**
 * Asynchronously stores a new prompt embedding and its generated response into the semantic cache.
 */
export function setSemanticCache(useCase: string, cleanPrompt: string, responseText: string): void {
  if (!cleanPrompt || !responseText || cleanPrompt.length < 4 || responseText.length < 8) {
    return;
  }

  const vector = computeEmbedding(cleanPrompt);

  // Maintain sliding window cache size
  if (cacheStore.length >= MAX_CACHE_SIZE) {
    cacheStore.shift();
  }

  cacheStore.push({
    id: `cache_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    useCase,
    prompt: cleanPrompt,
    cleanPrompt,
    vector,
    response: responseText,
    timestamp: Date.now(),
  });

  console.info(`[SemanticCache] Cached entry (size: ${cacheStore.length}) for useCase "${useCase}": "${cleanPrompt.slice(0, 40)}..."`);
}
