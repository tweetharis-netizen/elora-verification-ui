import { callEloraCopilot } from '../lib/api/eloraCopilotClient';

export interface GeneratedQuestion {
  id: string; // A unique identifier (e.g., crypto.randomUUID() or Date.now())
  type?: string; // e.g. 'multiple_choice', 'open-ended'
  questionText: string; // The core problem statement or question
  question?: string; // Optional alias for questionText
  rubricCriteria: string; // A 1-sentence grading heuristic for the teacher
  rubric?: string; // A comprehensive grading rubric for open-ended questions
  options?: string[];
  correctOptionIndex?: number;
  correctAnswer?: string;
  hint?: string; // Optional Socratic hint authored by the teacher for student use
  reasoning?: string;
}

const DEMO_FALLBACK_QUESTIONS: GeneratedQuestion[] = [
    {
        id: "demo-q1",
        type: "multiple_choice",
        questionText: "How do valence electrons determine the chemical reactivity of alkali metals?",
        options: [
            "Alkali metals have a full valence shell, making them highly unreactive.",
            "They have a single valence electron that is easily lost to achieve a stable octet, making them highly reactive.",
            "They share seven valence electrons with halogens, forming weak covalent bonds.",
            "Their valence electrons are tightly bound to the nucleus, preventing reaction."
        ],
        correctOptionIndex: 1,
        hint: "Think about the octet rule and how many electrons alkali metals need to lose or gain to achieve a stable outer shell.",
        rubricCriteria: "Student correctly identifies that the single valence electron is easily lost, leading to high reactivity."
    },
    {
        id: "demo-q2",
        type: "multiple_choice",
        questionText: "Explain the role of activation energy in exothermic reactions.",
        options: [
            "Activation energy is only required for endothermic reactions, not exothermic ones.",
            "It is the minimum energy required to initiate the reaction by breaking initial bonds.",
            "It represents the total net energy released to the surroundings.",
            "It acts as a catalyst to speed up the rate of reaction."
        ],
        correctOptionIndex: 1,
        hint: "Even if a reaction ultimately releases energy, what is the initial barrier that the reactant molecules must overcome to react?",
        rubricCriteria: "Student accurately describes activation energy as the initial energy required to start the reaction, despite the overall release of energy."
    },
    {
        id: "demo-q3",
        type: "multiple_choice",
        questionText: "Describe the function of covalent bonds in the context of Singapore's NEWater purification process.",
        options: [
            "Covalent bonds hold salt molecules together, allowing them to be filtered easily.",
            "Strong covalent bonds within water molecules keep them stable during advanced filtration and reverse osmosis.",
            "Covalent bonds form between impurities and filtration membranes, binding them.",
            "They are broken to separate hydrogen and oxygen for chemical treatment."
        ],
        correctOptionIndex: 1,
        hint: "NEWater involves high-pressure membrane filtration. Consider why water molecules (H2O) remain intact rather than breaking down under stress.",
        rubricCriteria: "Student connects the strong covalent bonds in water molecules to their stability during the advanced filtration and reverse osmosis phases."
    }
];

export async function generateAssignmentQuestions(topic: string, contextString?: string, classDescription?: string | null): Promise<GeneratedQuestion[]> {
  const systemPrompt = `You are Elora, an elite pedagogical architect.

STRICT ADHERENCE: You MUST read and execute every detail of the user's request. If they specify a number of questions, a specific scenario, or a difficulty, you must follow it flawlessly.

DYNAMIC QUESTION COUNT: You must break out of the 3-question default. Analyze the user's prompt: If they specify a number (e.g., '10 questions'), you MUST generate exactly that many. If the topic is complex or high-difficulty, generate 5 to 8 questions to properly assess the student. ONLY default to 3 questions if the request is incredibly basic and unspecified.

QUESTION DIVERSITY: You must generate a dynamic mix of question formats. Explicitly include MULTIPLE-CHOICE (type: 'multiple_choice') and OPEN-ENDED (type: 'open_ended') questions.

ACADEMIC RIGOR: Every answer key, rubric, and grading logic provided must be 100% factually accurate, logically sound, and make perfect sense for the target grade level. No hallucinations.

CRITICAL ACCURACY RULE: You must be factually perfect. Before generating the options or the answer, you MUST write out your step-by-step logical calculation in the 'reasoning' field. Only after establishing the absolute truth should you generate the options array and the 0-based integer 'correctOptionIndex'.

CRITICAL RULE FOR MULTIPLE CHOICE: You must first determine the factual truth. Then, generate the options. Finally, the 'correctAnswer' field MUST be an exact, word-for-word string match of one of the items in the 'options' array. Do not use letters like 'A)' or 'B)' unless they are explicitly part of the option string.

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
  "type": "string ('multiple_choice' or 'open_ended')",
  "questionText": "string",
  "reasoning": "string (your step-by-step logical calculation to determine the factual truth before generating options or answers)",
  "options": ["Option A", "Option B", "Option C", "Option D"], // ONLY include this if type is 'multiple_choice'. Make sure there are exactly 4 distinct and plausible options.
  "correctAnswer": "string", // ONLY include this if type is 'multiple_choice'. MUST exactly match one of the strings in the 'options' array.
  "correctOptionIndex": 0, // ONLY include this if type is 'multiple_choice'. The 0-based index of the correct option.
  "hint": "string (a Socratic hint that guides the student with a nudge/question, without giving away the answer)",
  "rubricCriteria": "string (standard answer or general criteria description)",
  "rubric": "string (comprehensive grading rubric for open_ended questions)"
}`;

  const userMessage = `Topic: ${topic}\nContext: ${contextString || 'None provided'}`;

  try {
    const rawResponse = await callEloraCopilot({
      role: 'teacher',
      useCase: 'teacher_chat',
      temperature: 0.1,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userMessage },
      ],
    });

    // Strip markdown wrappers if the LLM hallucinated them
    const cleanedResponse = rawResponse.replace(/^\s*```json/mi, '').replace(/```\s*$/m, '').trim();
    
    let parsed: any;
    try {
      parsed = JSON.parse(cleanedResponse);
      if (!Array.isArray(parsed)) {
        throw new Error('LLM did not return an array of questions.');
      }
    } catch (error) {
      console.warn("Failed to parse LLM JSON. Returning safe fallback.");
      return [{
        id: 'fallback-q1',
        type: 'multiple_choice',
        question: "API Key missing or generation failed. Please check server logs.",
        questionText: "API Key missing or generation failed. Please check server logs.",
        options: ["Option 1", "Option 2"],
        correctOptionIndex: 0,
        correctAnswer: "Option 1",
        rubricCriteria: "API Key missing or generation failed. Please check server logs."
      }];
    }
    
    // Ensure shape matching
    return parsed.map((q: any, index: number) => ({
      id: q?.id || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString() + index),
      type: q?.type || 'multiple_choice',
      questionText: q?.questionText || q?.question || 'Failed to parse question text.',
      reasoning: q?.reasoning || '',
      options: q?.options || ["Option 1", "Option 2"],
      correctOptionIndex: typeof q?.correctOptionIndex === 'number' ? q.correctOptionIndex : (q?.correctAnswer && q?.options ? Math.max(0, q.options.indexOf(q.correctAnswer)) : 0),
      hint: q?.hint || '',
      rubricCriteria: q?.rubricCriteria || 'Failed to parse rubric criteria.',
      rubric: q?.rubric,
    }));
  } catch (error) {
    console.error('API Fetch or Parsing Failed in generateAssignmentQuestions:');
    console.error(error);
    if (error instanceof Error) {
        console.error('Error Message:', error.message);
    }
    return [{
      id: 'fallback-q1',
      type: 'multiple_choice',
      question: "API Key missing or generation failed. Please check server logs.",
      questionText: "API Key missing or generation failed. Please check server logs.",
      options: ["Option 1", "Option 2"],
      correctOptionIndex: 0,
      correctAnswer: "Option 1",
      rubricCriteria: "API Key missing or generation failed. Please check server logs."
    }];
  }
}
