-- supabase/migrations/20260628_init_cognitive_memory.sql

-- Enable pgvector
CREATE EXTENSION IF NOT EXISTS vector;

-- Create cognitive_memory table
CREATE TABLE cognitive_memory (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    embedding VECTOR(1536) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Enable RLS
ALTER TABLE cognitive_memory ENABLE ROW LEVEL SECURITY;

-- Create policies (assuming basic policy for matching user)
CREATE POLICY "Users can insert their own memories."
    ON cognitive_memory FOR INSERT
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can view their own memories."
    ON cognitive_memory FOR SELECT
    USING (auth.uid() = user_id);

-- Create matching function for semantic search
CREATE OR REPLACE FUNCTION match_cognitive_memory(
    query_embedding VECTOR(1536),
    match_threshold FLOAT,
    match_count INT,
    p_user_id UUID
)
RETURNS TABLE (
    id UUID,
    content TEXT,
    similarity FLOAT
)
LANGUAGE plpgsql
AS $$
BEGIN
    RETURN QUERY
    SELECT
        cm.id,
        cm.content,
        1 - (cm.embedding <=> query_embedding) AS similarity
    FROM cognitive_memory cm
    WHERE cm.user_id = p_user_id
    AND 1 - (cm.embedding <=> query_embedding) > match_threshold
    ORDER BY cm.embedding <=> query_embedding
    LIMIT match_count;
END;
$$;
