import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { db, UserRole, User } from '../db.js';
import { getWithTimeout } from '../database.js';
import { supabase } from '../supabase.js';
import { normalizeUserId } from './context.js';
import type { DeviceContext } from './deviceContext.js';
import { updateDeviceContext } from '../services/deviceContext.js';

const DB_AUTH_TIMEOUT_MS = 5000; // 5s — fail fast, let auth proceed without canonical DB user

export interface AuthRequest extends Request {
    user?: User;
    requestId?: string;
    deviceContext?: DeviceContext;
}

/**
 * Resolves a canonical User from a DB row.
 * The DB role is always authoritative. user_metadata.role is only used when
 * no DB record exists yet (new OAuth user not yet in public.users).
 */
function buildUserFromDb(
    dbUser: any,
    overrideId?: string,
    metaRole?: UserRole,
    deviceCtx?: DeviceContext,
    extraMeta?: Record<string, any>
): User {
    const canonicalId = dbUser?.id || overrideId || '';
    const canonicalRole: UserRole = (dbUser?.role as UserRole) || metaRole || 'student';
    // Only include roles sourced from the DB — never from client headers.
    const userRoles: UserRole[] = [canonicalRole];
    if (dbUser?.role && !userRoles.includes(dbUser.role as UserRole)) {
        userRoles.push(dbUser.role as UserRole);
    }
    // user_metadata?.roles from Supabase is still acceptable (comes from our own upsert)
    if (Array.isArray(extraMeta?.roles)) {
        for (const r of extraMeta.roles) {
            if ((r === 'teacher' || r === 'student' || r === 'parent') && !userRoles.includes(r)) {
                userRoles.push(r);
            }
        }
    }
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
        const headerUserEmail = (req.headers['x-user-email'] as string | undefined)?.trim().toLowerCase();
        // x-user-role is READ for demo/legacy users only — NOT trusted for authorization on real accounts.
        const rawHeaderRole = req.headers['x-user-role'] as string | undefined;
        let headerUserRole: UserRole = 'student';
        if (rawHeaderRole === 'teacher' || rawHeaderRole === 'student' || rawHeaderRole === 'parent') {
            headerUserRole = rawHeaderRole as UserRole;
        } else if (headerUserId?.startsWith('teacher_')) {
            headerUserRole = 'teacher';
        } else if (headerUserId?.startsWith('parent_')) {
            headerUserRole = 'parent';
        }

        // ── Path 1: Verify Bearer Token ───────────────────────────────────────
        if (authHeader && authHeader.startsWith('Bearer ')) {
            const token = authHeader.split(' ')[1];

            // 1a. Try Supabase token verification first (OAuth / Supabase auth users)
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

                    // DB role wins. user_metadata.role is fallback for new users not yet in public.users.
                    const metaRole = user.user_metadata?.role as UserRole | undefined;
                    req.user = buildUserFromDb(
                        dbUser,
                        user.id,
                        metaRole,
                        req.deviceContext,
                        {
                            email: user.email,
                            name: user.user_metadata?.full_name || user.user_metadata?.name || user.user_metadata?.preferred_name,
                            timezone: user.user_metadata?.timezone,
                            deviceType: user.user_metadata?.deviceType,
                            locale: user.user_metadata?.locale,
                            // Allow Supabase user_metadata.roles if present (set by our own upsert)
                            roles: user.user_metadata?.roles,
                        }
                    );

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

            // 1b. Try verifying as a backend-issued JWT (email/password login users)
            // These tokens are signed with JWT_SECRET by /api/auth/login.
            try {
                const jwtSecret = process.env.JWT_SECRET || 'super-secret-dev-key';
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

                    req.user = buildUserFromDb(dbUser, decoded.id, undefined, req.deviceContext, {
                        email: dbUser.email,
                    });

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

        // ── Path 2: x-user-id header fallback (demo users and legacy sessions) ─
        if (headerUserId && headerUserId.trim().length > 0) {
            const normalizedId = normalizeUserId(headerUserId);
            if (!normalizedId) {
                return res.status(401).json({ error: 'Authentication required. Invalid user identity.' });
            }
            const isDemo = normalizedId.startsWith('teacher_') ||
                           normalizedId.startsWith('student_') ||
                           normalizedId.startsWith('parent_') ||
                           normalizedId.includes('demo');

            let dbUser: any = null;
            try {
                dbUser = await getWithTimeout(
                    'SELECT * FROM users WHERE id = ?',
                    DB_AUTH_TIMEOUT_MS,
                    normalizedId
                );
                if (!dbUser && headerUserEmail && headerUserEmail !== normalizedId) {
                    dbUser = await getWithTimeout(
                        'SELECT * FROM users WHERE LOWER(email) = LOWER(?)',
                        DB_AUTH_TIMEOUT_MS,
                        headerUserEmail
                    );
                }
            } catch (err: any) {
                if (err.message === 'DB timeout' || err.code === '57014' || err.message?.includes('timeout')) {
                    return res.status(503).json({ error: 'Service unavailable: unable to verify session due to database timeout.' });
                }
            }

            if (!dbUser && !isDemo) {
                console.warn('[Auth] x-user-id fallback rejected: user not found in DB', {
                    requestId: req.requestId,
                    endpoint: `${req.method} ${req.path}`,
                    normalizedId,
                });
                return res.status(401).json({ error: 'Authentication required. Invalid session.' });
            }

            const effectiveId = dbUser?.id || normalizedId;

            // For demo users, headerUserRole drives the role (expected for demo scenarios).
            // For real users, the DB role is authoritative — never trust client role headers.
            const effectiveRole: UserRole = isDemo
                ? ((headerUserRole || dbUser?.role || 'student') as UserRole)
                : ((dbUser?.role || 'student') as UserRole);

            // SECURITY: Do NOT add headerUserRole to userRoles for non-demo users.
            // Client-supplied role headers must not determine server-side authorization.
            const userRoles: UserRole[] = [effectiveRole];
            if (dbUser?.role && !userRoles.includes(dbUser.role as UserRole)) {
                userRoles.push(dbUser.role as UserRole);
            }

            req.user = {
                id: effectiveId,
                name: dbUser?.name || (isDemo ? (effectiveRole === 'student' ? 'Jordan Lee' : (effectiveRole === 'parent' ? 'Mr. Lee' : 'Mr. Michael Lee')) : 'Authenticated User'),
                email: dbUser?.email || headerUserEmail || (isDemo ? `${effectiveRole}@elora.local` : `${effectiveId}@elora.app`),
                role: effectiveRole,
                roles: userRoles,
                isDemo,
                createdAt: dbUser?.created_at || new Date().toISOString(),
                lastActive: new Date().toISOString(),
                timezone: req.deviceContext?.timezone || 'UTC',
                deviceType: req.deviceContext?.deviceType,
                locale: req.deviceContext?.locale || 'en-US',
            } as any;

            console.info('[Auth] x-user-id header auth', {
                requestId: req.requestId,
                endpoint: `${req.method} ${req.path}`,
                userId: effectiveId,
                role: effectiveRole,
                roles: userRoles,
                isDemo,
                source: 'x-user-id-header',
            });

            if (req.deviceContext && !isDemo) {
                updateDeviceContext(normalizedId, {
                    timezone: req.deviceContext.timezone,
                    userAgent: req.deviceContext.userAgent,
                    ipAddress: req.deviceContext.ipAddress,
                }).catch(err =>
                    console.warn('[Auth] Failed to update device context:', err)
                );
            }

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
