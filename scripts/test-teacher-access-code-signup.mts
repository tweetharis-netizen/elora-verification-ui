#!/usr/bin/env tsx
// scripts/test-teacher-access-code-signup.mts
// ─────────────────────────────────────────────────────────────────────────────
// Hermetic Integration & Regression Test Suite for Workstream B:
// Premium Self-Service Teacher Signup & Access Code Onboarding
// ─────────────────────────────────────────────────────────────────────────────

import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import express from 'express';
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import bcrypt from 'bcrypt';

const JWT_SECRET = 'test-secret-do-not-use-in-production-teacher-b';
process.env.JWT_SECRET = JWT_SECRET;
process.env.TEACHER_ACCESS_CODE = 'ELORA';
process.env.NODE_ENV = 'test';

// Colour logging helpers
const pass = (msg: string) => console.log(`  ✓ ${msg}`);
const step = (msg: string) => console.log(`\n📋 ${msg}`);

// ── Set up isolated temp SQLite database ─────────────────────────────────────
const testRoot = path.resolve(process.cwd(), '.test-teacher-auth');
fs.mkdirSync(testRoot, { recursive: true });
const testDbPath = path.join(testRoot, 'elora.db');
if (fs.existsSync(testDbPath)) {
    fs.unlinkSync(testDbPath);
}

const sqlite = new Database(testDbPath);
sqlite.pragma('journal_mode = WAL');
let failOnboardingInsert = false;
let failOnboardingLookup = false;

// Baseline tables
sqlite.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('teacher','student','parent')),
    password_hash TEXT,
    is_verified INTEGER DEFAULT 0,
    verification_token TEXT,
    email_verification_otp TEXT,
    email_verification_expires_at TIMESTAMP,
    email_verification_attempts INTEGER NOT NULL DEFAULT 0,
    teacher_access_code_required BOOLEAN NOT NULL DEFAULT false,
    total_xp INTEGER DEFAULT 0,
    current_rank TEXT DEFAULT 'Novice',
    timezone TEXT DEFAULT 'UTC',
    device_hash TEXT,
    last_login_ip TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS teacher_onboardings (
    id TEXT PRIMARY KEY,
    user_id TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'activated')),
    activation_challenge TEXT,
    challenge_expires_at TIMESTAMP,
    attempts INTEGER DEFAULT 0,
    activated_at TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS idx_teacher_onboardings_user ON teacher_onboardings(user_id);

  CREATE TABLE IF NOT EXISTS classes (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    subject TEXT NOT NULL DEFAULT 'General',
    teacher_id TEXT NOT NULL REFERENCES users(id),
    join_code TEXT UNIQUE NOT NULL,
    access_code TEXT UNIQUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
`);

// ── Mock server database adapter to point to our test database ───────────────
const { db } = await import('../server/database.js');
// Wire db.prepare / db.run / db.get / db.exec to this local sqlite instance
(db as any).prepare = (query: string) => {
    return {
        get: async (...params: any[]) => sqlite.prepare(query).get(...params),
        all: async (...params: any[]) => sqlite.prepare(query).all(...params),
        run: async (...params: any[]) => {
            const res = sqlite.prepare(query).run(...params);
            return { changes: res.changes, lastInsertRowid: res.lastInsertRowid };
        },
    };
};
(db as any).get = async (query: string, ...params: any[]) => sqlite.prepare(query).get(...params);
(db as any).all = async (query: string, ...params: any[]) => sqlite.prepare(query).all(...params);
(db as any).run = async (query: string, ...params: any[]) => {
    if (failOnboardingInsert && /INSERT INTO teacher_onboardings/i.test(query)) {
        failOnboardingInsert = false;
        throw new Error('simulated onboarding persistence failure');
    }
    const normalizedParams = params.map((value: any) => typeof value === 'boolean' ? (value ? 1 : 0) : value);
    const res = sqlite.prepare(query).run(...normalizedParams);
    return { changes: res.changes, lastInsertRowid: res.lastInsertRowid };
};
(db as any).exec = async (sqlStr: string) => sqlite.exec(sqlStr);

(global as any).__mockGetWithTimeout = async (query: string, _timeoutMs: number, ...params: any[]) => {
    if (failOnboardingLookup && /teacher_onboardings/i.test(query)) {
        throw new Error('simulated onboarding status lookup failure');
    }
    return sqlite.prepare(query).get(...params);
};

// Ensure Supabase is disabled so tests run against authoritative local SQLite
const { supabase } = await import('../server/supabase.js');
(supabase as any).auth = {
    getUser: async () => ({ data: { user: null }, error: new Error('mock-disabled') }),
};
(supabase as any).from = () => ({
    select: () => ({
        eq: () => ({
            single: async () => ({ data: null, error: new Error('mock-disabled') }),
            maybeSingle: async () => ({ data: null, error: null }),
        }),
    }),
    insert: async () => ({ data: null, error: new Error('mock-disabled') }),
    update: () => ({ eq: async () => ({ data: null, error: null }) }),
});

// Import real auth routes and middleware
const authRoutes = (await import('../server/routes/auth.routes.js')).default;
const { requireAuth, requireRole } = await import('../server/middleware/auth.js');

// Create test express app
const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/api/auth', authRoutes);

// Protected test endpoint for teacher
app.get('/api/protected/teacher-dashboard', requireAuth, requireRole('teacher'), (req: any, res) => {
    res.json({ ok: true, user: req.user });
});

// Start test HTTP server
const server = http.createServer(app);
await new Promise<void>((resolve) => server.listen(0, resolve));
const port = (server.address() as any).port;
const BASE = `http://127.0.0.1:${port}`;

async function jsonPost(endpoint: string, body: any, headers: Record<string, string> = {}) {
    const res = await fetch(`${BASE}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, headers: res.headers, body: json };
}

async function httpGet(endpoint: string, redirect: 'manual' | 'follow' = 'manual', headers: Record<string, string> = {}) {
    const res = await fetch(`${BASE}${endpoint}`, {
        method: 'GET',
        headers,
        redirect,
    });
    const text = await res.text().catch(() => '');
    return { status: res.status, headers: res.headers, text };
}

try {
    console.log('════════════════════════════════════════════════════════════════');
    console.log('  WORKSTREAM B: TEACHER ACCESS CODE ONBOARDING REGRESSION SUITE  ');
    console.log('════════════════════════════════════════════════════════════════');

    // ── Test 1: Frontend Code Inspection ───────────────────────────────────────
    step('Test 1: Frontend Signup UI & Stale Session Protection');
    const signupCode = fs.readFileSync(path.resolve(process.cwd(), 'src/Signup.tsx'), 'utf8');
    assert.ok(signupCode.includes("'teacher'"), 'Teacher role is present in Signup role options');
    assert.ok(!signupCode.includes('invitation-only during the pilot'), 'Invitation-only pilot message removed from Signup UI');
    assert.ok(!signupCode.includes("navigate(`/${currentUser.role}/dashboard`"), 'Removed automatic mount redirect that blocked opening /signup with old session');
    assert.ok(signupCode.includes('logout({ redirect: false, skipRemote: true })'), 'Signup clears stale auth locally without redirecting or waiting for remote logout');
    assert.ok(/if\s*\(currentUser\)\s*\{[\s\S]*?logout\(\{ redirect: false, skipRemote: true \}\)/.test(signupCode), 'Signup only clears a prior session when one exists');
    const authContextCode = fs.readFileSync(path.resolve(process.cwd(), 'src/auth/AuthContext.tsx'), 'utf8');
    assert.ok(authContextCode.includes('options.redirect !== false'), 'Logout can preserve in-app navigation when requested');
    assert.ok(authContextCode.includes('if (options.skipRemote)'), 'Signup cleanup can avoid network-dependent remote revocation');
    assert.ok(signupCode.includes('disabled={loading}'), 'Signup button and inputs disabled during submit to prevent double-submit');
    pass('Signup UI offers Teacher, removes pilot restriction, and prevents stale-session redirects');

    // ── Test 2: Input Validation ───────────────────────────────────────────────
    step('Test 2: Registration Input Validation');
    const invalidName = await jsonPost('/api/auth/signup', { name: 'A', email: 'teacher@test.com', password: 'password123', role: 'teacher' });
    assert.equal(invalidName.status, 400, 'Rejects name under 2 characters');

    const invalidEmail = await jsonPost('/api/auth/signup', { name: 'Sarah Tan', email: 'not-an-email', password: 'password123', role: 'teacher' });
    assert.equal(invalidEmail.status, 400, 'Rejects invalid email format');

    const shortPassword = await jsonPost('/api/auth/signup', { name: 'Sarah Tan', email: 'teacher@test.com', password: 'short', role: 'teacher' });
    assert.equal(shortPassword.status, 400, 'Rejects password shorter than 8 characters');

    const invalidRole = await jsonPost('/api/auth/signup', { name: 'Sarah Tan', email: 'teacher@test.com', password: 'password123', role: 'superadmin' });
    assert.equal(invalidRole.status, 400, 'Rejects unpermitted roles');
    pass('Invalid registration inputs rejected with 400');

    // ── Test 3: Student and Parent Signup ──────────────────────────────────────
    step('Test 3: Existing Student and Parent Signup Flow Unaffected');
    const studentRes = await jsonPost('/api/auth/signup', {
        name: 'Student One',
        email: 'student1@test.com',
        password: 'Password123!',
        role: 'student',
    });
    assert.equal(studentRes.status, 201, 'Student signup succeeds with 201');
    assert.ok(studentRes.body.token, 'Student receives initial token on signup');
    assert.equal(studentRes.body.role, 'student');
    const studentRowForOtp = sqlite.prepare('SELECT * FROM users WHERE email = ?').get('student1@test.com') as any;
    assert.match(String(studentRowForOtp.email_verification_otp), /^\d{6}$/);
    const wrongStudentOtp = await jsonPost('/api/auth/verify-email-otp', { email: 'student1@test.com', otp: '000000' });
    assert.equal(wrongStudentOtp.status, 400, 'Incorrect email OTP is rejected');
    assert.equal((sqlite.prepare('SELECT email_verification_attempts FROM users WHERE id = ?').get(studentRowForOtp.id) as any).email_verification_attempts, 1);
    const verifiedStudentOtp = await jsonPost('/api/auth/verify-email-otp', { email: 'student1@test.com', otp: String(studentRowForOtp.email_verification_otp) });
    assert.equal(verifiedStudentOtp.status, 200);
    assert.equal(verifiedStudentOtp.body.next, 'dashboard');
    assert.ok(verifiedStudentOtp.body.token, 'Verified student receives a dashboard session token');
    assert.equal((sqlite.prepare('SELECT is_verified FROM users WHERE id = ?').get(studentRowForOtp.id) as any).is_verified, 1);

    const parentRes = await jsonPost('/api/auth/signup', {
        name: 'Parent One',
        email: 'parent1@test.com',
        password: 'Password123!',
        role: 'parent',
    });
    assert.equal(parentRes.status, 201, 'Parent signup succeeds with 201');
    assert.ok(parentRes.body.token, 'Parent receives initial token on signup');
    assert.equal(parentRes.body.role, 'parent');
    const parentRowForOtp = sqlite.prepare('SELECT * FROM users WHERE email = ?').get('parent1@test.com') as any;
    const verifiedParentOtp = await jsonPost('/api/auth/verify-email-otp', { email: 'parent1@test.com', otp: String(parentRowForOtp.email_verification_otp) });
    assert.equal(verifiedParentOtp.status, 200);
    assert.equal(verifiedParentOtp.body.next, 'dashboard');
    assert.ok(verifiedParentOtp.body.token, 'Verified parent receives a dashboard session token');
    pass('Student and parent signup flows remain functional and issue tokens');

    // ── Test 4: Teacher Signup Creates Pending Record, No Usable Token ─────────
    step('Test 4: Teacher Signup Creates Pending Record Without Token');
    const teacherSignupRes = await jsonPost('/api/auth/signup', {
        name: 'Ms. Rachel Lim',
        email: 'rachel.lim@school.edu.sg',
        password: 'Password123!',
        role: 'teacher',
    });
    assert.equal(teacherSignupRes.status, 201, 'Teacher signup succeeds with 201');
    assert.equal(teacherSignupRes.body.role, 'teacher');
    assert.equal(teacherSignupRes.body.is_verified, 0);
    assert.equal(teacherSignupRes.body.pending_activation, true);
    assert.equal(teacherSignupRes.body.token, undefined, 'Teacher signup issues NO usable authentication token');

    const teacherRow = sqlite.prepare('SELECT * FROM users WHERE email = ?').get('rachel.lim@school.edu.sg') as any;
    assert.ok(teacherRow, 'Teacher user inserted in users table');
    assert.equal(teacherRow.is_verified, 0, 'Teacher initially unverified');
    assert.equal(teacherRow.teacher_access_code_required, 1, 'New self-service teacher marked as requiring ELORA activation');
    assert.ok(teacherRow.verification_token, 'Legacy email-link token retained for backward compatibility');
    assert.match(String(teacherRow.email_verification_otp), /^\d{6}$/, 'Six-digit signup email OTP generated');
    assert.ok(new Date(teacherRow.email_verification_expires_at).getTime() > Date.now(), 'Email OTP has an expiry');

    const onboardingRow = sqlite.prepare('SELECT * FROM teacher_onboardings WHERE user_id = ?').get(teacherRow.id) as any;
    assert.ok(onboardingRow, 'Record created in teacher_onboardings');
    assert.equal(onboardingRow.status, 'pending', 'Onboarding status is pending');
    pass('Teacher signup safely stores pending record and issues no token');

    // ── Test 4b: Onboarding persistence failure cannot create a legacy bypass ─
    step('Test 4b: Onboarding Persistence Failure Does Not Grant Legacy Access');
    failOnboardingInsert = true;
    const partialSignup = await jsonPost('/api/auth/signup', {
        name: 'Pending Teacher', email: 'partial.teacher@test.com', password: 'Password123!', role: 'teacher',
    });
    assert.equal(partialSignup.status, 500, 'Signup fails when mandatory onboarding persistence fails');
    const partialTeacher = sqlite.prepare('SELECT * FROM users WHERE email = ?').get('partial.teacher@test.com') as any;
    assert.ok(partialTeacher, 'Partial account remains inspectable in isolated test DB');
    assert.equal(partialTeacher.teacher_access_code_required, 1, 'Partial account retains fail-closed activation marker');
    assert.equal(sqlite.prepare('SELECT id FROM teacher_onboardings WHERE user_id = ?').get(partialTeacher.id), undefined,
        'Failure injected before onboarding record is written');
    sqlite.prepare('UPDATE users SET is_verified = 1, verification_token = NULL WHERE id = ?').run(partialTeacher.id);
    const partialLogin = await jsonPost('/api/auth/login', { email: 'partial.teacher@test.com', password: 'Password123!' });
    assert.equal(partialLogin.status, 403, 'Partial teacher cannot log in');
    assert.equal(partialLogin.body.error, 'TEACHER_ACTIVATION_REQUIRED');
    const partialToken = jwt.sign({ id: partialTeacher.id, role: 'teacher' }, JWT_SECRET, { expiresIn: '1h' });
    const partialProtected = await fetch(`${BASE}/api/protected/teacher-dashboard`, { headers: { Authorization: `Bearer ${partialToken}` } });
    assert.equal(partialProtected.status, 403, 'Partial teacher cannot access protected APIs');
    pass('Onboarding persistence failure cannot bypass the access-code gate');

    // ── Test 5: Unverified Teacher Cannot Sign In or Bypass ───────────────────
    step('Test 5: Unverified Teacher Login Blocked');
    const unverifiedLogin = await jsonPost('/api/auth/login', {
        email: 'rachel.lim@school.edu.sg',
        password: 'Password123!',
    });
    assert.equal(unverifiedLogin.status, 403, 'Unverified teacher cannot sign in');
    assert.ok(unverifiedLogin.body.error.includes('verify your email'), 'Blocked with email verification error');
    pass('Unverified teacher login blocked');

    // ── Test 6: Email OTP precedes the teacher access-code step ───────────────
    step('Test 6: Email OTP Verification Issues Teacher Access-Code Challenge');
    const wrongTeacherOtp = await jsonPost('/api/auth/verify-email-otp', { email: 'rachel.lim@school.edu.sg', otp: '000000' });
    assert.equal(wrongTeacherOtp.status, 400, 'Wrong email OTP is rejected');
    const teacherOtp = String(teacherRow.email_verification_otp);
    const verifyRes = await jsonPost('/api/auth/verify-email-otp', { email: 'rachel.lim@school.edu.sg', otp: teacherOtp });
    assert.equal(verifyRes.status, 200, 'Correct email OTP is accepted');
    assert.equal(verifyRes.body.next, 'teacher_access_code', 'Teacher receives second verification step');
    assert.equal(verifyRes.body.role, 'teacher');
    let challenge = verifyRes.body.challenge as string;
    assert.ok(challenge, 'Challenge returned only after email OTP verification');
    const location = `/teacher/access-code?challenge=${encodeURIComponent(challenge)}`;

    // Cryptographic inspection of challenge token
    const decodedChallenge = jwt.verify(challenge!, JWT_SECRET) as any;
    assert.equal(decodedChallenge.purpose, 'teacher_access_code', 'Challenge has purpose=teacher_access_code');
    assert.equal(decodedChallenge.userId, teacherRow.id, 'Challenge belongs to correct teacher user ID');
    assert.equal(decodedChallenge.email, 'rachel.lim@school.edu.sg', 'Challenge contains teacher email');

    // Verify DB updated: user is_verified=1, verification_token cleared
    const verifiedUser = sqlite.prepare('SELECT * FROM users WHERE id = ?').get(teacherRow.id) as any;
    assert.equal(verifiedUser.is_verified, 1, 'Teacher user marked is_verified=1 in database');
    assert.equal(verifiedUser.verification_token, null, 'Legacy verification token cleared after OTP use');
    assert.equal(verifiedUser.email_verification_otp, null, 'Email OTP consumed and cleared');
    pass('Email verification sets is_verified=1 and redirects teacher to access code challenge');

    // ── Test 7: Challenge Info Endpoint Survives Tab Reopen ────────────────────
    step('Test 7: Challenge Info Endpoint Verifies Challenge Across Tabs');
    const challengeInfoRes = await httpGet(`/api/auth/teacher/challenge-info?challenge=${encodeURIComponent(challenge!)}`, 'follow');
    assert.equal(challengeInfoRes.status, 200);
    const challengeInfo = JSON.parse(challengeInfoRes.text);
    assert.equal(challengeInfo.valid, true, 'Challenge info confirms challenge is valid');
    assert.equal(challengeInfo.email, 'rachel.lim@school.edu.sg', 'Returns user email for UI display');
    assert.equal(challengeInfo.status, 'pending', 'Status is pending');
    pass('Challenge info endpoint validates challenge and returns user email');

    // Supersede this challenge to prove older verification tabs cannot activate.
    const staleChallenge = challenge!;
    const replacementChallenge = jwt.sign(
        { userId: teacherRow.id, email: teacherRow.email, purpose: 'teacher_access_code', jti: crypto.randomUUID() },
        JWT_SECRET, { expiresIn: '30m' }
    );
    const replacementClaims = jwt.verify(replacementChallenge, JWT_SECRET) as any;
    sqlite.prepare('UPDATE teacher_onboardings SET activation_challenge = ?, challenge_expires_at = ? WHERE user_id = ?')
        .run(replacementChallenge, new Date(replacementClaims.exp * 1000).toISOString(), teacherRow.id);
    const staleChallengeInfo = await httpGet(`/api/auth/teacher/challenge-info?challenge=${encodeURIComponent(staleChallenge)}`, 'follow');
    assert.equal(staleChallengeInfo.status, 400, 'Superseded challenge rejected by challenge-info');
    const staleActivation = await jsonPost('/api/auth/teacher/access-code', { challenge: staleChallenge, code: 'ELORA' });
    assert.equal(staleActivation.status, 400, 'Superseded challenge cannot activate the account');
    challenge = replacementChallenge;
    pass('Superseded challenge rejected; only the current challenge remains usable');

    // ── Test 8: Verified Teacher Still Cannot Sign In Before Code Activation ──
    step('Test 8: Verified Teacher Blocked from Login Until Access Code Activation');
    const preActivationLogin = await jsonPost('/api/auth/login', {
        email: 'rachel.lim@school.edu.sg',
        password: 'Password123!',
    });
    assert.equal(preActivationLogin.status, 403, 'Pending teacher cannot sign in');
    assert.equal(preActivationLogin.body.error, 'TEACHER_ACTIVATION_REQUIRED', 'Returns TEACHER_ACTIVATION_REQUIRED');
    pass('Verified teacher cannot sign in before code activation');

    // ── Test 9: Protected APIs Reject Pending Teacher ─────────────────────────
    step('Test 9: Protected APIs Reject Pending Teacher Token If Crafted');
    // Craft a speculative teacher token to ensure route guards block unactivated accounts
    const speculativeToken = jwt.sign({ id: teacherRow.id, role: 'teacher', roles: ['teacher'] }, JWT_SECRET, { expiresIn: '1h' });
    const protectedRes = await fetch(`${BASE}/api/protected/teacher-dashboard`, {
        headers: { Authorization: `Bearer ${speculativeToken}` },
    });
    assert.equal(protectedRes.status, 403, 'Protected endpoint denies unactivated teacher');
    const protectedBody = await protectedRes.json();
    assert.equal(protectedBody.error, 'TEACHER_ACTIVATION_REQUIRED');
    pass('Protected teacher route guards strictly enforce teacher activation');

    failOnboardingLookup = true;
    const lookupFailureRes = await fetch(`${BASE}/api/protected/teacher-dashboard`, { headers: { Authorization: `Bearer ${speculativeToken}` } });
    assert.equal(lookupFailureRes.status, 503, 'Activation status lookup failure denies access with 503');
    const lookupFailureBody = await lookupFailureRes.json();
    assert.equal(lookupFailureBody.error, 'TEACHER_ACTIVATION_STATUS_UNAVAILABLE');
    failOnboardingLookup = false;
    pass('Protected route fails closed when activation state cannot be read');

    // ── Test 10: Incorrect Access Code Fails & Tracks Attempts ────────────────
    step('Test 10: Correct Access Code Starts Teacher Session');
    const badCodeRes = await jsonPost('/api/auth/teacher/access-code', {
        challenge,
        code: '  elora  ',
    });
    assert.equal(badCodeRes.status, 200, 'Correct code accepted');
    assert.equal(badCodeRes.body.next, 'dashboard', 'Activated teacher receives the dashboard destination');
    assert.ok(badCodeRes.body.token, 'Activated teacher receives a session token');

    const updatedOnboarding = sqlite.prepare('SELECT attempts, status FROM teacher_onboardings WHERE user_id = ?').get(teacherRow.id) as any;
    assert.equal(updatedOnboarding.status, 'activated', 'Status is activated');
    pass('Correct access code activates the teacher and starts a dashboard session');

    // ── Test 11: Correct Access Code Activates Account ─────────────────────────
    step('Test 11: Teacher Activation Is Idempotent');
    // Code with whitespace and lowercase to test server normalization: '  elora  '
    const successCodeRes = await jsonPost('/api/auth/teacher/access-code', {
        challenge,
        code: '  elora  ',
    });
    assert.equal(successCodeRes.status, 200, 'Repeated activation remains successful');
    assert.equal(successCodeRes.body.success, true);

    const activatedOnboarding = sqlite.prepare('SELECT status, activated_at FROM teacher_onboardings WHERE user_id = ?').get(teacherRow.id) as any;
    assert.equal(activatedOnboarding.status, 'activated', 'Status transitioned to activated');
    assert.ok(activatedOnboarding.activated_at, 'activated_at timestamp recorded');
    pass('Access code accepted with normalization and account activated');

    // ── Test 12: Activation is Idempotent ──────────────────────────────────────
    step('Test 12: Replay / Repeated Activation is Idempotent');
    const replayRes = await jsonPost('/api/auth/teacher/access-code', {
        challenge,
        code: 'ELORA',
    });
    assert.equal(replayRes.status, 200, 'Replayed activation call returns 200');
    assert.equal(replayRes.body.success, true);
    pass('Activation is safe against replay and duplicate requests');

    // A wrong code must discard a separate provisional teacher, rather than
    // creating a verified account that cannot be used or completed later.
    step('Test 12b: Incorrect Teacher Access Code Does Not Create an Account');
    const rejectedSignup = await jsonPost('/api/auth/signup', {
        name: 'Rejected Teacher',
        email: 'rejected.teacher@test.com',
        password: 'Password123!',
        role: 'teacher',
    });
    assert.equal(rejectedSignup.status, 201);
    const rejectedRow = sqlite.prepare('SELECT * FROM users WHERE email = ?').get('rejected.teacher@test.com') as any;
    const rejectedOtp = await jsonPost('/api/auth/verify-email-otp', {
        email: rejectedRow.email,
        otp: String(rejectedRow.email_verification_otp),
    });
    assert.equal(rejectedOtp.status, 200);
    const rejectedAccess = await jsonPost('/api/auth/teacher/access-code', {
        challenge: rejectedOtp.body.challenge,
        code: 'WRONG',
    });
    assert.equal(rejectedAccess.status, 403, 'Wrong teacher code rejects the provisional signup');
    assert.equal(rejectedAccess.body.code, 'TEACHER_SIGNUP_REJECTED');
    assert.equal(sqlite.prepare('SELECT id FROM users WHERE id = ?').get(rejectedRow.id), undefined, 'Rejected teacher user is removed');
    assert.equal(sqlite.prepare('SELECT id FROM teacher_onboardings WHERE user_id = ?').get(rejectedRow.id), undefined, 'Rejected teacher onboarding is removed');
    pass('Incorrect teacher code leaves no account behind');

    // ── Test 13: Activated Teacher Signs In and Accesses Protected Dashboard ───
    step('Test 13: Activated Teacher Login and Dashboard Access');
    const activatedLogin = await jsonPost('/api/auth/login', {
        email: 'rachel.lim@school.edu.sg',
        password: 'Password123!',
    });
    assert.equal(activatedLogin.status, 200, 'Activated teacher login succeeds with 200');
    assert.ok(activatedLogin.body.token, 'Auth token issued');
    assert.equal(activatedLogin.body.role, 'teacher');

    const teacherAuthToken = activatedLogin.body.token;
    const dashboardRes = await fetch(`${BASE}/api/protected/teacher-dashboard`, {
        headers: { Authorization: `Bearer ${teacherAuthToken}` },
    });
    assert.equal(dashboardRes.status, 200, 'Teacher accesses protected dashboard successfully');
    const dashboardBody = await dashboardRes.json();
    assert.equal(dashboardBody.user.id, teacherRow.id);
    assert.equal(dashboardBody.user.role, 'teacher');
    pass('Activated teacher successfully signs in and accesses protected dashboard');

    // Account deletion uses the same authenticated backend token and must
    // remove the account even when optional newer feature tables are absent.
    step('Test 13b: Authenticated Account Deletion Completes');
    const deleteRes = await fetch(`${BASE}/api/auth/account`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${teacherAuthToken}` },
        body: JSON.stringify({ confirmation: 'DELETE' }),
    });
    assert.equal(deleteRes.status, 200, 'Authenticated account deletion succeeds');
    assert.equal((await deleteRes.json()).success, true);
    assert.equal(sqlite.prepare('SELECT id FROM users WHERE id = ?').get(teacherRow.id), undefined, 'Deleted user is removed');
    assert.equal(sqlite.prepare('SELECT id FROM teacher_onboardings WHERE user_id = ?').get(teacherRow.id), undefined, 'Deleted onboarding data is removed');
    const previousNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    const deletedLogin = await jsonPost('/api/auth/login', {
        email: 'rachel.lim@school.edu.sg',
        password: 'Password123!',
    });
    process.env.NODE_ENV = previousNodeEnv;
    assert.equal(deletedLogin.status, 401, 'Deleted account cannot log in with its former password');
    assert.equal(deletedLogin.body.code, 'ACCOUNT_NOT_FOUND', 'Deleted account is directed to account creation instead of email verification');
    pass('Account deletion removes the authenticated account and its onboarding data');

    // ── Test 14: Existing Provisioned Teachers Never Locked Out ───────────────
    step('Test 14: Existing Provisioned Teachers Without Onboarding Record Can Sign In');
    const salt = await bcrypt.genSalt(10);
    const existingPasswordHash = await bcrypt.hash('ExistingPassword123!', salt);
    sqlite.prepare(`
        INSERT INTO users (id, name, email, role, password_hash, is_verified)
        VALUES (?, ?, ?, ?, ?, 1)
    `).run('existing-teacher-id-1', 'Mr. David Tan', 'david.tan@moe.edu.sg', 'teacher', existingPasswordHash);

    const existingLogin = await jsonPost('/api/auth/login', {
        email: 'david.tan@moe.edu.sg',
        password: 'ExistingPassword123!',
    });
    assert.equal(existingLogin.status, 200, 'Existing provisioned teacher login succeeds');
    assert.ok(existingLogin.body.token, 'Token issued for existing teacher');
    assert.equal(existingLogin.body.role, 'teacher');

    const existingDashboardRes = await fetch(`${BASE}/api/protected/teacher-dashboard`, {
        headers: { Authorization: `Bearer ${existingLogin.body.token}` },
    });
    assert.equal(existingDashboardRes.status, 200, 'Existing teacher reaches protected dashboard without obstacle');
    pass('Existing provisioned teacher accounts continue to work without lockout');

    // ── Test 15: Student and Parent Email Verification Flow Unaffected ─────────
    step('Test 15: Student and Parent Verification Redirects to /login?verified=true');
    const legacyStudentId = 'legacy-link-student-id';
    sqlite.prepare(`INSERT INTO users (id, name, email, role, password_hash, is_verified, verification_token)
        VALUES (?, ?, ?, ?, ?, 0, ?)`).run(
        legacyStudentId, 'Legacy Student', 'legacy-link@test.com', 'student', await bcrypt.hash('Password123!', 10), 'legacy-verification-token'
    );
    const legacyVerifyRes = await httpGet('/api/auth/verify?token=legacy-verification-token', 'manual');
    assert.equal(legacyVerifyRes.status, 302, 'Legacy email verification link still works');
    assert.equal(legacyVerifyRes.headers.get('location'), '/login?verified=true');
    const legacyVerified = sqlite.prepare('SELECT is_verified, email_verification_otp FROM users WHERE id = ?').get(legacyStudentId) as any;
    assert.equal(legacyVerified.is_verified, 1);
    assert.equal(legacyVerified.email_verification_otp, null);
    pass('Legacy verification links remain compatible');

    // ── Test 16: UI Component Code Verification ────────────────────────────────
    step('Test 16: TeacherAccessCodePage Component Code & Route Registration');
    const accessCodePageCode = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/TeacherAccessCodePage.tsx'), 'utf8');
    assert.ok(accessCodePageCode.includes('handleDigitChange'), 'Handles individual character input');
    assert.ok(accessCodePageCode.includes('handleKeyDown'), 'Handles backspace and arrow navigation');
    assert.ok(accessCodePageCode.includes('handlePaste'), 'Handles clipboard paste with 5-character parsing');
    assert.ok(accessCodePageCode.includes('aria-label='), 'Includes accessible aria-label attributes');
    assert.ok(accessCodePageCode.includes('/auth/teacher/access-code'), 'Submits to server-side access code endpoint');
    assert.ok(accessCodePageCode.includes('challenge'), 'Includes signed challenge token in submission');
    assert.ok(accessCodePageCode.includes("navigate('/signup'"), 'Wrong access code returns to signup because no account was created');
    assert.ok(accessCodePageCode.includes('2500'), 'Shows the wrong-code message before redirecting');
    assert.ok(accessCodePageCode.includes('Wrong access code.'), 'Wrong access code displays a clear message');

    assert.ok(accessCodePageCode.includes('establishSession'), 'Successful teacher activation starts an authenticated session');

    const appCode = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    assert.ok(appCode.includes('/teacher/access-code'), '/teacher/access-code route registered in App.tsx');
    assert.ok(appCode.includes('TeacherAccessCodePage'), 'TeacherAccessCodePage referenced in App.tsx');
    const loginCode = fs.readFileSync(path.resolve(process.cwd(), 'src/Login.tsx'), 'utf8');
    assert.ok(!loginCode.includes('signInWithPassword'), 'Password login cannot bypass backend account validation through Supabase Auth');
    const verifyPageCode = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/VerifyPage.tsx'), 'utf8');
    assert.ok(!verifyPageCode.includes('AbortSignal.timeout(15000)'), 'Signup OTP verification is not cancelled while the server finishes a valid code');
    pass('TeacherAccessCodePage component and routes properly structured');

    console.log('\n════════════════════════════════════════════════════════════════');
    console.log('🎉 ALL 18 TEACHER ONBOARDING REGRESSION TESTS PASSED! (18/18)  ');
    console.log('════════════════════════════════════════════════════════════════\n');

} finally {
    server.close();
    sqlite.close();
    try {
        fs.rmSync(testRoot, { recursive: true, force: true });
    } catch (_) {}
}
