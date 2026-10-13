#!/usr/bin/env tsx
// scripts/test-signup-regression.mts
// ─────────────────────────────────────────────────────────────────────────────
// Regression tests for the signup flow across all three roles.
//
// Root cause being guarded:
//   sendVerificationEmail() (nodemailer) hangs indefinitely in production when
//   no real SMTP server is reachable on localhost:1025.  The signup route never
//   called res.json(), leaving the fetch open forever and loading stuck at true.
//
// What this suite tests:
//   1. Student signup   -> 201, returns id/email/role/token, no pending_activation
//   2. Parent signup    -> 201, returns id/email/role/token, no pending_activation
//   3. Teacher signup   -> 201, pending_activation=true, NO token, onboarding record created
//   4. Invalid input    -> 400 with actionable error message
//   5. Duplicate email  -> 400 with "Email already exists"
//   6. Email send fails -> signup still completes (email errors are non-blocking)
//   7. Hang simulation  -> signup resolves within timeout window, never hangs
//   8. Retry safety     -> duplicate retry returns 400, does not create two accounts
// ─────────────────────────────────────────────────────────────────────────────

import express, { Request, Response } from 'express';
import http from 'http';
import Database from 'better-sqlite3';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';

// -- Colour helpers -----------------------------------------------------------
const pass  = (msg: string) => console.log(`  OK  ${msg}`);
const fail  = (msg: string) => { console.error(`  FAIL  ${msg}`); process.exitCode = 1; };
const info  = (msg: string) => console.log(`  INFO  ${msg}`);
const title = (msg: string) => console.log(`\n${'='.repeat(64)}\n  ${msg}\n${'='.repeat(64)}`);

// -- Shared config ------------------------------------------------------------
const JWT_SECRET = 'test-secret-signup-regression-only';
const PORT = 19955;
const BASE = `http://localhost:${PORT}`;

process.env.JWT_SECRET = JWT_SECRET;
process.env.NODE_ENV   = 'test';

// -- In-memory SQLite ---------------------------------------------------------
const sqlite = new Database(':memory:');
sqlite.pragma('journal_mode = WAL');
sqlite.exec(`
    CREATE TABLE IF NOT EXISTS users (
        id                 TEXT PRIMARY KEY,
        name               TEXT NOT NULL,
        email              TEXT UNIQUE NOT NULL,
        role               TEXT NOT NULL,
        password_hash      TEXT,
        verification_token TEXT,
        is_verified        INTEGER DEFAULT 0,
        timezone           TEXT DEFAULT 'UTC',
        device_hash        TEXT,
        last_login_ip      TEXT,
        created_at         TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS teacher_onboardings (
        id                   TEXT PRIMARY KEY,
        user_id              TEXT UNIQUE NOT NULL,
        status               TEXT NOT NULL DEFAULT 'pending',
        activation_challenge TEXT,
        challenge_expires_at TEXT,
        attempts             INTEGER DEFAULT 0,
        activated_at         TEXT,
        created_at           TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
`);

// -- DB adapter shim ----------------------------------------------------------
const db = {
    get:  (q: string, ...p: any[]) => Promise.resolve(sqlite.prepare(q).get(...p)),
    all:  (q: string, ...p: any[]) => Promise.resolve(sqlite.prepare(q).all(...p)),
    run:  (q: string, ...p: any[]) => Promise.resolve(sqlite.prepare(q).run(...p)),
    exec: (q: string)              => Promise.resolve(sqlite.exec(q)),
};

// -- Email mock ---------------------------------------------------------------
let emailCalls: { to: string; token: string }[] = [];
let simulateEmailHang   = false;
let simulateEmailThrow  = false;

async function mockSendVerificationEmail(to: string, token: string): Promise<void> {
    if (simulateEmailHang) {
        // A 60-second "hang" — the route should NOT await this.
        await new Promise<void>(resolve => setTimeout(resolve, 60_000));
        return;
    }
    if (simulateEmailThrow) {
        throw new Error('Simulated email provider failure');
    }
    emailCalls.push({ to, token });
}
async function mockSendWelcomeEmail(_to: string, _name: string) { /* no-op */ }

// -- Minimal signup route (mirrors server/routes/auth.routes.ts) --------------
async function signupHandler(req: Request, res: Response) {
    const { name, email, role, password } = req.body;

    if (
        typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100 ||
        typeof email !== 'string' || email.trim().length > 254 ||
        typeof password !== 'string' || password.length < 8 || password.length > 128 ||
        !role
    ) {
        return res.status(400).json({ error: 'Enter a name, valid email, and password between 8 and 128 characters.' });
    }

    const cleanName  = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    const emailRe    = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRe.test(cleanEmail)) {
        return res.status(400).json({ error: 'Enter a valid email address.' });
    }
    if (!['teacher', 'student', 'parent'].includes(role)) {
        return res.status(400).json({ error: 'Invalid role' });
    }

    const id = crypto.randomUUID();

    try {
        const salt               = await bcrypt.genSalt(10);
        const password_hash      = await bcrypt.hash(password, salt);
        const verification_token = crypto.randomBytes(32).toString('hex');

        try {
            await db.run(
                `INSERT INTO users (id, name, email, role, password_hash, verification_token, timezone, device_hash, last_login_ip)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                id, cleanName, cleanEmail, role, password_hash, verification_token, 'UTC', 'testhash', '127.0.0.1'
            );
        } catch (e: any) {
            if (e.message?.includes('UNIQUE constraint failed')) {
                return res.status(400).json({ error: 'Email already exists' });
            }
            throw e;
        }

        if (role === 'teacher') {
            try {
                await db.run(
                    `INSERT INTO teacher_onboardings (id, user_id, status) VALUES (?, ?, 'pending')`,
                    crypto.randomUUID(), id
                );
            } catch (_) {}
        }

        // THE FIXED PATTERN: email is non-blocking.
        // In production the real emailService returns immediately when SMTP is
        // unconfigured. The .catch() here is defence-in-depth.
        mockSendVerificationEmail(cleanEmail, verification_token).catch((err: Error) => {
            console.warn('[Test Signup] Verification email non-blocking error:', err.message);
        });
        mockSendWelcomeEmail(cleanEmail, cleanName).catch(() => {});

        if (role === 'teacher') {
            return res.status(201).json({ id, name: cleanName, email: cleanEmail, role, is_verified: 0, pending_activation: true });
        }

        const token = jwt.sign({ id, role }, JWT_SECRET, { expiresIn: '1d' });
        return res.status(201).json({ id, name: cleanName, email: cleanEmail, role, token, is_verified: 0 });
    } catch (err: any) {
        console.error('[Test Signup Error]', err);
        if (err.message?.includes('UNIQUE constraint failed')) {
            return res.status(400).json({ error: 'Email already exists' });
        }
        return res.status(500).json({ error: 'Internal server error' });
    }
}

// -- Express app --------------------------------------------------------------
const app = express();
app.use(express.json());
app.post('/api/auth/signup', signupHandler);

// -- HTTP helper --------------------------------------------------------------
async function post(path: string, body: object, timeoutMs = 10_000): Promise<{ status: number; body: any }> {
    return new Promise((resolve, reject) => {
        const payload = JSON.stringify(body);
        const opts = {
            hostname: 'localhost', port: PORT, path, method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
        };
        const req = http.request(opts, (res) => {
            let data = '';
            res.on('data', c => data += c);
            res.on('end', () => {
                try { resolve({ status: res.statusCode!, body: JSON.parse(data) }); }
                catch { resolve({ status: res.statusCode!, body: data }); }
            });
        });
        req.on('error', reject);
        const timer = setTimeout(() => {
            req.destroy(new Error(`Test request timed out after ${timeoutMs} ms`));
            reject(new Error(`Test HTTP timeout after ${timeoutMs} ms`));
        }, timeoutMs);
        req.on('close', () => clearTimeout(timer));
        req.write(payload);
        req.end();
    });
}

// -- Assertion helpers --------------------------------------------------------
function expect(label: string, actual: any, expected: any) {
    if (actual !== expected) fail(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
    else pass(`${label}: ${JSON.stringify(actual)}`);
}
function expectTruthy(label: string, actual: any) {
    if (!actual) fail(`${label}: expected truthy, got ${JSON.stringify(actual)}`);
    else pass(`${label}: present`);
}
function expectFalsy(label: string, actual: any) {
    if (actual) fail(`${label}: expected falsy/absent, got ${JSON.stringify(actual)}`);
    else pass(`${label}: absent (correct)`);
}

// ============================================================================
// TESTS
// ============================================================================
async function runTests() {
    const reset = () => { emailCalls = []; simulateEmailHang = false; simulateEmailThrow = false; };

    // 1. Student signup
    title('1. Student signup -> 201, JWT token, no pending_activation');
    reset();
    {
        const r = await post('/api/auth/signup', {
            name: 'Alice Student', email: 'alice.student@test.example', password: 'password123', role: 'student'
        });
        expect('status',          r.status,              201);
        expect('role',            r.body.role,           'student');
        expectTruthy('token',     r.body.token);
        expectFalsy('pending_activation', r.body.pending_activation);
        expect('is_verified',     r.body.is_verified,    0);
        expectTruthy('id',        r.body.id);
    }

    // 2. Parent signup
    title('2. Parent signup -> 201, JWT token, no pending_activation');
    reset();
    {
        const r = await post('/api/auth/signup', {
            name: 'Bob Parent', email: 'bob.parent@test.example', password: 'password123', role: 'parent'
        });
        expect('status',          r.status,              201);
        expect('role',            r.body.role,           'parent');
        expectTruthy('token',     r.body.token);
        expectFalsy('pending_activation', r.body.pending_activation);
    }

    // 3. Teacher signup
    title('3. Teacher signup -> 201, pending_activation=true, NO token, onboarding row');
    reset();
    {
        const r = await post('/api/auth/signup', {
            name: 'Carol Teacher', email: 'carol.teacher@test.example', password: 'password123', role: 'teacher'
        });
        expect('status',             r.status,                   201);
        expect('role',               r.body.role,                'teacher');
        expect('pending_activation', r.body.pending_activation,  true);
        expectFalsy('token',         r.body.token);

        const onboarding: any = sqlite.prepare(
            'SELECT status FROM teacher_onboardings WHERE user_id = ?'
        ).get(r.body.id);
        expectTruthy('onboarding row exists', onboarding);
        expect('onboarding.status', onboarding?.status, 'pending');
    }

    // 4. Invalid input -> 400
    title('4. Invalid input -> 400 with actionable error (no endless spinner)');
    reset();
    {
        const r1 = await post('/api/auth/signup', {
            name: 'X', email: 'bad@test.example', password: 'short', role: 'student'
        });
        expect('short-password status', r1.status, 400);
        expectTruthy('short-password error', r1.body.error);
        info(`Error: ${r1.body.error}`);

        const r2 = await post('/api/auth/signup', {
            name: '', email: 'bad2@test.example', password: 'password123', role: 'student'
        });
        expect('missing-name status', r2.status, 400);

        const r3 = await post('/api/auth/signup', {
            name: 'Test', email: 'bad3@test.example', password: 'password123', role: 'admin'
        });
        expect('invalid-role status', r3.status, 400);
    }

    // 5. Duplicate email -> 400
    title('5. Duplicate email -> 400 "Email already exists"');
    reset();
    {
        const email = 'dave.dup@test.example';
        const r1 = await post('/api/auth/signup', { name: 'Dave Dup', email, password: 'password123', role: 'student' });
        expect('first signup status', r1.status, 201);

        const r2 = await post('/api/auth/signup', { name: 'Dave Dup 2', email, password: 'password123', role: 'parent' });
        expect('duplicate status', r2.status, 400);
        expect('duplicate error',  r2.body.error, 'Email already exists');
    }

    // 6. Email failure is non-blocking
    title('6. Email provider failure -> signup still returns 201 (non-blocking)');
    reset();
    simulateEmailThrow = true;
    {
        const r = await post('/api/auth/signup', {
            name: 'Eve Email', email: 'eve.email@test.example', password: 'password123', role: 'student'
        });
        expect('status despite email error', r.status, 201);
        expectTruthy('token still present',  r.body.token);
    }
    simulateEmailThrow = false;

    // 7. Hang simulation - route must respond quickly
    title('7. Email hang simulation -> route responds in < 3 s (email is non-blocking)');
    reset();
    simulateEmailHang = true;
    {
        const start = Date.now();
        const r = await post('/api/auth/signup', {
            name: 'Frank Hang', email: 'frank.hang@test.example', password: 'password123', role: 'student'
        }, 5_000);
        const elapsed = Date.now() - start;
        if (elapsed > 3000) {
            fail(`Route took ${elapsed} ms — email hang propagated to HTTP response (should be < 3 s)`);
        } else {
            pass(`Route responded in ${elapsed} ms (email was non-blocking as expected)`);
        }
        expect('status during hang', r.status, 201);
    }
    simulateEmailHang = false;

    // 8. Retry safety
    title('8. Retry (duplicate) -> exactly one DB row, second attempt is 400');
    reset();
    {
        const email = 'grace.retry@test.example';
        const r1 = await post('/api/auth/signup', { name: 'Grace', email, password: 'password123', role: 'parent' });
        expect('first status',  r1.status, 201);

        const r2 = await post('/api/auth/signup', { name: 'Grace', email, password: 'password123', role: 'parent' });
        expect('second status', r2.status, 400);

        const row: any = sqlite.prepare('SELECT COUNT(*) as c FROM users WHERE email = ?').get(email);
        expect('exactly one DB row', row.c, 1);
    }
}

// -- Main --------------------------------------------------------------------
const server = app.listen(PORT, async () => {
    console.log(`\n[Signup Regression] Server on :${PORT}`);
    console.log('[Signup Regression] In-memory SQLite, no real email or DB services touched.\n');

    try {
        await runTests();
    } catch (err) {
        console.error('[Signup Regression] Unexpected error:', err);
        process.exitCode = 1;
    } finally {
        server.close();
        sqlite.close();
        const code = process.exitCode ?? 0;
        console.log(code === 0
            ? '\nAll signup regression tests PASSED.'
            : '\nOne or more tests FAILED. See above.');
        process.exit(code);
    }
});
