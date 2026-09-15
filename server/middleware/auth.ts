import { Request, Response, NextFunction } from 'express';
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

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        let authHeader = req.headers.authorization;
        const queryToken = req.query.token;
        if (!authHeader && queryToken && typeof queryToken === 'string') {
            authHeader = `Bearer ${queryToken}`;
        }

        const headerUserId = req.headers['x-user-id'] as string | undefined;
        const headerUserEmail = (req.headers['x-user-email'] as string | undefined)?.trim().toLowerCase();
        const rawHeaderRole = req.headers['x-user-role'] as string | undefined;
        let headerUserRole: UserRole = 'student';
        if (rawHeaderRole === 'teacher' || rawHeaderRole === 'student' || rawHeaderRole === 'parent') {
            headerUserRole = rawHeaderRole as UserRole;
        } else if (headerUserId?.startsWith('teacher_')) {
            headerUserRole = 'teacher';
        } else if (headerUserId?.startsWith('parent_')) {
            headerUserRole = 'parent';
        }

        // 1. Verify Supabase Bearer Token if present
        if (authHeader && authHeader.startsWith('Bearer ')) {
            const token = authHeader.split(' ')[1];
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
                            console.warn('[Auth] Database timeout during JWT user lookup. Proceeding with cryptographically verified identity only.');
                        }
                    }

                    const canonicalId = dbUser?.id || user.id;
                    const canonicalName = dbUser?.name || user.user_metadata?.name || user.user_metadata?.preferred_name || 'User';
                    const canonicalRole = (user.user_metadata?.role as UserRole) || dbUser?.role || 'student';
                    const userRoles: UserRole[] = [];
                    if (canonicalRole) userRoles.push(canonicalRole);
                    if (dbUser?.role && !userRoles.includes(dbUser.role)) userRoles.push(dbUser.role);
                    if (user.user_metadata?.role && !userRoles.includes(user.user_metadata.role)) userRoles.push(user.user_metadata.role);
                    if (Array.isArray(user.user_metadata?.roles)) {
                        for (const r of user.user_metadata.roles) {
                            if (!userRoles.includes(r)) userRoles.push(r);
                        }
                    }

                    req.user = {
                        id: canonicalId,
                        email: dbUser?.email || user.email || '',
                        role: canonicalRole,
                        roles: userRoles,
                        name: canonicalName,
                        isDemo: false,
                        createdAt: dbUser?.created_at || user.created_at,
                        lastActive: new Date().toISOString(),
                        // Populate device context from user metadata if available
                        timezone: user.user_metadata?.timezone || req.deviceContext?.timezone || 'UTC',
                        deviceType: user.user_metadata?.deviceType || req.deviceContext?.deviceType,
                        locale: user.user_metadata?.locale || req.deviceContext?.locale || 'en-US',
                    } as any;
                    
                    // Async: update device context in database with cryptographic hash (non-blocking)
                    if (req.deviceContext) {
                        updateDeviceContext(canonicalId, {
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
                console.warn('[Auth] Supabase token verification failed, falling back to header session:', supaErr);
            }
        }

        // 2. Parse authenticated user identity from x-user-id header if supplied by client session
        if (headerUserId && headerUserId.trim().length > 0) {
            const normalizedId = normalizeUserId(headerUserId);
            if (!normalizedId) {
                return res.status(401).json({ error: "Authentication required. Invalid user identity." });
            }
            const isDemo = normalizedId.startsWith('teacher_') || 
                           normalizedId.startsWith('student_') || 
                           normalizedId.startsWith('parent_') || 
                           normalizedId.includes('demo');

            let dbUser: any = null;
            try {
                // Strict lookup by ID first to prevent collision/hijacking across accounts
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
                    // Fail closed for unverified headers
                    return res.status(503).json({ error: "Service unavailable: unable to verify session due to database timeout." });
                }
            }
            
            if (!dbUser && !isDemo) {
                return res.status(401).json({ error: "Authentication required. Invalid session." });
            }

            const effectiveId = dbUser?.id || normalizedId;
            const effectiveRole: UserRole = (isDemo ? (headerUserRole || dbUser?.role) : (dbUser?.role || headerUserRole || 'student')) as UserRole;
            const userRoles: UserRole[] = [];
            if (effectiveRole) userRoles.push(effectiveRole);
            if (dbUser?.role && !userRoles.includes(dbUser.role)) userRoles.push(dbUser.role);
            if (headerUserRole && !userRoles.includes(headerUserRole)) userRoles.push(headerUserRole);

            req.user = {
                id: effectiveId,
                name: dbUser?.name || (isDemo ? (effectiveRole === 'student' ? 'Jordan Lee' : (effectiveRole === 'parent' ? 'Mr. Lee' : 'Mr. Michael Lee')) : 'Authenticated User'),
                email: dbUser?.email || headerUserEmail || (isDemo ? `${effectiveRole}@elora.local` : `${effectiveId}@elora.app`),
                role: effectiveRole,
                roles: userRoles,
                isDemo,
                createdAt: dbUser?.created_at || new Date().toISOString(),
                lastActive: new Date().toISOString(),
                // Apply device context for demo users too
                timezone: req.deviceContext?.timezone || 'UTC',
                deviceType: req.deviceContext?.deviceType,
                locale: req.deviceContext?.locale || 'en-US',
            } as any;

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

        // 3. Unauthenticated request: Return clean 401 Unauthorized instead of falling back to demo-teacher-id
        return res.status(401).json({ error: "Authentication required. Please log in." });

    } catch (err) {
        console.error('Auth verification error:', err);
        return res.status(500).json({ error: "Internal server error during authentication." });
    }
};

// Re-export DeviceContext type & updater
export type { DeviceContext } from './deviceContext.js';
export { updateDeviceContext } from '../services/deviceContext.js';

export const requireRole = (role: UserRole) => {
    return async (req: AuthRequest, res: Response, next: NextFunction) => {
        if (!req.user) {
            return res.status(401).json({ error: "Authentication required." });
        }
        const hasRole = req.user.role === role || (Array.isArray((req.user as any).roles) && (req.user as any).roles.includes(role));
        if (!hasRole) {
            return res.status(403).json({ error: `Forbidden: requires ${role} role.` });
        }
        return next();
    };
};

