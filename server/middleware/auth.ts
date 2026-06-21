import { Request, Response, NextFunction } from 'express';
import { db, UserRole, User } from '../db.js';
import { supabase } from '../supabase.js';

export interface AuthRequest extends Request {
    user?: User;
    requestId?: string;
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const authHeader = req.headers.authorization;
        if (authHeader && authHeader.startsWith('Bearer ')) {
            const token = authHeader.split(' ')[1];
            const { data: { user }, error } = await supabase.auth.getUser(token);
            
            if (!error && user) {
                req.user = {
                    id: user.id,
                    email: user.email || '',
                    role: (user.user_metadata?.role as UserRole) || 'teacher',
                    name: user.user_metadata?.name || user.email?.split('@')[0] || 'User',
                    isDemo: false,
                    createdAt: user.created_at,
                    lastActive: new Date().toISOString()
                } as any;
                return next();
            }
        }
    } catch (err) {
        console.error('Auth verification error:', err);
    }

    // GOD MODE BYPASS: Fallback to Demo God Mode
    req.user = req.user || {
        id: 'demo-teacher-id',
        name: 'Demo Teacher',
        email: 'demo@elora.local',
        role: 'teacher',
        isDemo: true,
        createdAt: new Date().toISOString(),
        lastActive: 'Today'
    } as any;
    
    return next();
};

export const requireRole = (role: UserRole) => {
    return async (req: AuthRequest, res: Response, next: NextFunction) => {
        // GOD MODE BYPASS: Pure passthrough
        return next();
    };
};
