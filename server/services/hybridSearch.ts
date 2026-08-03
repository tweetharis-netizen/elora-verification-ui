import { supabase } from '../supabase.js';
import { hybridSearchCache, getCacheKey } from './cacheService.js';

export interface SearchResult {
  id: string;
  class_id?: string;
  file_name?: string;
  filename?: string;
  chunk_text?: string;
  embedding?: string;
  [key: string]: any;
}

export async function performHybridSearch(
  queryText: string,
  queryEmbedding: number[],
  matchCount = 10,
  classId?: string
): Promise<SearchResult[]> {
  const cacheKey = getCacheKey(queryText, classId);
  const cachedData = hybridSearchCache.get(cacheKey);
  if (cachedData) {
    return cachedData as SearchResult[];
  }

  const rpcParams: Record<string, any> = {
    query_text: queryText,
    query_embedding: queryEmbedding,
    match_count: matchCount,
    full_text_weight: 1.0,
    semantic_weight: 1.0,
    rrf_k: 60,
  };
  if (classId) {
    rpcParams.filter_class_id = classId;
  }

  try {
    // Attempt the Hybrid Search (pgvector + full-text RRF)
    const { data: hybridData, error: hybridError } = await supabase.rpc('hybrid_search', rpcParams);

    if (!hybridError && hybridData && Array.isArray(hybridData)) {
      const formattedData = (hybridData as any[]).map(row => ({
        ...row,
        extracted_text: row.extracted_text ?? row.content ?? '',
        filename: row.filename ?? row.file_name ?? 'Untitled',
        class_id: row.class_id ?? ''
      })) as SearchResult[];
      hybridSearchCache.set(cacheKey, formattedData);
      return formattedData;
    }

    console.warn('[hybridSearch] Hybrid search failed or missing, falling back to standard semantic vector search.', hybridError);
  } catch (err) {
    console.warn('[hybridSearch] Exception during hybrid search, falling back.', err);
  }

  // Fallback: Standard Semantic Vector Search
  try {
    const semanticParams: Record<string, any> = {
      query_embedding: queryEmbedding,
      match_count: matchCount,
    };
    if (classId) {
      semanticParams.filter_class_id = classId;
    }

    const { data: semanticData, error: semanticError } = await supabase.rpc('match_documents', semanticParams);

    if (semanticError) {
      console.error('[hybridSearch] Fallback semantic search also failed:', semanticError);
      return [];
    }

    const fallbackData = (semanticData as any[]) || [];
    const formattedData = fallbackData.map(row => ({
      ...row,
      extracted_text: row.extracted_text ?? row.content ?? '',
      filename: row.filename ?? row.file_name ?? 'Untitled',
      class_id: row.class_id ?? ''
    })) as SearchResult[];
    hybridSearchCache.set(cacheKey, formattedData);
    return formattedData;
  } catch (err) {
    console.error('[hybridSearch] Exception during fallback semantic search.', err);
    return [];
  }
}
