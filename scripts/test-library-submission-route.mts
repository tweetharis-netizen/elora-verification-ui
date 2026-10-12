import express from 'express';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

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

const originalCwd = process.cwd();
const temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'elora-library-route-'));
let server: http.Server | undefined;
let closeDatabase: (() => Promise<void>) | undefined;

try {
    // database.ts opens its SQLite fallback during module initialization. Change
    // cwd before importing it so this test can never touch the repository DB.
    process.chdir(temporaryDirectory);
    const [{ db, closeDatabase: close }, { runMigrations }, { default: assignmentsRouter }] = await Promise.all([
        import('../server/database.js'),
        import('../server/db/migrator.js'),
        import('../server/routes/assignments.js'),
    ]);
    closeDatabase = close;

    await runMigrations();

    const studentId = 'student_1';
    const parentId = 'parent_1';
    const submissionId = `library-route-submission-${Date.now()}`;
    const attemptId = `library-${studentId}-lib-assign-mcq-1-${submissionId}`;

    await db.run(
        `INSERT INTO users (id, name, email, role) VALUES (?, ?, ?, 'student')`,
        studentId, 'Library Route Student', `${studentId}@test.local`,
    );
    await db.run(
        `INSERT INTO users (id, name, email, role) VALUES (?, ?, ?, 'parent')`,
        parentId, 'Library Route Parent', `${parentId}@test.local`,
    );

    const app = express();
    app.use(express.json());
    app.use('/api/assignments', assignmentsRouter);
    server = await new Promise<http.Server>(resolve => {
        const instance = app.listen(0, () => resolve(instance));
    });
    const base = `http://127.0.0.1:${(server.address() as any).port}`;

    async function request(routePath: string, userId: string, options: RequestInit = {}) {
        const response = await fetch(`${base}${routePath}`, {
            ...options,
            headers: {
                'Content-Type': 'application/json',
                'x-user-id': userId,
                ...(options.headers || {}),
            },
        });
        const text = await response.text();
        let body: any = null;
        try {
            body = text ? JSON.parse(text) : null;
        } catch {
            body = text;
        }
        return { status: response.status, body };
    }

    console.log('\nLibrary submission route regression checks');

    const catalog = await request('/api/assignments/catalog', studentId);
    const item = catalog.body?.data?.find((entry: any) => entry.id === 'lib-assign-mcq-1');
    check(catalog.status === 200 && Boolean(item), 'Library catalog is available to the student');
    check(Boolean(item?.questions?.length), 'LibraryPage-compatible catalog item includes questions');
    check(!Object.keys(item?.questions?.[0] || {}).some(key => /correct|answerKey|rubric/i.test(key)), 'Student catalog omits grading keys');

    const answers = (item?.questions || []).map((question: any) => ({
        questionId: question.id,
        value: question.type === 'mcq' || question.type === 'interactive' ? 0 : '',
    }));
    const submitted = await request('/api/assignments/catalog/lib-assign-mcq-1/submit', studentId, {
        method: 'POST',
        body: JSON.stringify({ submissionId, answers }),
    });
    const createdSubmissionId = submitted.body?.submissionId || null;
    check(submitted.status === 201 && typeof submitted.body?.submissionId === 'string', 'Valid student submission is accepted');
    check(submitted.body?.totalQuestions === answers.length, 'Submission response matches the catalog question count');

    const duplicate = await request('/api/assignments/catalog/lib-assign-mcq-1/submit', studentId, {
        method: 'POST',
        body: JSON.stringify({ submissionId, answers }),
    });
    check(duplicate.status === 200 && duplicate.body?.idempotent === true, 'Repeat submission is idempotent');

    const invalid = await request('/api/assignments/catalog/lib-assign-mcq-1/submit', studentId, {
        method: 'POST',
        body: JSON.stringify({
            submissionId: `${submissionId}-invalid`,
            answers: [{ questionId: 'not-a-catalog-question', value: 0 }],
        }),
    });
    check(invalid.status === 400, 'Unknown question IDs are rejected');

    const wrongRole = await request('/api/assignments/catalog/lib-assign-mcq-1/submit', parentId, {
        method: 'POST',
        body: JSON.stringify({ submissionId: `${submissionId}-parent`, answers }),
    });
    check(wrongRole.status === 403, 'Non-students cannot submit library assessments');
} finally {
    if (server) {
        await new Promise<void>(resolve => server!.close(() => resolve()));
    }
    await closeDatabase?.();
    process.chdir(originalCwd);
    await fs.rm(temporaryDirectory, { recursive: true, force: true });
}

if (failed > 0) process.exitCode = 1;
console.log(`\n${failed === 0 ? 'All' : failed} library submission route checks completed.`);
