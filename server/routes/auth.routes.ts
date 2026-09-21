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

const router = Router();

// Shared bypass for demo users
const DEMO_USERS: Record<string, any> = {
    'teacher@elora.com': { id: 'teacher_1', name: 'Ms. Sarah Jenkins', role: 'teacher', roles: ['teacher', 'parent'], is_verified: 1 },
    'student@elora.com': { id: 'student_1', name: 'Leo Jenkins', role: 'student', roles: ['student'], is_verified: 1 },
    'parent@elora.com': { id: 'parent_1', name: 'David Jenkins', role: 'parent', roles: ['parent'], is_verified: 1 }
};

// Helper: Ensure password_reset_otps table exists in SQLite / DB
async function ensurePasswordResetOtpsTable() {
    try {
        await db.exec(`
            CREATE TABLE IF NOT EXISTS password_reset_otps (
              id         INTEGER PRIMARY KEY AUTOINCREMENT,
              email      TEXT        NOT NULL,
              otp        TEXT        NOT NULL,
              expires_at TIMESTAMP   NOT NULL,
              used       BOOLEAN     NOT NULL DEFAULT false,
              created_at TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS idx_prot_email ON password_reset_otps (email);
        `);
    } catch (_) {
        // Table may already exist or db driver handles it
    }
}

// POST /api/auth/signup
router.post('/signup', async (req: Request, res: Response) => {
    const { id, name, email, role, password } = req.body;
    
    if (!id || !name || !email || !role || !password) {
        return res.status(400).json({ error: 'Missing required fields' });
    }

    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!cleanEmail) {
        return res.status(400).json({ error: 'Missing required fields' });
    }

    try {
        const salt = await bcrypt.genSalt(10);
        const password_hash = await bcrypt.hash(password, salt);
        const verification_token = crypto.randomBytes(32).toString('hex');

        const userAgent = (req.headers['user-agent'] as string) || '';
        const ip = (req.headers['x-forwarded-for'] as string)?.split(',')[0].trim() || req.ip || req.socket.remoteAddress || '';
        const timezone = normalizeTimezone((req.headers['x-timezone'] as string) || req.body.timezone || 'UTC');
        const device_hash = generateDeviceHash(userAgent, ip);

        let inserted = false;
        if (isSupabaseConfigured()) {
            const { error } = await supabase.from('users').insert({
                id,
                name,
                email: cleanEmail,
                role,
                password_hash,
                verification_token,
                timezone,
                device_hash,
                last_login_ip: ip || 'unknown',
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
                    name,
                    cleanEmail,
                    role,
                    password_hash,
                    verification_token,
                    timezone,
                    device_hash,
                    ip || 'unknown'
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
        sendWelcomeEmail(cleanEmail, name).catch((err) => {
            console.warn('[Auth Signup] Non-blocking welcome email warning:', err);
        });

        const token = jwt.sign({ id, role }, process.env.JWT_SECRET || 'super-secret-dev-key', { expiresIn: '1d' });
        res.status(201).json({ id, name, email: cleanEmail, role, token, is_verified: 0 });
    } catch (err: any) {
        console.error('[Auth Error]', err);
        if (err.message && err.message.includes('UNIQUE constraint failed')) {
            return res.status(400).json({ error: 'Email already exists' });
        }
        res.status(500).json({ error: 'Internal server error' });
    }
});

// POST /api/auth/login
router.post('/login', async (req: Request, res: Response) => {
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
        const ip = (req.headers['x-forwarded-for'] as string)?.split(',')[0].trim() || req.ip || req.socket.remoteAddress || '';
        const timezone = (req.headers['x-timezone'] as string) || req.body.timezone || 'UTC';

        // HARDCODED BYPASS FOR DEMO USERS (strictly non-production / local dev only)
        if (process.env.NODE_ENV !== 'production' && !isSupabaseConfigured()) {
            const demoUser = DEMO_USERS[cleanEmail];
            if (demoUser) {
                const effectiveRole = cleanSelectedRole || demoUser.role;
                const token = jwt.sign({ id: demoUser.id, role: effectiveRole, roles: [effectiveRole] }, process.env.JWT_SECRET || 'super-secret-dev-key', { expiresIn: '1d' });
                return res.json({ id: demoUser.id, name: demoUser.name, email: cleanEmail, role: effectiveRole, roles: [effectiveRole], token, is_verified: demoUser.is_verified });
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
                    const effectiveRole = cleanSelectedRole || fallbackDemo.role;
                    const token = jwt.sign({ id: fallbackDemo.id, role: effectiveRole, roles: [effectiveRole] }, process.env.JWT_SECRET || 'super-secret-dev-key', { expiresIn: '1d' });
                    return res.json({ id: fallbackDemo.id, name: fallbackDemo.name, email: cleanEmail, role: effectiveRole, roles: [effectiveRole], token, is_verified: fallbackDemo.is_verified });
                }

                // Otherwise, create a mock user
                const fallbackRole = cleanSelectedRole || (cleanEmail.includes('student') ? 'student' : (cleanEmail.includes('parent') ? 'parent' : 'teacher'));
                const token = jwt.sign({ id: `local_${fallbackRole}_1`, role: fallbackRole, roles: [fallbackRole] }, process.env.JWT_SECRET || 'super-secret-dev-key', { expiresIn: '1d' });
                return res.json({ id: `local_${fallbackRole}_1`, name: 'Local User', email: cleanEmail, role: fallbackRole, roles: [fallbackRole], token, is_verified: 1 });
            }
            return res.status(401).json({ error: 'Invalid email or password' });
        }

        const isMatch = await bcrypt.compare(password, user.password_hash);
        if (!isMatch) {
            return res.status(401).json({ error: 'Invalid email or password' });
        }

        // ── Role reconciliation ──────────────────────────────────────────────────
        // If the user selected a different role than what's in the DB, update the
        // DB record NOW so the JWT and all subsequent requireRole checks agree.
        // This is the authoritative fix for the teacher-logs-in-as-student 403 bug.
        let effectiveRole = user.role;
        if (cleanSelectedRole && cleanSelectedRole !== user.role) {
            console.info('[Auth Login] User role override requested', {
                userId: user.id,
                currentDbRole: user.role,
                selectedRole: cleanSelectedRole,
            });
            try {
                if (isSupabaseConfigured()) {
                    const { error: roleUpdateErr } = await supabase
                        .from('users')
                        .update({ role: cleanSelectedRole })
                        .eq('id', user.id);
                    if (roleUpdateErr) {
                        console.warn('[Auth Login] Supabase role update failed:', roleUpdateErr);
                    }
                }
                // Always mirror to SQLite to keep both stores in sync
                await db.run('UPDATE users SET role = ? WHERE id = ?', cleanSelectedRole, user.id);
                effectiveRole = cleanSelectedRole;
                console.info('[Auth Login] DB role updated successfully', { userId: user.id, newRole: effectiveRole });
            } catch (roleErr) {
                console.warn('[Auth Login] Role update failed, proceeding with existing DB role:', roleErr);
                // effectiveRole stays as user.role — safer than signing a mis-matched JWT
            }
        }

        // Asynchronously update device context in database with cryptographic hash (non-blocking)
        updateDeviceContext(user.id, {
            userAgent,
            ipAddress: ip,
            timezone,
        }).catch((err) => {
            console.warn('[Auth Login] Non-blocking device context update warning:', err);
        });

        const userRoles = [effectiveRole];
        const token = jwt.sign({ id: user.id, role: effectiveRole, roles: userRoles }, process.env.JWT_SECRET || 'super-secret-dev-key', { expiresIn: '1d' });
        res.json({ id: user.id, name: user.name, email: user.email, role: effectiveRole, roles: userRoles, token, is_verified: user.is_verified });
    } catch (err: any) {
        console.error('[Auth Error]', err);
        res.status(500).json({ error: 'Internal server error', details: err.message });
    }
});

// GET /api/auth/verify
router.get('/verify', async (req: Request, res: Response) => {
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
router.post('/resend-verification', async (req: Request, res: Response) => {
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
// Allows an authenticated user to update their own role in the DB.
// Called by the frontend after OAuth login when the UI-selected role
// differs from the DB role. This is the authoritative fix for the OAuth
// role-switch 403 bug: the middleware reads the DB on every request, so
// the DB must be updated here before any student/teacher endpoints are hit.
router.put('/role', requireAuth, async (req: AuthRequest, res: Response) => {
    const { role } = req.body;
    const VALID_ROLES = ['teacher', 'student', 'parent'] as const;
    if (!role || !VALID_ROLES.includes(role)) {
        return res.status(400).json({ error: 'Invalid role. Must be teacher, student, or parent.' });
    }
    const userId = req.user!.id;
    try {
        if (isSupabaseConfigured()) {
            const { error } = await supabase
                .from('users')
                .update({ role })
                .eq('id', userId);
            if (error) {
                console.warn('[Auth PUT /role] Supabase update failed:', error);
            }
        }
        // Always mirror to SQLite
        await db.run('UPDATE users SET role = ? WHERE id = ?', role, userId);
        console.info('[Auth PUT /role] Role updated', { userId, newRole: role });
        res.json({ success: true, role });
    } catch (err: any) {
        console.error('[Auth PUT /role] Error:', err);
        res.status(500).json({ error: 'Internal server error' });
    }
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
                const { data, error } = await supabase.from('users').select('*').eq('id', id).maybeSingle();
                if (!error && data) user = data;
            } catch (_) {}
        }

        if (!user) {
            try {
                user = await db.get('SELECT * FROM users WHERE id = ?', id);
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
router.post('/forgot-password', async (req: Request, res: Response) => {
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

        console.log('[Forgot Password Lookup]:', { inputEmail: cleanEmail, foundInSupabase: !!supabaseUser, foundInSqlite: !!sqliteUser });

        const demoUser = DEMO_USERS[cleanEmail];
        const user = supabaseUser || sqliteUser || demoUser;

        if (!user) {
            return res.status(400).json({ error: 'No account found with this email address.' });
        }

        // Generate 6-digit OTP
        const otp = String(Math.floor(100000 + Math.random() * 900000));
        const expiresAt = new Date(Date.now() + 30 * 60 * 1000); // 30 minutes from now

        // Invalidate any previous unused OTPs for this email
        await db.run(
            `DELETE FROM password_reset_otps WHERE LOWER(email) = LOWER(?)`,
            cleanEmail,
        );

        // Persist new OTP
        await db.run(
            `INSERT INTO password_reset_otps (email, otp, expires_at) VALUES (?, ?, ?)`,
            cleanEmail,
            otp,
            expiresAt.toISOString(),
        );

        // Send the OTP email — errors here are critical and must NOT be swallowed
        try {
            await sendPasswordResetOtpEmail(cleanEmail, otp);
        } catch (err: any) {
            console.error('[Resend Error]:', err);
            // Roll back the persisted OTP so the user can retry cleanly
            await db.run(`DELETE FROM password_reset_otps WHERE LOWER(email) = LOWER(?)`, cleanEmail).catch(() => {});
            return res.status(500).json({ error: 'Failed to send email. Please check server logs.' });
        }

        res.json({ success: true });
    } catch (err: any) {
        console.error('[Auth ForgotPwd] Error:', err);
        res.status(500).json({ error: 'Failed to initiate password reset. Please try again.' });
    }
});

// ─── POST /api/auth/verify-otp ──────────────────────────────────────────────
// Validates that an OTP code for the given email exists, matches, and is not expired.
router.post('/verify-otp', async (req: Request, res: Response) => {
    const { email, otp } = req.body;

    if (!email || !otp) {
        return res.status(400).json({ error: 'Missing email or reset code' });
    }

    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const cleanOtp = String(otp).trim();

    try {
        await ensurePasswordResetOtpsTable();

        const record = await db.get(
            `SELECT id, otp, expires_at, used FROM password_reset_otps WHERE LOWER(email) = LOWER(?) ORDER BY created_at DESC LIMIT 1`,
            cleanEmail,
        );

        if (!record) {
            return res.status(400).json({ error: 'Invalid or expired OTP' });
        }
        if (record.used) {
            return res.status(400).json({ error: 'This reset code has already been used.' });
        }
        if (record.otp !== cleanOtp) {
            return res.status(400).json({ error: 'Invalid OTP code' });
        }
        if (new Date(record.expires_at) < new Date()) {
            await db.run(`DELETE FROM password_reset_otps WHERE id = ?`, record.id);
            return res.status(400).json({ error: 'OTP has expired' });
        }

        res.json({ success: true, message: 'OTP verified successfully' });
    } catch (err: any) {
        console.error('[Auth VerifyOtp] Error:', err);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// ─── POST /api/auth/reset-password ───────────────────────────────────────────
// Verifies the OTP, hashes the new password, updates the user, deletes the OTP.
router.post('/reset-password', async (req: Request, res: Response) => {
    const { email, otp, newPassword } = req.body;

    if (!email || !otp || !newPassword) {
        return res.status(400).json({ error: 'Missing email, otp, or newPassword' });
    }
    if (typeof newPassword !== 'string' || newPassword.length < 8) {
        return res.status(400).json({ error: 'Password must be at least 8 characters' });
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

        // ── Step 2: Guard — record must exist ───────────────────────────────
        if (!record) {
            return res.status(400).json({ error: 'Invalid or expired OTP' });
        }

        // ── Step 3: Guard — OTP must not have been used already ─────────────
        if (record.used) {
            return res.status(400).json({ error: 'This reset code has already been used.' });
        }

        // ── Step 4: Guard — OTP value must match exactly ────────────────────
        if (record.otp !== cleanOtp) {
            return res.status(400).json({ error: 'Invalid OTP code' });
        }

        // ── Step 5: Guard — OTP must not be expired ─────────────────────────
        if (new Date(record.expires_at) < new Date()) {
            // Clean up expired record so the user can request a fresh one
            await db.run(`DELETE FROM password_reset_otps WHERE id = ?`, record.id);
            return res.status(400).json({ error: 'OTP has expired' });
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
