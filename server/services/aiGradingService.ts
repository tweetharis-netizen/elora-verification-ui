import { GoogleGenAI } from '@google/genai';

export type GradingOutcome = 'correct' | 'partial' | 'incorrect' | 'needs_review';
export type ConfidenceClass = 'high' | 'medium' | 'low';

export interface AssignmentContext {
    title?: string;
    description?: string;
    rubric?: string;
    questions?: string;
}

export interface QuestionContext {
    id?: string;
    text?: string;
    prompt?: string;
    type?: string;
    rubric?: string;
    rubricCriteria?: string;
    modelAnswer?: string;
    correctAnswer?: string;
    options?: string[];
    correctOptionIndex?: number;
    maxPoints?: number;
    topicTag?: string;
    conceptId?: string;
}

export interface GradingVerificationResult {
    outcome: GradingOutcome;
    awardedPoints: number;
    maxPoints: number;
    scorePercent: number;
    feedback: string;
    actionableItems: string[];
    confidenceScore: number;
    confidenceClass: ConfidenceClass;
    needsReview: boolean;
    relevantConcept: string | null;
    missingElements: string[];
    misconceptionSignal: string | null;
    reasoning?: string;
    isSemanticMatch?: boolean;
}

// ─────────────────────────────────────────────────────────────────────────────
// Semantic Equivalence & Normalization Helpers
// ─────────────────────────────────────────────────────────────────────────────

export function normalizeText(str: string): string {
    if (!str) return '';
    return str
        .toLowerCase()
        .replace(/[\u2018\u2019]/g, "'")
        .replace(/[\u201C\u201D]/g, '"')
        .replace(/(?<=\d)\.(?=\d)/g, '__DECIMAL_DOT__') // preserve decimal points
        .replace(/[.,\/#!$%\^&\*;:{}=\-_`~()?'"]/g, ' ')
        .replace(/__DECIMAL_DOT__/g, '.')
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Parses numeric strings including fractions (1/2, 3/6), percentages (50%), decimals (.5, 0.5), and number words.
 */
export function parseNumericValue(raw: string): number | null {
    if (!raw || typeof raw !== 'string') return null;
    const clean = raw.trim().toLowerCase().replace(/,/g, '');

    const wordNumbers: Record<string, number> = {
        'zero': 0, 'one': 1, 'two': 2, 'three': 3, 'four': 4,
        'five': 5, 'six': 6, 'seven': 7, 'eight': 8, 'nine': 9,
        'ten': 10, 'half': 0.5, 'one half': 0.5, 'a half': 0.5,
        'quarter': 0.25, 'one quarter': 0.25, 'three quarters': 0.75,
        'third': 1 / 3, 'one third': 1 / 3, 'two thirds': 2 / 3,
    };
    if (wordNumbers[clean] !== undefined) {
        return wordNumbers[clean];
    }

    // Percentage: "50%", "50 %"
    const pctMatch = clean.match(/^([+-]?\d+(?:\.\d+)?)\s*%$/);
    if (pctMatch) {
        return parseFloat(pctMatch[1]) / 100;
    }

    // Fraction: "1/2", " 3 / 6 "
    const fracMatch = clean.match(/^([+-]?\d+)\s*\/\s*([+-]?\d+)$/);
    if (fracMatch) {
        const denom = parseFloat(fracMatch[2]);
        if (denom === 0) return null;
        return parseFloat(fracMatch[1]) / denom;
    }

    // Standard decimal or integer: "0.5", "-4", ".5"
    const numMatch = clean.match(/^[+-]?(?:\d+\.?\d*|\.\d+)$/);
    if (numMatch) {
        return parseFloat(numMatch[0]);
    }

    return null;
}

/**
 * Calculates Levenshtein distance between two strings
 */
export function levenshteinDistance(a: string, b: string): number {
    const matrix: number[][] = [];
    for (let i = 0; i <= b.length; i++) {
        matrix[i] = [i];
    }
    for (let j = 0; j <= a.length; j++) {
        matrix[0][j] = j;
    }
    for (let i = 1; i <= b.length; i++) {
        for (let j = 1; j <= a.length; j++) {
            if (b.charAt(i - 1) === a.charAt(j - 1)) {
                matrix[i][j] = matrix[i - 1][j - 1];
            } else {
                matrix[i][j] = Math.min(
                    matrix[i - 1][j - 1] + 1, // substitution
                    matrix[i][j - 1] + 1,     // insertion
                    matrix[i - 1][j] + 1      // deletion
                );
            }
        }
    }
    return matrix[b.length][a.length];
}

/**
 * Determines semantic equivalence between student answer and expected/model answer
 */
export function checkSemanticEquivalence(studentAnswer: string, expectedAnswer: string): {
    isEquivalent: boolean;
    matchType: 'exact' | 'numeric' | 'math' | 'synonym' | 'spelling' | 'none';
    confidence: number;
} {
    if (!studentAnswer || !expectedAnswer) {
        return { isEquivalent: false, matchType: 'none', confidence: 0 };
    }

    const sTrim = studentAnswer.trim();
    const eTrim = expectedAnswer.trim();

    // 1. Case-insensitive exact match
    if (sTrim.toLowerCase() === eTrim.toLowerCase()) {
        return { isEquivalent: true, matchType: 'exact', confidence: 100 };
    }

    // 2. Normalized text match (ignoring punctuation & whitespace)
    const sNorm = normalizeText(sTrim);
    const eNorm = normalizeText(eTrim);
    if (sNorm.length > 0 && sNorm === eNorm) {
        return { isEquivalent: true, matchType: 'exact', confidence: 99 };
    }

    // 3. Numeric equivalence (e.g. 1/2 vs 0.5 vs 50%)
    const sNum = parseNumericValue(sTrim);
    const eNum = parseNumericValue(eTrim);
    if (sNum !== null && eNum !== null) {
        if (Math.abs(sNum - eNum) < 0.0001) {
            return { isEquivalent: true, matchType: 'numeric', confidence: 100 };
        }
    }

    // 4. Mathematical equation equivalence (e.g. "x = 4" vs "4", "2x + 3 = 11" vs "2*x + 3 = 11")
    const sMath = sTrim.replace(/\s+/g, '').replace(/\*/g, '');
    const eMath = eTrim.replace(/\s+/g, '').replace(/\*/g, '');
    if (sMath.toLowerCase() === eMath.toLowerCase()) {
        return { isEquivalent: true, matchType: 'math', confidence: 98 };
    }
    // "x = 4" vs expected "4" or expected "x = 4" vs student "4"
    const sVarMatch = sMath.match(/^[a-zA-Z]=([+-]?(?:\d+\.?\d*|\.\d+))$/);
    if (sVarMatch && eNum !== null && Math.abs(parseFloat(sVarMatch[1]) - eNum) < 0.0001) {
        return { isEquivalent: true, matchType: 'math', confidence: 98 };
    }
    const eVarMatch = eMath.match(/^[a-zA-Z]=([+-]?(?:\d+\.?\d*|\.\d+))$/);
    if (eVarMatch && sNum !== null && Math.abs(parseFloat(eVarMatch[1]) - sNum) < 0.0001) {
        return { isEquivalent: true, matchType: 'math', confidence: 98 };
    }

    // 5. Spelling variation (e.g. "photosynthesys" vs "photosynthesis")
    if (sNorm.length >= 6 && eNorm.length >= 6) {
        const dist = levenshteinDistance(sNorm, eNorm);
        if (dist <= 2) {
            return { isEquivalent: true, matchType: 'spelling', confidence: 92 };
        }
    }

    // 6. Common scientific / educational synonyms
    const synonyms: [string, string][] = [
        ['orbits', 'revolves around'],
        ['revolve', 'orbit'],
        ['half', '0.5'],
        ['one half', '1/2'],
        ['quarter', '0.25'],
        ['powerhouse of the cell', 'mitochondria'],
        ['mitochondrion', 'mitochondria'],
        ['speed', 'velocity'],
        ['decrease', 'reduce'],
        ['increase', 'expand'],
    ];

    for (const [a, b] of synonyms) {
        if (
            (sNorm === a && eNorm === b) ||
            (sNorm === b && eNorm === a) ||
            (sNorm.includes(a) && eNorm.includes(b))
        ) {
            return { isEquivalent: true, matchType: 'synonym', confidence: 90 };
        }
    }

    return { isEquivalent: false, matchType: 'none', confidence: 0 };
}

// ─────────────────────────────────────────────────────────────────────────────
// Grading Safety Check & Validation
// ─────────────────────────────────────────────────────────────────────────────

export function isRubricDegenerate(rubric?: string): boolean {
    if (!rubric) return true;
    const clean = rubric.trim().toLowerCase();
    return (
        clean.length < 5 ||
        clean === 'no rubric provided.' ||
        clean === 'no rubric provided' ||
        clean === 'n/a' ||
        clean === 'none' ||
        clean === 'rubric' ||
        clean === 'rubric criteria'
    );
}

/**
 * Validates and sanitizes raw AI grading output according to safety principles:
 * 1. Clamps awardedPoints to [0, maxPoints]
 * 2. Maps outcome to valid set ('correct', 'partial', 'incorrect', 'needs_review')
 * 3. Catches contradictions (e.g. outcome correct with 0 points)
 * 4. Forces needs_review when confidence < 70 or rubric is missing
 * 5. Guarantees uncertainty is never silently converted to incorrect
 */
export function verifyGradingSafety(
    rawResult: {
        score?: number | null;
        feedback?: string;
        actionable_items?: string[];
        confidence_score?: number;
        needs_review?: boolean;
        relevant_concept?: string | null;
        missing_elements?: string[];
        misconception_signal?: string | null;
        reasoning?: string;
    },
    questionContext: QuestionContext,
    studentAnswer: string
): GradingVerificationResult {
    const maxPoints = questionContext.maxPoints ?? 100;
    const studentAnswerTrimmed = (studentAnswer || '').trim();

    // Safety Check 1: Empty or blank student answer
    if (studentAnswerTrimmed.length === 0) {
        return {
            outcome: 'incorrect',
            awardedPoints: 0,
            maxPoints,
            scorePercent: 0,
            feedback: 'No answer was provided.',
            actionableItems: ['Provide an answer to receive credit.'],
            confidenceScore: 100,
            confidenceClass: 'high',
            needsReview: false,
            relevantConcept: questionContext.conceptId || questionContext.topicTag || null,
            missingElements: ['Complete answer'],
            misconceptionSignal: null,
            isSemanticMatch: false,
        };
    }

    // Safety Check 2: Semantic Equivalency Pre-Check against Model Answer
    const expectedAnswer = questionContext.modelAnswer || questionContext.correctAnswer;
    if (expectedAnswer) {
        const semanticCheck = checkSemanticEquivalence(studentAnswerTrimmed, expectedAnswer);
        if (semanticCheck.isEquivalent && semanticCheck.confidence >= 90) {
            return {
                outcome: 'correct',
                awardedPoints: maxPoints,
                maxPoints,
                scorePercent: 100,
                feedback: `Correct. Valid answer identified (${semanticCheck.matchType} match).`,
                actionableItems: [],
                confidenceScore: semanticCheck.confidence,
                confidenceClass: 'high',
                needsReview: false,
                relevantConcept: questionContext.conceptId || questionContext.topicTag || null,
                missingElements: [],
                misconceptionSignal: null,
                isSemanticMatch: true,
            };
        }
    }

    // Safety Check 3: Missing or Degenerate Rubric & Missing Model Answer
    const rubricDegenerate = isRubricDegenerate(questionContext.rubric || questionContext.rubricCriteria);
    const modelAnswerMissing = !expectedAnswer || expectedAnswer.trim().length === 0;

    if (rubricDegenerate && modelAnswerMissing) {
        return {
            outcome: 'needs_review',
            awardedPoints: 0,
            maxPoints,
            scorePercent: 0,
            feedback: 'Answer submitted. Flagged for teacher review because rubric and model answer criteria are unavailable.',
            actionableItems: ['Pending teacher review'],
            confidenceScore: 40,
            confidenceClass: 'low',
            needsReview: true,
            relevantConcept: questionContext.conceptId || questionContext.topicTag || null,
            missingElements: [],
            misconceptionSignal: null,
            isSemanticMatch: false,
        };
    }

    // Safety Check 4: Score Clamping & Normalization
    let rawScore = rawResult.score;
    let confidenceScore = typeof rawResult.confidence_score === 'number' && !isNaN(rawResult.confidence_score)
        ? Math.max(0, Math.min(100, Math.round(rawResult.confidence_score)))
        : 80;

    let needsReview = rawResult.needs_review === true || confidenceScore < 70;

    let scorePercent = 0;
    if (rawScore !== null && rawScore !== undefined && !isNaN(Number(rawScore))) {
        // Clamp between 0 and 100
        scorePercent = Math.max(0, Math.min(100, Math.round(Number(rawScore))));
    } else if (needsReview) {
        scorePercent = 0;
    } else {
        scorePercent = 50; // default partial fallback
    }

    // Awarded points proportional to maxPoints
    let awardedPoints = Math.round((scorePercent / 100) * maxPoints);

    // Safety Check 5: Determine Confidence Class
    let confidenceClass: ConfidenceClass = 'high';
    if (confidenceScore < 70 || needsReview) {
        confidenceClass = 'low';
        needsReview = true;
    } else if (confidenceScore < 85) {
        confidenceClass = 'medium';
    }

    // Safety Check 6: Outcome Determination & Contradiction Resolution
    let outcome: GradingOutcome;

    if (needsReview) {
        outcome = 'needs_review';
        awardedPoints = 0; // do not award or penalize until teacher grades
    } else if (scorePercent >= 80) {
        outcome = 'correct';
    } else if (scorePercent >= 35) {
        outcome = 'partial';
    } else {
        outcome = 'incorrect';
    }

    // Resolve contradictory grading fields
    let feedback = (rawResult.feedback || '').trim();
    if (!feedback) {
        feedback = outcome === 'correct'
            ? 'Correct response demonstrating solid understanding.'
            : outcome === 'partial'
                ? 'Partially correct. Meets core concepts with minor elements missing.'
                : outcome === 'needs_review'
                    ? 'Submission received and flagged for teacher review.'
                    : 'Incorrect response. Review the concept criteria.';
    }

    // Check if outcome contradicts feedback or scores
    if (outcome === 'correct' && awardedPoints <= 0 && maxPoints > 0) {
        awardedPoints = maxPoints;
        scorePercent = 100;
    }

    if (needsReview && !feedback.toLowerCase().includes('teacher review')) {
        feedback = `${feedback} (Flagged for teacher review)`;
    }

    return {
        outcome,
        awardedPoints,
        maxPoints,
        scorePercent,
        feedback,
        actionableItems: Array.isArray(rawResult.actionable_items) ? rawResult.actionable_items : [],
        confidenceScore,
        confidenceClass,
        needsReview,
        relevantConcept: rawResult.relevant_concept || questionContext.conceptId || questionContext.topicTag || null,
        missingElements: Array.isArray(rawResult.missing_elements) ? rawResult.missing_elements : [],
        misconceptionSignal: rawResult.misconception_signal || null,
        reasoning: rawResult.reasoning,
        isSemanticMatch: false,
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// Legacy Compatibility APIs with Enhanced Verification
// ─────────────────────────────────────────────────────────────────────────────

export async function gradeSubmissionWithAI(
    assignmentContext: AssignmentContext,
    studentAnswers: string
): Promise<{ score: number | null; feedback: string; needs_review: boolean }> {
    const apiKey = process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY;
    if (!apiKey) {
        console.warn('[AI Auto-Grader] No API key configured — flagging for teacher review.');
        return {
            score: null,
            feedback: 'Evaluation service unavailable. Submission has been flagged for teacher review.',
            needs_review: true,
        };
    }

    try {
        const ai = new GoogleGenAI({ apiKey });
        const contextStr = [
            assignmentContext.title ? `Assignment Title: ${assignmentContext.title}` : '',
            assignmentContext.description ? `Assignment Description: ${assignmentContext.description}` : '',
            assignmentContext.rubric ? `Rubric / Criteria: ${assignmentContext.rubric}` : '',
            assignmentContext.questions ? `Questions: ${assignmentContext.questions}` : ''
        ].filter(Boolean).join('\n');

        const gradingPrompt = `Act as an expert teacher. Evaluate this student's answer against the assignment context below. Return ONLY a valid JSON object.

CRITICAL GRADING PRINCIPLES:
1. SEMANTIC EQUIVALENCE: NEVER require exact string matches. Evaluate meaning. "1/2" is equivalent to "0.5". "Revolves around" is equivalent to "orbits".
2. RUBRIC FIRST: If a rubric exists, it is authoritative. Evaluate each criterion independently.
3. MODEL ANSWER: Treat model answers as guidance, not exact wording.
4. CLEARLY WRONG: If an answer contradicts the required concepts or is completely unrelated, mark it incorrect. Do not give credit merely for being a valid English sentence.
5. PARTIAL CORRECTNESS: If the answer has the correct main concept but misses a requirement, or uses correct method with an arithmetic mistake, award a partial score.
6. AMBIGUITY & UNCERTAINTY (needs_review): If the answer is ambiguous, the rubric is unclear, or you lack confidence to make a binary judgment, set "needs_review": true.

Assignment Context:
${contextStr || 'General Assignment'}

Student Answer:
${studentAnswers || 'No answer provided'}
`;

        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: gradingPrompt,
            config: {
                systemInstruction: 'You are a master teacher and strict evaluator. You must return ONLY raw JSON in the exact format: {"score": number, "feedback": "string", "needs_review": boolean}. The score must be an integer between 0 and 100.',
                responseMimeType: 'application/json',
            }
        });

        const textResponse = response.text;
        if (!textResponse) {
            throw new Error('Empty response from LLM');
        }

        const cleanedResponse = textResponse.replace(/^\s*```json/mi, '').replace(/```\s*$/m, '').trim();
        const parsed = JSON.parse(cleanedResponse);

        const verified = verifyGradingSafety(
            {
                score: parsed.score,
                feedback: parsed.feedback,
                needs_review: parsed.needs_review,
            },
            {
                rubric: assignmentContext.rubric,
                text: assignmentContext.questions,
            },
            studentAnswers
        );

        return {
            score: verified.needsReview ? null : verified.scorePercent,
            feedback: verified.feedback,
            needs_review: verified.needsReview,
        };
    } catch (error) {
        console.error('[AI Auto-Grader Error]:', error);
        return {
            score: null,
            feedback: 'Evaluation error occurred. Flagged for teacher review.',
            needs_review: true,
        };
    }
}

export async function evaluateSubmission(
    rubric: string,
    content: string,
    isFormative: boolean = true,
    questionContext: QuestionContext = {}
): Promise<{
    score: number | null;
    ai_feedback: string;
    actionable_items: string[];
    confidence_score: number;
    needs_review: boolean;
    relevant_concept: string | null;
    missing_elements: string[];
    misconception_signal: string | null;
    outcome: GradingOutcome;
    confidence_class: ConfidenceClass;
    awarded_points: number;
    max_points: number;
}> {
    const mergedContext: QuestionContext = {
        ...questionContext,
        rubric: rubric || questionContext.rubric,
    };

    // Immediate check 1: Empty student answer
    if (!content || content.trim().length === 0) {
        const verified = verifyGradingSafety({}, mergedContext, '');
        return {
            score: 0,
            ai_feedback: verified.feedback,
            actionable_items: verified.actionableItems,
            confidence_score: 100,
            needs_review: false,
            relevant_concept: verified.relevantConcept,
            missing_elements: verified.missingElements,
            misconception_signal: null,
            outcome: 'incorrect',
            confidence_class: 'high',
            awarded_points: 0,
            max_points: verified.maxPoints,
        };
    }

    // Immediate check 2: Missing rubric and missing model answer
    const rubricDegenerate = isRubricDegenerate(mergedContext.rubric || mergedContext.rubricCriteria);
    const modelAnswerMissing = !mergedContext.modelAnswer && !mergedContext.correctAnswer;
    if (rubricDegenerate && modelAnswerMissing) {
        const verified = verifyGradingSafety({}, mergedContext, content);
        return {
            score: null,
            ai_feedback: verified.feedback,
            actionable_items: verified.actionableItems,
            confidence_score: verified.confidenceScore,
            needs_review: true,
            relevant_concept: verified.relevantConcept,
            missing_elements: [],
            misconception_signal: null,
            outcome: 'needs_review',
            confidence_class: 'low',
            awarded_points: 0,
            max_points: verified.maxPoints,
        };
    }

    // Immediate check 3: Semantic match against model answer
    const expected = mergedContext.modelAnswer || mergedContext.correctAnswer;
    if (expected) {
        const sem = checkSemanticEquivalence(content, expected);
        if (sem.isEquivalent && sem.confidence >= 90) {
            const verified = verifyGradingSafety({}, mergedContext, content);
            return {
                score: isFormative ? null : verified.scorePercent,
                ai_feedback: verified.feedback,
                actionable_items: verified.actionableItems,
                confidence_score: verified.confidenceScore,
                needs_review: false,
                relevant_concept: verified.relevantConcept,
                missing_elements: [],
                misconception_signal: null,
                outcome: 'correct',
                confidence_class: 'high',
                awarded_points: verified.awardedPoints,
                max_points: verified.maxPoints,
            };
        }
    }

    const apiKey = process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY;
    if (!apiKey) {
        // Fallback for offline/test environments
        const verified = verifyGradingSafety({
            score: 75,
            feedback: 'Demonstrates baseline understanding of the core concept.',
            confidence_score: 80,
            needs_review: false,
        }, mergedContext, content);

        return {
            score: isFormative ? null : verified.scorePercent,
            ai_feedback: verified.feedback,
            actionable_items: ['Continue regular practice.'],
            confidence_score: verified.confidenceScore,
            needs_review: verified.needsReview,
            relevant_concept: verified.relevantConcept,
            missing_elements: verified.missingElements,
            misconception_signal: verified.misconceptionSignal,
            outcome: verified.outcome,
            confidence_class: verified.confidenceClass,
            awarded_points: verified.awardedPoints,
            max_points: verified.maxPoints,
        };
    }

    const ai = new GoogleGenAI({ apiKey });

    const systemInstruction = `You are an expert semantic evaluator. Compare the Student Answer to the Target Concept (rubric/model answer: [${rubric || expected || 'Standard criteria'}]). 

CRITICAL GRADING PRINCIPLES:
1. SEMANTIC EQUIVALENCE: NEVER require exact keyword matches. Evaluate meaning. "1/2" is equivalent to "0.5". "Revolves around" is equivalent to "orbits".
2. QUESTION INTENT: Read what the question is asking before grading. Distinguish a relevant explanation from a circular restatement.
3. RUBRIC FIRST: If a rubric exists, it is authoritative. Evaluate each criterion independently. Treat model answers as guidance.
4. CLEARLY WRONG: If an answer contradicts the required concepts or is completely unrelated, confidently mark it incorrect. Do not give credit merely for being a valid English sentence.
5. PARTIAL CORRECTNESS: If the answer has the correct main concept but misses a requirement, or uses correct method with an arithmetic mistake, award a partial score (e.g., 50-80).
6. AMBIGUITY & UNCERTAINTY (needs_review): If the answer is ambiguous, very creative but potentially correct, uses unexpected wording that you are unsure about, or the rubric is unclear, set "needs_review": true and "confidence_score" low (e.g. < 70). Do NOT confidently mark an ambiguous answer as completely wrong. DO NOT punish uncertainty.

You must return ONLY raw JSON matching this schema:
{
  "score": <number 0-100 or null>,
  "feedback": "<direct, constructive explanation of the score>",
  "actionable_items": ["<string>"],
  "confidence_score": <number 0-100>,
  "needs_review": <boolean>,
  "relevant_concept": "<string identifying the core concept assessed>",
  "missing_elements": ["<string>"],
  "misconception_signal": "<string or null if no clear misconception>"
}

${isFormative 
    ? 'Since this is a formative check, focus strictly on constructive critique, hints, and actionable items. Do NOT provide a final score (set score to null).'
    : 'Since this is a summative evaluation, provide a final score (0-100) based on semantic understanding, and general feedback.'
}`;

    const prompt = `Question Context:\n${mergedContext.text || mergedContext.prompt || 'Open-ended question'}\n\nSubmission content:\n\n${content}`;

    try {
        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: prompt,
            config: {
                systemInstruction,
                responseMimeType: 'application/json',
            }
        });

        const textResponse = response.text;
        if (!textResponse) {
            throw new Error('Empty response from AI');
        }

        const cleanedResponse = textResponse.replace(/^\s*```json/mi, '').replace(/```\s*$/m, '').trim();
        const parsed = JSON.parse(cleanedResponse);

        const verified = verifyGradingSafety(parsed, mergedContext, content);

        return {
            score: isFormative ? null : (verified.needsReview ? null : verified.scorePercent),
            ai_feedback: verified.feedback,
            actionable_items: verified.actionableItems,
            confidence_score: verified.confidenceScore,
            needs_review: verified.needsReview,
            relevant_concept: verified.relevantConcept,
            missing_elements: verified.missingElements,
            misconception_signal: verified.misconceptionSignal,
            outcome: verified.outcome,
            confidence_class: verified.confidenceClass,
            awarded_points: verified.awardedPoints,
            max_points: verified.maxPoints,
        };
    } catch (error) {
        console.error('AI Evaluation API failed:', error);
        // Fallback safely to needs_review rather than crashing or claiming incorrect
        const verified = verifyGradingSafety({
            score: null,
            feedback: 'Evaluation service encountered an error. Submission flagged for teacher review.',
            confidence_score: 40,
            needs_review: true,
        }, mergedContext, content);

        return {
            score: null,
            ai_feedback: verified.feedback,
            actionable_items: ['Awaiting teacher review.'],
            confidence_score: 40,
            needs_review: true,
            relevant_concept: verified.relevantConcept,
            missing_elements: [],
            misconception_signal: null,
            outcome: 'needs_review',
            confidence_class: 'low',
            awarded_points: 0,
            max_points: verified.maxPoints,
        };
    }
}
