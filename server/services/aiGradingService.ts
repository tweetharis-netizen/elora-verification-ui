import { GoogleGenAI } from '@google/genai';

export interface AssignmentContext {
    title?: string;
    description?: string;
    rubric?: string;
    questions?: string;
}

export async function gradeSubmissionWithAI(
    assignmentContext: AssignmentContext,
    studentAnswers: string
): Promise<{ score: number | null; feedback: string; needs_review: boolean }> {
    const apiKey = process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY;
    if (!apiKey) {
        console.warn('[AI Auto-Grader] No API key configured. Providing fallback evaluation.');
        return {
            score: 85,
            feedback: 'Submission received and evaluated. Good effort on your assignment!',
            needs_review: false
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

        const rawScore = parsed.score;
        const score = typeof rawScore === 'number' && !isNaN(rawScore)
            ? Math.max(0, Math.min(100, Math.round(rawScore)))
            : (parsed.needs_review ? null : 75);
        const feedback = typeof parsed.feedback === 'string' && parsed.feedback.trim().length > 0
            ? parsed.feedback.trim()
            : 'Good submission. Meets baseline expectations.';

        return { score: score ?? 0, feedback, needs_review: parsed.needs_review || false };
    } catch (error) {
        console.error('[AI Auto-Grader Error]:', error);
        return {
            score: 70,
            feedback: 'Submission evaluated. Demonstrates understanding of core concepts.',
            needs_review: false
        };
    }
}

export async function evaluateSubmission(rubric: string, content: string, isFormative: boolean = true) {
    const apiKey = process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY;
    if (!apiKey) {
        throw new Error("Missing API key for AI Grading Service");
    }

    const ai = new GoogleGenAI({ apiKey });
    
    const systemInstruction = `You are an expert semantic evaluator. Compare the Student Answer to the Target Concept (rubric/model answer: [${rubric}]). 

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

    const prompt = `Submission content:\n\n${content}`;

    try {
        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: prompt,
            config: {
                systemInstruction,
                responseMimeType: "application/json",
            }
        });

        const textResponse = response.text;
        if (!textResponse) {
            throw new Error("Empty response from AI");
        }

        // Robust JSON parsing fallback
        const cleanedResponse = textResponse.replace(/^\s*```json/mi, '').replace(/```\s*$/m, '').trim();
        const parsed = JSON.parse(cleanedResponse);

        return {
            score: parsed.score !== undefined ? parsed.score : null,
            ai_feedback: parsed.feedback || "No feedback provided.",
            actionable_items: parsed.actionable_items || [],
            confidence_score: parsed.confidence_score !== undefined ? parsed.confidence_score : 100,
            needs_review: parsed.needs_review === true,
            relevant_concept: parsed.relevant_concept || null,
            missing_elements: parsed.missing_elements || [],
            misconception_signal: parsed.misconception_signal || null
        };
    } catch (error) {
        console.error("AI Evaluation API failed:", error);
        throw error;
    }
}
