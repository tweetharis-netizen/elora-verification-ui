import { Request, Response, NextFunction } from 'express';

export const FOUNDER_BYPASS_UUID = '00000000-0000-0000-0000-000000000000';

const DEMO_USER_IDS = new Set(['teacher_1', 'student_1', 'parent_1']);

/**
 * Normalizes user IDs and rejects empty/sentinel bypasses.
 */
export const normalizeUserId = (id?: string | null): string => {
    if (!id || typeof id !== 'string') return '';
    const trimmed = id.trim();
    if (trimmed === 'founder-bypass' || trimmed === FOUNDER_BYPASS_UUID) return '';
    return trimmed;
};

/**
 * Demo behavior is permitted only for the exact seeded demo identities in
 * non-production, and request objects must already have passed requireAuth.
 * Unsigned identity headers and ID prefixes are never sufficient to establish
 * a demo context.
 */
export const isDemoContext = (req: Request | string): boolean => {
    if (process.env.NODE_ENV === 'production') return false;

    if (typeof req === 'string') {
        return DEMO_USER_IDS.has(normalizeUserId(req));
    }

    const authUser = (req as any).user;
    return authUser?.isDemo === true &&
        DEMO_USER_IDS.has(normalizeUserId(authUser.id));
};

/**
 * Validates whether a string is a standard UUID format.
 */
export const isValidUuid = (id?: string | null): boolean => {
    if (!id || typeof id !== 'string') return false;
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
};

/**
 * Middleware to mark an already-authenticated request as demo context.
 */
export const enforceDemoBoundary = (req: Request, _res: Response, next: NextFunction) => {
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
