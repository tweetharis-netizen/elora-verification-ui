import { Router, Request, Response } from 'express';
import { supabase, isSupabaseConfigured } from '../supabase.js';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { sendSignupVerificationOtp } from '../utils/emailService.js';
import { sendWelcomeEmail, sendPasswordResetOtpEmail } from '../utils/resendService.js';
import { generateDeviceHash, normalizeTimezone, updateDeviceContext } from '../services/deviceContext.js';
import { db, withTransaction } from '../database.js';
import { requireAuth, AuthRequest } from '../middleware/auth.js';
import { authRateLimiter } from '../middleware/security.js';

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

// Helper: Ensure teacher_onboardings table exists in SQLite / DB
export async function ensureTeacherOnboardingsTable() {
    // Do not swallow schema failures: callers enforcing onboarding must fail closed.
    await db.exec(`
            CREATE TABLE IF NOT EXISTS teacher_onboardings (
              id                   TEXT PRIMARY KEY,
              user_id              TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              status               TEXT NOT NULL DEFAULT 'pending',
              activation_challenge TEXT,
              challenge_expires_at TIMESTAMP,
              attempts             INTEGER DEFAULT 0,
              activated_at         TIMESTAMP,
              created_at           TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS idx_teacher_onboardings_user ON teacher_onboardings (user_id);
        `);
}

const requiresTeacherAccessCode = (user: any): boolean => {
    const value = user?.teacher_access_code_required;
    return value === true || value === 1 || value === '1' || value === 'true';
}

const isDemoAccount = (user: any): boolean => (
    Boolean(user?.isDemo) || Object.values(DEMO_USERS).some((demo) => demo.id === user?.id)
);

/**
 * Delete data owned by an account before removing its user record. Several
 * legacy tables do not use cascading foreign keys, so their cleanup is kept
 * explicit here rather than leaving orphaned records behind.
 */
async function deleteAccountData(userId: string, email: string) {
    let savepointNumber = 0;
    const deleteRelated = async (query: string, ...params: any[]) => {
        // PostgreSQL aborts the entire transaction after any SQL error, even
        // when JavaScript catches it. Each optional legacy cleanup therefore
        // needs its own savepoint so a missing table/column can be skipped
        // without making the eventual users-row deletion impossible.
        const savepoint = `account_delete_${++savepointNumber}`;
        await db.exec(`SAVEPOINT ${savepoint}`);
        try {
            await db.run(query, ...params);
            await db.exec(`RELEASE SAVEPOINT ${savepoint}`);
        } catch (err: any) {
            try {
                await db.exec(`ROLLBACK TO SAVEPOINT ${savepoint}`);
                await db.exec(`RELEASE SAVEPOINT ${savepoint}`);
            } catch (rollbackErr) {
                console.error('[Auth Delete Account] Could not recover cleanup savepoint:', rollbackErr);
                throw rollbackErr;
            }
            // Account deletion must also work for older deployments which have
            // not yet received every optional feature table. Only suppress a
            // genuinely absent table/column; all data or FK failures still
            // abort the transaction and leave the account intact.
            const message = String(err?.message || '');
            if (/no such table|no such column|column .* does not exist|relation .* does not exist|undefined table/i.test(message)) {
                console.warn('[Auth Delete Account] Skipping absent legacy table:', message);
                return;
            }
            err.deletionPhase = (query.match(/^DELETE FROM\s+([a-z_]+)/i)?.[1] || 'dependent_data').toLowerCase();
            throw err;
        }
    };

    // Work from dependent records towards their owners. Older deployments did
    // not consistently have every foreign-key cascade that newer migrations
    // add, so this order also makes deletion reliable for those databases.
    await deleteRelated('DELETE FROM submission_answers WHERE submission_id IN (SELECT id FROM submissions WHERE student_id = ? OR assignment_id IN (SELECT id FROM assignments WHERE teacher_id = ? OR class_id IN (SELECT id FROM classes WHERE teacher_id = ?)))', userId, userId, userId);
    await deleteRelated('DELETE FROM submissions WHERE student_id = ? OR assignment_id IN (SELECT id FROM assignments WHERE teacher_id = ? OR class_id IN (SELECT id FROM classes WHERE teacher_id = ?))', userId, userId, userId);
    await deleteRelated('DELETE FROM assignment_attachments WHERE assignment_id IN (SELECT id FROM assignments WHERE teacher_id = ? OR class_id IN (SELECT id FROM classes WHERE teacher_id = ?))', userId, userId);
    await deleteRelated('DELETE FROM assignment_objectives WHERE assignment_id IN (SELECT id FROM assignments WHERE teacher_id = ? OR class_id IN (SELECT id FROM classes WHERE teacher_id = ?))', userId, userId);
    await deleteRelated('DELETE FROM assignment_task_objectives WHERE assignment_id IN (SELECT id FROM assignments WHERE teacher_id = ? OR class_id IN (SELECT id FROM classes WHERE teacher_id = ?))', userId, userId);
    await deleteRelated('DELETE FROM assignment_tasks WHERE assignment_id IN (SELECT id FROM assignments WHERE teacher_id = ? OR class_id IN (SELECT id FROM classes WHERE teacher_id = ?))', userId, userId);
    await deleteRelated('DELETE FROM classroom_posts WHERE class_id IN (SELECT id FROM classes WHERE teacher_id = ?)', userId);
    await deleteRelated('DELETE FROM materials WHERE class_id IN (SELECT id FROM classes WHERE teacher_id = ?)', userId);
    await deleteRelated('DELETE FROM teacher_conversation_messages WHERE conversation_id IN (SELECT id FROM teacher_conversations WHERE teacher_id = ?)', userId);
    await deleteRelated('DELETE FROM student_conversation_messages WHERE conversation_id IN (SELECT id FROM student_conversations WHERE student_id = ?)', userId);
    await deleteRelated('DELETE FROM parent_conversation_messages WHERE conversation_id IN (SELECT id FROM parent_conversations WHERE parent_id = ?)', userId);
    await deleteRelated('DELETE FROM teacher_conversations WHERE teacher_id = ? OR student_id = ?', userId, userId);
    await deleteRelated('DELETE FROM student_conversations WHERE student_id = ?', userId);
    await deleteRelated('DELETE FROM parent_conversations WHERE parent_id = ? OR child_id = ?', userId, userId);
    let classes: any[] = [];
    try {
        classes = await db.all('SELECT id FROM classes WHERE teacher_id = ?', userId);
    } catch (err: any) {
        const message = String(err?.message || '');
        if (!/no such table|no such column|column .* does not exist|relation .* does not exist|undefined table/i.test(message)) {
            err.deletionPhase = 'classes';
            throw err;
        }
        console.warn('[Auth Delete Account] Classes table is unavailable during legacy cleanup:', message);
    }
    for (const classroom of classes || []) {
        const classId = classroom.id;
        await deleteRelated('DELETE FROM enrollments WHERE class_id = ?', classId);
        await deleteRelated('DELETE FROM game_sessions WHERE class_id = ?', classId);
        await deleteRelated('DELETE FROM document_embeddings WHERE class_id = ?', classId);
        await deleteRelated('DELETE FROM class_knowledge WHERE class_id = ?', classId);
        await deleteRelated('DELETE FROM assignments WHERE class_id = ?', classId);
    }

    await deleteRelated('DELETE FROM assignments WHERE teacher_id = ?', userId);
    await deleteRelated('DELETE FROM classes WHERE teacher_id = ?', userId);
    await deleteRelated('DELETE FROM enrollments WHERE student_id = ?', userId);
    await deleteRelated('DELETE FROM assignment_attempts WHERE student_id = ?', userId);
    await deleteRelated('DELETE FROM game_sessions WHERE student_id = ?', userId);
    await deleteRelated('DELETE FROM parent_children WHERE parent_id = ? OR child_id = ?', userId, userId);
    await deleteRelated('DELETE FROM parent_links WHERE parent_id = ? OR student_id = ?', userId, userId);
    await deleteRelated('DELETE FROM assessment_submissions WHERE student_id = ?', userId);
    await deleteRelated('DELETE FROM practice_attempts WHERE student_id = ?', userId);
    await deleteRelated('DELETE FROM flashcards WHERE user_id = ?', userId);
    await deleteRelated('DELETE FROM learner_evidence_records WHERE student_id = ?', userId);
    await deleteRelated('DELETE FROM learner_evidence WHERE student_id = ?', userId);
    await deleteRelated('DELETE FROM daily_synthesis WHERE student_id = ?', userId);
    await deleteRelated('DELETE FROM messages WHERE user_id = ?', userId);
    await deleteRelated('DELETE FROM calendar_events WHERE user_id = ?', userId);
    await deleteRelated('DELETE FROM user_notes WHERE user_id = ?', userId);
    await deleteRelated('DELETE FROM ai_training_feedback WHERE teacher_id = ?', userId);
    await deleteRelated('DELETE FROM teacher_onboardings WHERE user_id = ?', userId);
    await deleteRelated('DELETE FROM password_reset_otps WHERE LOWER(email) = LOWER(?)', email);
    try {
        await db.run('DELETE FROM users WHERE id = ?', userId);
    } catch (err: any) {
        err.deletionPhase = 'account_record';
        throw err;
    }
}

/**
 * A teacher is provisional until their one-time access code is correct. A bad
 * code therefore discards the pending record instead of leaving behind a
 * verified-but-unusable account that can never be completed from the UI.
 */
async function discardPendingTeacherAccount(userId: string) {
    await withTransaction(async () => {
        await db.run("DELETE FROM teacher_onboardings WHERE user_id = ? AND status = 'pending'", userId);
        await db.run("DELETE FROM users WHERE id = ? AND role = 'teacher' AND is_verified = 1", userId);
    });
}

/**
 * Keep the database used for application data in step with a Supabase profile.
 * This matters in deployments that use Supabase's REST API for signup while the
 * application database connection is temporarily using its local fallback.
 */
async function ensureUserInApplicationDatabase(user: any) {
    const existing = await db.get('SELECT id FROM users WHERE id = ?', user.id);
    if (existing) return;

    await db.run(
        `INSERT INTO users (id, name, email, role, password_hash, verification_token, timezone, device_hash, last_login_ip, teacher_access_code_required, is_verified, email_verification_otp, email_verification_expires_at, email_verification_attempts)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO NOTHING`,
        user.id,
        user.name || '',
        user.email,
        user.role || 'student',
        user.password_hash || null,
        user.verification_token || null,
        user.timezone || 'UTC',
        user.device_hash || null,
        user.last_login_ip || 'unknown',
        requiresTeacherAccessCode(user) ? 1 : 0,
        user.is_verified ? 1 : 0,
        user.email_verification_otp || null,
        user.email_verification_expires_at || null,
        user.email_verification_attempts || 0,
    );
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
    const id = crypto.randomUUID();

    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!cleanEmail) {
        return res.status(400).json({ error: 'Missing required fields' });
    }

    // Pre-check: look up the email in both stores BEFORE any INSERT.
    // This gives us an accurate, helpful error instead of a cryptic constraint message.
    try {
        let existingUser: any = null;
        if (isSupabaseConfigured()) {
            const { data } = await supabase.from('users').select('id, is_verified, email').ilike('email', cleanEmail).maybeSingle();
            if (data) existingUser = data;
        }
        if (!existingUser) {
            existingUser = await db.get('SELECT id, is_verified FROM users WHERE LOWER(email) = LOWER(?)', cleanEmail);
        }
        if (existingUser) {
            const isVerified = existingUser.is_verified === true || existingUser.is_verified === 1 || existingUser.is_verified === '1';
            if (isVerified) {
                return res.status(400).json({ error: 'An account with this email already exists. Please sign in instead.' });
            } else {
                return res.status(400).json({
                    error: 'An account with this email was registered but the email has not been verified yet. Please check your inbox for a verification code, or request a new one on the verify page.',
                    unverified: true,
                    email: cleanEmail,
                });
            }
        }
    } catch (preCheckErr) {
        // Non-fatal: log and continue – the INSERT will catch real duplicates below.
        console.warn('[Auth Signup] Email pre-check failed, proceeding with insert:', preCheckErr);
    }


    try {
        const salt = await bcrypt.genSalt(10);
        const password_hash = await bcrypt.hash(password, salt);
        const verification_token = crypto.randomBytes(32).toString('hex');
        const email_verification_otp = String(crypto.randomInt(100000, 1000000));
        const email_verification_expires_at = new Date(Date.now() + 10 * 60 * 1000).toISOString();

        const userAgent = (req.headers['user-agent'] as string) || '';
        const ip = (req.headers['x-forwarded-for'] as string)?.split(',')[0].trim() || req.ip || req.socket.remoteAddress || '';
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
                last_login_ip: ip || 'unknown',
                teacher_access_code_required: role === 'teacher',
                email_verification_otp,
                email_verification_expires_at,
                email_verification_attempts: 0,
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
                    `INSERT INTO users (id, name, email, role, password_hash, verification_token, timezone, device_hash, last_login_ip, teacher_access_code_required, email_verification_otp, email_verification_expires_at, email_verification_attempts)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                    id,
                    cleanName,
                    cleanEmail,
                    role,
                    password_hash,
                    verification_token,
                    timezone,
                    device_hash,
                    ip || 'unknown',
                    role === 'teacher',
                    email_verification_otp,
                    email_verification_expires_at,
                    0
                );
                inserted = true;
            } catch (errSqlite: any) {
                if (errSqlite.message && (errSqlite.message.includes('UNIQUE constraint failed') || errSqlite.message.includes('duplicate key'))) {
                    return res.status(400).json({ error: 'Email already exists' });
                }
                throw errSqlite;
            }
        }

        // Supabase profile inserts and the application's SQL connection can be
        // configured independently. Ensure the account exists in both before
        // creating teacher onboarding data or accepting an OTP.
        if (isSupabaseConfigured()) {
            await ensureUserInApplicationDatabase({
                id,
                name: cleanName,
                email: cleanEmail,
                role,
                password_hash,
                verification_token,
                timezone,
                device_hash,
                last_login_ip: ip || 'unknown',
                teacher_access_code_required: role === 'teacher',
                is_verified: 0,
                email_verification_otp,
                email_verification_expires_at,
                email_verification_attempts: 0,
            });
        }

        if (role === 'teacher') {
            await ensureTeacherOnboardingsTable();
            // The account is marked as activation-required before this write. If
            // onboarding persistence fails, return 500 and never let the partial
            // account fall through the legacy-teacher compatibility path.
            await db.run(
                `INSERT INTO teacher_onboardings (id, user_id, status) VALUES (?, ?, 'pending')`,
                crypto.randomUUID(),
                id
            );
        }

        // Wait for the bounded delivery attempt so the first verification code
        // is actually dispatched before the browser is sent to the OTP screen.
        // The mailer has a six-second timeout, so this cannot leave signup
        // indefinitely loading; a delivery error is shown on the verify page.
        let otpDeliveryFailed = false;
        try {
            await sendSignupVerificationOtp(cleanEmail, email_verification_otp);
        } catch (err: any) {
            otpDeliveryFailed = true;
            console.warn('[Auth Signup] Verification-code email warning:', err?.message || err);
        }

        // Fire welcome email non-blocking – do not let a Resend failure abort signup
        sendWelcomeEmail(cleanEmail, cleanName).catch((err) => {
            console.warn('[Auth Signup] Non-blocking welcome email warning:', err);
        });

        if (role === 'teacher') {
            // New teacher signup creates a pending record and issues no usable authentication token.
            return res.status(201).json({ id, name: cleanName, email: cleanEmail, role, is_verified: 0, pending_activation: true, otp_delivery_failed: otpDeliveryFailed });
        }

        const token = jwt.sign({ id, role }, getJwtSecret(), { expiresIn: '1d' });
        res.status(201).json({ id, name: cleanName, email: cleanEmail, role, token, is_verified: 0, otp_delivery_failed: otpDeliveryFailed });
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
        const ip = (req.headers['x-forwarded-for'] as string)?.split(',')[0].trim() || req.ip || req.socket.remoteAddress || '';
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

        // Also always query SQLite (so we can sync if needed)
        try {
            sqliteUser = await db.get(
                'SELECT * FROM users WHERE LOWER(email) = LOWER(?)',
                cleanEmail
            );
        } catch (e) {
            console.warn('[Auth Login] SQLite fetch failed during login:', e);
        }

        // Sync: if user exists in Supabase users table but not in SQLite, write through to SQLite.
        if (supabaseUser && !sqliteUser) {
            try {
                await db.run(
                    `INSERT OR IGNORE INTO users (id, name, email, role, password_hash, verification_token, timezone, device_hash, last_login_ip, teacher_access_code_required, is_verified, email_verification_otp, email_verification_expires_at, email_verification_attempts)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                    supabaseUser.id,
                    supabaseUser.name || '',
                    supabaseUser.email || cleanEmail,
                    supabaseUser.role || 'student',
                    supabaseUser.password_hash || null,
                    supabaseUser.verification_token || null,
                    supabaseUser.timezone || 'UTC',
                    supabaseUser.device_hash || null,
                    supabaseUser.last_login_ip || 'unknown',
                    supabaseUser.teacher_access_code_required ? 1 : 0,
                    supabaseUser.is_verified ? 1 : 0,
                    supabaseUser.email_verification_otp || null,
                    supabaseUser.email_verification_expires_at || null,
                    supabaseUser.email_verification_attempts || 0
                );
                sqliteUser = await db.get('SELECT * FROM users WHERE LOWER(email) = LOWER(?)', cleanEmail);
                console.info('[Auth Login] Synced Supabase user into SQLite:', { email: cleanEmail });
            } catch (syncErr) {
                console.warn('[Auth Login] Failed to sync Supabase user to SQLite:', syncErr);
            }
        }

        // Sync: if user exists in SQLite but not in Supabase users table, upsert into Supabase.
        if (!supabaseUser && sqliteUser && isSupabaseConfigured()) {
            try {
                await supabase.from('users').upsert({
                    id: sqliteUser.id,
                    name: sqliteUser.name || '',
                    email: sqliteUser.email || cleanEmail,
                    role: sqliteUser.role || 'student',
                    password_hash: sqliteUser.password_hash || null,
                    verification_token: sqliteUser.verification_token || null,
                    timezone: sqliteUser.timezone || 'UTC',
                    device_hash: sqliteUser.device_hash || null,
                    last_login_ip: sqliteUser.last_login_ip || 'unknown',
                    teacher_access_code_required: sqliteUser.teacher_access_code_required ? true : false,
                    is_verified: sqliteUser.is_verified ? 1 : 0,
                    email_verification_otp: sqliteUser.email_verification_otp || null,
                    email_verification_expires_at: sqliteUser.email_verification_expires_at || null,
                    email_verification_attempts: sqliteUser.email_verification_attempts || 0,
                }, { onConflict: 'id' });
                console.info('[Auth Login] Synced SQLite user into Supabase users table:', { email: cleanEmail });
            } catch (syncErr) {
                console.warn('[Auth Login] Failed to sync SQLite user to Supabase:', syncErr);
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

        if (user.role === 'teacher' && requiresTeacherAccessCode(user)) {
            await ensureTeacherOnboardingsTable();
            const onboarding = await db.get(
                'SELECT status FROM teacher_onboardings WHERE user_id = ?',
                user.id
            );
            if (!onboarding || onboarding.status !== 'activated') {
                return res.status(403).json({
                    error: 'TEACHER_ACTIVATION_REQUIRED',
                    message: 'Teacher access code verification required before signing in.'
                });
            }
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

// DELETE /api/auth/account
// Permanently removes only the authenticated user's account and owned data.
router.delete('/account', authRateLimiter, requireAuth, async (req: AuthRequest, res: Response) => {
    const confirmation = typeof req.body?.confirmation === 'string' ? req.body.confirmation.trim() : '';
    if (confirmation !== 'DELETE') {
        return res.status(400).json({ error: 'Type DELETE to confirm permanent account deletion.' });
    }

    const user = req.user;
    if (!user || isDemoAccount(user)) {
        return res.status(403).json({ error: 'Demo accounts cannot be deleted.' });
    }

    try {
        // Legacy deployments can have optional tables with incompatible
        // schemas. Their cleanup is individually isolated with savepoints;
        // do not wrap all cleanup in one PostgreSQL transaction, because a
        // skipped legacy-column error can otherwise poison the outer session
        // and prevent the final users-row deletion.
        await deleteAccountData(user.id, user.email);

        if (isSupabaseConfigured()) {
            // The public users row may be held separately from the database
            // connection in deployments that use local SQLite as a fallback.
            try {
                const { error: profileError } = await supabase.from('users').delete().eq('id', user.id);
                if (profileError) {
                    // The application database deletion above is authoritative.
                    console.warn('[Auth Delete Account] Supabase profile cleanup warning:', profileError.message);
                }
            } catch (profileCleanupErr: any) {
                console.warn('[Auth Delete Account] Supabase profile cleanup warning:', profileCleanupErr?.message || profileCleanupErr);
            }

            // Email/password accounts use the application database and do not
            // require a Supabase Auth identity. Only attempt that optional
            // cleanup when this deployment has the authority to perform it.
            if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
                try {
                    const { error: authError } = await supabase.auth.admin.deleteUser(user.id);
                    if (authError && authError.status !== 404) {
                        console.warn('[Auth Delete Account] Supabase auth cleanup warning:', authError.message);
                    }
                } catch (authCleanupErr: any) {
                    console.warn('[Auth Delete Account] Supabase auth cleanup warning:', authCleanupErr?.message || authCleanupErr);
                }
            }
        }

        return res.status(200).json({ success: true });
    } catch (err: any) {
        console.error('[Auth Delete Account] Error:', err?.message || err);
        return res.status(500).json({
            error: 'Unable to complete account deletion right now. Please try again or contact support.',
            code: 'ACCOUNT_DELETION_FAILED',
            phase: typeof err?.deletionPhase === 'string' ? err.deletionPhase : 'unknown',
        });
    }
});

// POST /api/auth/verify-email-otp
// Verify the short-lived email code for signup. Teacher accounts receive the
// separate ELORA challenge only after this email-confirmation step succeeds.
router.post('/verify-email-otp', authRateLimiter, async (req: Request, res: Response) => {
    const cleanEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const cleanOtp = typeof req.body?.otp === 'string' ? req.body.otp.trim() : '';
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || !/^\d{6}$/.test(cleanOtp)) {
        return res.status(400).json({ error: 'Enter your email address and the 6-digit verification code.' });
    }

    try {
        await ensureTeacherOnboardingsTable();

        let verifiedUser: any = null;
        const result = await withTransaction(async () => {
            // The application database is the authorization source and must
            // consume the OTP first. Previously the mirror was updated first;
            // a later local write failure made the browser see an error even
            // though its code had already been consumed.
            let user: any = await db.get('SELECT * FROM users WHERE LOWER(email) = LOWER(?)', cleanEmail);
            if (!user && isSupabaseConfigured()) {
                try {
                    const { data } = await supabase.from('users').select('*').ilike('email', cleanEmail).maybeSingle();
                    if (data) {
                        await ensureUserInApplicationDatabase(data);
                        user = await db.get('SELECT * FROM users WHERE id = ?', data.id);
                    }
                } catch (_) {}
            }

            if (!user) return { status: 400, body: { error: 'Invalid or expired verification code. Request a new code and try again.' } };
            await ensureUserInApplicationDatabase(user);
            const isAlreadyVerified = user.is_verified === true || user.is_verified === 1 || user.is_verified === '1';
            if (isAlreadyVerified) return { status: 400, body: { error: 'This email is already verified. Please sign in.' } };
            if (Number(user.email_verification_attempts || 0) >= 5) {
                return { status: 429, body: { error: 'Too many incorrect codes. Request a new verification code.' } };
            }

            const expiryMs = user.email_verification_expires_at ? new Date(user.email_verification_expires_at).getTime() : Number.NaN;
            if (!user.email_verification_otp || !Number.isFinite(expiryMs) || expiryMs <= Date.now()) {
                return { status: 400, body: { error: 'Your verification code has expired. Request a new code.' } };
            }
            if (String(user.email_verification_otp).trim() !== cleanOtp) {
                try {
                    await db.run(
                        'UPDATE users SET email_verification_attempts = COALESCE(email_verification_attempts, 0) + 1 WHERE id = ? AND COALESCE(email_verification_attempts, 0) < 5',
                        user.id
                    );
                } catch (_) {}
                return { status: 400, body: { error: 'Incorrect verification code. Please try again.' } };
            }

            const needsTeacherCode = user.role === 'teacher' && requiresTeacherAccessCode(user);
            let onboarding: any = null;
            if (needsTeacherCode) {
                await ensureTeacherOnboardingsTable();
                onboarding = await db.get('SELECT status FROM teacher_onboardings WHERE user_id = ?', user.id);
                if (!onboarding) {
                    await db.run(
                        `INSERT INTO teacher_onboardings (id, user_id, status) VALUES (?, ?, 'pending')`,
                        crypto.randomUUID(),
                        user.id
                    );
                    onboarding = await db.get('SELECT status FROM teacher_onboardings WHERE user_id = ?', user.id);
                }
                if (!onboarding) return { status: 503, body: { error: 'Teacher activation state is unavailable. Please try again later.' } };
            }

            // Conditional update makes the email OTP one-time, including concurrent requests.
            const consumed = await db.run(
                'UPDATE users SET is_verified = 1, verification_token = NULL, email_verification_otp = NULL, email_verification_expires_at = NULL, email_verification_attempts = 0 WHERE id = ? AND (email_verification_otp = ? OR CAST(email_verification_otp AS TEXT) = ?) AND COALESCE(email_verification_attempts, 0) < 5',
                user.id, cleanOtp, cleanOtp
            );
            if (!consumed || consumed.changes !== 1) {
                return { status: 409, body: { error: 'This verification code has already been used. Request a fresh code if needed.' } };
            }

            verifiedUser = user;

            if (needsTeacherCode && onboarding.status !== 'activated') {
                const challenge = jwt.sign(
                    { userId: user.id, email: user.email, purpose: 'teacher_access_code', jti: crypto.randomUUID() },
                    getJwtSecret(),
                    { expiresIn: '30m' }
                );
                const claims = jwt.decode(challenge) as { exp?: number } | null;
                const challengeExpiresAt = claims?.exp
                    ? new Date(claims.exp * 1000).toISOString()
                    : new Date(Date.now() + 30 * 60 * 1000).toISOString();
                await db.run(
                    "UPDATE teacher_onboardings SET activation_challenge = ?, challenge_expires_at = ? WHERE user_id = ? AND status = 'pending'",
                    challenge, challengeExpiresAt, user.id
                );
                return { status: 200, body: { success: true, role: 'teacher', next: 'teacher_access_code', challenge, email: user.email } };
            }

            const token = jwt.sign({ id: user.id, role: user.role, email: user.email }, getJwtSecret(), { expiresIn: '1d' });
            return {
                status: 200,
                body: {
                    success: true,
                    id: user.id,
                    name: user.name,
                    email: user.email,
                    role: user.role,
                    token,
                    next: 'dashboard',
                },
            };
        });

        // Keep Supabase's profile mirror aligned after the authoritative OTP
        // consumption. A mirror outage must not turn a successful first OTP
        // entry into a misleading failure that is only visible on retry.
        if (result.status === 200 && verifiedUser && isSupabaseConfigured()) {
            try {
                const { error } = await supabase.from('users').update({
                    is_verified: 1,
                    verification_token: null,
                    email_verification_otp: null,
                    email_verification_expires_at: null,
                    email_verification_attempts: 0,
                }).eq('id', verifiedUser.id);
                if (error) console.warn('[Auth Verify Email OTP] Supabase profile sync warning:', error.message);
            } catch (syncErr: any) {
                console.warn('[Auth Verify Email OTP] Supabase profile sync warning:', syncErr?.message || syncErr);
            }
        }
        return res.status(result.status).json(result.body);
    } catch (err: any) {
        console.error('[Auth Verify Email OTP] Error:', err?.message || err);
        return res.status(500).json({ error: 'Unable to verify the code right now. Please try again.' });
    }
});

// GET /api/auth/verify
router.get('/verify', authRateLimiter, async (req: Request, res: Response) => {
    const { token } = req.query;
    if (!token || typeof token !== 'string') {
        return res.status(400).send('Invalid or missing token.');
    }

    try {
        let user: any = null;
        if (isSupabaseConfigured()) {
            const { data, error } = await supabase.from('users').select('id, email, role, is_verified, teacher_access_code_required').eq('verification_token', token).maybeSingle();
            if (!error && data) {
                user = data;
            }
        }

        if (!user) {
            user = await db.get('SELECT id, email, role, is_verified, teacher_access_code_required FROM users WHERE verification_token = ?', token);
        }
        
        if (!user) {
            return res.status(400).send('Invalid or expired verification token.');
        }

        if (isSupabaseConfigured()) {
            await supabase.from('users').update({ is_verified: 1, verification_token: null, email_verification_otp: null, email_verification_expires_at: null, email_verification_attempts: 0 }).eq('id', user.id);
        }
        await db.run('UPDATE users SET is_verified = 1, verification_token = NULL, email_verification_otp = NULL, email_verification_expires_at = NULL, email_verification_attempts = 0 WHERE id = ?', user.id);
        
        if (user.role === 'teacher' && requiresTeacherAccessCode(user)) {
            await ensureTeacherOnboardingsTable();
            const onboarding = await db.get(
                'SELECT status FROM teacher_onboardings WHERE user_id = ?',
                user.id
            );
            if (!onboarding) {
                return res.status(503).send('Teacher activation state is unavailable. Please contact support.');
            }

            if (onboarding.status !== 'activated') {
                const challenge = jwt.sign(
                    {
                        userId: user.id,
                        email: user.email,
                        purpose: 'teacher_access_code',
                        // Ensure a freshly issued challenge differs even when two
                        // verification requests occur within the same second.
                        jti: crypto.randomUUID(),
                    },
                    getJwtSecret(),
                    { expiresIn: '30m' }
                );
                const claims = jwt.decode(challenge) as { exp?: number } | null;
                if (!claims?.exp) {
                    return res.status(500).send('Unable to create activation challenge.');
                }
                const challengeExpiresAt = new Date(claims.exp * 1000).toISOString();

                await db.run(
                    'UPDATE teacher_onboardings SET activation_challenge = ?, challenge_expires_at = ? WHERE user_id = ? AND status = ?',
                    challenge,
                    challengeExpiresAt,
                    user.id,
                    'pending'
                );
                const storedChallenge = await db.get(
                    'SELECT activation_challenge, status FROM teacher_onboardings WHERE user_id = ?',
                    user.id
                );
                if (storedChallenge?.status === 'activated') {
                    return res.redirect('/login?verified=true');
                }
                if (storedChallenge?.activation_challenge !== challenge) {
                    return res.status(503).send('Unable to persist teacher activation challenge. Please request a new verification email.');
                }

                return res.redirect(`/teacher/access-code?challenge=${encodeURIComponent(challenge)}`);
            }
        }

        // Physically redirect the user to /login?verified=true
        res.redirect('/login?verified=true');
    } catch (err: any) {
        console.error('[Auth Error]', err);
        res.status(500).send('Internal server error');
    }
});

// POST /api/auth/teacher/access-code
router.post('/teacher/access-code', authRateLimiter, async (req: Request, res: Response) => {
    const { challenge, code } = req.body;
    if (!challenge || typeof challenge !== 'string' || !code || typeof code !== 'string') {
        return res.status(400).json({ error: 'Missing activation challenge or access code.' });
    }

    try {
        let decoded: any;
        try {
            decoded = jwt.verify(challenge, getJwtSecret()) as any;
        } catch (_) {
            return res.status(400).json({ error: 'Invalid or expired activation challenge. Please request a new verification link.' });
        }

        if (decoded?.purpose !== 'teacher_access_code' || !decoded?.userId) {
            return res.status(400).json({ error: 'Invalid activation challenge.' });
        }

        await ensureTeacherOnboardingsTable();

        let user: any = null;
        if (isSupabaseConfigured()) {
            const { data } = await supabase.from('users').select('id, email, role, is_verified').eq('id', decoded.userId).maybeSingle();
            if (data) user = data;
        }
        if (!user) {
            user = await db.get('SELECT id, email, role, is_verified FROM users WHERE id = ?', decoded.userId);
        }

        if (!user || user.role !== 'teacher') {
            return res.status(403).json({ error: 'Account not eligible for teacher activation.' });
        }

        if (user.is_verified === 0 || user.is_verified === false || user.is_verified === '0') {
            return res.status(403).json({ error: 'Email verification required before activation.' });
        }

        const onboarding = await db.get(
            'SELECT * FROM teacher_onboardings WHERE user_id = ?',
            user.id
        );

        if (!onboarding) {
            return res.status(400).json({ error: 'No pending onboarding record found.' });
        }

        // Idempotency: after activation, harmless retries do not reactivate the account.
        if (onboarding.status === 'activated') {
            return res.json({
                success: true,
                message: 'Account is already activated. You can sign in.'
            });
        }

        // Only the latest persisted challenge is valid. A new verification
        // challenge supersedes previous open tabs, even if their JWT still verifies.
        if (onboarding.activation_challenge !== challenge) {
            return res.status(400).json({ error: 'Activation challenge is invalid or has been superseded.' });
        }
        const challengeExpiry = new Date(onboarding.challenge_expires_at).getTime();
        if (!Number.isFinite(challengeExpiry) || challengeExpiry <= Date.now()) {
            return res.status(400).json({ error: 'Activation challenge has expired. Please request a new verification link.' });
        }

        // Rate limiting failed attempts
        if ((onboarding.attempts || 0) >= 5) {
            return res.status(429).json({ error: 'Too many incorrect attempts. Please contact support or request a new verification link.' });
        }

        const normalizedInput = code.trim().toUpperCase();
        const expectedCode = (process.env.TEACHER_ACCESS_CODE || 'ELORA').trim().toUpperCase();

        const inputBuf = Buffer.from(normalizedInput);
        const expectedBuf = Buffer.from(expectedCode);
        const isMatch = inputBuf.length === expectedBuf.length && crypto.timingSafeEqual(inputBuf, expectedBuf);

        if (!isMatch) {
            // A teacher account is not created unless its access code is
            // correct. Discard the provisional account so a typo cannot leave
            // a verified, permanently unusable account behind.
            if (isSupabaseConfigured()) {
                try {
                    const { error } = await supabase.from('users').delete().eq('id', user.id);
                    if (error) {
                        console.warn('[Teacher Access Code] Profile cleanup warning:', error.message);
                    }
                } catch (cleanupErr: any) {
                    console.warn('[Teacher Access Code] Profile cleanup warning:', cleanupErr?.message || cleanupErr);
                }
            }
            await discardPendingTeacherAccount(user.id);
            return res.status(403).json({
                error: 'Invalid access code. Your teacher account was not created.',
                code: 'TEACHER_SIGNUP_REJECTED',
            });
        }

        // Atomically consume the current challenge along with activation.
        await db.run(
            "UPDATE teacher_onboardings SET status = 'activated', activated_at = CURRENT_TIMESTAMP, activation_challenge = NULL, challenge_expires_at = NULL WHERE user_id = ? AND status = 'pending' AND activation_challenge = ?",
            user.id,
            challenge
        );
        const finalState = await db.get(
            'SELECT status FROM teacher_onboardings WHERE user_id = ?',
            user.id
        );
        if (finalState?.status !== 'activated') {
            return res.status(409).json({ error: 'Activation challenge is no longer current. Please reopen your latest verification link.' });
        }

        const token = jwt.sign({ id: user.id, role: 'teacher', email: user.email }, getJwtSecret(), { expiresIn: '1d' });
        return res.json({
            success: true,
            id: user.id,
            name: user.name,
            email: user.email,
            role: 'teacher',
            token,
            next: 'dashboard',
            message: 'Teacher account activated successfully.'
        });
    } catch (err: any) {
        console.error('[Teacher Access Code Error]', err);
        return res.status(500).json({ error: 'Internal server error' });
    }
});

// GET /api/auth/teacher/challenge-info
router.get('/teacher/challenge-info', async (req: Request, res: Response) => {
    const { challenge } = req.query;
    if (!challenge || typeof challenge !== 'string') {
        return res.status(400).json({ valid: false, error: 'Missing challenge token' });
    }
    try {
        const decoded = jwt.verify(challenge, getJwtSecret()) as any;
        if (decoded?.purpose !== 'teacher_access_code' || !decoded?.userId) {
            return res.status(400).json({ valid: false, error: 'Invalid challenge' });
        }
        await ensureTeacherOnboardingsTable();
        const onboarding = await db.get(
            'SELECT status, activation_challenge, challenge_expires_at FROM teacher_onboardings WHERE user_id = ?',
            decoded.userId
        );
        if (!onboarding) {
            return res.status(400).json({ valid: false, error: 'Teacher onboarding record not found' });
        }
        if (onboarding.status !== 'activated') {
            const challengeExpiry = new Date(onboarding.challenge_expires_at).getTime();
            if (onboarding.activation_challenge !== challenge ||
                !Number.isFinite(challengeExpiry) ||
                challengeExpiry <= Date.now()) {
                return res.status(400).json({ valid: false, error: 'Activation challenge is expired or superseded' });
            }
        }
        return res.json({
            valid: true,
            email: decoded.email,
            status: onboarding.status
        });
    } catch {
        return res.status(400).json({ valid: false, error: 'Expired or invalid challenge' });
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
                const { data, error } = await supabase.from('users').select('id, is_verified').ilike('email', cleanEmail).maybeSingle();
                if (!error && data) user = data;
            } catch (_) {}
        }
        if (!user) {
            try { user = await db.get('SELECT id, is_verified FROM users WHERE LOWER(email) = LOWER(?)', cleanEmail); } catch (_) {}
        }
        if (!user) return res.json({ success: true });
        await ensureUserInApplicationDatabase(user);
        if (user.is_verified === true || user.is_verified === 1 || user.is_verified === '1') {
            return res.status(400).json({ error: 'Email is already verified' });
        }

        const verification_token = crypto.randomBytes(32).toString('hex');
        const email_verification_otp = String(crypto.randomInt(100000, 1000000));
        const email_verification_expires_at = new Date(Date.now() + 10 * 60 * 1000).toISOString();
        if (isSupabaseConfigured()) {
            const { error: updateError } = await supabase.from('users').update({
                verification_token, email_verification_otp, email_verification_expires_at, email_verification_attempts: 0,
            }).eq('id', user.id);
            if (updateError) throw new Error('Unable to persist a new verification code');
        }
        await db.run(
            'UPDATE users SET verification_token = ?, email_verification_otp = ?, email_verification_expires_at = ?, email_verification_attempts = 0 WHERE id = ?',
            verification_token, email_verification_otp, email_verification_expires_at, user.id
        );
        try {
            await sendSignupVerificationOtp(cleanEmail, email_verification_otp);
            return res.json({ success: true });
        } catch (mailErr: any) {
            console.warn('[Auth Resend Verification] Email send failed:', mailErr?.message || mailErr);
            return res.status(503).json({ error: 'Unable to send a new code right now. Please try again shortly.' });
        }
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

        console.log('[Forgot Password Lookup]:', { inputEmail: cleanEmail, foundInSupabase: !!supabaseUser, foundInSqlite: !!sqliteUser });

        const demoUser = DEMO_USERS[cleanEmail];
        const user = supabaseUser || sqliteUser || demoUser;

        if (!user) {
            return res.status(400).json({ error: 'No account found with this email address.' });
        }

        // Generate 6-digit OTP
        const otp = String(crypto.randomInt(100000, 1000000));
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
router.post('/reset-password', authRateLimiter, async (req: Request, res: Response) => {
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
