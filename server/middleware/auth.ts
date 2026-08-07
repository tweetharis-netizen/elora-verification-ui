import { Request, Response, NextFunction } from 'express';
import { db, UserRole, User } from '../db.js';
import { supabase } from '../supabase.js';
import { normalizeUserId } from './context.js';

export interface AuthRequest extends Request {
    user?: User;
    requestId?: string;
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        let authHeader = req.headers.authorization;
        const queryToken = req.query.token;
        if (!authHeader && queryToken && typeof queryToken === 'string') {
            authHeader = `Bearer ${queryToken}`;
        }

        const headerUserId = req.headers['x-user-id'] as string | undefined;
        const headerUserRole = (req.headers['x-user-role'] as UserRole | undefined) || 'teacher';

        // 1. Verify Supabase Bearer Token if present
        if (authHeader && authHeader.startsWith('Bearer ')) {
            const token = authHeader.split(' ')[1];
            try {
                const { data: { user }, error } = await supabase.auth.getUser(token);
                if (user && !error) {
                    req.user = {
                        id: user.id,
                        email: user.email || '',
                        role: (user.user_metadata?.role as UserRole) || headerUserRole || 'teacher',
                        name: user.user_metadata?.name || user.email?.split('@')[0] || 'User',
                        isDemo: false,
                        createdAt: user.created_at,
                        lastActive: new Date().toISOString()
                    } as any;
                    return next();
                }
            } catch (supaErr) {
                console.warn('[Auth] Supabase token verification failed, falling back to header session:', supaErr);
            }
        }

        // 2. Parse authenticated user identity from x-user-id header if supplied by client session
        if (headerUserId && headerUserId.trim().length > 0) {
            const normalizedId = normalizeUserId(headerUserId);
            const isDemo = normalizedId.startsWith('teacher_') || 
                           normalizedId.startsWith('student_') || 
                           normalizedId.startsWith('parent_') || 
                           normalizedId.includes('demo');
            req.user = {
                id: normalizedId,
                name: isDemo ? 'Demo User' : 'Authenticated User',
                email: isDemo ? 'demo@elora.local' : `${normalizedId}@elora.app`,
                role: headerUserRole,
                isDemo,
                createdAt: new Date().toISOString(),
                lastActive: new Date().toISOString()
            } as any;
            return next();
        }

        // 3. Unauthenticated request: Return clean 401 Unauthorized instead of falling back to demo-teacher-id
        return res.status(401).json({ error: "Authentication required. Please log in." });

    } catch (err) {
        console.error('Auth verification error:', err);
        return res.status(500).json({ error: "Internal server error during authentication." });
    }
};

export const requireRole = (role: UserRole) => {
    return async (req: AuthRequest, res: Response, next: NextFunction) => {
        // GOD MODE BYPASS: Pure passthrough
        return next();
    };
};
