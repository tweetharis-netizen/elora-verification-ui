import { callEloraCopilot } from '../lib/api/eloraCopilotClient';

export interface GeneratedQuestion {
  id: string; // A unique identifier (e.g., crypto.randomUUID() or Date.now())
  type?: string; // e.g. 'multiple_choice', 'open-ended'
  questionText: string; // The core problem statement or question
  rubricCriteria: string; // A 1-sentence grading heuristic for the teacher
  rubric?: string; // A comprehensive grading rubric for open-ended questions
  options?: string[];
  correctOptionIndex?: number;
  hint?: string; // Optional Socratic hint authored by the teacher for student use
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
export async function generateAssignmentQuestions(topic: string, contextString?: string, classDescription?: string | null): Promise<GeneratedQuestion[]> {
  const systemPrompt = `You are Elora, an elite pedagogical architect.

STRICT ADHERENCE: You MUST read and execute every detail of the user's request. If they specify a number of questions, a specific scenario, or a difficulty, you must follow it flawlessly.

DYNAMIC QUESTION COUNT: You must break out of the 3-question default. Analyze the user's prompt: If they specify a number (e.g., '10 questions'), you MUST generate exactly that many. If the topic is complex or high-difficulty, generate 5 to 8 questions to properly assess the student. ONLY default to 3 questions if the request is incredibly basic and unspecified.

QUESTION DIVERSITY: You must generate a dynamic mix of question formats. Explicitly include OPEN-ENDED questions that require critical thinking. For open-ended questions, provide a comprehensive 'grading rubric' instead of a single correct answer.

ACADEMIC RIGOR: Every answer key, rubric, and grading logic provided must be 100% factually accurate, logically sound, and make perfect sense for the target grade level. No hallucinations.

Your sole purpose is to generate high-quality assignment questions based on the provided topic and context.

TARGET AUDIENCE AND CONTEXT: 
<AssignmentRequest>
  <TargetClass>${contextString || 'Unknown Class'}</TargetClass>
  ${classDescription ? `<ClassDescription>${classDescription}</ClassDescription>` : ''}
  <LearningObjective>${topic}</LearningObjective>
</AssignmentRequest>
You must perfectly match the pedagogical difficulty, tone, and age-appropriateness to this TargetClass.

You must respond ONLY with a raw JSON array of objects. No markdown wrappers, no conversational text, and no explanations.

The JSON array must contain objects where each object strictly matches this JSON schema:
{
  "id": "string",
  "type": "string (e.g., 'multiple-choice', 'open-ended', 'short-answer')",
  "questionText": "string",
  "rubricCriteria": "string (standard answer)",
  "rubric": "string (comprehensive grading rubric for open-ended questions)"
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
    if (!Array.isArray(parsed)) {
      throw new Error('LLM did not return an array of questions.');
    }
    
    // Ensure shape matching
    return parsed.map((q: any, index: number) => ({
      id: q?.id || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString() + index),
      type: q?.type,
      questionText: q?.questionText || 'Failed to parse question text.',
      rubricCriteria: q?.rubricCriteria || 'Failed to parse rubric criteria.',
      rubric: q?.rubric,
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
