import express from 'express';
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { db } from '../server/database.js';
import { runMigrations } from '../server/db/migrator.js';
import assignmentsRouter from '../server/routes/assignments.js';
import practiceRouter from '../server/routes/practice.routes.js';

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

await runMigrations();
const testStudentId = 'student_1';
const practiceTopic = `assessment-integrity-test-${randomUUID()}`;
const practiceAttemptIds: string[] = [];
const assessmentSubmissionIds: string[] = [];
const originalUser = await db.get('SELECT total_xp FROM users WHERE id = ?', testStudentId) as any;
const app = express();
app.use(express.json());
app.use('/api/assignments', assignmentsRouter);
app.use('/api/practice', practiceRouter);
const server = await new Promise<http.Server>(resolve => {
    const instance = app.listen(0, () => resolve(instance));
});
const base = `http://127.0.0.1:${(server.address() as any).port}`;

try {
    console.log('\nAssessment integrity regression checks');

    const catalog = await request(base, '/api/assignments/catalog');
    const studentQuestion = catalog.body.data.find((item: any) => item.type === 'assignment')?.questions?.[0] || {};
    const hasForbiddenGradingField = (value: any): boolean => {
        if (Array.isArray(value)) return value.some(hasForbiddenGradingField);
        if (!value || typeof value !== 'object') return false;
        return Object.entries(value).some(([key, nested]) =>
            /^answer$|correct|answerkey|rubric|modelanswer|solutionsteps|workedsolution|answerexplanation|reasoning|explanation/i.test(key) ||
            hasForbiddenGradingField(nested)
        );
    };
    check(catalog.status === 200, 'Student catalog is available');
    check(!hasForbiddenGradingField(catalog.body.data), 'Student catalog omits answer keys, rubrics, explanations and nested grading fields');

    const hiddenKeyResponse = await request(base, '/api/assignments/catalog/__missing_library_item__/submit', {
        method: 'POST',
        body: JSON.stringify({ submissionId: 'route-registration-test', answers: [] }),
    });
    check(hiddenKeyResponse.status === 400, 'Library submit route is registered and rejects unknown templates without writing data');

    const generated = await request(base, '/api/practice/generate', {
        method: 'POST',
        body: JSON.stringify({ concept: practiceTopic, conceptId: practiceTopic }),
    });
    check(generated.status === 200 && typeof generated.body.attemptId === 'string', 'Practice generation persists and returns an attempt ID');
    if (typeof generated.body.attemptId === 'string') practiceAttemptIds.push(generated.body.attemptId);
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
    if (typeof submitted.body.submissionId === 'string') assessmentSubmissionIds.push(submitted.body.submissionId);

    const duplicate = await request(base, '/api/practice/submit', {
        method: 'POST',
        body: JSON.stringify({ attemptId: generated.body.attemptId, answers: answers.map(() => 999) }),
    });
    check(duplicate.status === 200 && duplicate.body.idempotent === true, 'Duplicate submission is idempotent');

    const wrongOwner = await request(base, '/api/practice/submit', {
        method: 'POST',
        body: JSON.stringify({ attemptId: generated.body.attemptId, answers }),
    }, 'student_2');
    check([401, 403, 404].includes(wrongOwner.status), 'A different account cannot submit another student attempt');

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
    server.close();
    // Only remove rows created by this run. Never wipe all attempts from a shared demo account.
    for (const attemptId of practiceAttemptIds) {
        try {
            await db.run('DELETE FROM learner_evidence_records WHERE attempt_id = ?', attemptId);
            await db.run('DELETE FROM practice_attempts WHERE id = ? AND student_id = ?', attemptId, testStudentId);
        } catch (cleanupError) {
            console.warn('Targeted practice cleanup warning:', cleanupError);
        }
    }
    for (const submissionId of assessmentSubmissionIds) {
        try {
            await db.run('DELETE FROM assessment_submissions WHERE id = ?', submissionId);
        } catch (cleanupError) {
            console.warn('Targeted submission cleanup warning:', cleanupError);
        }
    }
    try {
        await db.run('DELETE FROM learner_evidence WHERE student_id = ? AND concept_id = ?', testStudentId, practiceTopic);
        if (originalUser) {
            await db.run('UPDATE users SET total_xp = ? WHERE id = ?', Number(originalUser.total_xp || 0), testStudentId);
        }
    } catch (cleanupError) {
        console.warn('Targeted evidence cleanup warning:', cleanupError);
    }
}

if (failed > 0) process.exitCode = 1;
console.log(`\n${failed === 0 ? 'All' : failed} assessment integrity checks completed.`);
