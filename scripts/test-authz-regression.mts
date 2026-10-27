#!/usr/bin/env tsx
// scripts/test-authz-regression.mts
// ─────────────────────────────────────────────────────────────────────────────
// Authorization regression test suite for:
// - Submissions ownership & role checks (B1 to B6)
// - Part C routes (gemini-suggest, github, evaluate-pr, llm embed/telemetry, quests, teacher telemetry)
// ─────────────────────────────────────────────────────────────────────────────

// Ensure no LLM API key environment variables are set in the test process
const LLM_ENV_VARS = [
    'ZAI_API_KEY', 'ELORA_ZAI_API_KEY', 'ELORA_LLM_API_KEY',
    'SAMBANOVA_API_KEY', 'ELORA_SAMBANOVA_API_KEY',
    'OPENROUTER_API_KEY', 'ELORA_OPENROUTER_API_KEY', 'ELORA_LLM_OPENROUTER_API_KEY', 'OPENAI_API_KEY',
    'NVIDIA_API_KEY', 'MOONSHOT_API_KEY',
    'GROQ_API_KEY', 'ELORA_GROQ_API_KEY', 'ELORA_LLM_GROQ_API_KEY',
    'GEMINI_API_KEY', 'ELORA_GEMINI_API_KEY', 'ELORA_LLM_GEMINI_API_KEY',
    'EDENAI_API_KEY', 'ELORA_EDENAI_API_KEY', 'ELORA_LLM_EDENAI_API_KEY',
    'DEEPSEEK_API_KEY', 'ELORA_DEEPSEEK_API_KEY',
    'COHERE_API_KEY', 'ELORA_COHERE_API_KEY',
    'CEREBRAS_API_KEY', 'ELORA_CEREBRAS_API_KEY',
    'PLUGSKY_API_KEY', 'ELORA_PLUGSKY_API_KEY', 'ELORA_LLM_PLUGSKY_API_KEY',
];
for (const v of LLM_ENV_VARS) {
    delete process.env[v];
}

const JWT_SECRET = 'test-authz-regression-secret-do-not-use-prod';
process.env.JWT_SECRET = JWT_SECRET;

import express from 'express';
import http from 'http';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { db } from '../server/database.js';

// Patch supabase.auth.getUser to always reject (forces backend JWT verification path)
const { supabase } = await import('../server/supabase.js');
(supabase as any).auth.getUser = async () => ({ data: { user: null }, error: new Error('test-bypass') });

// Import route modules
const submissionsRouter = (await import('../server/routes/submissions.js')).default;
const geminiRoutes = (await import('../server/routes/geminiRoutes.js')).default;
const githubRoutes = (await import('../server/routes/github.routes.js')).default;
const gradingRoutes = (await import('../server/routes/grading.routes.js')).default;
const llmRoutes = (await import('../server/routes/llm.routes.js')).default;
const questRoutes = (await import('../server/routes/quest.routes.js')).default;
const teacherRoutes = (await import('../server/routes/teacher.routes.js')).default;
const mcpRoutes = (await import('../server/routes/mcp.routes.js')).default;
const mcpStatusRoutes = (await import('../server/routes/mcpStatus.routes.js')).default;
const { requireSharedSecret } = await import('../server/middleware/requireSharedSecret.js');

// JWT helper
function makeJwt(userId: string, role: string): string {
    return jwt.sign({ id: userId, role, roles: [role] }, JWT_SECRET, { expiresIn: '1h' });
}

// Minimal test Express app
const app = express();
app.use(express.json());

app.use('/api/submissions', submissionsRouter);
app.use('/api', geminiRoutes);
app.use('/api/github', githubRoutes);
app.use('/api/grading', gradingRoutes);
app.use('/api/llm', llmRoutes);
app.use('/api/quests', questRoutes);
app.use('/api/teacher', teacherRoutes);
app.use('/api/mcp', requireSharedSecret('MCP_GATEWAY_SECRET', 'x-mcp-gateway-secret'), mcpRoutes);
app.use('/api/internal/mcp', requireSharedSecret('INTERNAL_API_SECRET', 'x-internal-secret'), mcpStatusRoutes);

const server = http.createServer(app);
await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()));
const address = server.address() as any;
const BASE = `http://127.0.0.1:${address.port}`;

let passCount = 0;
let failCount = 0;

function assert(condition: boolean, msg: string) {
    if (condition) {
        console.log(`  ✅ PASS: ${msg}`);
        passCount++;
    } else {
        console.error(`  ❌ FAIL: ${msg}`);
        failCount++;
        process.exitCode = 1;
    }
}

async function req(method: string, path: string, opts: { token?: string; body?: any; headers?: Record<string, string> } = {}) {
    const headers: Record<string, string> = { 'Content-Type': 'application/json', ...opts.headers };
    if (opts.token) headers['Authorization'] = `Bearer ${opts.token}`;
    const res = await fetch(`${BASE}${path}`, {
        method,
        headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    let body: any = {};
    try { body = await res.json(); } catch {}
    return { status: res.status, body };
}

// Setup test IDs
const teacherAId = `test_teach_a_${crypto.randomUUID()}`;
const teacherBId = `test_teach_b_${crypto.randomUUID()}`;
const studentSId = `test_stud_s_${crypto.randomUUID()}`;
const studentXId = `test_stud_x_${crypto.randomUUID()}`;
const parentPId  = `test_par_p_${crypto.randomUUID()}`;

const classId = `class_reg_${crypto.randomUUID()}`;
const assignmentId = `assign_reg_${crypto.randomUUID()}`;
const submissionSId = `sub_reg_s_${crypto.randomUUID()}`;
const submissionXId = `sub_reg_x_${crypto.randomUUID()}`;

const tokenA = makeJwt(teacherAId, 'teacher');
const tokenB = makeJwt(teacherBId, 'teacher');
const tokenS = makeJwt(studentSId, 'student');
const tokenX = makeJwt(studentXId, 'student');
const tokenP = makeJwt(parentPId, 'parent');

try {
    // Ensure evaluations table exists for query joins
    await db.run(`
        CREATE TABLE IF NOT EXISTS evaluations (
            id TEXT PRIMARY KEY,
            submission_id TEXT,
            score REAL,
            ai_feedback TEXT,
            evaluation_type TEXT,
            draft_content TEXT,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )
    `);

    // Insert test entities
    await db.run(
        `INSERT INTO users (id, name, email, role, is_verified, teacher_access_code_required) VALUES (?, ?, ?, ?, 1, 0)`,
        teacherAId, 'Teacher Alpha', `${teacherAId}@test.local`, 'teacher'
    );
    await db.run(
        `INSERT INTO users (id, name, email, role, is_verified, teacher_access_code_required) VALUES (?, ?, ?, ?, 1, 0)`,
        teacherBId, 'Teacher Beta', `${teacherBId}@test.local`, 'teacher'
    );
    await db.run(
        `INSERT INTO users (id, name, email, role, is_verified) VALUES (?, ?, ?, ?, 1)`,
        studentSId, 'Student S', `${studentSId}@test.local`, 'student'
    );
    await db.run(
        `INSERT INTO users (id, name, email, role, is_verified) VALUES (?, ?, ?, ?, 1)`,
        studentXId, 'Student X', `${studentXId}@test.local`, 'student'
    );
    await db.run(
        `INSERT INTO users (id, name, email, role, is_verified) VALUES (?, ?, ?, ?, 1)`,
        parentPId, 'Parent P', `${parentPId}@test.local`, 'parent'
    );

    // Class owned by Teacher A
    await db.run(
        `INSERT INTO classes (id, name, subject, teacher_id, join_code, access_code) VALUES (?, ?, ?, ?, ?, ?)`,
        classId, 'Regression Class', 'Math', teacherAId, `JC_${crypto.randomUUID().slice(0, 6)}`, `AC_${crypto.randomUUID().slice(0, 6)}`
    );

    // Enrollment: Student S is active in classId (X is not)
    await db.run(
        `INSERT INTO enrollments (id, class_id, student_id, status) VALUES (?, ?, ?, 'active')`,
        crypto.randomUUID(), classId, studentSId
    );

    // Published assignment owned by Teacher A
    await db.run(
        `INSERT INTO assignments (id, teacher_id, class_id, title, description, due_date, status, questions, reward_xp) VALUES (?, ?, ?, ?, ?, ?, 'published', '[]', 100)`,
        assignmentId, teacherAId, classId, 'Regression Assignment', 'Description', new Date(Date.now() + 86400000).toISOString()
    );

    // Initial submission for Student S
    await db.run(
        `INSERT INTO submissions (id, assignment_id, student_id, content, status) VALUES (?, ?, ?, ?, 'draft')`,
        submissionSId, assignmentId, studentSId, 'Student S draft content'
    );

    // Initial submission for Student X (to test cross-updating)
    await db.run(
        `INSERT INTO submissions (id, assignment_id, student_id, content, status) VALUES (?, ?, ?, ?, 'draft')`,
        submissionXId, assignmentId, studentXId, 'Student X draft content'
    );

    console.log('\n--- Test Group 1: Unauthenticated Requests (expect 401) ---');
    // Submissions routes
    {
        const r1 = await req('POST', '/api/submissions', { body: { assignment_id: assignmentId, content: 'x' } });
        assert(r1.status === 401, 'Unauth POST /api/submissions -> 401');

        const r2 = await req('GET', `/api/submissions/assignment/${assignmentId}/student/${studentSId}`);
        assert(r2.status === 401, 'Unauth GET /api/submissions/assignment/:id/student/:sid -> 401');

        const r3 = await req('GET', `/api/submissions/assignment/${assignmentId}`);
        assert(r3.status === 401, 'Unauth GET /api/submissions/assignment/:id -> 401');

        const r4 = await req('POST', `/api/submissions/${submissionSId}/ai-check`, { body: {} });
        assert(r4.status === 401, 'Unauth POST /api/submissions/:id/ai-check -> 401');

        const r5 = await req('POST', `/api/submissions/${submissionSId}/submit`, { body: {} });
        assert(r5.status === 401, 'Unauth POST /api/submissions/:id/submit -> 401');

        const r6 = await req('POST', `/api/submissions/${submissionSId}/grade`, { body: { score: 90 } });
        assert(r6.status === 401, 'Unauth POST /api/submissions/:id/grade -> 401');
    }

    // Part C routes unauthenticated
    {
        const r1 = await req('POST', '/api/gemini-suggest', { body: { prompt: 'hello' } });
        assert(r1.status === 401, 'Unauth POST /api/gemini-suggest -> 401');

        const r2 = await req('GET', '/api/github/content/owner/repo/test.txt');
        assert(r2.status === 401, 'Unauth GET /api/github/content/... -> 401');

        const r3 = await req('GET', '/api/github/review/owner/repo/1');
        assert(r3.status === 401, 'Unauth GET /api/github/review/... -> 401');

        const r4 = await req('GET', '/api/github/issues/owner/repo');
        assert(r4.status === 401, 'Unauth GET /api/github/issues/... -> 401');

        const r5 = await req('POST', '/api/grading/evaluate-pr', { body: {} });
        assert(r5.status === 401, 'Unauth POST /api/grading/evaluate-pr -> 401');

        const r6 = await req('POST', '/api/llm/embed', { body: {} });
        assert(r6.status === 401, 'Unauth POST /api/llm/embed -> 401');

        const r7 = await req('GET', '/api/llm/telemetry');
        assert(r7.status === 401, 'Unauth GET /api/llm/telemetry -> 401');

        const r8 = await req('GET', '/api/teacher/telemetry');
        assert(r8.status === 401, 'Unauth GET /api/teacher/telemetry -> 401');

        const r9 = await req('GET', '/api/quests');
        assert(r9.status === 401, 'Unauth GET /api/quests -> 401');

        const r10 = await req('POST', '/api/quests/generate', { body: { topic: 'Math', gradeLevel: '5' } });
        assert(r10.status === 401, 'Unauth POST /api/quests/generate -> 401');
    }

    console.log('\n--- Test Group 2: POST /api/submissions ---');
    {
        // S creates own draft (success status: 200/201)
        const r1 = await req('POST', '/api/submissions', {
            token: tokenS,
            body: { assignment_id: assignmentId, content: 'Student S valid content' }
        });
        assert(r1.status === 200 || r1.status === 201, 'S creates own draft -> success (200/201)');

        // S passes body student_id of another student -> 403
        const r2 = await req('POST', '/api/submissions', {
            token: tokenS,
            body: { assignment_id: assignmentId, content: 'Tamper content', student_id: studentXId }
        });
        assert(r2.status === 403, 'S with differing body student_id -> 403');

        // X (not enrolled) gets 403
        const r3 = await req('POST', '/api/submissions', {
            token: tokenX,
            body: { assignment_id: assignmentId, content: 'Not enrolled student content' }
        });
        assert(r3.status === 403, 'X (not enrolled) POST /api/submissions -> 403');

        // Teacher A gets 403
        const r4 = await req('POST', '/api/submissions', {
            token: tokenA,
            body: { assignment_id: assignmentId, content: 'Teacher draft' }
        });
        assert(r4.status === 403, 'Teacher A POST /api/submissions -> 403');

        // Parent P gets 403
        const r5 = await req('POST', '/api/submissions', {
            token: tokenP,
            body: { assignment_id: assignmentId, content: 'Parent draft' }
        });
        assert(r5.status === 403, 'Parent P POST /api/submissions -> 403');

        // S attempts to update another student\'s submission id -> 403
        const r6 = await req('POST', '/api/submissions', {
            token: tokenS,
            body: { id: submissionXId, assignment_id: assignmentId, content: 'Tamper other submission' }
        });
        assert(r6.status === 403, 'S updating another student submission id -> 403');

        // S passes status other than 'draft' -> 400
        const r7 = await req('POST', '/api/submissions', {
            token: tokenS,
            body: { assignment_id: assignmentId, content: 'Student S graded attempt', status: 'graded' }
        });
        assert(r7.status === 400, "Student POST with status 'graded' -> 400");
    }

    console.log('\n--- Test Group 3: GET /assignment/:aid/student/:sid ---');
    {
        // Teacher A (owner) gets 200
        const rA = await req('GET', `/api/submissions/assignment/${assignmentId}/student/${studentSId}`, { token: tokenA });
        assert(rA.status === 200, 'Teacher A GET .../student/:sid -> 200');

        // Teacher B gets 403
        const rB = await req('GET', `/api/submissions/assignment/${assignmentId}/student/${studentSId}`, { token: tokenB });
        assert(rB.status === 403, 'Teacher B GET .../student/:sid -> 403');

        // Student S gets 403
        const rS = await req('GET', `/api/submissions/assignment/${assignmentId}/student/${studentSId}`, { token: tokenS });
        assert(rS.status === 403, 'Student S GET .../student/:sid -> 403');

        // Student X gets 403
        const rX = await req('GET', `/api/submissions/assignment/${assignmentId}/student/${studentSId}`, { token: tokenX });
        assert(rX.status === 403, 'Student X GET .../student/:sid -> 403');

        // Parent P gets 403
        const rP = await req('GET', `/api/submissions/assignment/${assignmentId}/student/${studentSId}`, { token: tokenP });
        assert(rP.status === 403, 'Parent P GET .../student/:sid -> 403');
    }

    console.log('\n--- Test Group 4: GET /assignment/:aid ---');
    {
        // Teacher A (owner) gets 200
        const rA = await req('GET', `/api/submissions/assignment/${assignmentId}`, { token: tokenA });
        assert(rA.status === 200, 'Teacher A GET /assignment/:aid -> 200');

        // Teacher B gets 403
        const rB = await req('GET', `/api/submissions/assignment/${assignmentId}`, { token: tokenB });
        assert(rB.status === 403, 'Teacher B GET /assignment/:aid -> 403');

        // Student S gets 403
        const rS = await req('GET', `/api/submissions/assignment/${assignmentId}`, { token: tokenS });
        assert(rS.status === 403, 'Student S GET /assignment/:aid -> 403');

        // Student X gets 403
        const rX = await req('GET', `/api/submissions/assignment/${assignmentId}`, { token: tokenX });
        assert(rX.status === 403, 'Student X GET /assignment/:aid -> 403');

        // Parent P gets 403
        const rP = await req('GET', `/api/submissions/assignment/${assignmentId}`, { token: tokenP });
        assert(rP.status === 403, 'Parent P GET /assignment/:aid -> 403');
    }

    console.log('\n--- Test Group 5: ai-check and submit on S\'s submission ---');
    {
        // ai-check on S's submission: X, B, A, P get 403
        const rCheckX = await req('POST', `/api/submissions/${submissionSId}/ai-check`, { token: tokenX, body: {} });
        assert(rCheckX.status === 403, 'Student X POST :id/ai-check on S submission -> 403');

        const rCheckB = await req('POST', `/api/submissions/${submissionSId}/ai-check`, { token: tokenB, body: {} });
        assert(rCheckB.status === 403, 'Teacher B POST :id/ai-check on S submission -> 403');

        const rCheckA = await req('POST', `/api/submissions/${submissionSId}/ai-check`, { token: tokenA, body: {} });
        assert(rCheckA.status === 403, 'Teacher A POST :id/ai-check on S submission -> 403');

        const rCheckP = await req('POST', `/api/submissions/${submissionSId}/ai-check`, { token: tokenP, body: {} });
        assert(rCheckP.status === 403, 'Parent P POST :id/ai-check on S submission -> 403');

        // S's own call: assert only that status is not 401, 403 or 404
        const rCheckS = await req('POST', `/api/submissions/${submissionSId}/ai-check`, { token: tokenS, body: {} });
        assert(rCheckS.status !== 401 && rCheckS.status !== 403 && rCheckS.status !== 404, `S POST :id/ai-check own submission -> not 401/403/404 (got ${rCheckS.status})`);

        // submit on S's submission: X, B, A, P get 403
        const rSubX = await req('POST', `/api/submissions/${submissionSId}/submit`, { token: tokenX, body: {} });
        assert(rSubX.status === 403, 'Student X POST :id/submit on S submission -> 403');

        const rSubB = await req('POST', `/api/submissions/${submissionSId}/submit`, { token: tokenB, body: {} });
        assert(rSubB.status === 403, 'Teacher B POST :id/submit on S submission -> 403');

        const rSubA = await req('POST', `/api/submissions/${submissionSId}/submit`, { token: tokenA, body: {} });
        assert(rSubA.status === 403, 'Teacher A POST :id/submit on S submission -> 403');

        const rSubP = await req('POST', `/api/submissions/${submissionSId}/submit`, { token: tokenP, body: {} });
        assert(rSubP.status === 403, 'Parent P POST :id/submit on S submission -> 403');

        // S's own call: assert only that status is not 401, 403 or 404
        const rSubS = await req('POST', `/api/submissions/${submissionSId}/submit`, { token: tokenS, body: {} });
        assert(rSubS.status !== 401 && rSubS.status !== 403 && rSubS.status !== 404, `S POST :id/submit own submission -> not 401/403/404 (got ${rSubS.status})`);
    }

    console.log('\n--- Test Group 6: POST /:id/grade ---');
    {
        // Teacher B gets 403
        const rGradeB = await req('POST', `/api/submissions/${submissionSId}/grade`, {
            token: tokenB,
            body: { score: 95, feedback: 'Graded by B' }
        });
        assert(rGradeB.status === 403, 'Teacher B POST :id/grade -> 403');

        // Teacher A gets neither 401 nor 403
        const rGradeA = await req('POST', `/api/submissions/${submissionSId}/grade`, {
            token: tokenA,
            body: { score: 95, feedback: 'Graded by A' }
        });
        assert(rGradeA.status !== 401 && rGradeA.status !== 403, `Teacher A POST :id/grade -> neither 401 nor 403 (got ${rGradeA.status})`);
    }

    console.log('\n--- Test Group 7: PART C Routes (role & auth enforcement) ---');
    {
        // Teacher-only routes: student gets 403
        const r1 = await req('POST', '/api/gemini-suggest', { token: tokenS, body: { prompt: 'hi' } });
        assert(r1.status === 403, 'Student POST /api/gemini-suggest -> 403');

        const r2 = await req('GET', '/api/github/content/owner/repo/test.txt', { token: tokenS });
        assert(r2.status === 403, 'Student GET /api/github/content/... -> 403');

        const r3 = await req('GET', '/api/github/review/owner/repo/1', { token: tokenS });
        assert(r3.status === 403, 'Student GET /api/github/review/... -> 403');

        const r4 = await req('GET', '/api/github/issues/owner/repo', { token: tokenS });
        assert(r4.status === 403, 'Student GET /api/github/issues/... -> 403');

        const r5 = await req('POST', '/api/grading/evaluate-pr', { token: tokenS, body: {} });
        assert(r5.status === 403, 'Student POST /api/grading/evaluate-pr -> 403');

        const r6 = await req('POST', '/api/llm/embed', { token: tokenS, body: {} });
        assert(r6.status === 403, 'Student POST /api/llm/embed -> 403');

        const r7 = await req('GET', '/api/llm/telemetry', { token: tokenS });
        assert(r7.status === 403, 'Student GET /api/llm/telemetry -> 403');

        const r8 = await req('GET', '/api/teacher/telemetry', { token: tokenS });
        assert(r8.status === 403, 'Student GET /api/teacher/telemetry -> 403');

        // Teacher-only routes: teacher gets non-401 status
        const t1 = await req('POST', '/api/gemini-suggest', { token: tokenA, body: { prompt: 'hi' } });
        assert(t1.status !== 401 && t1.status !== 403, `Teacher POST /api/gemini-suggest -> non-401 (got ${t1.status})`);

        const t2 = await req('GET', '/api/github/content/owner/repo/test.txt', { token: tokenA });
        assert(t2.status !== 401 && t2.status !== 403, `Teacher GET /api/github/content/... -> non-401 (got ${t2.status})`);

        const t3 = await req('GET', '/api/github/review/owner/repo/1', { token: tokenA });
        assert(t3.status !== 401 && t3.status !== 403, `Teacher GET /api/github/review/... -> non-401 (got ${t3.status})`);

        const t4 = await req('GET', '/api/github/issues/owner/repo', { token: tokenA });
        assert(t4.status !== 401 && t4.status !== 403, `Teacher GET /api/github/issues/... -> non-401 (got ${t4.status})`);

        const t5 = await req('POST', '/api/grading/evaluate-pr', { token: tokenA, body: {} });
        assert(t5.status !== 401 && t5.status !== 403, `Teacher POST /api/grading/evaluate-pr -> non-401 (got ${t5.status})`);

        const t6 = await req('POST', '/api/llm/embed', { token: tokenA, body: {} });
        assert(t6.status !== 401 && t6.status !== 403, `Teacher POST /api/llm/embed -> non-401 (got ${t6.status})`);

        const t7 = await req('GET', '/api/llm/telemetry', { token: tokenA });
        assert(t7.status !== 401 && t7.status !== 403, `Teacher GET /api/llm/telemetry -> non-401 (got ${t7.status})`);

        const t8 = await req('GET', '/api/teacher/telemetry', { token: tokenA });
        assert(t8.status !== 401 && t8.status !== 403, `Teacher GET /api/teacher/telemetry -> non-401 (got ${t8.status})`);

        // Quests routes: unauthenticated 401, authenticated 200
        const qUnauth = await req('GET', '/api/quests');
        assert(qUnauth.status === 401, 'Unauth GET /api/quests -> 401');

        const qAuthS = await req('GET', '/api/quests', { token: tokenS });
        assert(qAuthS.status === 200, `Student GET /api/quests -> 200 (got ${qAuthS.status})`);

        const qAuthA = await req('GET', '/api/quests', { token: tokenA });
        assert(qAuthA.status === 200, `Teacher GET /api/quests -> 200 (got ${qAuthA.status})`);
    }

    console.log('\n--- Test Group 8: requireSharedSecret middleware (MCP gateway + internal secret) ---');
    {
        // ── Config A: secrets UNSET ──────────────────────────────────────────
        delete process.env.MCP_GATEWAY_SECRET;
        delete process.env.INTERNAL_API_SECRET;

        const mcpBody = { jsonrpc: '2.0', id: 1, method: 'tools/list' };

        // Unset → 503 regardless of header
        const u1 = await req('POST', '/api/mcp/rpc', { body: mcpBody, headers: { 'mcp-method': 'tools/list' } });
        assert(u1.status === 503, 'MCP unset secret → 503');

        const u2 = await req('GET', '/api/internal/mcp/status');
        assert(u2.status === 503, 'Internal MCP unset secret → 503');

        // ── Config B: secrets SET ─────────────────────────────────────────────
        process.env.MCP_GATEWAY_SECRET = 'test-mcp-secret-b5';
        process.env.INTERNAL_API_SECRET = 'test-internal-secret-b5';

        // Missing header → 401
        const m1 = await req('POST', '/api/mcp/rpc', { body: mcpBody, headers: { 'mcp-method': 'tools/list' } });
        assert(m1.status === 401, 'MCP missing header → 401');

        const m2 = await req('GET', '/api/internal/mcp/status');
        assert(m2.status === 401, 'Internal MCP missing header → 401');

        // Wrong header → 401
        const w1 = await req('POST', '/api/mcp/rpc', { body: mcpBody, headers: { 'x-mcp-gateway-secret': 'wrong', 'mcp-method': 'tools/list' } });
        assert(w1.status === 401, 'MCP wrong header → 401');

        const w2 = await req('GET', '/api/internal/mcp/status', { headers: { 'x-internal-secret': 'wrong' } });
        assert(w2.status === 401, 'Internal MCP wrong header → 401');

        // Correct header → passes (200 or whatever the route returns)
        const c1 = await req('POST', '/api/mcp/rpc', { body: mcpBody, headers: { 'x-mcp-gateway-secret': 'test-mcp-secret-b5', 'mcp-method': 'tools/list' } });
        assert(c1.status !== 401 && c1.status !== 503, `MCP correct header → not 401/503 (got ${c1.status})`);

        const c2 = await req('GET', '/api/internal/mcp/status', { headers: { 'x-internal-secret': 'test-internal-secret-b5' } });
        assert(c2.status !== 401 && c2.status !== 503, `Internal MCP correct header → not 401/503 (got ${c2.status})`);

        // Cleanup env
        delete process.env.MCP_GATEWAY_SECRET;
        delete process.env.INTERNAL_API_SECRET;
    }

} finally {
    // Cleanup test data from elora.db
    try {
        await db.run(`DELETE FROM evaluations WHERE submission_id IN (?, ?)`, submissionSId, submissionXId);
        await db.run(`DELETE FROM submissions WHERE id IN (?, ?)`, submissionSId, submissionXId);
        await db.run(`DELETE FROM assignments WHERE id = ?`, assignmentId);
        await db.run(`DELETE FROM enrollments WHERE class_id = ?`, classId);
        await db.run(`DELETE FROM classes WHERE id = ?`, classId);
        await db.run(`DELETE FROM users WHERE id IN (?, ?, ?, ?, ?)`, teacherAId, teacherBId, studentSId, studentXId, parentPId);
    } catch (cleanupErr) {
        console.error('Error cleaning up test data:', cleanupErr);
    }
    server.close();
}

console.log(`\n========================================`);
console.log(`Test Summary: Passed: ${passCount}, Failed: ${failCount}`);
console.log(`========================================\n`);

if (failCount > 0) {
    process.exit(1);
}
