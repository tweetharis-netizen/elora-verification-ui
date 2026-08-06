import type { Request, Response } from 'express';
import { db } from '../db.js';
import { supabase } from '../supabase.js';
import { isDemoContext } from '../middleware/context.js';

export const getUserInsightsHandler = async (req: Request, res: Response): Promise<void> => {
    try {
        const user = (req as any).user;
        if (!user) {
            res.status(401).json({ ok: false, error: 'Unauthorized' });
            return;
        }

        // Determine if it's a demo context based on the ID format
        const isDemo = isDemoContext(req);

        if (isDemo) {
            const insights = db.userInsights.filter(i => i.userId === user.id);
            res.status(200).json({ ok: true, data: insights });
            return;
        }

        if (!supabase) {
            res.status(200).json({ ok: true, data: [] });
            return;
        }

        // Real data fallback - query Supabase
        const { data, error } = await supabase
            .from('user_insights')
            .select('*')
            .eq('user_id', user.id);

        if (error) {
            // Check if table doesn't exist, ignore gracefully
            if (error.code === '42P01') {
                res.status(200).json({ ok: true, data: [] });
                return;
            }
            console.error('[UserInsightsError]', error);
            res.status(500).json({ ok: false, error: 'Unable to load user insights' });
            return;
        }

        res.status(200).json({ ok: true, data: data || [] });
    } catch (error) {
        console.error('[UserInsightsError]', error);
        res.status(500).json({ ok: false, error: 'Internal server error' });
    }
};
