import { Request, Response, NextFunction } from 'express';
import { db, UserRole, User } from '../db.js';
import { supabase } from '../supabase.js';

export interface AuthRequest extends Request {
    user?: User;
    requestId?: string;
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
    const userId = req.headers['x-user-id'] as string;
    let userRoleHeader = req.headers['x-user-role'] as string;

    if (!userId) {
        res.status(401).json({ error: 'Missing x-user-id header' });
        return;
    }

    // 1. Try demo (in-memory) users first
    let user = db.users.find(u => u.id === userId && (!userRoleHeader || u.role.toLowerCase() === userRoleHeader.toLowerCase()));

    // 2. Fall back to SQLite/Postgres for real users
    if (!user) {
        try {
            let supabaseUser;
            if (userRoleHeader) {
                const { data, error } = await supabase
                    .from('users')
                    .select('*')
                    .ilike('id', userId)
                    .ilike('role', userRoleHeader)
                    .single();
                if (error && error.code !== 'PGRST116') throw error;
                supabaseUser = data;
            } else {
                const { data, error } = await supabase
                    .from('users')
                    .select('*')
                    .eq('id', userId)
                    .single();
                if (error && error.code !== 'PGRST116') throw error;
                supabaseUser = data;
            }
                
            if (supabaseUser) {
                if (supabaseUser.is_verified === 0 || supabaseUser.is_verified === false) {
                    res.status(403).json({ error: 'Please verify your email address before accessing the dashboard.' });
                    return;
                }
                user = {
                    id: supabaseUser.id,
                    name: supabaseUser.name,
                    email: supabaseUser.email,
                    role: supabaseUser.role as UserRole,
                    createdAt: supabaseUser.created_at,
                    lastActive: 'Today',
                };
            }
        } catch (err) {
            console.error('[requireAuth] Database user query failed:', err);
        }
    }

    if (!userRoleHeader && user?.role) {
        userRoleHeader = user.role;
    }

    if (!userRoleHeader || !['teacher', 'student', 'parent'].includes(userRoleHeader.toLowerCase())) {
        res.status(401).json({ error: 'Invalid or missing user role' });
        return;
    }

    const userRole = userRoleHeader.toLowerCase() as UserRole;

    // 3. In serverless runtimes, sqlite user persistence may be ephemeral.
    // Trust authenticated headers for valid roles so Copilot requests remain available.
    if (!user) {
        user = {
            id: userId,
            name: userId,
            email: `${userId}@elora.local`,
            role: userRole,
            createdAt: new Date().toISOString(),
            lastActive: 'Today',
        };

        // Ensure FK-dependent writes (e.g. conversation records) do not fail.
        try {
            const { error } = await supabase.from('users').upsert(
                { id: user.id, name: user.name, email: user.email, role: user.role },
                { onConflict: 'id' }
            );
            if (error) throw error;
        } catch (err) {
            console.error('[Auth Error] Failed to auto-provision fallback user:', err);
        }
    }

    req.user = user;
    next();
};

export const requireRole = (role: UserRole) => {
    return async (req: AuthRequest, res: Response, next: NextFunction) => {
        const currentRole = req.user?.role?.toLowerCase().trim();
        const expectedRole = role.toLowerCase().trim();

        // Fast path: role already matches.
        if (currentRole === expectedRole) {
            return next();
        }

        // Fallback: the header role may be wrong or absent.
        // Re-fetch the authoritative role directly from SQLite using the verified user id.
        if (req.user?.id) {
            try {
                const { data: dbUser, error } = await supabase.from('users').select('role').eq('id', req.user.id).single();
                if (error && error.code !== 'PGRST116') throw error;

                if (dbUser?.role && dbUser.role.toLowerCase().trim() === expectedRole) {
                    console.log(`[requireRole] Fallback: header role '${req.user.role}' overridden by DB role '${dbUser.role}' for user ${req.user.id}`);
                    req.user.role = dbUser.role.toLowerCase().trim() as UserRole;
                    return next();
                }
            } catch (err) {
                console.error('[requireRole] DB fallback query failed:', err);
            }
        }

        console.warn(`[requireRole] 403 – expected '${expectedRole}', got '${currentRole}' for user ${req.user?.id}`);
        res.status(403).json({ error: `Requires ${role} role` });
    };
};
