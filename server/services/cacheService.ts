import { GoogleGenAI } from '@google/genai';

export interface CachedTurn {
  id: string;
  useCase: string;
  userId: string;
  activeContext: string;
  prompt: string;
  cleanPrompt: string;
  vector: number[];
  response: string;
  timestamp: number;
}

export interface CacheOptions {
  useCase: string;
  cleanPrompt: string;
  userId?: string;
  activeContext?: string;
}

// Legacy hybrid search cache support
export const hybridSearchCache = new Map<string, any>();

export function getCacheKey(
  queryText: string,
  classId?: string,
  userId?: string,
  activeContext?: string
): string {
  return `${userId || 'global'}:${activeContext || 'global'}:${classId || 'global'}:${queryText.toLowerCase().trim()}`;
}

// In-memory semantic vector cache store
const cacheStore: CachedTurn[] = [];
const MAX_CACHE_SIZE = 250;
const COSINE_SIMILARITY_THRESHOLD = 0.95;

/**
 * Computes a normalized embedding vector using Google's gemini-embedding-001 model via @google/genai SDK.
 * Properly wrapped in try/catch to ensure graceful fallback to cache miss on provider errors.
 */
export async function computeEmbedding(text: string): Promise<number[] | null> {
  if (!text || text.trim().length === 0) {
    return null;
  }

  const apiKey =
    process.env.GEMINI_API_KEY ||
    process.env.ELORA_GEMINI_API_KEY ||
    process.env.ELORA_LLM_GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY;

  if (!apiKey) {
    console.warn('[SemanticCache] No Gemini API key available for embedding generation.');
    return null;
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.embedContent({
      model: 'gemini-embedding-001',
      contents: text.trim(),
    });

    const resAny = response as any;
    const values = resAny.embedding?.values || resAny.embeddings?.[0]?.values;
    if (Array.isArray(values) && values.length > 0) {
      return values;
    }
    return null;
  } catch (error) {
    console.error('[SemanticCache] External embedding API error (falling back to cache miss):', error);
    return null;
  }
}

/**
 * Calculates cosine similarity between two vectors
 */
export function cosineSimilarity(v1: number[], v2: number[]): number {
  if (v1.length !== v2.length || v1.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < v1.length; i++) {
    dot += v1[i] * v2[i];
    normA += v1[i] * v1[i];
    normB += v2[i] * v2[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Checks for a semantic cache hit given a useCase, clean prompt, userId, and activeContext.
 * Requires EXACT match on userId (multi-tenant isolation) and activeContext (context-blindness prevention).
 */
export async function checkSemanticCache(
  useCaseOrOptions: string | CacheOptions,
  cleanPromptArg?: string,
  userIdArg?: string,
  activeContextArg?: string
): Promise<{ hit: boolean; response?: string }> {
  let useCase: string;
  let cleanPrompt: string;
  let userId: string;
  let activeContext: string;

  if (typeof useCaseOrOptions === 'object') {
    useCase = useCaseOrOptions.useCase;
    cleanPrompt = useCaseOrOptions.cleanPrompt;
    userId = useCaseOrOptions.userId || 'global';
    activeContext = useCaseOrOptions.activeContext || 'global';
  } else {
    useCase = useCaseOrOptions;
    cleanPrompt = cleanPromptArg ?? '';
    userId = userIdArg || 'global';
    activeContext = activeContextArg || 'global';
  }

  if (!cleanPrompt || cleanPrompt.length < 4) {
    return { hit: false };
  }

  // Generate true semantic embedding vector using gemini-embedding-001
  const queryVector = await computeEmbedding(cleanPrompt);
  if (!queryVector) {
    return { hit: false };
  }

  for (const item of cacheStore) {
    // 1. Strict Multi-Tenant Isolation: userId MUST match exactly
    if (item.userId !== userId) {
      continue;
    }

    // 2. Prevent Context Blindness: activeContext MUST match exactly
    if (item.activeContext !== activeContext) {
      continue;
    }

    // 3. Match useCase
    if (item.useCase !== useCase) {
      continue;
    }

    // 4. Semantic Similarity Check
    const similarity = cosineSimilarity(queryVector, item.vector);
    if (similarity >= COSINE_SIMILARITY_THRESHOLD) {
      console.info(
        `[SemanticCache] HIT (similarity: ${similarity.toFixed(4)}) for userId "${userId}" on context "${activeContext}": "${cleanPrompt.slice(0, 40)}..."`
      );
      return { hit: true, response: item.response };
    }
  }

  return { hit: false };
}

/**
 * Asynchronously stores a new prompt embedding and its generated response into the semantic cache,
 * scoped strictly to the provided userId and activeContext.
 */
export async function setSemanticCache(
  useCase: string,
  cleanPrompt: string,
  responseText: string,
  userIdArg?: string,
  activeContextArg?: string
): Promise<void> {
  if (!cleanPrompt || !responseText || cleanPrompt.length < 4 || responseText.length < 8) {
    return;
  }

  const userId = userIdArg || 'global';
  const activeContext = activeContextArg || 'global';

  const vector = await computeEmbedding(cleanPrompt);
  if (!vector) {
    console.warn('[SemanticCache] Failed to generate embedding; skipping cache entry creation.');
    return;
  }

  // Maintain sliding window cache size
  if (cacheStore.length >= MAX_CACHE_SIZE) {
    cacheStore.shift();
  }

  cacheStore.push({
    id: `cache_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    useCase,
    userId,
    activeContext,
    prompt: cleanPrompt,
    cleanPrompt,
    vector,
    response: responseText,
    timestamp: Date.now(),
  });

  console.info(
    `[SemanticCache] Cached entry (size: ${cacheStore.length}) for userId "${userId}" on context "${activeContext}" [useCase: "${useCase}"]: "${cleanPrompt.slice(0, 40)}..."`
  );
}

