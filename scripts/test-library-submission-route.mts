import express from 'express';
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { db } from '../server/database.js';
import { runMigrations } from '../server/db/migrator.js';
import assignmentsRouter from '../server/routes/assignments.js';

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

await runMigrations();

const suffix = `${Date.now()}-${randomUUID()}`;
const studentId = 'student_1';
const submissionId = `library-route-submission-${suffix}`;
const attemptId = `library-${studentId}-lib-assign-mcq-1-${submissionId}`;
const initialXp = (await db.get(`SELECT total_xp FROM users WHERE id = ?`, studentId) as any)?.total_xp ?? 0;
let createdSubmissionId: string | null = null;

const app = express();
app.use(express.json());
app.use('/api/assignments', assignmentsRouter);
const server = await new Promise<http.Server>(resolve => {
    const instance = app.listen(0, () => resolve(instance));
});
const base = `http://127.0.0.1:${(server.address() as any).port}`;

async function request(path: string, userId: string, options: RequestInit = {}) {
    const response = await fetch(`${base}${path}`, {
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

try {
    console.log('\nLibrary submission route regression checks');

    const catalog = await request('/api/assignments/catalog', 'student_1');
    const item = catalog.body?.data?.find((entry: any) => entry.id === 'lib-assign-mcq-1');
    check(catalog.status === 200 && Boolean(item), 'Library catalog is available to the student');
    check(Boolean(item?.questions?.length), 'LibraryPage-compatible catalog item includes questions');
    check(!Object.keys(item?.questions?.[0] || {}).some(key => /correct|answerKey|rubric/i.test(key)), 'Student catalog omits grading keys');

    const answers = (item?.questions || []).map((question: any) => ({
        questionId: question.id,
        value: question.type === 'mcq' || question.type === 'interactive' ? 0 : '',
    }));
    const submitted = await request('/api/assignments/catalog/lib-assign-mcq-1/submit', 'student_1', {
        method: 'POST',
        body: JSON.stringify({ submissionId, answers }),
    });
    createdSubmissionId = submitted.body?.submissionId || null;
    check(submitted.status === 201 && typeof submitted.body?.submissionId === 'string', 'Valid student submission is accepted');
    check(submitted.body?.totalQuestions === answers.length, 'Submission response matches the catalog question count');

    const duplicate = await request('/api/assignments/catalog/lib-assign-mcq-1/submit', 'student_1', {
        method: 'POST',
        body: JSON.stringify({ submissionId, answers }),
    });
    check(duplicate.status === 200 && duplicate.body?.idempotent === true, 'Repeat submission is idempotent');

    const invalid = await request('/api/assignments/catalog/lib-assign-mcq-1/submit', 'student_1', {
        method: 'POST',
        body: JSON.stringify({
            submissionId: `${submissionId}-invalid`,
            answers: [{ questionId: 'not-a-catalog-question', value: 0 }],
        }),
    });
    check(invalid.status === 400, 'Unknown question IDs are rejected');

    const wrongRole = await request('/api/assignments/catalog/lib-assign-mcq-1/submit', 'parent_1', {
        method: 'POST',
        body: JSON.stringify({ submissionId: `${submissionId}-parent`, answers }),
    });
    check(wrongRole.status === 403, 'Non-students cannot submit library assessments');
} finally {
    server.close();
    await db.run(`DELETE FROM learner_evidence_records WHERE attempt_id = ?`, attemptId);
    if (createdSubmissionId) {
        await db.run(`DELETE FROM assessment_submissions WHERE id = ?`, createdSubmissionId);
    }
    await db.run(`DELETE FROM practice_attempts WHERE id = ? AND student_id = ?`, attemptId, studentId);
    await db.run(`UPDATE users SET total_xp = ? WHERE id = ?`, initialXp, studentId);
}

if (failed > 0) process.exitCode = 1;
console.log(`\n${failed === 0 ? 'All' : failed} library submission route checks completed.`);
