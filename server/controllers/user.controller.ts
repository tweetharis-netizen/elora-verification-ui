import type { Request, Response } from 'express';
import { db } from '../db.js';
import { db as databaseDb } from '../database.js';
import { supabase, isSupabaseConfigured } from '../supabase.js';
import { cacheService } from '../services/cacheService.js';
import { isDemoContext } from '../middleware/context.js';

/**
 * PostgREST / PostgreSQL error codes that indicate the user_insights table
 * is not present in the schema cache or database.
 *
 * PGRST205 — PostgREST: table not found in schema cache
 * PGRST301 — PostgREST: schema permission / visibility issue
 * 42P01    — PostgreSQL: undefined_table
 *
 * user_insights is an OPTIONAL Copilot learning-memory feature. The Supabase
 * table has not been provisioned yet. Until a versioned migration creates it,
 * all requests should degrade gracefully to an empty array. We emit a single
 * warn (not error) so the situation is visible in logs without flooding them.
 */
const SCHEMA_UNAVAILABLE_CODES = new Set(['42P01', 'PGRST205', 'PGRST301']);

/** Flag to log the schema-miss warning at most once per process lifetime. */
let _schemaWarnLogged = false;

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

        // Real data — query Supabase user_insights (optional feature)
        const { data, error } = await supabase
            .from('user_insights')
            .select('*')
            .eq('user_id', user.id);

        if (error) {
            // Graceful degradation: table absent or not in PostgREST schema cache.
            // user_insights is an optional feature (Copilot learning memory).
            // Return an empty array — callers already handle empty lists correctly.
            if (SCHEMA_UNAVAILABLE_CODES.has(error.code ?? '')) {
                if (!_schemaWarnLogged) {
                    console.warn(
                        '[UserInsights] user_insights table is not available in the schema cache ' +
                        `(code: ${error.code}). This is expected until a Supabase migration creates it. ` +
                        'Returning empty array. This warning will not repeat.'
                    );
                    _schemaWarnLogged = true;
                }
                res.status(200).json({ ok: true, data: [] });
                return;
            }

            // Genuine unexpected error — log and surface it.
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

export const getUserProfileHandler = async (req: Request, res: Response): Promise<void> => {
    try {
        const user = (req as any).user;
        if (!user) {
            res.status(401).json({ ok: false, error: 'Unauthorized' });
            return;
        }

        let dbUser: any = null;
        try {
            dbUser = await databaseDb.get(
                'SELECT id, name, email, role, is_verified, created_at FROM users WHERE id = ? OR (email IS NOT NULL AND LOWER(email) = LOWER(?))',
                user.id,
                user.email || user.id
            );
        } catch (err) {
            console.warn('[UserProfile] Database lookup error:', err);
        }

        if (isSupabaseConfigured() && !dbUser) {
            try {
                const { data } = await supabase.from('users').select('id, name, email, role, is_verified, created_at').eq('id', user.id).maybeSingle();
                if (data) dbUser = data;
            } catch (_) {}
        }

        const authoritativeId = dbUser?.id || user.id;
        const authoritativeName = dbUser?.name || user.name || 'User';
        const authoritativeEmail = dbUser?.email || user.email || '';
        const authoritativeRole = dbUser?.role || user.role || 'teacher';

        res.status(200).json({
            ok: true,
            data: {
                id: authoritativeId,
                name: authoritativeName,
                displayName: authoritativeName,
                email: authoritativeEmail,
                role: authoritativeRole,
                is_verified: dbUser?.is_verified ?? user.is_verified ?? false,
                created_at: dbUser?.created_at ?? user.createdAt,
            }
        });
    } catch (error) {
        console.error('[UserProfileError]', error);
        res.status(500).json({ ok: false, error: 'Internal server error' });
    }
};

export const updateUserProfileHandler = async (req: Request, res: Response): Promise<void> => {
    try {
        const user = (req as any).user;
        if (!user) {
            res.status(401).json({ ok: false, error: 'Unauthorized' });
            return;
        }

        const { name, displayName, preferredName } = req.body || {};
        const rawName = displayName ?? name ?? preferredName;
        if (typeof rawName !== 'string' || !rawName.trim()) {
            res.status(400).json({ ok: false, error: 'Display name cannot be empty' });
            return;
        }

        const cleanName = rawName.trim().slice(0, 100);

        // 1. Update in local/Postgres database
        try {
            await databaseDb.run(
                'UPDATE users SET name = ? WHERE id = ? OR (email IS NOT NULL AND LOWER(email) = LOWER(?))',
                cleanName,
                user.id,
                user.email || user.id
            );
        } catch (err) {
            console.warn('[UserProfile] Failed to update user in database:', err);
        }

        // 2. Update in Supabase if configured
        if (isSupabaseConfigured()) {
            try {
                await supabase.from('users').update({ name: cleanName }).eq('id', user.id);
            } catch (_) {}
            try {
                await supabase.from('profiles').update({ full_name: cleanName }).eq('id', user.id);
            } catch (_) {}
        }

        // 3. Invalidate copilot context cache
        cacheService.invalidatePattern(`copilot-context-${user.id}`);

        res.status(200).json({
            ok: true,
            data: {
                id: user.id,
                name: cleanName,
                displayName: cleanName,
            }
        });
    } catch (error) {
        console.error('[UserProfileUpdateError]', error);
        res.status(500).json({ ok: false, error: 'Internal server error' });
    }
};

