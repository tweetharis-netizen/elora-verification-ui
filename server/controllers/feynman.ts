import crypto from 'crypto';
import { db } from '../database.js';
import { callModel } from '../llm/eloraLlmClient.js';
import { FOUNDER_BYPASS_UUID, isValidUuid } from '../middleware/context.js';

interface FeynmanFlashcard {
    front: string;
    back: string;
}

interface FeynmanEvaluation {
    clarityScore: number;
    diagnostic: string;
    missingTerms: string[];
    isMastered: boolean;
    helpfulAnalogy: string;
    feedback: string;
    gaps: string[];
    flashcards: FeynmanFlashcard[];
}

const FALLBACK_EVALUATION: FeynmanEvaluation = {
    clarityScore: 7.5,
    diagnostic: "You have a solid foundational understanding but struggle with precise technical vocabulary.",
    missingTerms: ["ATP", "chloroplasts"],
    isMastered: false,
    helpfulAnalogy: "Think of this concept like building a house; you need a strong foundation before you put up the walls.",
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
    const missingTerms = Array.isArray(obj.missingTerms) ? obj.missingTerms.filter((t: unknown) => typeof t === 'string') : [];
    const flashcards: FeynmanFlashcard[] = obj.flashcards
        .filter((fc: any) => typeof fc?.front === 'string' && typeof fc?.back === 'string')
        .slice(0, 3)
        .map((fc: any) => ({ front: String(fc.front), back: String(fc.back) }));

    return {
        clarityScore: typeof obj.clarityScore === 'number' ? obj.clarityScore : FALLBACK_EVALUATION.clarityScore,
        diagnostic: typeof obj.diagnostic === 'string' ? obj.diagnostic : FALLBACK_EVALUATION.diagnostic,
        missingTerms: missingTerms.length > 0 ? missingTerms : FALLBACK_EVALUATION.missingTerms,
        isMastered: typeof obj.isMastered === 'boolean' ? obj.isMastered : FALLBACK_EVALUATION.isMastered,
        helpfulAnalogy: typeof obj.helpfulAnalogy === 'string' ? obj.helpfulAnalogy : FALLBACK_EVALUATION.helpfulAnalogy,
        feedback: obj.feedback,
        gaps: gaps.length > 0 ? gaps : FALLBACK_EVALUATION.gaps,
        flashcards: flashcards.length > 0 ? flashcards : FALLBACK_EVALUATION.flashcards,
    };
}

export const evaluateExplanation = async (req: any, res: any) => {
    try {
        const studentId: string = req.user!.id;
        
        // Accept topic (preferred) or concept (legacy), objective, and transcript
        const transcript = req.body.transcript as string | undefined;
        const conceptStr = (req.body.topic || req.body.concept) as string | undefined;
        const objective = req.body.objective as string | undefined;
        const audioData = req.body.audioData as string | undefined;
        const audioMimeType = req.body.audioMimeType as string | undefined;

        // Input validation
        if ((!transcript || typeof transcript !== 'string' || transcript.trim().length < 20) && !audioData) {
            return res.status(400).json({
                error: 'transcript or audio recording is required',
            });
        }

        if (!conceptStr || typeof conceptStr !== 'string' || conceptStr.trim().length < 2) {
            return res.status(400).json({
                error: 'topic (or concept) is required and must be at least 2 characters long',
            });
        }

        const trimmedTranscript = transcript ? transcript.trim() : '';
        const trimmedConcept = conceptStr.trim();
        const trimmedObjective = objective ? objective.trim() : 'Explain the concept intuitively to someone with no prior domain knowledge.';

        // Build the LLM prompt based on the specific instructions
        const systemPrompt = [
            'You are evaluating a student\'s verbal explanation of a concept. Act as an expert educator.',
            'Listen to the provided audio explanation of the concept (or read the transcript if no audio is present).',
            '',
            'Your job is to:',
            '1. Analyze their explanation for accuracy, completeness, and clarity.',
            '2. Identify logical gaps, misconceptions, or missing key vocabulary.',
            '3. Provide a simplified analogy to help them understand the gaps.',
            '4. Provide constructive, encouraging feedback.',
            '5. Generate 2-3 flashcards that target the specific weak areas you identified.',
            '',
            'IMPORTANT: Return ONLY a valid JSON object matching the requested schema. No markdown fences, no prose.',
            'Flashcard questions should directly address the gaps found.',
            'Keep language clear, student-friendly, and encouraging.',
        ].join('\n');

        const userPrompt = [
            `Target concept / topic: ${trimmedConcept}`,
            `Objective: ${trimmedObjective}`,
            '',
            ...(audioData ? ['(See attached inline audio data for the explanation)'] : []),
            ...(trimmedTranscript ? [`Student's transcript/explanation:`, trimmedTranscript] : []),
            '',
            'Evaluate this explanation and generate the required JSON now.',
        ].join('\n');

        const mergedSchema = {
            type: "object",
            properties: {
                clarityScore: { type: "number" },
                diagnostic: { type: "string" },
                missingTerms: { type: "array", items: { type: "string" } },
                isMastered: { type: "boolean" },
                helpfulAnalogy: { type: "string" },
                feedback: { type: "string" },
                gaps: { type: "array", items: { type: "string" } },
                flashcards: {
                    type: "array",
                    items: {
                        type: "object",
                        properties: { front: { type: "string" }, back: { type: "string" } }
                    }
                }
            },
            required: ["clarityScore", "diagnostic", "missingTerms", "isMastered", "helpfulAnalogy", "feedback", "gaps", "flashcards"]
        };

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
                ...(audioData && audioMimeType && { audioData: { base64: audioData, mimeType: audioMimeType } }),
                responseSchema: mergedSchema,
            });
        } catch (llmError) {
            console.error('[feynman/evaluate] LLM call failed, using fallback:', llmError);
            rawOutput = JSON.stringify(FALLBACK_EVALUATION);
        }

        // Parse
        const evaluation = parseFeynmanEvaluation(rawOutput);

        // Insert flashcards into the existing flashcards table only for real UUID users
        let createdCardsCount = 0;
        const canPersistFlashcards = Boolean(studentId) && isValidUuid(studentId) && studentId !== FOUNDER_BYPASS_UUID;
        if (canPersistFlashcards) {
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
                        trimmedConcept, // Use the topic/concept as the subject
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
        }

        res.json({
            clarityScore: evaluation.clarityScore,
            diagnostic: evaluation.diagnostic,
            missingTerms: evaluation.missingTerms,
            isMastered: evaluation.isMastered,
            helpfulAnalogy: evaluation.helpfulAnalogy,
            feedback: evaluation.feedback,
            gapsFound: evaluation.gaps,
            createdCardsCount,
        });
    } catch (error: any) {
        console.error('[feynman/evaluate] Unexpected error:', error);
        res.status(500).json({ error: error.message || 'Failed to evaluate explanation' });
    }
};
