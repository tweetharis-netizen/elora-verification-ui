import express from 'express';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

// Never let this regression test connect to a developer or production database.
const originalCwd = process.cwd();
const envKeys = ['NODE_ENV', 'DATABASE_URL', 'SUPABASE_DB_URL', 'SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY'] as const;
const originalEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
process.env.NODE_ENV = 'test';
for (const key of envKeys.filter((key) => key !== 'NODE_ENV')) delete process.env[key];
const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'elora-assessment-integrity-'));
process.chdir(tempDir);

// Import database-backed modules only after pointing SQLite at the disposable temp directory.
const { db } = await import('../server/database.js');
const { runMigrations } = await import('../server/db/migrator.js');
const assignmentsRouter = (await import('../server/routes/assignments.js')).default;
const practiceRouter = (await import('../server/routes/practice.routes.js')).default;

const PASS = '\x1b[32m✓\x1b[0m';
const FAIL = '\x1b[31m✗\x1b[0m';
let failed = 0;

function check(condition: boolean, message: string): void {
    if (condition) console.log(`  ${PASS} ${message}`);
    else {
        console.error(`  ${FAIL} ${message}`);
        failed++;
    }
}

async function request(base: string, path: string, options: RequestInit = {}, user = 'student_1'): Promise<{ status: number; body: any }> {
    const response = await fetch(`${base}${path}`, {
        ...options,
        headers: {
            'Content-Type': 'application/json',
            'x-user-id': user,
            ...(options.headers || {}),
        },
    });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null };
}

let server: http.Server;
try {
    await runMigrations();

    // The disposable SQLite database enforces foreign keys. Seed the identities
    // used by the header-auth test harness so practice attempts can be persisted.
    await db.run(
        `INSERT INTO users (id, name, email, role, is_verified)
         VALUES (?, ?, ?, ?, 1)
         ON CONFLICT (id) DO NOTHING`,
        'student_1', 'Test Student', 'student_1@tests.elora.invalid', 'student',
    );
    await db.run(
        `INSERT INTO users (id, name, email, role, is_verified)
         VALUES (?, ?, ?, ?, 1)
         ON CONFLICT (id) DO NOTHING`,
        'parent_1', 'Test Parent', 'parent_1@tests.elora.invalid', 'parent',
    );

    const app = express();
app.use(express.json());
app.use('/api/assignments', assignmentsRouter);
app.use('/api/practice', practiceRouter);
server = await new Promise<http.Server>(resolve => {
    const instance = app.listen(0, () => resolve(instance));
});
const base = `http://127.0.0.1:${(server.address() as any).port}`;

try {
    console.log('\nAssessment integrity regression checks');

    const catalog = await request(base, '/api/assignments/catalog');
    const studentQuestion = catalog.body.data.find((item: any) => item.type === 'assignment')?.questions?.[0] || {};
    check(catalog.status === 200, 'Student catalog is available');
    check(!Object.keys(studentQuestion).some(key => /correct|answerKey|rubric/i.test(key)), 'Student catalog omits grading keys');

    const generated = await request(base, '/api/practice/generate', { method: 'POST', body: '{}' });
    check(generated.status === 200 && typeof generated.body.attemptId === 'string', 'Practice generation persists and returns an attempt ID');
    check(!Object.keys(generated.body.questions?.[0] || {}).some(key => /correct|answerKey/i.test(key)), 'Generated practice omits answer keys');

    const answers = (generated.body.questions || []).map(() => 0);
    const submitted = await request(base, '/api/practice/submit', {
        method: 'POST',
        body: JSON.stringify({
            attemptId: generated.body.attemptId,
            answers,
            questions: [{ correctOptionIndex: 0, correctAnswer: 'attacker-controlled' }],
        }),
    });
    check(submitted.status === 200 && submitted.body.totalQuestions === generated.body.questions.length, 'Submission ignores client-supplied question data');

    const duplicate = await request(base, '/api/practice/submit', {
        method: 'POST',
        body: JSON.stringify({ attemptId: generated.body.attemptId, answers: answers.map(() => 999) }),
    });
    check(duplicate.status === 200 && duplicate.body.idempotent === true, 'Duplicate submission is idempotent');

    const wrongRole = await request(base, '/api/practice/submit', {
        method: 'POST',
        body: JSON.stringify({ attemptId: generated.body.attemptId, answers }),
    }, 'parent_1');
    check(wrongRole.status === 403, 'Non-student cannot submit another student attempt');

    const invalid = await request(base, '/api/practice/submit', {
        method: 'POST',
        body: JSON.stringify({ attemptId: generated.body.attemptId + '-missing', answers }),
    });
    check(invalid.status === 404, 'Missing attempts are rejected');
} finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.run(`DELETE FROM practice_attempts WHERE student_id = 'student_1'`);
    await db.run(`DELETE FROM assessment_submissions WHERE student_id = 'student_1'`);
}

} finally {
    process.chdir(originalCwd);
    await fs.rm(tempDir, { recursive: true, force: true });
    for (const key of envKeys) {
        const value = originalEnv[key];
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
    }
}

if (failed > 0) process.exitCode = 1;
console.log(`\n${failed === 0 ? 'All' : failed} assessment integrity checks completed.`);
