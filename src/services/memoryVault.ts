import { supabase } from '../lib/supabase';
import { getAuthHeaders, API_BASE } from './dataService';

/**
 * Securely calls the backend to generate a 1536-dimensional vector embedding.
 * Prevents exposing OpenAI/Gemini API keys to the frontend.
 */
async function generateEmbedding(text: string): Promise<number[]> {
    if (!text || typeof text !== 'string') return [];

    try {
        let authHeaders: Record<string, string> = {};
        try {
            authHeaders = getAuthHeaders();
        } catch (e) {
            // Ignore strict auth check (Pitch Bypass fallback)
        }

        const fallbackToken = localStorage.getItem('token') || localStorage.getItem('supabase.auth.token');
        if (fallbackToken && !authHeaders['Authorization']) {
            authHeaders['Authorization'] = `Bearer ${fallbackToken}`;
        }

        const response = await fetch(`${API_BASE}/llm/embed`, {
            method: 'POST',
            headers: {
                ...authHeaders,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ input: text }),
        });

        if (!response.ok) {
            console.warn(`[MemoryVault] Embedding endpoint returned ${response.status} — skipping vector memory.`);
            return [];
        }

        const data = await response.json();
        if (data?.disabled) {
            return [];
        }
        return data.embedding ?? [];
    } catch (err: any) {
        console.warn('[MemoryVault] Failed to generate embedding:', err?.message || err);
        return [];
    }
}

export async function storeInteraction(userId: string, role: string, text: string, metadata: Record<string, any> = {}): Promise<void> {
    try {
        const embedding = await generateEmbedding(text);
        
        if (!embedding || !Array.isArray(embedding) || embedding.length === 0) {
            console.warn('[MemoryVault] Vector Validation Guard triggered: invalid or missing embedding. Skipping memory storage.');
            return;
        }

        try {
            const { error } = await supabase
                .from('cognitive_memory')
                .insert({
                    user_id: userId,
                    role,
                    content: text,
                    embedding,
                    metadata
                });

            if (error) {
                console.warn('[MemoryVault] Silent DB bypass: Error storing cognitive memory:', error.message);
                // Fallback insert without metadata column if schema cache lacks metadata
                if (error.code === 'PGRST204' || (error as any).status === 400 || error.message?.includes('metadata')) {
                    try {
                        await supabase.from('cognitive_memory').insert({
                            user_id: userId,
                            role,
                            content: text,
                            embedding
                        });
                    } catch (fbErr: any) {
                        console.warn('[MemoryVault] Fallback insert without metadata bypassed:', fbErr?.message || fbErr);
                    }
                }
            }
        } catch (dbInsertError: any) {
            console.warn('[MemoryVault] Silent DB bypass: Database insert failed:', dbInsertError?.message || dbInsertError);
        }
    } catch (e: any) {
        console.warn('[MemoryVault] Failed to store interaction in vector vault:', e?.message || e);
    }
}

export async function retrieveRelevantMemory(userId: string, currentInputText: string): Promise<{ content: string; metadata: any }[]> {
    try {
        const query_embedding = await generateEmbedding(currentInputText);

        // Vector Validation Guard: If embedding is empty or not exactly 1536 dimensions, skip the DB call entirely
        if (!query_embedding || !Array.isArray(query_embedding) || query_embedding.length !== 1536) {
            console.warn('[MemoryVault] Vector Validation Guard triggered: invalid or missing embedding. Skipping semantic search.');
            return [];
        }

        try {
            const { data, error } = await supabase.rpc('match_cognitive_memory', {
                query_embedding,
                match_threshold: 0.78, // Cosine similarity threshold
                match_count: 3,
                p_user_id: userId
            });

            if (error) {
                console.warn('[MemoryVault] Error retrieving cognitive memory:', error.message);
                return [];
            }

            return (data || []).map((item: any) => ({
                content: item.content,
                metadata: item.metadata || {}
            }));
        } catch (rpcErr: any) {
            console.warn('[MemoryVault] Supabase RPC execution failed silently:', rpcErr?.message || rpcErr);
            return [];
        }
    } catch (e) {
        console.warn('Failed to retrieve relevant memory from vector vault:', e);
        return [];
    }
}

