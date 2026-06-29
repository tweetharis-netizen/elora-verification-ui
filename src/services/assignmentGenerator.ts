import { callEloraCopilot } from '../lib/api/eloraCopilotClient';

export interface GeneratedQuestion {
  id: string; // A unique identifier (e.g., crypto.randomUUID() or Date.now())
  questionText: string; // The core problem statement or question
  rubricCriteria: string; // A 1-sentence grading heuristic for the teacher
}

const FALLBACK_QUESTIONS: GeneratedQuestion[] = [
  {
    id: 'fallback-1',
    questionText: 'What are the core principles underlying this topic?',
    rubricCriteria: 'Awards full points for identifying at least three core principles accurately.',
  },
  {
    id: 'fallback-2',
    questionText: 'How can you apply this concept to a real-world scenario?',
    rubricCriteria: 'Awards full points for a logical real-world application with specific details.',
  },
  {
    id: 'fallback-3',
    questionText: 'Analyze the most common misconception about this subject.',
    rubricCriteria: 'Awards full points for correctly identifying and resolving the misconception.',
  },
];

export async function generateAssignmentQuestions(topic: string, contextString?: string): Promise<GeneratedQuestion[]> {
  const systemPrompt = `You are Elora, an elite pedagogical architect.

Your sole purpose is to generate exactly three high-quality assignment questions based on the provided topic and context.

You must return a raw, strictly valid JSON array of objects. Do not use markdown wrappers, do not include conversational text, and do not explain your reasoning.

The JSON array must contain exactly 3 objects, where each object strictly matches this JSON schema:
{
  "id": "string",
  "questionText": "string",
  "rubricCriteria": "string"
}`;

  const userMessage = `Topic: ${topic}\nContext: ${contextString || 'None provided'}`;

  try {
    const rawResponse = await callEloraCopilot({
      role: 'teacher',
      useCase: 'teacher_chat',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userMessage },
      ],
    });

    // Strip markdown wrappers if the LLM hallucinated them
    const cleanedResponse = rawResponse.replace(/^\s*```json/mi, '').replace(/```\s*$/m, '').trim();
    
    const parsed = JSON.parse(cleanedResponse);
    if (!Array.isArray(parsed) || parsed.length !== 3) {
      throw new Error('LLM did not return an array of exactly 3 questions.');
    }
    
    // Ensure shape matching
    return parsed.map((q: any, index: number) => ({
      id: q?.id || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString() + index),
      questionText: q?.questionText || 'Failed to parse question text.',
      rubricCriteria: q?.rubricCriteria || 'Failed to parse rubric criteria.',
    }));
  } catch (error) {
    console.error('Assignment generation failed or hallucinated:', error);
    return FALLBACK_QUESTIONS;
  }
}
