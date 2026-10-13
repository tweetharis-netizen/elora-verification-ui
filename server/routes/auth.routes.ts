import { Router, Request, Response } from 'express';
import { supabase, isSupabaseConfigured } from '../supabase.js';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { sendVerificationEmail } from '../utils/emailService.js';
import { sendWelcomeEmail, sendPasswordResetOtpEmail } from '../utils/resendService.js';
import { generateDeviceHash, normalizeTimezone, updateDeviceContext } from '../services/deviceContext.js';
import { db } from '../database.js';
import { requireAuth, AuthRequest } from '../middleware/auth.js';
import { authRateLimiter, anonymizeIpForLogging } from '../middleware/security.js';

const router = Router();

// Shared bypass for demo users
const DEMO_USERS: Record<string, any> = {
    'teacher@elora.com': { id: 'teacher_1', name: 'Ms. Sarah Jenkins', role: 'teacher', roles: ['teacher', 'parent'], is_verified: 1 },
    'student@elora.com': { id: 'student_1', name: 'Leo Jenkins', role: 'student', roles: ['student'], is_verified: 1 },
    'parent@elora.com': { id: 'parent_1', name: 'David Jenkins', role: 'parent', roles: ['parent'], is_verified: 1 }
};

function getJwtSecret(): string {
    const secret = process.env.JWT_SECRET;
    if (!secret) {
        throw new Error('JWT_SECRET must be configured before issuing authentication tokens');
    }
    return secret;
}

// Password reset codes are short-lived, HMAC-protected, and limited to five guesses.
const PASSWORD_RESET_OTP_TTL_MS = 10 * 60 * 1000;
const PASSWORD_RESET_OTP_MAX_ATTEMPTS = 5;

export async function ensurePasswordResetOtpsTable() {
    try {
        await db.exec(`
            CREATE TABLE IF NOT EXISTS password_reset_otps (
              id         INTEGER PRIMARY KEY AUTOINCREMENT,
              email      TEXT        NOT NULL,
              otp        TEXT        NOT NULL,
              expires_at TIMESTAMP   NOT NULL,
              used       BOOLEAN     NOT NULL DEFAULT false,
              attempts   INTEGER     NOT NULL DEFAULT 0,
              created_at TIMESTAMP  NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS idx_prot_email ON password_reset_otps (email);
        `);
    } catch (_) {
        // Existing installations may have created the table through a versioned migration.
    }

    // Upgrade databases created before the attempt counter existed.
    try {
        await db.exec(`ALTER TABLE password_reset_otps ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0`);
    } catch (_) {
        // Column already exists, or a concurrent startup added it first.
    }
}

export function hashPasswordResetOtp(email: string, otp: string): string {
    const secret = process.env.PASSWORD_RESET_OTP_SECRET || process.env.JWT_SECRET;
    if (!secret) {
        throw new Error('PASSWORD_RESET_OTP_SECRET or JWT_SECRET must be configured to process password resets');
    }
    return crypto.createHmac('sha256', secret)
        .update(`${email.trim().toLowerCase()}\\u0000${otp}`)
        .digest('hex');
}

export function matchesPasswordResetOtp(email: string, otp: string, storedHash: unknown): boolean {
    if (typeof storedHash !== 'string' || !/^[a-f0-9]{64}$/i.test(storedHash)) {
        return false;
    }
    const expected = Buffer.from(hashPasswordResetOtp(email, otp), 'hex');
    const actual = Buffer.from(storedHash, 'hex');
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

export async function incrementPasswordResetOtpAttempts(id: number | string): Promise<void> {
    await db.run(
        `UPDATE password_reset_otps SET attempts = COALESCE(attempts, 0) + 1 WHERE id = ?`,
        id,
    );
    const latest = await db.get(`SELECT attempts FROM password_reset_otps WHERE id = ?`, id) as { attempts?: number } | undefined;
    if (Number(latest?.attempts ?? 0) >= PASSWORD_RESET_OTP_MAX_ATTEMPTS) {
        await db.run(`DELETE FROM password_reset_otps WHERE id = ?`, id);
    }
}
// POST /api/auth/signup
router.post('/signup', authRateLimiter, async (req: Request, res: Response) => {
    const { name, email, role, password } = req.body;
    
    if (
        typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100 ||
        typeof email !== 'string' || email.trim().length > 254 ||
        typeof password !== 'string' || password.length < 8 || password.length > 128 ||
        !role
    ) {
        return res.status(400).json({ error: 'Enter a name, valid email, and password between 8 and 128 characters.' });
    }
    const cleanName = name.trim();
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailPattern.test(email.trim())) {
        return res.status(400).json({ error: 'Enter a valid email address.' });
    }
    if (!['teacher', 'student', 'parent'].includes(role)) {
        return res.status(400).json({ error: 'Invalid role' });
    }
    if (role === 'teacher') {
        return res.status(403).json({ error: 'Teacher accounts require server-side verification before activation.' });
    }
    const id = crypto.randomUUID();

    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!cleanEmail) {
        return res.status(400).json({ error: 'Missing required fields' });
    }

    try {
        const salt = await bcrypt.genSalt(10);
        const password_hash = await bcrypt.hash(password, salt);
        const verification_token = crypto.randomBytes(32).toString('hex');

        const userAgent = (req.headers['user-agent'] as string) || '';
        const ip = req.ip || req.socket.remoteAddress || '';
        const timezone = normalizeTimezone((req.headers['x-timezone'] as string) || req.body.timezone || 'UTC');
        const device_hash = generateDeviceHash(userAgent, ip);

        let inserted = false;
        if (isSupabaseConfigured()) {
            const { error } = await supabase.from('users').insert({
                id,
                name: cleanName,
                email: cleanEmail,
                role,
                password_hash,
                verification_token,
                timezone,
                device_hash,
                last_login_ip: anonymizeIpForLogging(ip) || 'unknown',
            });
            
            if (!error) {
                inserted = true;
            } else if (error.code === '23505') {
                return res.status(400).json({ error: 'Email already exists' });
            } else {
                console.warn('[Auth Signup] Supabase insert failed, falling back to SQLite:', error);
            }
        }

        if (!inserted) {
            try {
                await db.run(
                    `INSERT INTO users (id, name, email, role, password_hash, verification_token, timezone, device_hash, last_login_ip)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                    id,
                    cleanName,
                    cleanEmail,
                    role,
                    password_hash,
                    verification_token,
                    timezone,
                    device_hash,
                    anonymizeIpForLogging(ip) || 'unknown'
                );
                inserted = true;
            } catch (errSqlite: any) {
                if (errSqlite.message && (errSqlite.message.includes('UNIQUE constraint failed') || errSqlite.message.includes('duplicate key'))) {
                    return res.status(400).json({ error: 'Email already exists' });
                }
                throw errSqlite;
            }
        }

        await sendVerificationEmail(cleanEmail, verification_token).catch((err) => {
            console.warn('[Auth Signup] Verification email failed:', err.message);
        });

        // Fire welcome email non-blocking – do not let a Resend failure abort signup
        sendWelcomeEmail(cleanEmail, cleanName).catch((err) => {
            console.warn('[Auth Signup] Non-blocking welcome email warning:', err);
        });

        res.status(201).json({ id, name: cleanName, email: cleanEmail, role, is_verified: 0, verificationRequired: true });
    } catch (err: any) {
        console.error('[Auth Error]', err);
        if (err.message && err.message.includes('UNIQUE constraint failed')) {
            return res.status(400).json({ error: 'Email already exists' });
        }
        res.status(500).json({ error: 'Internal server error' });
    }
});

// POST /api/auth/login
router.post('/login', authRateLimiter, async (req: Request, res: Response) => {
    // selectedRole: the role the user explicitly chose in the UI login picker.
    // When present and valid, we UPDATE the DB record so the JWT reflects their intent.
    const { email, password, selectedRole } = req.body;

    if (!email || !password || typeof email !== 'string') {
        return res.status(400).json({ error: 'Missing email or password' });
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
        return res.status(400).json({ error: 'Missing email or password' });
    }

    // Validate selectedRole if provided
    const VALID_ROLES = ['teacher', 'student', 'parent'] as const;
    const cleanSelectedRole: typeof VALID_ROLES[number] | null =
        selectedRole && VALID_ROLES.includes(selectedRole) ? selectedRole : null;

    try {
        const userAgent = (req.headers['user-agent'] as string) || '';
        const ip = req.ip || req.socket.remoteAddress || '';
        const timezone = (req.headers['x-timezone'] as string) || req.body.timezone || 'UTC';

        // HARDCODED BYPASS FOR DEMO USERS (strictly non-production / local dev only)
        if (process.env.NODE_ENV !== 'production' && !isSupabaseConfigured()) {
            const demoUser = DEMO_USERS[cleanEmail];
            if (demoUser) {
                const token = jwt.sign({ id: demoUser.id, role: demoUser.role, roles: demoUser.roles }, getJwtSecret(), { expiresIn: '1d' });
                return res.json({ id: demoUser.id, name: demoUser.name, email: cleanEmail, role: demoUser.role, roles: demoUser.roles, token, is_verified: demoUser.is_verified });
            }
        }

        let supabaseUser = null;
        let sqliteUser = null;

        // Query Supabase first if configured
        if (isSupabaseConfigured()) {
            try {
                const { data, error } = await supabase
                    .from('users')
                    .select('*')
                    .ilike('email', cleanEmail)
                    .maybeSingle();
                if (!error && data) {
                    supabaseUser = data;
                }
            } catch (e) {
                console.warn('[Auth Login] Supabase fetch failed during login, falling back to local auth');
            }
        }

        // Fall back to SQLite if Supabase returns no user or fails
        if (!supabaseUser) {
            try {
                sqliteUser = await db.get(
                    'SELECT * FROM users WHERE LOWER(email) = LOWER(?)',
                    cleanEmail
                );
            } catch (e) {
                console.warn('[Auth Login] SQLite fetch failed during login:', e);
            }
        }

        const user = supabaseUser || sqliteUser;

        if (!user || !user.password_hash) {
            // Localhost fallback if user not found in mock/local DB (dev-only)
            if (process.env.NODE_ENV !== 'production' && !isSupabaseConfigured()) {
                // If it's a known demo email, use that explicitly just in case we missed it earlier
                if (DEMO_USERS[cleanEmail]) {
                    const fallbackDemo = DEMO_USERS[cleanEmail];
                    const token = jwt.sign({ id: fallbackDemo.id, role: fallbackDemo.role, roles: fallbackDemo.roles }, getJwtSecret(), { expiresIn: '1d' });
                    return res.json({ id: fallbackDemo.id, name: fallbackDemo.name, email: cleanEmail, role: fallbackDemo.role, roles: fallbackDemo.roles, token, is_verified: fallbackDemo.is_verified });
                }

                // Otherwise, create a mock user
                const fallbackRole = cleanSelectedRole === 'teacher' ? 'student' : (cleanSelectedRole || (cleanEmail.includes('student') ? 'student' : 'parent'));
                const token = jwt.sign({ id: `local_${fallbackRole}_1`, role: fallbackRole, roles: [fallbackRole] }, getJwtSecret(), { expiresIn: '1d' });
                return res.json({ id: `local_${fallbackRole}_1`, name: 'Local User', email: cleanEmail, role: fallbackRole, roles: [fallbackRole], token, is_verified: 1 });
            }
            return res.status(401).json({ error: 'Invalid email or password' });
        }

        const isMatch = await bcrypt.compare(password, user.password_hash);
        if (!isMatch) {
            return res.status(401).json({ error: 'Invalid email or password' });
        }
        if (user.is_verified === 0 || user.is_verified === false || user.is_verified === '0') {
            return res.status(403).json({ error: 'Please verify your email before signing in.' });
        }

        // The selector is presentation-only. Authorization comes from the
        // server-side account record and is never changed during login.
        const effectiveRole = user.role;

        // Asynchronously update device context in database with cryptographic hash (non-blocking)
        updateDeviceContext(user.id, {
            userAgent,
            ipAddress: ip,
            timezone,
        }).catch((err) => {
            console.warn('[Auth Login] Non-blocking device context update warning:', err);
        });

        const userRoles = [effectiveRole];
        const token = jwt.sign({ id: user.id, role: effectiveRole, roles: userRoles }, getJwtSecret(), { expiresIn: '1d' });
        res.json({ id: user.id, name: user.name, email: user.email, role: effectiveRole, roles: userRoles, token, is_verified: user.is_verified });
    } catch (err: any) {
        console.error('[Auth Error]', err);
        res.status(500).json({ error: 'Internal server error', details: err.message });
    }
});

// GET /api/auth/verify
router.get('/verify', authRateLimiter, async (req: Request, res: Response) => {
    const { token } = req.query;
    if (!token || typeof token !== 'string') {
        return res.status(400).send('Invalid or missing token.');
    }

    try {
        const { data: user, error } = await supabase.from('users').select('id').eq('verification_token', token).single();
        
        if (error || !user) {
            return res.status(400).send('Invalid or expired verification token.');
        }

        const { error: updateError } = await supabase.from('users').update({ is_verified: 1, verification_token: null }).eq('id', user.id);
        if (updateError) throw updateError;
        
        // Physically redirect the user to /login?verified=true
        res.redirect('/login?verified=true');
    } catch (err: any) {
        console.error('[Auth Error]', err);
        res.status(500).send('Internal server error');
    }
});

// POST /api/auth/resend-verification
router.post('/resend-verification', authRateLimiter, async (req: Request, res: Response) => {
    const { email } = req.body;
    if (!email || typeof email !== 'string') {
        return res.status(400).json({ error: 'Missing email' });
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
        return res.status(400).json({ error: 'Missing email' });
    }

    try {
        let user = null;
        if (isSupabaseConfigured()) {
            try {
                const { data, error } = await supabase
                    .from('users')
                    .select('id, is_verified')
                    .ilike('email', cleanEmail)
                    .maybeSingle();
                if (!error && data) user = data;
            } catch (_) {}
        }

        if (!user) {
            try {
                user = await db.get(
                    'SELECT id, is_verified FROM users WHERE LOWER(email) = LOWER(?)',
                    cleanEmail
                );
            } catch (_) {}
        }

        if (!user) {
            // For security, return success even if email not found
            return res.json({ success: true });
        }

        if (user.is_verified) {
            return res.status(400).json({ error: 'Email is already verified' });
        }

        const verification_token = crypto.randomBytes(32).toString('hex');
        let updated = false;
        if (isSupabaseConfigured()) {
            try {
                const { error: updateError } = await supabase
                    .from('users')
                    .update({ verification_token })
                    .eq('id', user.id);
                if (!updateError) updated = true;
            } catch (_) {}
        }
        if (!updated) {
            try {
                await db.run('UPDATE users SET verification_token = ? WHERE id = ?', verification_token, user.id);
            } catch (_) {}
        }

        await sendVerificationEmail(cleanEmail, verification_token);

        res.json({ success: true });
    } catch (err: any) {
        console.error('[Auth Error]', err);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// PUT /api/auth/role
// Role membership is provisioned by trusted server-side processes, not users.
router.put('/role', requireAuth, async (req: AuthRequest, res: Response) => {
    const { role } = req.body;
    const VALID_ROLES = ['teacher', 'student', 'parent'] as const;
    if (!role || !VALID_ROLES.includes(role)) {
        return res.status(400).json({ error: 'Invalid role. Must be teacher, student, or parent.' });
    }
    if (req.user!.role !== role) {
        return res.status(403).json({ error: 'Role membership must be approved by an administrator.' });
    }
    return res.json({ success: true, role: req.user!.role });
});

// GET /api/auth/me/:id
router.get('/me/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
        const { id } = req.params;
        
        // Prevent path-ID tampering: you can only fetch your own profile
        if (req.user?.id !== id) {
            return res.status(403).json({ error: 'Forbidden: Cannot access another user\'s profile' });
        }

        let user = null;

        if (isSupabaseConfigured()) {
            try {
                const { data, error } = await supabase.from('users').select('id, name, email, role, is_verified, created_at, timezone').eq('id', id).maybeSingle();
                if (!error && data) user = data;
            } catch (_) {}
        }

        if (!user) {
            try {
                user = await db.get('SELECT id, name, email, role, is_verified, created_at, timezone FROM users WHERE id = ?', id);
            } catch (_) {}
        }

        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        res.json(user);
    } catch (err: any) {
        console.error('[Auth Error]', err);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// ─── POST /api/auth/forgot-password ──────────────────────────────────────────
// Generates a 6-digit OTP, stores it with a 30-minute expiry, and emails it.
router.post('/forgot-password', authRateLimiter, async (req: Request, res: Response) => {
    const { email } = req.body;
    if (!email || typeof email !== 'string') {
        return res.status(400).json({ error: 'Missing email' });
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
        return res.status(400).json({ error: 'Missing email' });
    }

    try {
        await ensurePasswordResetOtpsTable();

        // 1. Unify Data Layer Lookup: Supabase first, then SQLite fallback
        let supabaseUser = null;
        let sqliteUser = null;

        if (isSupabaseConfigured()) {
            try {
                const { data, error } = await supabase
                    .from('users')
                    .select('*')
                    .ilike('email', cleanEmail)
                    .maybeSingle();
                if (!error && data) {
                    supabaseUser = data;
                }
            } catch (err) {
                console.warn('[Auth ForgotPwd] Supabase query failed, falling back to SQLite:', err);
            }

            // Fallback to Supabase Admin API if public.users returned null
            if (!supabaseUser) {
                try {
                    const { data: authData, error: adminErr } = await supabase.auth.admin.listUsers();
                    if (!adminErr && authData?.users) {
                        const authMatch = (authData.users as any[]).find(
                            (u: any) => u.email && u.email.trim().toLowerCase() === cleanEmail
                        );
                        if (authMatch) {
                            supabaseUser = authMatch;
                        }
                    }
                } catch (adminErr) {
                    console.warn('[Auth ForgotPwd] Supabase Admin API listUsers failed:', adminErr);
                }
            }
        }

        if (!supabaseUser) {
            try {
                sqliteUser = await db.get(
                    'SELECT * FROM users WHERE LOWER(email) = LOWER(?)',
                    cleanEmail
                );
            } catch (errDb) {
                console.warn('[Auth ForgotPwd] SQLite check error:', errDb);
            }
        }

        const user = supabaseUser || sqliteUser;

        // Use the same public response for known and unknown addresses.
        if (!user) {
            return res.json({ success: true });
        }
        if (!(process.env.PASSWORD_RESET_OTP_SECRET || process.env.JWT_SECRET)) {
            console.error('[Auth ForgotPwd] Password reset secret is not configured.');
            return res.json({ success: true });
        }

        // Generate a 6-digit OTP and persist only its keyed hash.
        const otp = String(crypto.randomInt(100000, 1000000));
        const storedOtp = hashPasswordResetOtp(cleanEmail, otp);
        const expiresAt = new Date(Date.now() + PASSWORD_RESET_OTP_TTL_MS);

        // Invalidate any previous unused OTPs for this email
        await db.run(
            `DELETE FROM password_reset_otps WHERE LOWER(email) = LOWER(?)`,
            cleanEmail,
        );

        // Persist new OTP
        await db.run(
            `INSERT INTO password_reset_otps (email, otp, expires_at) VALUES (?, ?, ?)`,
            cleanEmail,
            storedOtp,
            expiresAt.toISOString(),
        );

        // Send the OTP email — errors here are critical and must NOT be swallowed
        try {
            await sendPasswordResetOtpEmail(cleanEmail, otp);
        } catch (err: any) {
            console.error('[Auth ForgotPwd] Reset email delivery failed:', err instanceof Error ? err.message : 'unknown error');
            // Do not turn mail-provider failures into an account-existence oracle.
            await db.run(`DELETE FROM password_reset_otps WHERE LOWER(email) = LOWER(?)`, cleanEmail).catch(() => {});
            return res.json({ success: true });
        }

        res.json({ success: true });
    } catch (err: any) {
        console.error('[Auth ForgotPwd] Error:', err);
        res.status(500).json({ error: 'Failed to initiate password reset. Please try again.' });
    }
});

// ─── POST /api/auth/verify-otp ──────────────────────────────────────────────
// Validates that an OTP code for the given email exists, matches, and is not expired.
router.post('/verify-otp', authRateLimiter, async (req: Request, res: Response) => {
    const { email, otp } = req.body;

    if (!email || !otp) {
        return res.status(400).json({ error: 'Missing email or reset code' });
    }

    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const cleanOtp = String(otp).trim();

    try {
        await ensurePasswordResetOtpsTable();

        const record = await db.get(
            `SELECT id, otp, expires_at, used, attempts FROM password_reset_otps WHERE LOWER(email) = LOWER(?) ORDER BY created_at DESC LIMIT 1`,
            cleanEmail,
        );

        if (!record || record.used || Number(record.attempts ?? 0) >= PASSWORD_RESET_OTP_MAX_ATTEMPTS) {
            return res.status(400).json({ error: 'Invalid or expired OTP' });
        }
        if (new Date(record.expires_at) < new Date()) {
            await db.run(`DELETE FROM password_reset_otps WHERE id = ?`, record.id);
            return res.status(400).json({ error: 'Invalid or expired OTP' });
        }
        if (!matchesPasswordResetOtp(cleanEmail, cleanOtp, record.otp)) {
            await incrementPasswordResetOtpAttempts(record.id);
            return res.status(400).json({ error: 'Invalid or expired OTP' });
        }

        res.json({ success: true, message: 'OTP verified successfully' });
    } catch (err: any) {
        console.error('[Auth VerifyOtp] Error:', err);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// ─── POST /api/auth/reset-password ───────────────────────────────────────────
// Verifies the OTP, hashes the new password, updates the user, deletes the OTP.
router.post('/reset-password', authRateLimiter, async (req: Request, res: Response) => {
    const { email, otp, newPassword } = req.body;

    if (!email || !otp || !newPassword) {
        return res.status(400).json({ error: 'Missing email, otp, or newPassword' });
    }
    if (typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 128) {
        return res.status(400).json({ error: 'Password must be between 8 and 128 characters' });
    }

    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const cleanOtp = String(otp).trim();

    try {
        await ensurePasswordResetOtpsTable();

        // ── Step 1: Fetch the stored OTP record ─────────────────────────────
        const record = await db.get(
            `SELECT id, otp, expires_at, used FROM password_reset_otps WHERE LOWER(email) = LOWER(?) ORDER BY created_at DESC LIMIT 1`,
            cleanEmail,
        );

        // Do not distinguish missing, used, expired, or locked codes.
        if (!record || record.used || Number(record.attempts ?? 0) >= PASSWORD_RESET_OTP_MAX_ATTEMPTS) {
            return res.status(400).json({ error: 'Invalid or expired OTP' });
        }

        if (new Date(record.expires_at) < new Date()) {
            await db.run(`DELETE FROM password_reset_otps WHERE id = ?`, record.id);
            return res.status(400).json({ error: 'Invalid or expired OTP' });
        }

        if (!matchesPasswordResetOtp(cleanEmail, cleanOtp, record.otp)) {
            await incrementPasswordResetOtpAttempts(record.id);
            return res.status(400).json({ error: 'Invalid or expired OTP' });
        }

        // Hash the new password
        const salt = await bcrypt.genSalt(10);
        const password_hash = await bcrypt.hash(newPassword, salt);

        // Update the user's password in Supabase and SQLite
        let updated = false;
        if (isSupabaseConfigured()) {
            try {
                const { error: supErr } = await supabase
                    .from('users')
                    .update({ password_hash })
                    .ilike('email', cleanEmail);
                if (!supErr) updated = true;
            } catch (_) { /* Supabase unavailable, fall through to SQLite */ }

            // Also update in auth.users if present
            try {
                const { data: authData } = await supabase.auth.admin.listUsers();
                const matchedAuthUser = ((authData?.users || []) as any[]).find(
                    (u: any) => u.email && u.email.trim().toLowerCase() === cleanEmail
                );
                if (matchedAuthUser) {
                    await supabase.auth.admin.updateUserById(matchedAuthUser.id, {
                        password: newPassword,
                    });
                    updated = true;
                }
            } catch (adminUpdateErr) {
                console.warn('[Auth ResetPwd] Supabase Admin API password update warning:', adminUpdateErr);
            }
        }

        if (!updated) {
            await db.run(`UPDATE users SET password_hash = ? WHERE LOWER(email) = LOWER(?)`, password_hash, cleanEmail);
        }

        // Immediately delete the OTP so it cannot be reused
        await db.run(`DELETE FROM password_reset_otps WHERE id = ?`, record.id);

        res.json({ success: true, message: 'Password updated successfully.' });
    } catch (err: any) {
        console.error('[Auth ResetPwd] Error:', err);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// ─── POST /api/auth/logout ──────────────────────────────────────────────────
// Invalidates user-scoped caches for account hygiene on sign out.
router.post('/logout', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
        const { cacheService } = await import('../services/cacheService.js');
        cacheService.invalidatePattern(`copilot-context-${req.user!.id}`);
        res.json({ success: true, message: 'Logged out successfully' });
    } catch (err: any) {
        console.error('[Auth Logout] Error:', err);
        res.status(500).json({ error: 'Internal server error' });
    }
});

export default router;
