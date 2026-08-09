import { GoogleGenAI } from '@google/genai';
import { supabase } from '../supabase';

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

// Context normalization helper
export function normalizeContextType(rawContext: string): string {
  if (!rawContext) return 'GLOBAL_DASHBOARD';
  const lower = rawContext.toLowerCase();
  if (lower.includes('assignment') || lower.includes('quiz') || lower.includes('lab')) return 'ASSIGNMENT_VIEW';
  if (lower.includes('class') || lower.includes('gradebook')) return 'CLASS_VIEW';
  if (lower.includes('copilot') || lower.includes('workspace')) return 'COPILOT_STUDIO';
  if (lower.includes('dashboard') || lower.includes('global')) return 'GLOBAL_DASHBOARD';
  return 'GLOBAL_DASHBOARD';
}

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
      config: {
        outputDimensionality: 1536,
      },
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

  // Bypass semantic cache for assignment mutations, generation, or artifact canvas requests
  const promptLower = cleanPrompt.toLowerCase();
  const isAssignmentOrMutation =
    useCase === 'assignment_studio' ||
    useCase === 'artifact_canvas' ||
    useCase === 'generate_artifact' ||
    useCase === 'interactive_canvas' ||
    useCase === 'teacher_wizard_copilot' ||
    useCase === 'content_generation' ||
    (useCase === 'teacher_chat' && promptLower.includes('assignment')) ||
    promptLower.includes('assignment');

  if (isAssignmentOrMutation) {
    console.info(`[SemanticCache] Bypassing cache for assignment/canvas mutation (useCase: "${useCase}")`);
    return { hit: false };
  }

  // Generate true semantic embedding vector using gemini-embedding-001
  const queryVector = await computeEmbedding(cleanPrompt);
  if (!queryVector) {
    return { hit: false };
  }

  const normalizedContext = normalizeContextType(activeContext);

  try {
    const { data, error } = await supabase.rpc('match_semantic_cache', {
      query_embedding: queryVector,
      match_threshold: COSINE_SIMILARITY_THRESHOLD,
      match_user_id: userId,
      match_context_type: normalizedContext
    });

    if (error) {
      console.warn('[SemanticCache] Supabase RPC error (falling back to cache miss):', error);
      return { hit: false };
    }

    if (data && data.length > 0) {
      const match = data[0];
      console.info(
        `[SemanticCache] HIT (similarity: ${match.similarity?.toFixed(4)}) for userId "${userId}" on context "${normalizedContext}": "${cleanPrompt.slice(0, 40)}..."`
      );
      return { hit: true, response: match.response_text };
    }
  } catch (error) {
    console.warn('[SemanticCache] Network/RPC error (falling back to cache miss):', error);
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

  const promptLower = cleanPrompt.toLowerCase();
  const isAssignmentOrMutation =
    useCase === 'assignment_studio' ||
    useCase === 'artifact_canvas' ||
    useCase === 'generate_artifact' ||
    useCase === 'interactive_canvas' ||
    useCase === 'teacher_wizard_copilot' ||
    useCase === 'content_generation' ||
    (useCase === 'teacher_chat' && promptLower.includes('assignment')) ||
    promptLower.includes('assignment');

  if (isAssignmentOrMutation) {
    console.info(`[SemanticCache] Skipping set cache for assignment/canvas mutation (useCase: "${useCase}")`);
    return;
  }

  const userId = userIdArg || 'global';
  const activeContext = activeContextArg || 'global';
  const normalizedContext = normalizeContextType(activeContext);

  const vector = await computeEmbedding(cleanPrompt);
  if (!vector) {
    console.warn('[SemanticCache] Failed to generate embedding; skipping cache entry creation.');
    return;
  }

  try {
    const { error } = await supabase.from('semantic_cache').insert({
      user_id: userId,
      context_type: normalizedContext,
      prompt_text: cleanPrompt,
      prompt_embedding: vector,
      response_text: responseText,
    });

    if (error) {
      console.warn('[SemanticCache] Supabase insert error:', error);
      return;
    }

    console.info(
      `[SemanticCache] Cached entry to Supabase for userId "${userId}" on context "${normalizedContext}" [useCase: "${useCase}"]: "${cleanPrompt.slice(0, 40)}..."`
    );
  } catch (err) {
    console.warn('[SemanticCache] Network/insert error:', err);
  }
}

class CacheService {
  private cache = new Map<string, { value: any; expiry: number }>();
  private userIndex = new Map<string, Set<string>>(); // O(1) Lookup Index

  constructor() {
    // Background sweeper to prevent memory leaks from abandoned keys
    const sweeper = setInterval(() => this.cleanup(), 5 * 60 * 1000);
    sweeper.unref(); // Prevents the interval from blocking server shutdown
  }

  private cleanup() {
    const now = Date.now();
    for (const [key, item] of this.cache) {
      if (now > item.expiry) {
        this.cache.delete(key);
      }
    }
  }

  set(key: string, value: any, ttlMinutes: number = 15): void {
    const expiry = Date.now() + ttlMinutes * 60 * 1000;
    this.cache.set(key, { value, expiry });

    // Automatically index by userId if it matches our standard context pattern
    const match = key.match(/^copilot-context-(.+)$/);
    if (match) {
      const userId = match[1];
      if (!this.userIndex.has(userId)) this.userIndex.set(userId, new Set());
      this.userIndex.get(userId)!.add(key);
    }
  }

  get<T>(key: string): T | null {
    const item = this.cache.get(key);
    if (!item) return null;
    if (Date.now() > item.expiry) {
      this.cache.delete(key);
      return null;
    }
    return item.value as T;
  }

  invalidatePattern(prefix: string): void {
    // 1. O(1) Fast Path: If prefix is a known user pattern, delete instantly
    const match = prefix.match(/^copilot-context-(.+)$/);
    if (match) {
      const userId = match[1];
      const keys = this.userIndex.get(userId);
      if (keys) {
        for (const key of keys) this.cache.delete(key);
        this.userIndex.delete(userId);
      }
      return; // Skip the O(N) loop entirely
    }

    // 2. O(N) Fallback Path: For generic or unknown prefixes
    for (const key of this.cache.keys()) {
      if (key.startsWith(prefix)) this.cache.delete(key);
    }
  }
}
export const cacheService = new CacheService();
