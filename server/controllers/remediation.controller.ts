import { Response } from 'express';
import { randomUUID } from 'crypto';
import { db } from '../db.js';
import { isValidUuid, isDemoContext } from '../middleware/context.js';
import type { AuthRequest } from '../middleware/auth.js';

export const fetchRemediationBundles = async (req: AuthRequest, res: Response) => {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Authentication required.' });
    if (user.role !== 'teacher' && user.role !== 'student') {
        return res.status(403).json({ error: 'Forbidden: remediation bundles are limited to teachers and students.' });
    }

    try {
        if (isDemoContext(req)) {
            const bundles = db.remediationBundles.filter(bundle =>
                user.role === 'teacher' ? bundle.teacher_id === user.id : bundle.student_id === user.id
            );
            return res.json(bundles);
        }

        if (!isValidUuid(user.id)) return res.json([]);

        const { supabase: SupabaseClient } = await import('../supabase.js');
        let query = SupabaseClient.from('remediation_bundles').select('*');
        query = user.role === 'teacher'
            ? query.eq('teacher_id', user.id)
            : query.eq('student_id', user.id);

        const { data, error } = await query;
        if (error) throw error;
        return res.json(data || []);
    } catch (error: any) {
        console.error('Failed to fetch remediation bundles:', error);
        return res.status(500).json({ error: 'Unable to fetch remediation bundles.' });
    }
};

export const dispatchRemediation = async (req: AuthRequest, res: Response) => {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Authentication required.' });
    if (user.role !== 'teacher') return res.status(403).json({ error: 'Teacher role required.' });

    try {
        const { bundleId } = req.body;
        if (typeof bundleId !== 'string' || !bundleId.trim()) {
            return res.status(400).json({ error: 'Missing bundleId' });
        }

        if (isDemoContext(req)) {
            const bundle = db.remediationBundles.find(
                item => item.id === bundleId && item.teacher_id === user.id
            );
            if (!bundle) return res.status(404).json({ error: 'Bundle not found.' });
            bundle.status = 'dispatched';
            return res.json({ success: true, bundle });
        }

        if (!isValidUuid(user.id)) return res.status(404).json({ error: 'Bundle not found.' });

        const { supabase: SupabaseClient } = await import('../supabase.js');
        const { data, error } = await SupabaseClient
            .from('remediation_bundles')
            .update({ status: 'dispatched' })
            .eq('id', bundleId)
            .eq('teacher_id', user.id)
            .select()
            .maybeSingle();
        if (error) throw error;
        if (!data) return res.status(404).json({ error: 'Bundle not found.' });
        return res.json({ success: true, bundle: data });
    } catch (error: any) {
        console.error('Failed to dispatch remediation bundle:', error);
        return res.status(500).json({ error: 'Unable to dispatch remediation bundle.' });
    }
};

export const resolveRemediation = async (req: AuthRequest, res: Response) => {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Authentication required.' });
    if (user.role !== 'teacher' && user.role !== 'student') {
        return res.status(403).json({ error: 'Teacher or student role required.' });
    }

    try {
        const { bundleId } = req.body;
        if (typeof bundleId !== 'string' || !bundleId.trim()) {
            return res.status(400).json({ error: 'Missing bundleId' });
        }

        if (isDemoContext(req)) {
            const bundle = db.remediationBundles.find(item =>
                item.id === bundleId &&
                (user.role === 'teacher' ? item.teacher_id === user.id : item.student_id === user.id)
            );
            if (!bundle) return res.status(404).json({ error: 'Bundle not found.' });
            bundle.status = 'resolved';
            return res.json({ success: true, bundle });
        }

        if (!isValidUuid(user.id)) return res.status(404).json({ error: 'Bundle not found.' });

        const { supabase: SupabaseClient } = await import('../supabase.js');
        let query = SupabaseClient
            .from('remediation_bundles')
            .update({ status: 'resolved' })
            .eq('id', bundleId);
        query = user.role === 'teacher'
            ? query.eq('teacher_id', user.id)
            : query.eq('student_id', user.id);

        const { data, error } = await query.select().maybeSingle();
        if (error) throw error;
        if (!data) return res.status(404).json({ error: 'Bundle not found.' });
        return res.json({ success: true, bundle: data });
    } catch (error: any) {
        console.error('Failed to resolve remediation bundle:', error);
        return res.status(500).json({ error: 'Unable to resolve remediation bundle.' });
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
