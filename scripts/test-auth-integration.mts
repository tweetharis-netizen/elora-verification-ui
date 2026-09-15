#!/usr/bin/env tsx
// scripts/test-auth-integration.mts
// ─────────────────────────────────────────────────────────────────────────────
// TRUE HTTP-level integration test for the auth middleware stack.
//
// This test:
//   1. Starts a real Express app with real requireAuth / requireRole middleware
//   2. Uses an in-memory SQLite database with real users
//   3. Signs real JWTs with JWT_SECRET
//   4. Sends actual HTTP requests (no mocked req.user)
//   5. Verifies authorization at the HTTP response level
//
// Scenarios:
//   A. Teacher with valid backend JWT → DELETE assignment owned by them → 200
//   B. Teacher with valid backend JWT → DELETE assignment owned by another teacher → 403
//   C. Student with valid backend JWT → POST /classes/join → 200
//   D. Teacher with valid backend JWT → POST /classes/join → 403
//   E. Unauthenticated → DELETE assignment → 401
//   F. Valid JWT but user deleted from DB → any protected route → 401
//   G. x-user-role: teacher header from a student account → must NOT grant teacher access
// ─────────────────────────────────────────────────────────────────────────────

import express from 'express';
import http from 'http';
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';

const JWT_SECRET = 'test-secret-do-not-use-in-production';
const PORT = 19741; // unlikely to collide with real dev server
const BASE = `http://localhost:${PORT}`;

// ── Colour output helpers ─────────────────────────────────────────────────────
const pass = (msg: string) => console.log(`  ✅  ${msg}`);
const fail = (msg: string) => { console.error(`  ❌  ${msg}`); process.exitCode = 1; };
const info = (msg: string) => console.log(`  ℹ️   ${msg}`);

// ── Minimal in-memory SQLite ──────────────────────────────────────────────────
const sqlite = new Database(':memory:');
sqlite.pragma('journal_mode = WAL');
sqlite.exec(`
    CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        role TEXT NOT NULL,
        password_hash TEXT,
        is_verified INTEGER DEFAULT 0,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS classes (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        subject TEXT NOT NULL DEFAULT 'General',
        teacher_id TEXT NOT NULL,
        join_code TEXT UNIQUE NOT NULL,
        access_code TEXT UNIQUE,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS enrollments (
        id TEXT PRIMARY KEY,
        class_id TEXT NOT NULL,
        student_id TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active',
        joined_at TEXT DEFAULT CURRENT_TIMESTAMP,
        enrolled_at TEXT DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(class_id, student_id)
    );
    CREATE TABLE IF NOT EXISTS assignments (
        id TEXT PRIMARY KEY,
        class_id TEXT,
        teacher_id TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        due_date TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'draft',
        questions TEXT DEFAULT '[]',
        reward_xp INTEGER DEFAULT 100,
        reward_badge TEXT DEFAULT 'Scholar',
        assignment_mode TEXT DEFAULT 'standard',
        revision INTEGER DEFAULT 1,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
`);

// ── Seed test users ───────────────────────────────────────────────────────────
const teacherAId = crypto.randomUUID();
const teacherBId = crypto.randomUUID();
const studentAId  = crypto.randomUUID();
const classAId    = `class_${crypto.randomUUID()}`;
const assignAId   = crypto.randomUUID(); // owned by teacherA in classA
const assignBId   = crypto.randomUUID(); // owned by teacherB (no class)

sqlite.prepare(`INSERT INTO users (id, name, email, role) VALUES (?, ?, ?, ?)`).run(teacherAId, 'Teacher Alpha', 'teacher.alpha@test.elora', 'teacher');
sqlite.prepare(`INSERT INTO users (id, name, email, role) VALUES (?, ?, ?, ?)`).run(teacherBId, 'Teacher Beta',  'teacher.beta@test.elora',  'teacher');
sqlite.prepare(`INSERT INTO users (id, name, email, role) VALUES (?, ?, ?, ?)`).run(studentAId, 'Student Alpha', 'student.alpha@test.elora', 'student');

sqlite.prepare(`INSERT INTO classes (id, name, teacher_id, join_code, access_code) VALUES (?, ?, ?, ?, ?)`).run(classAId, 'Class Alpha', teacherAId, 'TSTABC', 'TSTABC');

sqlite.prepare(`INSERT INTO assignments (id, teacher_id, class_id, title, due_date) VALUES (?, ?, ?, ?, ?)`).run(assignAId, teacherAId, classAId, 'Assignment Alpha', new Date(Date.now() + 86400000).toISOString());
sqlite.prepare(`INSERT INTO assignments (id, teacher_id, class_id, title, due_date) VALUES (?, ?, ?, ?, ?)`).run(assignBId, teacherBId, null, 'Assignment Beta', new Date(Date.now() + 86400000).toISOString());

// ── JWT helpers ───────────────────────────────────────────────────────────────
function makeJwt(userId: string, role: string): string {
    return jwt.sign({ id: userId, role, roles: [role] }, JWT_SECRET, { expiresIn: '1h' });
}

// ── Build a minimal Express app with the real auth middleware ─────────────────
// We monkey-patch the database and JWT_SECRET used by the middleware modules.
// The key principle: the middleware is NOT mocked — it runs its real code
// but against our in-memory SQLite instead of the production DB.

process.env.JWT_SECRET = JWT_SECRET;

// Patch getWithTimeout to use our in-memory DB
(global as any).__mockGetWithTimeout = async (query: string, _timeout: number, ...params: any[]) => {
    const stmt = sqlite.prepare(query);
    return stmt.get(...params);
};

// Patch supabase.auth.getUser to always reject (force backend JWT path)
const { supabase } = await import('../server/supabase.js');
(supabase as any).auth.getUser = async () => ({ data: { user: null }, error: new Error('test-bypass') });

// Now import the real middleware
const { requireAuth, requireRole } = await import('../server/middleware/auth.js');

const app = express();
app.use(express.json());

// ── Test routes ───────────────────────────────────────────────────────────────

// DELETE /assignments/:id — requires auth, then manual ownership check (mirrors real route)
app.delete('/assignments/:id', requireAuth, async (req: any, res) => {
    const existing = sqlite.prepare('SELECT id, teacher_id, class_id FROM assignments WHERE id = ?').get(req.params.id) as any;
    if (!existing) return res.status(404).json({ error: 'NOT_FOUND' });

    // Mirror canTeacherManageAssignment logic:
    const canManage = existing.teacher_id === req.user.id ||
        !!sqlite.prepare('SELECT 1 FROM classes WHERE id = ? AND teacher_id = ?').get(existing.class_id, req.user.id);

    if (!canManage) {
        return res.status(403).json({
            error: 'FORBIDDEN',
            message: 'You do not have permission to delete this assignment.',
            debug: { requestUserId: req.user.id, teacherId: existing.teacher_id, classId: existing.class_id }
        });
    }

    sqlite.prepare('DELETE FROM assignments WHERE id = ?').run(req.params.id);
    return res.status(200).json({ success: true, id: req.params.id });
});

// POST /classes/join — requires auth + student role
app.post('/classes/join', requireAuth, requireRole('student'), async (req: any, res) => {
    const { accessCode } = req.body;
    const cleanCode = String(accessCode ?? '').trim().toUpperCase();
    const cls = sqlite.prepare('SELECT * FROM classes WHERE UPPER(access_code) = ?').get(cleanCode) as any;
    if (!cls) return res.status(404).json({ message: 'Invalid access code.' });

    const alreadyEnrolled = sqlite.prepare('SELECT * FROM enrollments WHERE class_id = ? AND student_id = ?').get(cls.id, req.user.id);
    if (!alreadyEnrolled) {
        sqlite.prepare('INSERT INTO enrollments (id, class_id, student_id, status) VALUES (?, ?, ?, ?)').run(crypto.randomUUID(), cls.id, req.user.id, 'active');
    }
    return res.status(200).json({ classroom: { id: cls.id, name: cls.name } });
});

// GET /protected — requires auth only (used to test identity resolution)
app.get('/protected', requireAuth, (req: any, res) => {
    res.json({ userId: req.user.id, role: req.user.role, roles: (req.user as any).roles });
});

// ── Start server ──────────────────────────────────────────────────────────────
const server = http.createServer(app);
await new Promise<void>(resolve => server.listen(PORT, resolve));
info(`Integration test server running on port ${PORT}`);

// ── Helper ────────────────────────────────────────────────────────────────────
async function req(method: string, path: string, opts: { token?: string; body?: any; headers?: Record<string, string> } = {}) {
    const headers: Record<string, string> = { 'Content-Type': 'application/json', ...opts.headers };
    if (opts.token) headers['Authorization'] = `Bearer ${opts.token}`;
    const res = await fetch(`${BASE}${path}`, {
        method,
        headers,
        body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    let body: any = {};
    try { body = await res.json(); } catch {}
    return { status: res.status, body };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

console.log('\n━━━ SCENARIO A: Teacher owns assignment → DELETE → expect 200 ━━━');
{
    const token = makeJwt(teacherAId, 'teacher');
    // Re-insert assignA since it might be deleted in a retry run
    sqlite.prepare('INSERT OR IGNORE INTO assignments (id, teacher_id, class_id, title, due_date) VALUES (?, ?, ?, ?, ?)')
        .run(assignAId, teacherAId, classAId, 'Assignment Alpha', new Date(Date.now() + 86400000).toISOString());
    const r = await req('DELETE', `/assignments/${assignAId}`, { token });
    if (r.status === 200) pass(`DELETE assignment owned by teacher → 200 OK`);
    else fail(`DELETE assignment owned by teacher → expected 200, got ${r.status}: ${JSON.stringify(r.body)}`);
}

console.log('\n━━━ SCENARIO B: Teacher tries to delete another teacher\'s assignment → expect 403 ━━━');
{
    const token = makeJwt(teacherBId, 'teacher');
    // Re-insert assignA (deleted in scenario A)
    sqlite.prepare('INSERT OR IGNORE INTO assignments (id, teacher_id, class_id, title, due_date) VALUES (?, ?, ?, ?, ?)')
        .run(assignAId, teacherAId, classAId, 'Assignment Alpha', new Date(Date.now() + 86400000).toISOString());
    const r = await req('DELETE', `/assignments/${assignAId}`, { token });
    if (r.status === 403) pass(`Teacher B deletes Teacher A\'s assignment → 403 Forbidden`);
    else fail(`Expected 403, got ${r.status}: ${JSON.stringify(r.body)}`);
}

console.log('\n━━━ SCENARIO C: Student with valid JWT → POST /classes/join → expect 200 ━━━');
{
    const token = makeJwt(studentAId, 'student');
    const r = await req('POST', '/classes/join', { token, body: { accessCode: 'TSTABC' } });
    if (r.status === 200) pass(`Student joins class → 200 OK, classroom: ${r.body.classroom?.name}`);
    else fail(`Expected 200, got ${r.status}: ${JSON.stringify(r.body)}`);
}

console.log('\n━━━ SCENARIO D: Teacher JWT → POST /classes/join (requires student) → expect 403 ━━━');
{
    const token = makeJwt(teacherAId, 'teacher');
    const r = await req('POST', '/classes/join', { token, body: { accessCode: 'TSTABC' } });
    if (r.status === 403) pass(`Teacher cannot use student join endpoint → 403`);
    else fail(`Expected 403, got ${r.status}: ${JSON.stringify(r.body)}`);
}

console.log('\n━━━ SCENARIO E: Unauthenticated request → DELETE → expect 401 ━━━');
{
    const r = await req('DELETE', `/assignments/${assignBId}`);
    if (r.status === 401) pass(`No auth token → 401 Unauthorized`);
    else fail(`Expected 401, got ${r.status}: ${JSON.stringify(r.body)}`);
}

console.log('\n━━━ SCENARIO F: Valid JWT but user not in DB → GET /protected → expect 401 ━━━');
{
    const ghostId = crypto.randomUUID();
    const token = makeJwt(ghostId, 'teacher');
    const r = await req('GET', '/protected', { token });
    if (r.status === 401) pass(`Token for deleted user → 401 Unauthorized`);
    else fail(`Expected 401, got ${r.status}: ${JSON.stringify(r.body)}`);
}

console.log('\n━━━ SCENARIO G: Student sends x-user-role: teacher header (security check) ━━━');
{
    // Student uses x-user-id header (no bearer) and claims to be teacher via header
    // Expected: server uses DB role (student), NOT the header claim.
    // requireRole('student') should PASS; requireRole('teacher') should FAIL.
    const r = await req('GET', '/protected', {
        headers: {
            'x-user-id': studentAId,
            'x-user-role': 'teacher', // client claims teacher — must be ignored
            'x-user-email': 'student.alpha@test.elora',
        }
    });
    if (r.status === 200 && r.body.role === 'student') {
        pass(`Client x-user-role: teacher header ignored — server resolved DB role: ${r.body.role}`);
    } else {
        fail(`Expected 200 with role=student, got ${r.status} role=${r.body.role}: ${JSON.stringify(r.body)}`);
    }
    // Verify req.user.roles does NOT contain 'teacher'
    if (!Array.isArray(r.body.roles) || !r.body.roles.includes('teacher')) {
        pass(`Security: req.user.roles does NOT contain client-injected 'teacher' role`);
    } else {
        fail(`SECURITY VIOLATION: req.user.roles contains 'teacher' from client header: ${JSON.stringify(r.body.roles)}`);
    }
}

console.log('\n━━━ SCENARIO H: req.user identity must match DB record exactly ━━━');
{
    const token = makeJwt(teacherAId, 'teacher');
    const r = await req('GET', '/protected', { token });
    if (r.status === 200 && r.body.userId === teacherAId && r.body.role === 'teacher') {
        pass(`Token identity matches DB: userId=${r.body.userId}, role=${r.body.role}`);
    } else {
        fail(`Identity mismatch: expected userId=${teacherAId} role=teacher, got ${JSON.stringify(r.body)}`);
    }
}

// ── Shutdown ──────────────────────────────────────────────────────────────────
server.close();
sqlite.close();

if (process.exitCode === 1) {
    console.error('\n❌  Some auth integration tests FAILED. See above for details.\n');
} else {
    console.log('\n✅  All auth integration tests passed.\n');
}
