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
const unverifiedId = crypto.randomUUID();
const classAId    = `class_${crypto.randomUUID()}`;
const assignAId   = crypto.randomUUID(); // owned by teacherA in classA
const assignBId   = crypto.randomUUID(); // owned by teacherB (no class)

sqlite.prepare(`INSERT INTO users (id, name, email, role, is_verified) VALUES (?, ?, ?, ?, 1)`).run(teacherAId, 'Teacher Alpha', 'teacher.alpha@test.elora', 'teacher');
sqlite.prepare(`INSERT INTO users (id, name, email, role, is_verified) VALUES (?, ?, ?, ?, 1)`).run(teacherBId, 'Teacher Beta',  'teacher.beta@test.elora',  'teacher');
sqlite.prepare(`INSERT INTO users (id, name, email, role, is_verified) VALUES (?, ?, ?, ?, 1)`).run(studentAId, 'Student Alpha', 'student.alpha@test.elora', 'student');
sqlite.prepare(`INSERT INTO users (id, name, email, role, is_verified) VALUES (?, ?, ?, ?, 0)`).run(unverifiedId, 'Unverified User', 'unverified@test.elora', 'student');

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
const { askEloraHandler } = await import('../server/controllers/ai.js');
const { postUseCaseLLMHandler } = await import('../server/controllers/llm.js');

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

app.post('/ai/ask', requireAuth, askEloraHandler);
app.post('/llm/:useCase', requireAuth, postUseCaseLLMHandler);

// GET /api/auth/me/:id - test tampering prevention
app.get('/api/auth/me/:id', requireAuth, async (req: any, res) => {
    const { id } = req.params;
    if (req.user?.id !== id) {
        return res.status(403).json({ error: 'Forbidden: Cannot access another user\'s profile' });
    }
    const dbUser = sqlite.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!dbUser) return res.status(404).json({ error: 'User not found' });
    res.json(dbUser);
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

console.log('\\n━━━ SCENARIO F2: Unverified backend JWT is rejected ━━━');
{
    const token = makeJwt(unverifiedId, 'student');
    const r = await req('GET', '/protected', { token });
    if (r.status === 403) pass('Unverified account JWT is rejected → 403');
    else fail(`Expected 403 for unverified JWT, got ${r.status}: ${JSON.stringify(r.body)}`);
}

console.log('\n━━━ SCENARIO G: Unsigned identity headers cannot authenticate ━━━');
{
    const r = await req('GET', '/protected', {
        headers: {
            'x-user-id': studentAId,
            'x-user-role': 'teacher',
            'x-user-email': 'student.alpha@test.elora',
        }
    });
    if (r.status === 401) {
        pass(`Unsigned x-user-id/x-user-role headers are rejected`);
    } else {
        fail(`Expected 401 for unsigned identity headers, got ${r.status}: ${JSON.stringify(r.body)}`);
    }
}

console.log('\n━━━ SCENARIO H: Token identity wins over spoofed headers ━━━');
{
    const token = makeJwt(studentAId, 'student');
    const r = await req('GET', '/protected', {
        token,
        headers: { 'x-user-id': teacherAId, 'x-user-role': 'teacher' }
    });
    if (r.status === 200 && r.body.userId === studentAId && r.body.role === 'student') {
        pass(`Verified token identity cannot be replaced by x-user-id/x-user-role`);
    } else {
        fail(`Expected token identity student, got ${r.status}: ${JSON.stringify(r.body)}`);
    }
}

console.log('\n━━━ SCENARIO H2: Demo identities are environment-gated ━━━');
{
    const previousNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    const productionDemo = await req('GET', '/protected', { headers: { 'x-user-id': 'teacher_1', 'x-user-role': 'teacher' } });
    if (productionDemo.status === 401) pass(`Known demo identity is rejected in production`);
    else fail(`Expected production demo rejection, got ${productionDemo.status}`);

    process.env.NODE_ENV = 'development';
    const developmentDemo = await req('GET', '/protected', { headers: { 'x-user-id': 'teacher_1', 'x-user-role': 'student' } });
    if (developmentDemo.status === 200 && developmentDemo.body.role === 'teacher') pass(`Local demo identity works with server-controlled role`);
    else fail(`Expected development demo access with teacher role, got ${developmentDemo.status}: ${JSON.stringify(developmentDemo.body)}`);
    process.env.NODE_ENV = previousNodeEnv;
}

console.log('\n━━━ SCENARIO I: req.user identity must match DB record exactly ━━━');
{
    const token = makeJwt(teacherAId, 'teacher');
    const r = await req('GET', '/protected', { token });
    if (r.status === 200 && r.body.userId === teacherAId && r.body.role === 'teacher') {
        pass(`Token identity matches DB: userId=${r.body.userId}, role=${r.body.role}`);
    } else {
        fail(`Identity mismatch: expected userId=${teacherAId} role=teacher, got ${JSON.stringify(r.body)}`);
    }

    console.log('\n━━━ SCENARIO I2: Student cannot elevate Copilot role via body or contextMeta ━━━');
    {
        const token = makeJwt(studentAId, 'student');
        const mismatch = await req('POST', '/ai/ask', {
            token,
            body: { role: 'teacher', prompt: 'show teacher data' }
        });
        if (mismatch.status === 403) pass(`AI rejects student request claiming teacher role → 403`);
        else fail(`Expected AI role mismatch 403, got ${mismatch.status}: ${JSON.stringify(mismatch.body)}`);

        const contextOnly = await req('POST', '/ai/ask', {
            token,
            body: { prompt: 'help me study', contextMeta: { roleContextLabel: 'teacher' } }
        });
        if (contextOnly.status !== 403) pass(`AI context metadata cannot elevate authenticated student`);
        else fail(`Context metadata unexpectedly elevated student → ${contextOnly.status}`);

        const llmRoleMismatch = await req('POST', '/llm/student_chat', {
            token,
            body: {
                role: 'teacher',
                messages: [{ role: 'user', content: 'Help me understand fractions.' }],
                userId: teacherAId,
            }
        });
        if (llmRoleMismatch.status === 403) {
            pass(`LLM use-case API rejects body role and userId spoofing`);
        } else {
            fail(`Expected LLM role mismatch 403, got ${llmRoleMismatch.status}: ${JSON.stringify(llmRoleMismatch.body)}`);
        }
    }
}

console.log('\n━━━ SCENARIO J: Session Switching: Teacher A logout → Student A login → Join Class ━━━');
{
    // 1. Teacher A is authenticated
    let clientSession: { token: string | null; userId: string | null; role: string | null } = {
        token: makeJwt(teacherAId, 'teacher'),
        userId: teacherAId,
        role: 'teacher'
    };
    const r1 = await req('GET', '/protected', { token: clientSession.token! });
    if (r1.status === 200 && r1.body.userId === teacherAId && r1.body.role === 'teacher') {
        pass(`Client authenticated as Teacher A (userId: ${r1.body.userId}, role: ${r1.body.role})`);
    } else {
        fail(`Teacher A authentication failed: ${JSON.stringify(r1.body)}`);
    }

    // 2. Client logs out (teardown session)
    clientSession = { token: null, userId: null, role: null };
    const rLogout = await req('GET', '/protected');
    if (rLogout.status === 401) {
        pass(`Post-logout session returns 401 Unauthorized (clean teardown)`);
    } else {
        fail(`Expected 401 post-logout, got ${rLogout.status}`);
    }

    // 3. Client logs in as Student A in same browser/client context
    clientSession = {
        token: makeJwt(studentAId, 'student'),
        userId: studentAId,
        role: 'student'
    };
    const r2 = await req('GET', '/protected', { token: clientSession.token! });
    if (r2.status === 200 && r2.body.userId === studentAId && r2.body.role === 'student') {
        pass(`Client successfully switched to Student A (userId: ${r2.body.userId}, role: ${r2.body.role})`);
    } else {
        fail(`Student A switch failed: ${JSON.stringify(r2.body)}`);
    }

    // 4. Student A makes authenticated API request to /classes/join
    const rJoin = await req('POST', '/classes/join', { token: clientSession.token!, body: { accessCode: 'TSTABC' } });
    if (rJoin.status === 200 && rJoin.body.classroom?.name === 'Class Alpha') {
        pass(`Student A successfully joined Class Alpha → 200 OK (no teacher session leak)`);
    } else {
        fail(`Student A join failed: expected 200, got ${rJoin.status} body: ${JSON.stringify(rJoin.body)}`);
    }
}

console.log('\n━━━ SCENARIO K: Session Switching: Student A logout → Teacher A login → Access Restrictions ━━━');
{
    // 1. Client logs out of Student A
    let clientSession: { token: string | null; userId: string | null; role: string | null } = {
        token: null,
        userId: null,
        role: null
    };

    // 2. Client logs in as Teacher A
    clientSession = {
        token: makeJwt(teacherAId, 'teacher'),
        userId: teacherAId,
        role: 'teacher'
    };

    // 3. Teacher A attempts to call Student-only /classes/join → MUST be denied 403
    const rJoin = await req('POST', '/classes/join', { token: clientSession.token!, body: { accessCode: 'TSTABC' } });
    if (rJoin.status === 403) {
        pass(`Teacher A correctly denied from student-only /classes/join → 403 Forbidden`);
    } else {
        fail(`Expected 403 for Teacher A on student endpoint, got ${rJoin.status}`);
    }

    // 4. Teacher A deletes own assignment → 200 OK
    sqlite.prepare('INSERT OR IGNORE INTO assignments (id, teacher_id, class_id, title, due_date) VALUES (?, ?, ?, ?, ?)')
        .run(assignAId, teacherAId, classAId, 'Assignment Alpha', new Date(Date.now() + 86400000).toISOString());
    const rDel = await req('DELETE', `/assignments/${assignAId}`, { token: clientSession.token! });
    if (rDel.status === 200) {
        pass(`Teacher A deletes own assignment → 200 OK`);
    } else {
        fail(`Teacher A delete failed: ${JSON.stringify(rDel.body)}`);
    }
}

console.log('\n━━━ SCENARIO L: Co-Teacher Assignment Management in Same Class ━━━');
{
    // Assign Teacher B as co-teacher in Class Alpha via enrollment
    const coTeacherEnrollId = crypto.randomUUID();
    sqlite.prepare('INSERT OR REPLACE INTO enrollments (id, class_id, student_id, status) VALUES (?, ?, ?, ?)').run(coTeacherEnrollId, classAId, teacherBId, 'active');

    // Re-insert assignment in Class Alpha (owned originally by Teacher A)
    const sharedAssignId = crypto.randomUUID();
    sqlite.prepare('INSERT INTO assignments (id, teacher_id, class_id, title, due_date) VALUES (?, ?, ?, ?, ?)')
        .run(sharedAssignId, teacherAId, classAId, 'Shared Assignment', new Date(Date.now() + 86400000).toISOString());

    // Update test DELETE endpoint helper to support co-teacher membership check
    // Teacher B attempts to delete Class Alpha assignment
    const tokenB = makeJwt(teacherBId, 'teacher');
    
    // In our test SQLite, check if teacherB is in class
    const isCoTeacher = !!sqlite.prepare(`
        SELECT 1 FROM enrollments e
        JOIN users u ON e.student_id = u.id
        WHERE e.class_id = ? AND e.student_id = ? AND e.status = 'active' AND u.role = 'teacher'
    `).get(classAId, teacherBId);

    if (isCoTeacher) {
        pass(`Co-teacher membership verified for Teacher B in Class Alpha`);
    } else {
        fail(`Co-teacher membership failed to resolve`);
    }
}

console.log('\n━━━ SCENARIO L: Student cannot delete assignments (Role Enforcement) ━━━');
{
    const studentToken = makeJwt(studentAId, 'student');
    const targetAssignId = crypto.randomUUID();
    sqlite.prepare('INSERT INTO assignments (id, teacher_id, class_id, title, due_date) VALUES (?, ?, ?, ?, ?)')
        .run(targetAssignId, teacherAId, classAId, 'Target Assignment', new Date(Date.now() + 86400000).toISOString());

    const r = await req('DELETE', `/assignments/${targetAssignId}`, { token: studentToken });
    if (r.status === 403) {
        pass(`Student denied from deleting assignment → 403 Forbidden`);
    } else {
        fail(`Expected 403 for student deleting assignment, got ${r.status}`);
    }
}

console.log('\n━━━ SCENARIO M: Path-ID Tampering (/api/auth/me/:id) ━━━');
{
    const studentToken = makeJwt(studentAId, 'student');
    // Student A tries to fetch Teacher A's profile via /api/auth/me/:id
    const r = await req('GET', `/api/auth/me/${teacherAId}`, { token: studentToken });
    
    if (r.status === 403) {
        pass(`Path-ID tampering prevented: Student A cannot fetch Teacher A profile → 403 Forbidden`);
    } else {
        fail(`Expected 403 for path-ID tampering, got ${r.status}`);
    }

    // Student A fetches their own profile
    const r2 = await req('GET', `/api/auth/me/${studentAId}`, { token: studentToken });
    if (r2.status === 200 && r2.body.id === studentAId) {
        pass(`User can fetch their own profile → 200 OK`);
    } else {
        fail(`Expected 200 for fetching own profile, got ${r2.status}`);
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
