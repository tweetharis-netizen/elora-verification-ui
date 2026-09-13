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
        const headerUserRole = (req.headers['x-user-role'] as UserRole | undefined) || 'teacher';

        // 1. Verify Supabase Bearer Token if present
        if (authHeader && authHeader.startsWith('Bearer ')) {
            const token = authHeader.split(' ')[1];
            try {
                const { data: { user }, error } = await supabase.auth.getUser(token);
                if (user && !error) {
                    let dbUser: any = null;
                    try {
                        dbUser = await getWithTimeout(
                            'SELECT * FROM users WHERE id = ? OR (email IS NOT NULL AND LOWER(email) = LOWER(?))',
                            DB_AUTH_TIMEOUT_MS,
                            user.id,
                            user.email || ''
                        );
                    } catch (err: any) {
                        if (err.message === 'DB timeout' || err.code === '57014' || err.message?.includes('timeout')) {
                            console.warn('[Auth] Database timeout during JWT user lookup. Proceeding with cryptographically verified identity only.');
                        }
                    }

                    const canonicalId = dbUser?.id || user.id;
                    const canonicalName = dbUser?.name || user.user_metadata?.name || user.user_metadata?.preferred_name || 'User';
                    const canonicalRole = dbUser?.role || (user.user_metadata?.role as UserRole) || 'student';

                    req.user = {
                        id: canonicalId,
                        email: dbUser?.email || user.email || '',
                        role: canonicalRole,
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
                dbUser = await getWithTimeout(
                    'SELECT * FROM users WHERE id = ? OR (email IS NOT NULL AND LOWER(email) = LOWER(?))',
                    DB_AUTH_TIMEOUT_MS,
                    normalizedId,
                    headerUserEmail || normalizedId
                );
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
            req.user = {
                id: effectiveId,
                name: dbUser?.name || (isDemo ? 'Demo User' : 'Authenticated User'),
                email: dbUser?.email || headerUserEmail || (isDemo ? 'demo@elora.local' : `${effectiveId}@elora.app`),
                role: dbUser?.role || (isDemo ? headerUserRole : 'student'),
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
        if (req.user.role !== role) {
            return res.status(403).json({ error: `Forbidden: requires ${role} role.` });
        }
        return next();
    };
};

