// server/routes/feynman.routes.ts
// ─────────────────────────────────────────────────────────────────────────────
// Feynman Voice Coach evaluation endpoint:
//   POST /api/feynman/evaluate — takes student verbal explanation transcript,
//                                 analyzes it via LLM, identifies gaps, and
//                                 auto-generates FSRS flashcards for weak areas.
// ─────────────────────────────────────────────────────────────────────────────

import { Router } from 'express';
import crypto from 'crypto';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { db } from '../database.js';
import { callModel } from '../llm/eloraLlmClient.js';

const router = Router();

// ── Types ─────────────────────────────────────────────────────────────────────

interface FeynmanFlashcard {
    front: string;
    back: string;
}

interface FeynmanEvaluation {
    feedback: string;
    gaps: string[];
    flashcards: FeynmanFlashcard[];
}

// ── Helper: parse LLM output into FeynmanEvaluation ──────────────────────────

const FALLBACK_EVALUATION: FeynmanEvaluation = {
    feedback: "Great effort explaining this concept! Your explanation shows you're engaging with the material. To deepen your understanding, try connecting each idea back to its foundational principle and use precise terminology. Keep practising — you're building real mastery!",
    gaps: ['Consider reviewing the core definition', 'Try connecting the concept to a real-world example'],
    flashcards: [
        { front: 'What is the core definition of this concept?', back: 'Review your class materials for the precise definition and key characteristics.' },
        { front: 'Give a real-world example of this concept in action.', back: 'Think about everyday situations where this principle applies.' },
    ],
};

function parseFeynmanEvaluation(raw: string): FeynmanEvaluation {
    const cleaned = raw
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/```\s*$/i, '')
        .trim();

    let parsed: unknown;
    try {
        parsed = JSON.parse(cleaned);
    } catch {
        console.warn('[feynman/evaluate] LLM output was not valid JSON — using fallback');
        return FALLBACK_EVALUATION;
    }

    const obj = parsed as any;
    if (
        typeof obj?.feedback !== 'string' ||
        !Array.isArray(obj?.gaps) ||
        !Array.isArray(obj?.flashcards)
    ) {
        return FALLBACK_EVALUATION;
    }

    const gaps = obj.gaps.filter((g: unknown) => typeof g === 'string').slice(0, 5);
    const flashcards: FeynmanFlashcard[] = obj.flashcards
        .filter((fc: any) => typeof fc?.front === 'string' && typeof fc?.back === 'string')
        .slice(0, 3)
        .map((fc: any) => ({ front: String(fc.front), back: String(fc.back) }));

    return {
        feedback: obj.feedback,
        gaps: gaps.length > 0 ? gaps : FALLBACK_EVALUATION.gaps,
        flashcards: flashcards.length > 0 ? flashcards : FALLBACK_EVALUATION.flashcards,
    };
}

// ── POST /api/feynman/evaluate ────────────────────────────────────────────────

router.post('/evaluate', requireAuth, requireRole('student'), async (req: any, res: any) => {
    try {
        const studentId: string = req.user!.id;
        const { transcript, concept } = req.body as { transcript?: string; concept?: string };

        // Input validation
        if (!transcript || typeof transcript !== 'string' || transcript.trim().length < 20) {
            return res.status(400).json({
                error: 'transcript is required and must be at least 20 characters long',
            });
        }

        if (!concept || typeof concept !== 'string' || concept.trim().length < 2) {
            return res.status(400).json({
                error: 'concept is required and must be at least 2 characters long',
            });
        }

        const trimmedTranscript = transcript.trim();
        const trimmedConcept = concept.trim();

        // Build the LLM prompt
        const systemPrompt = [
            'You are a Feynman Technique evaluation coach for secondary school students.',
            'The student has attempted to explain a concept in their own words (as if teaching it to someone else).',
            'Your job is to:',
            '1. Analyze their explanation for accuracy, completeness, and clarity.',
            '2. Identify specific gaps in understanding or misconceptions.',
            '3. Provide constructive, encouraging feedback — never discouraging.',
            '4. Generate 2-3 flashcards that target the specific weak areas you identified.',
            '',
            'IMPORTANT: Return ONLY a valid JSON object (no markdown fences, no prose) with exactly these keys:',
            '  "feedback" (string) — a warm, constructive critique of their explanation (2-4 sentences)',
            '  "gaps" (array of strings) — 1-5 specific knowledge gaps or misconceptions identified',
            '  "flashcards" (array of objects) — 2-3 flashcards, each with "front" (question) and "back" (answer) strings',
            '',
            'Flashcard questions should directly address the gaps found.',
            'Keep language clear, student-friendly, and encouraging.',
        ].join('\n');

        const userPrompt = [
            `Target concept: ${trimmedConcept}`,
            '',
            `Student's explanation:`,
            trimmedTranscript,
            '',
            'Evaluate this explanation and generate targeted flashcards now.',
        ].join('\n');

        // Call the LLM
        let rawOutput: string;
        try {
            rawOutput = await callModel({
                agentName: 'feynman-evaluator',
                messages: [
                    { role: 'system', content: systemPrompt },
                    { role: 'user', content: userPrompt },
                ],
                temperature: 0.5,
                maxTokens: 4096,
                complexity: 'fast',
            });
        } catch (llmError) {
            console.error('[feynman/evaluate] LLM call failed, using fallback:', llmError);
            rawOutput = JSON.stringify(FALLBACK_EVALUATION);
        }

        // Parse
        const evaluation = parseFeynmanEvaluation(rawOutput);

        // Insert flashcards into the existing flashcards table
        let createdCardsCount = 0;
        for (const card of evaluation.flashcards) {
            try {
                const cardId = crypto.randomUUID();
                await db.run(
                    `INSERT INTO flashcards (id, user_id, front, back, subject, topic_tag, is_error_derived, stability, difficulty, reps, lapses, due_date, created_at)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
                    cardId,
                    studentId,
                    card.front,
                    card.back,
                    trimmedConcept,
                    'Feynman Review',
                    true,
                    1.0,
                    5.0,
                    0,
                    0,
                );
                createdCardsCount++;
            } catch (cardError) {
                console.error('[feynman/evaluate] Failed to insert flashcard:', cardError);
            }
        }

        res.json({
            feedback: evaluation.feedback,
            gapsFound: evaluation.gaps,
            createdCardsCount,
        });
    } catch (error: any) {
        console.error('[feynman/evaluate] Unexpected error:', error);
        res.status(500).json({ error: error.message || 'Failed to evaluate explanation' });
    }
});

export default router;
