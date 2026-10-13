import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { db, UserRole, User } from '../db.js';
import { getWithTimeout } from '../database.js';
import { supabase, isSupabaseConfigured } from '../supabase.js';
import { normalizeUserId } from './context.js';
import type { DeviceContext } from './deviceContext.js';
import { updateDeviceContext } from '../services/deviceContext.js';

const DB_AUTH_TIMEOUT_MS = 5000;

const requiresTeacherAccessCode = (dbUser: any): boolean => {
    const value = dbUser?.teacher_access_code_required;
    return value === true || value === 1 || value === '1' || value === 'true';
};
const DEMO_USERS: Record<string, { role: UserRole; email: string; name: string }> = {
    teacher_1: { role: 'teacher', email: 'teacher@elora.com', name: 'Ms. Sarah Jenkins' },
    student_1: { role: 'student', email: 'student@elora.com', name: 'Leo Jenkins' },
    parent_1: { role: 'parent', email: 'parent@elora.com', name: 'David Jenkins' },
};

const isDevelopmentDemoRequest = (userId: string): boolean => (
    process.env.NODE_ENV !== 'production' && Object.prototype.hasOwnProperty.call(DEMO_USERS, userId)
);

export interface AuthRequest extends Request {
    user?: User;
    requestId?: string;
    deviceContext?: DeviceContext;
}

/**
 * Resolves a canonical User from a DB row.
 * The DB role is authoritative. Supabase metadata is never an authorization source.
 */
function buildUserFromDb(
    dbUser: any,
    overrideId?: string,
    deviceCtx?: DeviceContext,
    extraMeta?: Record<string, any>
): User {
    const canonicalId = dbUser?.id || overrideId || '';
    const canonicalRole: UserRole = (dbUser?.role as UserRole) || 'student';
    const userRoles: UserRole[] = [canonicalRole];
    return {
        id: canonicalId,
        email: dbUser?.email || extraMeta?.email || '',
        role: canonicalRole,
        roles: userRoles,
        name: dbUser?.name || extraMeta?.name || 'User',
        isDemo: false,
        createdAt: dbUser?.created_at || new Date().toISOString(),
        lastActive: new Date().toISOString(),
        timezone: extraMeta?.timezone || deviceCtx?.timezone || 'UTC',
        deviceType: extraMeta?.deviceType || deviceCtx?.deviceType,
        locale: extraMeta?.locale || deviceCtx?.locale || 'en-US',
    } as any;
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        let authHeader = req.headers.authorization;
        const queryToken = req.query.token;
        if (!authHeader && queryToken && typeof queryToken === 'string') {
            authHeader = `Bearer ${queryToken}`;
        }

        const headerUserId = req.headers['x-user-id'] as string | undefined;

        // ── Path 1: Verify Bearer Token ───────────────────────────────────────
        if (authHeader && authHeader.startsWith('Bearer ')) {
            const token = authHeader.split(' ')[1];

            // 1a. Try Supabase token verification first (OAuth / Supabase auth users)
            if (isSupabaseConfigured()) {
                try {
                    const { data: { user }, error } = await supabase.auth.getUser(token);
                    if (user && !error) {
                        let dbUser: any = null;
                        try {
                            dbUser = await getWithTimeout(
                                'SELECT * FROM users WHERE id = ?',
                                DB_AUTH_TIMEOUT_MS,
                                user.id
                            );
                            if (!dbUser && user.email) {
                                dbUser = await getWithTimeout(
                                    'SELECT * FROM users WHERE LOWER(email) = LOWER(?)',
                                    DB_AUTH_TIMEOUT_MS,
                                    user.email
                                );
                            }
                        } catch (err: any) {
                            if (err.message === 'DB timeout' || err.code === '57014' || err.message?.includes('timeout')) {
                                console.warn('[Auth] Database timeout during Supabase JWT user lookup. Proceeding with cryptographically verified identity only.');
                            }
                        }

                        if (!dbUser) {
                            return res.status(503).json({ error: 'Service unavailable: unable to verify account authorization.' });
                        }
                        req.user = buildUserFromDb(
                            dbUser,
                            user.id,
                            req.deviceContext,
                            {
                                email: user.email,
                                name: user.user_metadata?.full_name || user.user_metadata?.name || user.user_metadata?.preferred_name,
                                timezone: user.user_metadata?.timezone,
                                deviceType: user.user_metadata?.deviceType,
                                locale: user.user_metadata?.locale,
                            }
                        );

                        if (req.user.role === 'teacher' && requiresTeacherAccessCode(dbUser)) {
                            try {
                                const onboarding = await getWithTimeout(
                                    'SELECT status FROM teacher_onboardings WHERE user_id = ?',
                                    DB_AUTH_TIMEOUT_MS,
                                    req.user.id
                                );
                                if (!onboarding || onboarding.status !== 'activated') {
                                    return res.status(403).json({
                                        error: 'TEACHER_ACTIVATION_REQUIRED',
                                        message: 'Teacher access code verification required before accessing protected resources.'
                                    });
                                }
                            } catch (e: any) {
                                console.error('[Auth] Cannot verify teacher activation state:', e?.message);
                                return res.status(503).json({
                                    error: 'TEACHER_ACTIVATION_STATUS_UNAVAILABLE',
                                    message: 'Unable to verify teacher activation. Please try again shortly.'
                                });
                            }
                        }

                        console.info('[Auth] Supabase JWT verified', {
                            requestId: req.requestId,
                            endpoint: `${req.method} ${req.path}`,
                            userId: req.user.id,
                            role: req.user.role,
                            roles: (req.user as any).roles,
                            source: 'supabase-jwt',
                        });

                        if (req.deviceContext) {
                            updateDeviceContext(req.user.id, {
                                timezone: req.deviceContext.timezone,
                                userAgent: req.deviceContext.userAgent,
                                ipAddress: req.deviceContext.ipAddress,
                            }).catch(err =>
                                console.warn('[Auth] Failed to update device context:', err)
                            );
                        }

                        return next();
                    }
                } catch (supaErr) {
                    // Supabase rejected it — try as a backend-issued JWT below
                    console.warn('[Auth] Supabase token verification failed, trying backend JWT:', (supaErr as any)?.message);
                }
            }

            // 1b. Try verifying as a backend-issued JWT (email/password login users)
            // These tokens are signed with JWT_SECRET by /api/auth/login.
            try {
                const jwtSecret = process.env.JWT_SECRET;
                if (!jwtSecret) {
                    return res.status(503).json({ error: 'Authentication service is not configured.' });
                }
                const decoded = jwt.verify(token, jwtSecret) as any;
                if (decoded?.id) {
                    let dbUser: any = null;
                    try {
                        dbUser = await getWithTimeout(
                            'SELECT * FROM users WHERE id = ?',
                            DB_AUTH_TIMEOUT_MS,
                            decoded.id
                        );
                        if (!dbUser && decoded.email) {
                            dbUser = await getWithTimeout(
                                'SELECT * FROM users WHERE LOWER(email) = LOWER(?)',
                                DB_AUTH_TIMEOUT_MS,
                                decoded.email
                            );
                        }
                    } catch (err: any) {
                        if (err.message === 'DB timeout' || err.code === '57014' || err.message?.includes('timeout')) {
                            console.warn('[Auth] Database timeout during backend JWT user lookup.');
                        }
                    }

                    if (!dbUser) {
                        // Token is valid but user deleted from DB — reject cleanly
                        return res.status(401).json({ error: 'Authentication required. User not found.' });
                    }

                    req.user = buildUserFromDb(dbUser, decoded.id, req.deviceContext, {
                        email: dbUser.email,
                    });

                    if (req.user.role === 'teacher' && requiresTeacherAccessCode(dbUser)) {
                        try {
                            const onboarding = await getWithTimeout(
                                'SELECT status FROM teacher_onboardings WHERE user_id = ?',
                                DB_AUTH_TIMEOUT_MS,
                                req.user.id
                            );
                            if (!onboarding || onboarding.status !== 'activated') {
                                return res.status(403).json({
                                    error: 'TEACHER_ACTIVATION_REQUIRED',
                                    message: 'Teacher access code verification required before accessing protected resources.'
                                });
                            }
                        } catch (e: any) {
                            console.error('[Auth] Cannot verify teacher activation state:', e?.message);
                            return res.status(503).json({
                                error: 'TEACHER_ACTIVATION_STATUS_UNAVAILABLE',
                                message: 'Unable to verify teacher activation. Please try again shortly.'
                            });
                        }
                    }

                    console.info('[Auth] Backend JWT verified', {
                        requestId: req.requestId,
                        endpoint: `${req.method} ${req.path}`,
                        userId: req.user.id,
                        role: req.user.role,
                        roles: (req.user as any).roles,
                        source: 'backend-jwt',
                    });

                    if (req.deviceContext) {
                        updateDeviceContext(req.user.id, {
                            timezone: req.deviceContext.timezone,
                            userAgent: req.deviceContext.userAgent,
                            ipAddress: req.deviceContext.ipAddress,
                        }).catch(err =>
                            console.warn('[Auth] Failed to update device context:', err)
                        );
                    }

                    return next();
                }
            } catch (jwtErr) {
                // Not a valid backend JWT either — fall through to header path
                console.warn('[Auth] Backend JWT verification failed:', (jwtErr as any)?.message);
            }
        }

        // ── Path 2: tightly scoped local demo fallback ───────────────────────
        // Real users must always present a cryptographically verified token.
        if (headerUserId && headerUserId.trim().length > 0 && isDevelopmentDemoRequest(normalizeUserId(headerUserId))) {
            const normalizedId = normalizeUserId(headerUserId);
            const demoUser = DEMO_USERS[normalizedId];

            req.user = {
                id: normalizedId,
                name: demoUser.name,
                email: demoUser.email,
                role: demoUser.role,
                roles: [demoUser.role],
                isDemo: true,
                createdAt: new Date().toISOString(),
                lastActive: new Date().toISOString(),
                timezone: req.deviceContext?.timezone || 'UTC',
                deviceType: req.deviceContext?.deviceType,
                locale: req.deviceContext?.locale || 'en-US',
            } as any;

            console.info('[Auth] x-user-id header auth', {
                requestId: req.requestId,
                endpoint: `${req.method} ${req.path}`,
                userId: normalizedId,
                role: demoUser.role,
                roles: [demoUser.role],
                isDemo: true,
                source: 'x-user-id-header',
            });

            return next();
        }

        // ── Path 3: Unauthenticated ────────────────────────────────────────────
        return res.status(401).json({ error: 'Authentication required. Please log in.' });

    } catch (err) {
        console.error('Auth verification error:', err);
        return res.status(500).json({ error: 'Internal server error during authentication.' });
    }
};

// Re-export DeviceContext type & updater
export type { DeviceContext } from './deviceContext.js';
export { updateDeviceContext } from '../services/deviceContext.js';

export const requireRole = (role: UserRole) => {
    return async (req: AuthRequest, res: Response, next: NextFunction) => {
        if (!req.user) {
            return res.status(401).json({ error: 'Authentication required.' });
        }
        const userRole = req.user.role;
        const userRoles = (req.user as any).roles as UserRole[] | undefined;
        const hasRole = userRole === role || (Array.isArray(userRoles) && userRoles.includes(role));
        if (!hasRole) {
            console.warn('[Auth] requireRole denied', {
                endpoint: `${req.method} ${req.path}`,
                userId: req.user.id,
                userRole,
                userRoles,
                requiredRole: role,
            });
            return res.status(403).json({ error: `Forbidden: requires ${role} role.` });
        }
        return next();
    };
};
