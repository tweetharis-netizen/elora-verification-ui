-- Ensure full-text search column exists on document_embeddings
ALTER TABLE document_embeddings 
ADD COLUMN IF NOT EXISTS fts TSVECTOR GENERATED ALWAYS AS (to_tsvector('english', COALESCE(content, ''))) STORED;

-- Create GIN index for high-speed keyword retrieval
CREATE INDEX IF NOT EXISTS document_embeddings_fts_idx ON document_embeddings USING gin(fts);

-- Create or replace the Reciprocal Rank Fusion (RRF) Hybrid Search RPC function
CREATE OR REPLACE FUNCTION hybrid_search(
    query_text TEXT,
    query_embedding VECTOR(1536),
    match_count INT DEFAULT 10,
    full_text_weight FLOAT = 1.0,
    semantic_weight FLOAT = 1.0,
    rrf_k INT = 60
)
RETURNS SETOF document_embeddings
LANGUAGE sql
AS $$
WITH full_text AS (
    SELECT id, ROW_NUMBER() OVER(ORDER BY ts_rank_cd(fts, websearch_to_tsquery(query_text)) DESC) as rank_ix
    FROM document_embeddings
    WHERE fts @@ websearch_to_tsquery(query_text)
    LIMIT LEAST(match_count * 2, 50)
),
semantic AS (
    SELECT id, ROW_NUMBER() OVER(ORDER BY embedding <=> query_embedding) as rank_ix
    FROM document_embeddings
    ORDER BY embedding <=> query_embedding
    LIMIT LEAST(match_count * 2, 50)
)
SELECT document_embeddings.*
FROM full_text
FULL OUTER JOIN semantic ON full_text.id = semantic.id
JOIN document_embeddings ON COALESCE(full_text.id, semantic.id) = document_embeddings.id
ORDER BY 
    COALESCE(1.0 / (rrf_k + full_text.rank_ix), 0.0) * full_text_weight +
    COALESCE(1.0 / (rrf_k + semantic.rank_ix), 0.0) * semantic_weight DESC
LIMIT match_count;
$$;
