import { Request, Response, NextFunction } from 'express';
import { db, UserRole, User } from '../db.js';
import { supabase } from '../supabase.js';

export interface AuthRequest extends Request {
    user?: User;
    requestId?: string;
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
    // GOD MODE BYPASS: Pure passthrough
    req.user = req.user || {
        id: 'demo-teacher-id',
        name: 'Demo Teacher',
        email: 'demo@elora.local',
        role: 'teacher',
        createdAt: new Date().toISOString(),
        lastActive: 'Today'
    };
    return next();
};

export const requireRole = (role: UserRole) => {
    return async (req: AuthRequest, res: Response, next: NextFunction) => {
        // GOD MODE BYPASS: Pure passthrough
        return next();
    };
};
