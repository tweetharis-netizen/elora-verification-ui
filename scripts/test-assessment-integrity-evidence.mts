import express from 'express';
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { db } from '../server/database.js';
import { runMigrations } from '../server/db/migrator.js';
import assignmentsRouter from '../server/routes/assignments.js';
import practiceRouter from '../server/routes/practice.routes.js';
import submissionsRouter from '../server/routes/submissions.js';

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

async function request(base: string, path: string, options: RequestInit = {}, user: string | null = 'student_1'): Promise<{ status: number; body: any }> {
    const response = await fetch(`${base}${path}`, {
        ...options,
        headers: {
            'Content-Type': 'application/json',
            ...(user ? { 'x-user-id': user } : {}),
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
const libraryAttemptIds: string[] = [];
const assessmentSubmissionIds: string[] = [];
const draftSubmissionIds: string[] = [];
const foreignSubmissionIds: string[] = [];
const reviewAssignmentId = `assessment-review-${randomUUID()}`;
const reviewAttemptId = `assessment-review-attempt-${randomUUID()}`;
const reviewAnswerText = 'I explained the underlying concept in my own words.';
const originalUser = await db.get('SELECT total_xp FROM users WHERE id = ?', testStudentId) as any;
const app = express();
app.use(express.json());
app.use('/api/assignments', assignmentsRouter);
app.use('/api/practice', practiceRouter);
app.use('/api/submissions', submissionsRouter);
const server = await new Promise<http.Server>(resolve => {
    const instance = app.listen(0, () => resolve(instance));
});
const base = `http://127.0.0.1:${(server.address() as any).port}`;

try {
    console.log('\nAssessment integrity regression checks');

    let verifiedSessionColumnAvailable = false;
    try {
        await db.all('SELECT score_verified FROM game_sessions LIMIT 0');
        verifiedSessionColumnAvailable = true;
    } catch {
        verifiedSessionColumnAvailable = false;
    }
    check(verifiedSessionColumnAvailable, 'Migration adds the provenance flag used to distinguish verified scores from legacy client scores');
    let attemptMetadataColumnsAvailable = false;
    try {
        await db.all('SELECT answers, objective_correct, objective_total, earned_xp FROM practice_attempts LIMIT 0');
        attemptMetadataColumnsAvailable = true;
    } catch {
        attemptMetadataColumnsAvailable = false;
    }
    check(attemptMetadataColumnsAvailable, 'Forward migration adds all metadata columns required by existing practice-attempt tables');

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

    const libraryItem = catalog.body.data.find((item: any) =>
        item.type === 'assignment' && Array.isArray(item.questions) && item.questions.length > 0 &&
        item.questions.every((question: any, index: number) => typeof (question.id ?? String(index)) === 'string')
    );
    check(Boolean(libraryItem), 'A canonical Library assessment template is available for submission testing');
    if (libraryItem) {
        const libraryToken = `library-test-${randomUUID().replace(/-/g, '')}`;
        const libraryAttemptId = `library-${testStudentId}-${libraryItem.id}-${libraryToken}`;
        libraryAttemptIds.push(libraryAttemptId);
        const libraryAnswers = libraryItem.questions.map((question: any, index: number) => ({
            questionId: String(question.id ?? index),
            value: Array.isArray(question.options) && question.options.length > 0
                ? question.options[0]
                : 'A written response for review',
            // These malicious fields must never influence canonical grading.
            isCorrect: true,
            correctAnswer: 'attacker-controlled',
            answerKey: 'attacker-controlled',
        }));
        const beforeLibraryXp = await db.get('SELECT total_xp FROM users WHERE id = ?', testStudentId) as any;
        const librarySubmission = await request(base, `/api/assignments/catalog/${encodeURIComponent(libraryItem.id)}/submit`, {
            method: 'POST',
            body: JSON.stringify({ submissionId: libraryToken, answers: libraryAnswers }),
        });
        check(librarySubmission.status === 201, 'Library submission is graded from the canonical server template');
        if (librarySubmission.status === 201 && typeof librarySubmission.body.submissionId === 'string') {
            if (librarySubmission.body.status === 'submitted') assessmentSubmissionIds.push(librarySubmission.body.submissionId);
            const xpAfterFirst = await db.get('SELECT total_xp FROM users WHERE id = ?', testStudentId) as any;
            const libraryRetry = await request(base, `/api/assignments/catalog/${encodeURIComponent(libraryItem.id)}/submit`, {
                method: 'POST',
                body: JSON.stringify({ submissionId: libraryToken, answers: libraryAnswers }),
            });
            const xpAfterRetry = await db.get('SELECT total_xp FROM users WHERE id = ?', testStudentId) as any;
            check(libraryRetry.status === 200 && libraryRetry.body.idempotent === true, 'Library retry returns the original saved result');
            check(Number(xpAfterRetry?.total_xp || 0) === Number(xpAfterFirst?.total_xp || 0), 'Library retry does not award XP twice');
            check(Number(xpAfterFirst?.total_xp || 0) >= Number(beforeLibraryXp?.total_xp || 0), 'Library XP is only changed by server-validated scoring');
        }
    }

    // An open-ended answer without a rubric must be persisted for teacher review
    // and must not inherit the score/correctness claimed by the browser.
    await db.run(
        `INSERT INTO assignments (id, teacher_id, title, due_date, status, questions, reward_xp)
         VALUES (?, ?, ?, ?, 'published', ?, 100)`,
        reviewAssignmentId,
        'teacher_1',
        'Assessment integrity teacher-review regression',
        new Date(Date.now() + 86400000).toISOString(),
        JSON.stringify([{
            id: 'open-review-q1',
            type: 'open_ended',
            text: 'Explain the concept in your own words.',
            options: [],
            correctAnswer: 'PRIVATE_GRADING_KEY_DO_NOT_LEAK',
            correctOptionIndex: 0,
        }]),
    );
    // The separately mounted legacy submissions router must enforce the same trust boundary.
    const noAuthSubmissionRead = await request(
        base,
        `/api/submissions/assignment/${reviewAssignmentId}/student/${testStudentId}`,
        {},
        null,
    );
    check(noAuthSubmissionRead.status === 401, 'Legacy submission-detail route rejects unauthenticated reads');

    const noAuthSubmissionList = await request(base, `/api/submissions/assignment/${reviewAssignmentId}`, {}, null);
    check(noAuthSubmissionList.status === 401, 'Legacy submission-list route rejects unauthenticated reads');

    const noAuthAiCheck = await request(base, '/api/submissions/nonexistent/ai-check', { method: 'POST' }, null);
    check(noAuthAiCheck.status === 401, 'Legacy AI-check route rejects unauthenticated requests');

    const noAuthTurnIn = await request(base, '/api/submissions/nonexistent/submit', { method: 'POST' }, null);
    check(noAuthTurnIn.status === 401, 'Legacy turn-in/grading route rejects unauthenticated requests');

    const draft = await request(base, '/api/submissions', {
        method: 'POST',
        body: JSON.stringify({
            assignment_id: reviewAssignmentId,
            student_id: 'parent_1',
            status: 'graded',
            content: 'My draft answer belongs to the authenticated student.',
        }),
    });
    check(draft.status === 201 && draft.body.student_id === testStudentId && draft.body.status === 'draft',
        'Draft creation binds ownership and status to the authenticated student');
    const draftSubmissionId = String(draft.body?.id || '');
    if (draftSubmissionId) draftSubmissionIds.push(draftSubmissionId);

    if (draftSubmissionId) {
        const ownDetail = await request(base, `/api/submissions/assignment/${reviewAssignmentId}/student/${testStudentId}`);
        check(ownDetail.status === 200, 'Student can read their own submission');
        const ownQuestionHasKey = (ownDetail.body.questions || []).some((q: any) =>
            Object.keys(q || {}).some((key: string) => /correct|answerkey|rubric/i.test(key))
        );
        check(!ownQuestionHasKey, 'Legacy submission detail hides grading keys from students');

        const otherStudentDetail = await request(
            base,
            `/api/submissions/assignment/${reviewAssignmentId}/student/parent_1`,
        );
        check(otherStudentDetail.status === 404, 'Student cannot read another user’s submission');

        const studentList = await request(base, `/api/submissions/assignment/${reviewAssignmentId}`);
        check(studentList.status === 403, 'Students cannot list every submission for an assignment');

        const ownAiCheck = await request(base, `/api/submissions/${draftSubmissionId}/ai-check`, { method: 'POST' });
        check([200, 422].includes(ownAiCheck.status), 'Own draft AI-check is scoped to the owner and rubric readiness');
    }

    const foreignOwner = await db.get('SELECT id FROM users WHERE id = ?', 'parent_1') as any;
    if (foreignOwner && draftSubmissionId) {
        const foreignId = `assessment-foreign-submission-${randomUUID()}`;
        foreignSubmissionIds.push(foreignId);
        await db.run(
            "INSERT INTO submissions (id, assignment_id, student_id, content, status) VALUES (?, ?, ?, ?, 'draft')",
            foreignId, reviewAssignmentId, 'parent_1', 'Foreign user submission',
        );
        const foreignSubmit = await request(base, `/api/submissions/${foreignId}/submit`, { method: 'POST' });
        check(foreignSubmit.status === 404, 'Student cannot submit or trigger grading for another user’s submission');
    }

    await db.run(
        `INSERT INTO assignment_attempts (id, assignment_id, student_id, status, updated_at)
         VALUES (?, ?, ?, 'in_progress', CURRENT_TIMESTAMP)`,
        reviewAttemptId,
        reviewAssignmentId,
        testStudentId,
    );
    const reviewBeforeXp = await db.get('SELECT total_xp FROM users WHERE id = ?', testStudentId) as any;
    const reviewGameSessionId = `gs_pending_review_${randomUUID().replace(/-/g, '')}`;
    const pendingReview = await request(base, `/api/assignments/attempt/${reviewAttemptId}/submit`, {
        method: 'POST',
        body: JSON.stringify({
            gameSessionId: reviewGameSessionId,
            score: 100,
            results: [{
                questionId: 'open-review-q1',
                studentAnswer: reviewAnswerText,
                isCorrect: true,
                score: 100,
            }],
        }),
    });
    check(pendingReview.status === 200 && pendingReview.body.awaitingReview === true && pendingReview.body.scorePercent === null,
        'Open-ended work without a rubric stays unscored despite client-claimed correctness');
    const savedReviewSubmission = await db.get(
        'SELECT id, status, total_score FROM submissions WHERE assignment_id = ? AND student_id = ?',
        reviewAssignmentId,
        testStudentId,
    ) as any;
    const savedReviewAnswer = savedReviewSubmission
        ? await db.get(
            'SELECT answer_text, is_correct, needs_review, score FROM submission_answers WHERE submission_id = ? AND question_id = ?',
            savedReviewSubmission.id,
            'open-review-q1',
        ) as any
        : null;
    check(Boolean(savedReviewAnswer) &&
        savedReviewAnswer.answer_text === reviewAnswerText &&
        (savedReviewAnswer.is_correct === null || savedReviewAnswer.is_correct === undefined) &&
        Number(savedReviewAnswer.needs_review) === 1,
        'Pending-review responses are persisted with their answer text and review state for teachers');
    const reviewAfterXp = await db.get('SELECT total_xp FROM users WHERE id = ?', testStudentId) as any;
    check(Number(reviewAfterXp?.total_xp || 0) === Number(reviewBeforeXp?.total_xp || 0),
        'Unscored open-ended work does not award XP');
    const pendingReviewGameSession = await db.get(
        'SELECT id, score, score_verified FROM game_sessions WHERE id = ?',
        reviewGameSessionId,
    ) as any;
    check(!pendingReviewGameSession, 'Pending-review assignment does not persist a client-supplied game score as a verified session');
    const pendingReviewRetry = await request(base, `/api/assignments/attempt/${reviewAttemptId}/submit`, {
        method: 'POST',
        body: JSON.stringify({
            gameSessionId: reviewGameSessionId,
            score: 100,
            results: [{ questionId: 'open-review-q1', studentAnswer: reviewAnswerText, isCorrect: true, score: 100 }],
        }),
    });
    check(pendingReviewRetry.status === 200 && pendingReviewRetry.body.idempotent === true,
        'Retrying a pending-review submission returns the saved unscored result');
    const reviewAfterRetryXp = await db.get('SELECT total_xp FROM users WHERE id = ?', testStudentId) as any;
    check(Number(reviewAfterRetryXp?.total_xp || 0) === Number(reviewBeforeXp?.total_xp || 0),
        'Retrying pending-review work still does not award XP');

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
    const xpAfterPracticeSubmit = await db.get('SELECT total_xp FROM users WHERE id = ?', testStudentId) as any;

    const duplicate = await request(base, '/api/practice/submit', {
        method: 'POST',
        body: JSON.stringify({ attemptId: generated.body.attemptId, answers: answers.map(() => 999) }),
    });
    check(duplicate.status === 200 && duplicate.body.idempotent === true, 'Duplicate submission is idempotent');
    const xpAfterPracticeRetry = await db.get('SELECT total_xp FROM users WHERE id = ?', testStudentId) as any;
    check(Number(xpAfterPracticeRetry?.total_xp || 0) === Number(xpAfterPracticeSubmit?.total_xp || 0), 'Adaptive-practice retry does not award XP twice');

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
    // Remove the dedicated teacher-review fixture and its submission rows.
    try {
        const reviewSubmission = await db.get(
            'SELECT id FROM submissions WHERE assignment_id = ? AND student_id = ?',
            reviewAssignmentId,
            testStudentId,
        ) as any;
        if (reviewSubmission?.id) {
            await db.run('DELETE FROM submission_answers WHERE submission_id = ?', reviewSubmission.id);
            await db.run('DELETE FROM submissions WHERE id = ?', reviewSubmission.id);
        }
        for (const id of draftSubmissionIds) {
            try { await db.run('DELETE FROM evaluations WHERE submission_id = ?', id); } catch {}
            await db.run('DELETE FROM submissions WHERE id = ?', id);
        }
        for (const id of foreignSubmissionIds) {
            try { await db.run('DELETE FROM evaluations WHERE submission_id = ?', id); } catch {}
            await db.run('DELETE FROM submissions WHERE id = ?', id);
        }
        await db.run('DELETE FROM assignment_attempts WHERE id = ?', reviewAttemptId);
        await db.run('DELETE FROM assignments WHERE id = ?', reviewAssignmentId);
    } catch (cleanupError) {
        console.warn('Targeted teacher-review cleanup warning:', cleanupError);
    }

    // Only remove rows created by this run. Never wipe all attempts from a shared demo account.
    for (const attemptId of [...practiceAttemptIds, ...libraryAttemptIds]) {
        try {
            await db.run('DELETE FROM learner_evidence_records WHERE attempt_id = ?', attemptId);
            await db.run('DELETE FROM practice_attempts WHERE id = ? AND student_id = ?', attemptId, testStudentId);
        } catch (cleanupError) {
            console.warn('Targeted assessment cleanup warning:', cleanupError);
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
