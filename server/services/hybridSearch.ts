import { supabase } from '../supabase.js';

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
  matchCount = 10
): Promise<SearchResult[]> {
  try {
    // Attempt the new Hybrid Search (pgvector + full-text RRF)
    const { data: hybridData, error: hybridError } = await supabase.rpc('hybrid_search', {
      query_text: queryText,
      query_embedding: queryEmbedding,
      match_count: matchCount,
      full_text_weight: 1.0,
      semantic_weight: 1.0,
      rrf_k: 60
    });

    if (!hybridError && hybridData) {
      return hybridData as SearchResult[];
    }

    console.warn('[hybridSearch] Hybrid search failed or missing, falling back to standard semantic vector search.', hybridError);
  } catch (err) {
    console.warn('[hybridSearch] Exception during hybrid search, falling back.', err);
  }

  // Fallback: Standard Semantic Vector Search
  try {
    const { data: semanticData, error: semanticError } = await supabase.rpc('match_documents', {
      query_embedding: queryEmbedding,
      match_count: matchCount
    });

    if (semanticError) {
      console.error('[hybridSearch] Fallback semantic search also failed:', semanticError);
      return [];
    }

    return semanticData as SearchResult[] || [];
  } catch (err) {
    console.error('[hybridSearch] Exception during fallback semantic search.', err);
    return [];
  }
}
