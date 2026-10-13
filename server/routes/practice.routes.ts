// server/routes/practice.routes.ts
// ─────────────────────────────────────────────────────────────────────────────
// Adaptive Practice Generation endpoints:
//   POST /api/practice/generate  — reads student's latest synthesis, calls LLM,
//                                   returns 3 MCQ questions as JSON array.
//   POST /api/practice/submit    — receives student answers, scores them, saves
//                                   to assessment_submissions, returns score.
// ─────────────────────────────────────────────────────────────────────────────

import { Router } from 'express';
import crypto from 'crypto';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { db, executeTransaction } from '../database.js';
import { callModel } from '../llm/eloraLlmClient.js';
import { recordLearnerEvidence } from '../services/learningProfileService.js';

const router = Router();

// ── Types ─────────────────────────────────────────────────────────────────────

interface PracticeQuestion {
    id: string;
    questionText: string;
    options: string[];
    correctOptionIndex: number;
    conceptId?: string | null;
}

// ── Deterministic fallback questions (used when no synthesis / LLM unavailable) ──

const FALLBACK_QUESTIONS: PracticeQuestion[] = [
    {
        id: 'fallback-q1',
        questionText: 'Which of the following correctly factorises x² + 5x + 6?',
        options: ['(x + 1)(x + 6)', '(x + 2)(x + 3)', '(x − 2)(x − 3)', '(x + 3)(x + 2) — same as B'],
        correctOptionIndex: 1,
    },
    {
        id: 'fallback-q2',
        questionText: 'Using the quadratic formula, how many solutions does x² − 4 = 0 have?',
        options: ['None', 'Exactly one', 'Exactly two', 'Infinitely many'],
        correctOptionIndex: 2,
    },
    {
        id: 'fallback-q3',
        questionText: 'What is the value of the discriminant (b² − 4ac) for 2x² + 3x − 2 = 0?',
        options: ['7', '9', '17', '25'],
        correctOptionIndex: 3,
    },
];

// ── Helper: parse LLM output into PracticeQuestion[] ─────────────────────────

function parsePracticeQuestions(raw: string): PracticeQuestion[] {
    // Strip markdown code fences if present
    const cleaned = raw
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/```\s*$/i, '')
        .trim();

    let parsed: unknown;
    try {
        parsed = JSON.parse(cleaned);
    } catch {
        console.warn('[practice/generate] LLM output was not valid JSON – using fallback');
        return FALLBACK_QUESTIONS;
    }

    if (!Array.isArray(parsed) || parsed.length === 0) {
        return FALLBACK_QUESTIONS;
    }

    const questions: PracticeQuestion[] = [];
    for (const item of parsed) {
        if (
            typeof item?.questionText === 'string' &&
            Array.isArray(item?.options) &&
            item.options.length >= 2 &&
            Number.isInteger(item?.correctOptionIndex) &&
            item.correctOptionIndex >= 0 &&
            item.correctOptionIndex < item.options.length
        ) {
            questions.push({
                id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : crypto.randomUUID(),
                questionText: String(item.questionText),
                options: item.options.map(String),
                correctOptionIndex: Number(item.correctOptionIndex),
                conceptId: typeof item.conceptId === 'string' ? item.conceptId : null,
            });
        }
    }

    return questions.length >= 1 ? questions.slice(0, 5) : FALLBACK_QUESTIONS;
}

// ── POST /api/practice/generate ───────────────────────────────────────────────

router.post('/generate', requireAuth, requireRole('student'), async (req: any, res: any) => {
    try {
        const studentId: string = req.user!.id;

        // 1. Fetch the most recent synthesis for this student (any class)
        const synthesis = await executeTransaction(async () => {
                    return await db.get(
                                    `SELECT summary_content, class_id
                 FROM daily_synthesis
                 WHERE student_id = ?
                 ORDER BY created_at DESC
                 LIMIT 1`,
                                    studentId,
                                ) as { summary_content: string; class_id: string | null } | undefined;
                });

        const targetTopic = req.body?.concept || req.body?.conceptId || req.body?.topic;
        const contextText = targetTopic
            ? `Target Concept: ${targetTopic}. Focus specifically on key questions, foundational rules, and problem solving for this skill.`
            : (synthesis?.summary_content?.trim() || 'Algebra: factorisation of quadratic expressions, the quadratic formula, and linear inequalities.');

        // 2. Build the LLM prompt
        const systemPrompt = [
            'You are an educational quiz generator for secondary school students.',
            'Generate exactly 3 multiple-choice questions based on the provided learning context.',
            'IMPORTANT: Return ONLY a valid JSON array — no prose, no markdown fences.',
            'Each element must be an object with exactly these keys:',
            '  "questionText" (string) — the question',
            '  "options" (array of 4 strings) — answer choices labelled naturally',
            '  "correctOptionIndex" (integer 0-3) — zero-based index of the correct answer',
            'Questions must be clearly answerable from the given context.',
            'Difficulty: medium. Language: clear and student-friendly.',
        ].join('\n');

        const userPrompt = `Learning context:\n${contextText}\n\nGenerate 3 quiz questions now.`;

        // 3. Call the LLM (falls back to mock automatically if provider is unset)
        let rawOutput: string;
        try {
            rawOutput = await callModel({
                agentName: 'daily-synthesis', // reuse existing agent slot
                messages: [
                    { role: 'system', content: systemPrompt },
                    { role: 'user', content: userPrompt },
                ],
                temperature: 0.4,
                maxTokens: 4096,
                complexity: 'fast',
            });
        } catch (llmError) {
            console.error('[practice/generate] LLM call failed, using fallback questions:', llmError);
            rawOutput = JSON.stringify(FALLBACK_QUESTIONS);
        }

        // 4. Parse and persist the canonical attempt before returning any questions.
        const questions = parsePracticeQuestions(rawOutput);
        const attemptId = crypto.randomUUID();
        const topicLabel = targetTopic || 'Today\'s Synthesis Review';
        await db.run(
            `INSERT INTO practice_attempts
                (id, student_id, class_id, topic, concept_id, questions, status)
             VALUES (?, ?, ?, ?, ?, ?, 'open')`,
            attemptId,
            studentId,
            synthesis?.class_id ?? null,
            topicLabel,
            req.body?.conceptId || targetTopic || null,
            JSON.stringify(questions),
        );
        res.json({
            attemptId,
            questions: questions.map(({ correctOptionIndex: _key, ...question }) => question),
            classId: synthesis?.class_id ?? null,
            topic: topicLabel,
            conceptId: req.body?.conceptId || targetTopic || null,
        });
    } catch (error: any) {
        console.error('[practice/generate] Unexpected error:', error);
        res.status(500).json({ error: error.message || 'Failed to generate practice questions' });
    }
});

// ── POST /api/practice/submit ─────────────────────────────────────────────────

router.post('/submit', requireAuth, requireRole('student'), async (req: any, res: any) => {
    try {
        const studentId: string = req.user!.id;
        const { answers, attemptId } = req.body as {
            answers: number[] | Record<string, number | null>;
            attemptId: string;
        };

        const answersAreArray = Array.isArray(answers);
        const answersAreMap = answers !== null && typeof answers === 'object' && !answersAreArray;
        if (typeof attemptId !== 'string' || !attemptId.trim() || (!answersAreArray && !answersAreMap)) {
            return res.status(400).json({ error: 'attemptId and a valid answers array or map are required' });
        }

        const result = await executeTransaction(async () => {
            const attempt = await db.get(
                `SELECT * FROM practice_attempts WHERE id = ? AND student_id = ?`,
                attemptId.trim(),
                studentId,
            ) as any;
            if (!attempt) {
                return { status: 404, body: { error: 'Practice attempt not found' } };
            }
            if (attempt.status === 'submitted' || attempt.status === 'needs_review') {
                const awaitingReview = attempt.percentage === null || attempt.percentage === undefined;
                return {
                    status: 200,
                    body: {
                        submissionId: attempt.submission_id,
                        score: attempt.score,
                        correctCount: Number(attempt.objective_correct ?? attempt.score ?? 0),
                        objectiveTotal: Number(attempt.objective_total ?? attempt.total_questions ?? 0),
                        totalQuestions: attempt.total_questions,
                        percentage: awaitingReview ? null : attempt.percentage,
                        earnedXP: Number(attempt.earned_xp || 0),
                        awaitingReview,
                        status: awaitingReview ? 'awaiting_review' : 'submitted',
                        topic: attempt.topic,
                        idempotent: true,
                    },
                };
            }

            let canonicalQuestions: PracticeQuestion[];
            try {
                canonicalQuestions = JSON.parse(attempt.questions);
            } catch {
                return { status: 500, body: { error: 'Stored practice attempt is invalid' } };
            }
            if (!Array.isArray(canonicalQuestions) || canonicalQuestions.length === 0) {
                return { status: 500, body: { error: 'Stored practice attempt has no questions' } };
            }

            const answerFor = (question: PracticeQuestion, index: number): unknown =>
                Array.isArray(answers) ? answers[index] : (answers as Record<string, number | null>)[question.id];
            if (Array.isArray(answers) && answers.length > canonicalQuestions.length) {
                return { status: 400, body: { error: 'Too many answers submitted' } };
            }
            if (!Array.isArray(answers)) {
                const knownIds = new Set(canonicalQuestions.map(question => question.id));
                if (Object.keys(answers as Record<string, number | null>).some(questionId => !knownIds.has(questionId))) {
                    return { status: 400, body: { error: 'Unknown question ID submitted' } };
                }
            }
            for (let i = 0; i < canonicalQuestions.length; i++) {
                const value = answerFor(canonicalQuestions[i], i);
                if (value !== null && value !== undefined &&
                    (!Number.isInteger(value) || Number(value) < 0 || Number(value) >= canonicalQuestions[i].options.length)) {
                    return { status: 400, body: { error: 'Invalid option index' } };
                }
            }

            const correct = canonicalQuestions.reduce((count, question, index) =>
                answerFor(question, index) === question.correctOptionIndex ? count + 1 : count, 0);
            const totalQuestions = canonicalQuestions.length;
            const percentage = Math.round((correct / totalQuestions) * 100);
            const submissionId = crypto.randomUUID();
            const earnedXP = correct > 0 ? correct * 10 : 0;

            const updateResult = await db.run(
                `UPDATE practice_attempts
                 SET status = 'submitted', answers = ?, score = ?, total_questions = ?, percentage = ?,
                     submission_id = ?, objective_correct = ?, objective_total = ?, earned_xp = ?,
                     submitted_at = CURRENT_TIMESTAMP
                 WHERE id = ? AND student_id = ? AND status = 'open'`,
                JSON.stringify(answers), correct, totalQuestions, percentage, submissionId,
                correct, totalQuestions, earnedXP, attemptId.trim(), studentId,
            );
            const savedAttempt = await db.get(
                `SELECT * FROM practice_attempts WHERE id = ? AND student_id = ?`,
                attemptId.trim(), studentId,
            ) as any;
            if (!savedAttempt || savedAttempt.submission_id !== submissionId) {
                return {
                    status: 200,
                    body: {
                        submissionId: savedAttempt?.submission_id,
                        score: savedAttempt?.score,
                        correctCount: Number(savedAttempt?.objective_correct ?? savedAttempt?.score ?? 0),
                        objectiveTotal: Number(savedAttempt?.objective_total ?? savedAttempt?.total_questions ?? 0),
                        totalQuestions: savedAttempt?.total_questions,
                        percentage: savedAttempt?.percentage ?? null,
                        earnedXP: Number(savedAttempt?.earned_xp || 0),
                        awaitingReview: savedAttempt?.percentage === null || savedAttempt?.percentage === undefined,
                        status: savedAttempt?.percentage === null || savedAttempt?.percentage === undefined ? 'awaiting_review' : 'submitted',
                        topic: savedAttempt?.topic || attempt.topic,
                        idempotent: true,
                    },
                };
            }

            await db.run(
                `INSERT INTO assessment_submissions
                    (id, student_id, class_id, topic, score, total_questions, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
                submissionId, studentId, attempt.class_id, attempt.topic, correct, totalQuestions,
            );
            await db.run(
                `UPDATE users SET total_xp = COALESCE(total_xp, 0) + ?
                 WHERE id = ?`,
                earnedXP,
                studentId,
            );
            for (const [index, question] of canonicalQuestions.entries()) {
                const answer = answerFor(question, index);
                // An omitted response is not evidence that the learner holds a misconception.
                if (answer === null || answer === undefined) continue;
                await recordLearnerEvidence({
                    studentId,
                    assignmentId: `practice:${attemptId.trim()}`,
                    questionId: question.id,
                    attemptId: attemptId.trim(),
                    conceptId: question.conceptId || attempt.concept_id || attempt.topic,
                    outcome: answer === question.correctOptionIndex ? 'correct' : 'incorrect',
                    awardedPoints: answer === question.correctOptionIndex ? 100 : 0,
                    maxPoints: 100,
                    sourceType: 'mcq',
                    gradingSource: 'system',
                });
            }
            return {
                status: 200,
                body: {
                    submissionId,
                    score: correct,
                    correctCount: correct,
                    objectiveTotal: totalQuestions,
                    totalQuestions,
                    percentage,
                    earnedXP,
                    awaitingReview: false,
                    status: 'submitted',
                    topic: attempt.topic,
                },
            };
        });
        return res.status(result.status).json(result.body);
    } catch (error: any) {
        console.error('[practice/submit] Unexpected error:', error);
        res.status(500).json({ error: error.message || 'Failed to submit practice' });
    }
});

export default router;
