import { Request, Response, NextFunction } from 'express';
import { db, UserRole, User } from '../db.js';
import { sqliteDb } from '../database.js';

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
            const sqliteUser = userRoleHeader 
                ? await sqliteDb.prepare('SELECT * FROM users WHERE LOWER(id) = LOWER(?) AND LOWER(role) = LOWER(?)').get(userId, userRoleHeader) as any
                : await sqliteDb.prepare('SELECT * FROM users WHERE id = ?').get(userId) as any;
                
            if (sqliteUser) {
                if (sqliteUser.is_verified === 0) {
                    res.status(403).json({ error: 'Please verify your email address before accessing the dashboard.' });
                    return;
                }
                user = {
                    id: sqliteUser.id,
                    name: sqliteUser.name,
                    email: sqliteUser.email,
                    role: sqliteUser.role as UserRole,
                    createdAt: sqliteUser.created_at,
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
        await sqliteDb.prepare(
                    `INSERT OR IGNORE INTO users (id, name, email, role) VALUES (?, ?, ?, ?)`
                ).run(user.id, user.name, user.email, user.role);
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
                const dbUser = await sqliteDb.prepare('SELECT role FROM users WHERE id = ?').get(req.user.id) as { role: string } | undefined;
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
