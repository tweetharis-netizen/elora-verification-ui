import { GoogleGenAI } from '@google/genai';

export async function evaluateSubmission(rubric: string, content: string, isFormative: boolean = true) {
    const apiKey = process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY;
    if (!apiKey) {
        throw new Error("Missing API key for AI Grading Service");
    }

    const ai = new GoogleGenAI({ apiKey });
    
    const systemInstruction = `You are an expert tutor. Grade the following submission based on this rubric: [${rubric}]. Provide a JSON object with: { "score": number | null, "feedback": "string", "actionable_items": ["string"] }.
${isFormative 
    ? 'Since this is a formative check, focus strictly on constructive critique, hints, and actionable items. Do NOT provide a final score (set score to null).'
    : 'Since this is a summative evaluation, provide a final score (0-100) and general feedback.'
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
            actionable_items: parsed.actionable_items || []
        };
    } catch (error) {
        console.error("AI Evaluation API failed:", error);
        throw error;
    }
}
