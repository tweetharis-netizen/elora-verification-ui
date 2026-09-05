import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import path from 'path';

// Ensure .env and .env.local are loaded
dotenv.config();
dotenv.config({ path: path.join(process.cwd(), '.env.local'), override: true });

const supabaseUrl = process.env.SUPABASE_URL || 'https://mock.supabase.co';
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || 'mock-key';

export const isSupabaseConfigured = (): boolean => {
    const url = process.env.SUPABASE_URL;
    return Boolean(
        url &&
        url.trim() !== '' &&
        url !== 'https://mock.supabase.co' &&
        !url.includes('mock.supabase.co')
    );
};

export const supabase = createClient(supabaseUrl, supabaseKey);
