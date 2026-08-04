-- Enable the pgvector extension if not already enabled
CREATE EXTENSION IF NOT EXISTS vector;

-- Create the semantic_cache table
CREATE TABLE IF NOT EXISTS semantic_cache (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id TEXT NOT NULL,
    context_type TEXT NOT NULL,
    prompt_text TEXT NOT NULL,
    prompt_embedding VECTOR(3072) NOT NULL,
    response_text TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_semantic_cache_user_id ON semantic_cache(user_id);
CREATE INDEX IF NOT EXISTS idx_semantic_cache_context_type ON semantic_cache(context_type);

-- Create vector index (HNSW for better performance on high dimensional data, but IVFFlat is also fine)
CREATE INDEX IF NOT EXISTS idx_semantic_cache_embedding 
ON semantic_cache 
USING hnsw (prompt_embedding vector_cosine_ops);

-- Create RPC function for semantic matching
CREATE OR REPLACE FUNCTION match_semantic_cache(
    query_embedding VECTOR(3072),
    match_threshold FLOAT,
    match_user_id TEXT,
    match_context_type TEXT
)
RETURNS TABLE (
    id UUID,
    prompt_text TEXT,
    response_text TEXT,
    similarity FLOAT
)
LANGUAGE plpgsql
AS $$
BEGIN
    RETURN QUERY
    SELECT
        sc.id,
        sc.prompt_text,
        sc.response_text,
        1 - (sc.prompt_embedding <=> query_embedding) AS similarity
    FROM semantic_cache sc
    WHERE sc.user_id = match_user_id
      AND sc.context_type = match_context_type
      AND 1 - (sc.prompt_embedding <=> query_embedding) >= match_threshold
    ORDER BY sc.prompt_embedding <=> query_embedding
    LIMIT 1;
END;
$$;
