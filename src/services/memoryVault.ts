import { supabase } from '../lib/supabase';
import { getAuthHeaders, API_BASE } from './dataService';


export async function storeInteraction(userId: string, role: string, text: string, metadata: Record<string, any> = {}): Promise<void> {
    try {
        let authHeaders: Record<string, string> = {};
        try { authHeaders = getAuthHeaders(); } catch (e) {}

        const response = await fetch(`${API_BASE}/copilot/message`, {
            method: 'POST',
            headers: {
                ...authHeaders,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ input: text, role, metadata }),
        });

        if (!response.ok) {
            console.warn(`[MemoryVault] /copilot/message endpoint returned ${response.status}`);
        }
    } catch (error: any) {
        console.warn('[MemoryVault] Backend memory unavailable. Falling back to standard chat.', error?.message || error);
    }
}

export async function retrieveRelevantMemory(userId: string, currentInputText: string): Promise<{ content: string; metadata: any }[]> {
    try {
        let authHeaders: Record<string, string> = {};
        try { authHeaders = getAuthHeaders(); } catch (e) {}

        const response = await fetch(`${API_BASE}/copilot/retrieve`, {
            method: 'POST',
            headers: {
                ...authHeaders,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ input: currentInputText, userId }),
        });
        
        if (!response.ok) return [];
        const data = await response.json();
        return data.memories || [];
    } catch (error) {
        console.warn('[MemoryVault] Backend memory unavailable. Falling back to standard chat.', error);
        return [];
    }
}

