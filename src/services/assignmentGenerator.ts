import { callEloraCopilot } from '../lib/api/eloraCopilotClient';

export interface GeneratedQuestion {
  id: string; // A unique identifier (e.g., crypto.randomUUID() or Date.now())
  questionText: string; // The core problem statement or question
  rubricCriteria: string; // A 1-sentence grading heuristic for the teacher
}

const DEMO_FALLBACK_QUESTIONS: GeneratedQuestion[] = [
    {
        id: "demo-q1",
        questionText: "How do valence electrons determine the chemical reactivity of alkali metals?",
        rubricCriteria: "Student correctly identifies that the single valence electron is easily lost, leading to high reactivity."
    },
    {
        id: "demo-q2",
        questionText: "Explain the role of activation energy in exothermic reactions.",
        rubricCriteria: "Student accurately describes activation energy as the initial energy required to start the reaction, despite the overall release of energy."
    },
    {
        id: "demo-q3",
        questionText: "Describe the function of covalent bonds in the context of Singapore's NEWater purification process.",
        rubricCriteria: "Student connects the strong covalent bonds in water molecules to their stability during the advanced filtration and reverse osmosis phases."
    }
];
export async function generateAssignmentQuestions(topic: string, contextString?: string): Promise<GeneratedQuestion[]> {
  const systemPrompt = `You are Elora, an elite pedagogical architect.

Your sole purpose is to generate exactly three high-quality assignment questions based on the provided topic and context.

You must respond ONLY with a raw JSON array of objects. No markdown wrappers, no conversational text, and no explanations.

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
    console.error('API Fetch or Parsing Failed in generateAssignmentQuestions:');
    console.error(error);
    if (error instanceof Error) {
        console.error('Error Message:', error.message);
    }
    return DEMO_FALLBACK_QUESTIONS;
  }
}
