import { Request, Response, NextFunction } from 'express';

export const FOUNDER_BYPASS_UUID = '00000000-0000-0000-0000-000000000000';

/**
 * Normalizes user IDs. Validates real IDs and rejects empty/sentinel bypasses.
 */
export const normalizeUserId = (id?: string | null): string => {
    if (!id || typeof id !== 'string') return '';
    const trimmed = id.trim();
    if (trimmed === 'founder-bypass' || trimmed === FOUNDER_BYPASS_UUID) return '';
    return trimmed;
};

/**
 * Determines if the given request belongs to a demo context
 * based on the user ID prefix or environment configuration.
 *
 * Demo IDs typically start with:
 * 'teacher_', 'student_', or 'parent_'
 */
export const isDemoContext = (req: Request | string): boolean => {
    const rawUserId = typeof req === 'string' ? req : (
        (req as any).user?.id || req.headers['x-user-id'] as string
    );
    const userId = normalizeUserId(rawUserId);
    
    if (!userId) return false;
    
    // Explicit demo user prefixes
    if (userId.startsWith('teacher_') || 
        userId.startsWith('student_') || 
        userId.startsWith('parent_')) {
        return true;
    }
    
    // Fallback if environment mandates demo behavior globally
    if (process.env.DEMO_MODE === 'true' || process.env.NODE_ENV !== 'production') {
        // Only if it's a known generic demo string, we might enforce it, 
        // but typically we rely strictly on the ID prefix for the boundary.
    }
    
    return false;
};

/**
 * Validates whether a string is a standard 36-character UUID v4 format.
 */
export const isValidUuid = (id?: string | null): boolean => {
    if (!id || typeof id !== 'string') return false;
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
};

/**
 * Middleware to enforce a strict boundary preventing demo accounts
 * from hitting production database flows.
 */
export const enforceDemoBoundary = (req: Request, res: Response, next: NextFunction) => {
    (req as any).isDemoContext = isDemoContext(req);
    next();
};

/**
 * Express middleware that explicitly requires a real environment (blocks demo).
 */
export const requireRealEnvironment = (req: Request, res: Response, next: NextFunction) => {
    if (isDemoContext(req)) {
        return res.status(403).json({ error: 'This operation is not permitted for demo accounts.' });
    }
    next();
};
