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

const router = Router();

// ── Types ─────────────────────────────────────────────────────────────────────

interface PracticeQuestion {
    questionText: string;
    options: string[];
    correctOptionIndex: number;
}

// ── Deterministic fallback questions (used when no synthesis / LLM unavailable) ──

const FALLBACK_QUESTIONS: PracticeQuestion[] = [
    {
        questionText: 'Which of the following correctly factorises x² + 5x + 6?',
        options: ['(x + 1)(x + 6)', '(x + 2)(x + 3)', '(x − 2)(x − 3)', '(x + 3)(x + 2) — same as B'],
        correctOptionIndex: 1,
    },
    {
        questionText: 'Using the quadratic formula, how many solutions does x² − 4 = 0 have?',
        options: ['None', 'Exactly one', 'Exactly two', 'Infinitely many'],
        correctOptionIndex: 2,
    },
    {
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
            typeof item?.correctOptionIndex === 'number'
        ) {
            questions.push({
                questionText: String(item.questionText),
                options: item.options.map(String),
                correctOptionIndex: Number(item.correctOptionIndex),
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

        // 4. Parse and return
        const questions = parsePracticeQuestions(rawOutput);
        res.json({
            questions,
            classId: synthesis?.class_id ?? null,
            topic: targetTopic || 'Today\'s Synthesis Review',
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
        const { answers, questions, classId, topic } = req.body as {
            answers: number[];
            questions: PracticeQuestion[];
            classId?: string | null;
            topic?: string;
        };

        if (!Array.isArray(answers) || !Array.isArray(questions) || questions.length === 0) {
            return res.status(400).json({ error: 'answers and questions arrays are required' });
        }

        // 1. Score
        let correct = 0;
        for (let i = 0; i < questions.length; i++) {
            if (answers[i] === questions[i].correctOptionIndex) correct++;
        }

        const totalQuestions = questions.length;
        const submissionId = crypto.randomUUID();
        const topicLabel = topic || 'General Practice';

        // 2. Verify class_id FK exists and persist within a single transaction
        const safeClassId = await executeTransaction(async () => {
                    let sId: string | null = classId ?? null;
                    if (sId) {
                        const classExists = await db.get('SELECT id FROM classes WHERE id = ?', sId);
                        if (!classExists) sId = null;
                    }

                    await db.run(
                                    `INSERT INTO assessment_submissions (id, student_id, class_id, topic, score, total_questions, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
                                    submissionId,
                                    studentId,
                                    sId,
                                    topicLabel,
                                    correct,
                                    totalQuestions,
                                );
                    return sId;
                });

        // 4. Respond
        res.json({
            submissionId,
            score: correct,
            totalQuestions,
            percentage: Math.round((correct / totalQuestions) * 100),
            topic: topicLabel,
        });
    } catch (error: any) {
        console.error('[practice/submit] Unexpected error:', error);
        res.status(500).json({ error: error.message || 'Failed to submit practice' });
    }
});

export default router;
