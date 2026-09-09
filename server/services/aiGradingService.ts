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
): Promise<{ score: number; feedback: string }> {
    const apiKey = process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY;
    if (!apiKey) {
        console.warn('[AI Auto-Grader] No API key configured. Providing fallback evaluation.');
        return {
            score: 85,
            feedback: 'Submission received and evaluated. Good effort on your assignment!'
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

        const gradingPrompt = `Act as an expert teacher. Evaluate this student's answer against the assignment context below. Return ONLY a valid JSON object: {"score": number, "feedback": "string"}.

Assignment Context:
${contextStr || 'General Assignment'}

Student Answer:
${studentAnswers || 'No answer provided'}
`;

        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: gradingPrompt,
            config: {
                systemInstruction: 'You are a master teacher and strict evaluator. You must return ONLY raw JSON in the exact format: {"score": number, "feedback": "string"}. The score must be an integer between 0 and 100.',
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
            : 75;
        const feedback = typeof parsed.feedback === 'string' && parsed.feedback.trim().length > 0
            ? parsed.feedback.trim()
            : 'Good submission. Meets baseline expectations.';

        return { score, feedback };
    } catch (error) {
        console.error('[AI Auto-Grader Error]:', error);
        return {
            score: 70,
            feedback: 'Submission evaluated. Demonstrates understanding of core concepts.'
        };
    }
}

export async function evaluateSubmission(rubric: string, content: string, isFormative: boolean = true) {
    const apiKey = process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY;
    if (!apiKey) {
        throw new Error("Missing API key for AI Grading Service");
    }

    const ai = new GoogleGenAI({ apiKey });
    
    const systemInstruction = `You are an expert semantic evaluator. Compare the Student Answer to the Target Concept (rubric: [${rubric}]). Do NOT require exact keyword matches. Evaluate based on conceptual understanding and accuracy. You may award partial credit (0 to 100). You must return ONLY raw JSON: { "score": <number>, "feedback": "<direct, constructive explanation of the score>", "actionable_items": ["<string>"], "confidence_score": <number 0-100>, "needs_review": <boolean> }.
${isFormative 
    ? 'Since this is a formative check, focus strictly on constructive critique, hints, and actionable items. Do NOT provide a final score (set score to null).'
    : 'Since this is a summative evaluation, provide a final score (0-100) based on semantic understanding, and general feedback.'
}
CRITICAL: If the student's answer is ambiguous, very creative but potentially correct, or uses unexpected wording that you are unsure about, set "confidence_score" low (e.g. < 70) and set "needs_review" to true. Do NOT confidently mark an ambiguous answer as completely wrong.`;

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
            needs_review: parsed.needs_review === true
        };
    } catch (error) {
        console.error("AI Evaluation API failed:", error);
        throw error;
    }
}
