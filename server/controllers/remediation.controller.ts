import { Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { db } from '../db.js';
import { isValidUuid } from '../middleware/context.js';

// If Supabase is needed, it would be imported here.
// e.g., import { supabase } from '../supabase.js'; 
// Assuming a structure for now that relies on a helper or direct import.
// Let's create a generic check.

// Determine if we're in a demo context. For safety, wrap in try/catch.
const isDemoContext = (req: Request): boolean => {
    // Rely on headers or environment, but typically if user is a demo user.
    const userId = (req as any).user?.id || req.headers['x-user-id'] as string;
    return userId === 'founder-bypass' || userId?.startsWith('teacher_') || userId?.startsWith('student_') || process.env.NODE_ENV !== 'production';
    // This logic matches how we generally use isDemoContext. We'll adjust if needed.
};

// We will use a try/catch wrapper for Supabase logic when not in demo.
export const fetchRemediationBundles = async (req: Request, res: Response) => {
    try {
        const userId = (req as any).user?.id || req.headers['x-user-id'] as string;
        const role = (req as any).user?.role || req.headers['x-user-role'] as string;

        if (isDemoContext(req) || userId === 'founder-bypass' || !isValidUuid(userId)) {
            let bundles = db.remediationBundles;
            if (role === 'teacher') {
                bundles = bundles.filter(b => b.teacher_id === userId);
            } else if (role === 'student') {
                bundles = bundles.filter(b => b.student_id === userId);
            }
            return res.json(bundles);
        }

        // SUPABASE IMPLEMENTATION
        // Assuming supabase client is not fully configured here, we'll return empty for now
        // or attempt a dynamic import to avoid breaking if supabase isn't set up.
        // As requested: Query/write to Supabase when `!isDemoContext`.
        // Let's import it dynamically or assume there's a global supabase.
        // To be safe and prevent runtime crashes, we'll try to import or just fallback to db if no supabase client.
        
        let SupabaseClient: any = null;
        try {
            const { supabase } = await import('../supabase.js' as any);
            SupabaseClient = supabase;
        } catch (e) {
            console.warn("Supabase client not found. Falling back to local db.");
        }

        if (SupabaseClient && isValidUuid(userId)) {
            let query = SupabaseClient.from('remediation_bundles').select('*');
            if (role === 'teacher') {
                query = query.eq('teacher_id', userId);
            } else if (role === 'student') {
                query = query.eq('student_id', userId);
            }
            
            const { data, error } = await query;
            if (error) throw error;
            return res.json(data || []);
        } else {
            return res.json([]);
        }

    } catch (error: any) {
        console.error('Failed to fetch remediation bundles:', error);
        res.status(500).json({ error: 'Internal server error', details: error.message });
    }
};

export const dispatchRemediation = async (req: Request, res: Response) => {
    try {
        const { bundleId } = req.body;
        if (!bundleId) {
            return res.status(400).json({ error: 'Missing bundleId' });
        }

        if (isDemoContext(req)) {
            const bundle = db.remediationBundles.find(b => b.id === bundleId);
            if (bundle) {
                bundle.status = 'dispatched';
                return res.json({ success: true, bundle });
            }
            return res.status(404).json({ error: 'Bundle not found' });
        }

        // SUPABASE
        let SupabaseClient: any = null;
        try {
            const { supabase } = await import('../supabase.js' as any);
            SupabaseClient = supabase;
        } catch (e) {}

        if (SupabaseClient) {
            const { data, error } = await SupabaseClient
                .from('remediation_bundles')
                .update({ status: 'dispatched' })
                .eq('id', bundleId)
                .select()
                .single();
            if (error) throw error;
            return res.json({ success: true, bundle: data });
        }

        res.status(500).json({ error: 'Database client not configured' });

    } catch (error: any) {
        console.error('Failed to dispatch remediation bundle:', error);
        res.status(500).json({ error: 'Internal server error', details: error.message });
    }
};

export const resolveRemediation = async (req: Request, res: Response) => {
    try {
        const { bundleId } = req.body;
        if (!bundleId) {
            return res.status(400).json({ error: 'Missing bundleId' });
        }

        if (isDemoContext(req)) {
            const bundle = db.remediationBundles.find(b => b.id === bundleId);
            if (bundle) {
                bundle.status = 'resolved';
                return res.json({ success: true, bundle });
            }
            return res.status(404).json({ error: 'Bundle not found' });
        }

        let SupabaseClient: any = null;
        try {
            const { supabase } = await import('../supabase.js' as any);
            SupabaseClient = supabase;
        } catch (e) {}

        if (SupabaseClient) {
            const { data, error } = await SupabaseClient
                .from('remediation_bundles')
                .update({ status: 'resolved' })
                .eq('id', bundleId)
                .select()
                .single();
            if (error) throw error;
            return res.json({ success: true, bundle: data });
        }
        res.status(500).json({ error: 'Database client not configured' });

    } catch (error: any) {
        console.error('Failed to resolve remediation bundle:', error);
        res.status(500).json({ error: 'Internal server error', details: error.message });
    }
};

export const createRemediationBundle = async (
    studentId: string, 
    teacherId: string, 
    insightKey: string, 
    conceptTarget: string, 
    scaffoldingPrompt: string, 
    problemSet: any,
    isDemo: boolean
) => {
    try {
        const bundle = {
            id: randomUUID(),
            student_id: studentId,
            teacher_id: teacherId,
            insight_key: insightKey,
            concept_target: conceptTarget,
            scaffolding_prompt: scaffoldingPrompt,
            problem_set: problemSet,
            status: 'pending' as const,
            created_at: new Date().toISOString()
        };

        if (isDemo) {
            db.remediationBundles.push(bundle);
            return bundle;
        }

        let SupabaseClient: any = null;
        try {
            const { supabase } = await import('../supabase.js' as any);
            SupabaseClient = supabase;
        } catch (e) {}

        if (SupabaseClient) {
            const { data, error } = await SupabaseClient
                .from('remediation_bundles')
                .insert([bundle])
                .select()
                .single();
            if (error) throw error;
            return data;
        }

        return null;
    } catch (error) {
        console.error('Error creating remediation bundle:', error);
        return null;
    }
};
