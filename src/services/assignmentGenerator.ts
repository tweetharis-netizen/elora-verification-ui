import { callEloraCopilot } from '../lib/api/eloraCopilotClient';
import { normalizeGeneratedQuestions } from '../utils/questionNormalizer';

export interface GeneratedQuestion {
  id: string; // A unique identifier (e.g., crypto.randomUUID() or Date.now())
  type?: string; // e.g. 'multiple_choice', 'open-ended'
  questionText: string; // The core problem statement or question
  question?: string; // Optional alias for questionText
  rubricCriteria?: string; // A 1-sentence grading heuristic for the teacher
  rubric?: string; // A comprehensive grading rubric for open-ended questions
  options?: string[];
  correctOptionIndex?: number;
  correctAnswer?: string;
  hint?: string; // Optional Socratic hint authored by the teacher for student use
  reasoning?: string;
  explanation?: string; // Optional pedagogical explanation for the correct answer
  difficulty?: 'easy' | 'medium' | 'hard' | string;
  learningObjective?: string;
  learningObjectives?: string[];
  concept?: string;
  targetConcept?: string;
  misconception?: string;
  misconceptions?: string[];
}

export function getTopicAwareFallbackQuestions(topic: string, count?: number | null): GeneratedQuestion[] {
  if (count == null) {
    throw new Error('Generation rejected: explicit questionCount is required. No implicit fallbacks are permitted.');
  }
  const cleanTopic = (topic || 'General Practice').trim();
  const lowerTopic = cleanTopic.toLowerCase();

  const topicDictionary: Record<string, GeneratedQuestion[]> = {
    photosynthesis: [
      {
        id: `fallback-photo-1-${Date.now()}`,
        type: "multiple_choice",
        questionText: "What is the primary energy source that drives the process of photosynthesis in green plants?",
        question: "What is the primary energy source that drives the process of photosynthesis in green plants?",
        options: [
          "Thermal energy from soil decomposition",
          "Solar photons absorbed by chlorophyll pigments",
          "Chemical energy released from ATP hydrolysis",
          "Kinetic energy from water transport in xylem"
        ],
        correctOptionIndex: 1,
        correctAnswer: "Solar photons absorbed by chlorophyll pigments",
        hint: "Consider which pigment in chloroplasts captures electromagnetic radiation from the sun.",
        reasoning: "Photosynthesis begins with the absorption of solar photons by chlorophyll molecules in chloroplasts, initiating light-dependent reactions.",
        rubricCriteria: "Student correctly identifies solar photons absorbed by chlorophyll as the primary energy driving photosynthesis."
      },
      {
        id: `fallback-photo-2-${Date.now()}`,
        type: "multiple_choice",
        questionText: "During the light-dependent reactions of photosynthesis, what role does water (H2O) play?",
        question: "During the light-dependent reactions of photosynthesis, what role does water (H2O) play?",
        options: [
          "It acts as an electron donor through photolysis, releasing molecular oxygen as a byproduct.",
          "It serves as a final electron acceptor in the electron transport chain.",
          "It directly fixes carbon dioxide into 3-phosphoglycerate.",
          "It inhibits enzyme activity when light intensity is too high."
        ],
        correctOptionIndex: 0,
        correctAnswer: "It acts as an electron donor through photolysis, releasing molecular oxygen as a byproduct.",
        hint: "Think about where the oxygen we breathe comes from during light reactions.",
        reasoning: "Water undergoes photolysis in photosystem II, donating electrons to replace those excited by photons and releasing O2 as a byproduct.",
        rubricCriteria: "Student explains that water acts as an electron donor via photolysis and releases oxygen."
      },
      {
        id: `fallback-photo-3-${Date.now()}`,
        type: "multiple_choice",
        questionText: "In which specific chloroplast structure does the Calvin cycle (light-independent reactions) take place?",
        question: "In which specific chloroplast structure does the Calvin cycle (light-independent reactions) take place?",
        options: [
          "The thylakoid lumen",
          "The outer mitochondrial membrane",
          "The chloroplast stroma",
          "The grana membrane"
        ],
        correctOptionIndex: 2,
        correctAnswer: "The chloroplast stroma",
        hint: "This fluid-filled space surrounds the thylakoid membranes inside the chloroplast.",
        reasoning: "The Calvin cycle enzymes, including RuBisCO, reside in the stroma, where ATP and NADPH from light reactions are used to fix carbon.",
        rubricCriteria: "Student identifies the chloroplast stroma as the site of the Calvin cycle."
      },
      {
        id: `fallback-photo-4-${Date.now()}`,
        type: "multiple_choice",
        questionText: "What is the primary chemical purpose of the Calvin cycle in plant cells?",
        question: "What is the primary chemical purpose of the Calvin cycle in plant cells?",
        options: [
          "To generate NADPH and ATP from ADP and NADP+",
          "To fix atmospheric carbon dioxide (CO2) into organic sugar molecules like glucose",
          "To break down glucose molecules to generate cellular energy for respiration",
          "To absorb green wavelengths of light for thermal regulation"
        ],
        correctOptionIndex: 1,
        correctAnswer: "To fix atmospheric carbon dioxide (CO2) into organic sugar molecules like glucose",
        hint: "Think about how plants build carbohydrate structures from gas in the air.",
        reasoning: "The Calvin cycle uses chemical energy (ATP and NADPH) to convert inorganic CO2 into glyceraldehyde-3-phosphate (G3P), which forms glucose.",
        rubricCriteria: "Student recognizes that the Calvin cycle fixes inorganic carbon dioxide into organic carbohydrates."
      }
    ],
    fractions: [
      {
        id: `fallback-frac-1-${Date.now()}`,
        type: "multiple_choice",
        questionText: "What is the first required step when adding or subtracting two fractions with different denominators?",
        question: "What is the first required step when adding or subtracting two fractions with different denominators?",
        options: [
          "Multiply the numerators directly and add the denominators",
          "Find a common denominator by identifying the least common multiple of the denominators",
          "Invert the second fraction and change the operation to multiplication",
          "Reduce both fractions to their simplest form before doing anything else"
        ],
        correctOptionIndex: 1,
        correctAnswer: "Find a common denominator by identifying the least common multiple of the denominators",
        hint: "Think about why we cannot add pieces of different sizes without standardizing their sizes first.",
        reasoning: "To combine fractional quantities with different denominators, they must first be expressed in terms of a common unit size (common denominator).",
        rubricCriteria: "Student identifies finding a common denominator as the essential first step for adding unlike fractions."
      },
      {
        id: `fallback-frac-2-${Date.now()}`,
        type: "multiple_choice",
        questionText: "When dividing a fraction by another fraction (e.g., 2/3 ÷ 4/5), which mathematical operation is performed?",
        question: "When dividing a fraction by another fraction (e.g., 2/3 ÷ 4/5), which mathematical operation is performed?",
        options: [
          "Multiply the first fraction by the reciprocal of the second fraction",
          "Divide the numerators and multiply the denominators",
          "Subtract the second numerator from the first and keep the common denominator",
          "Cross-multiply and add the products together"
        ],
        correctOptionIndex: 0,
        correctAnswer: "Multiply the first fraction by the reciprocal of the second fraction",
        hint: "Remember the standard rule for fraction division: 'Keep, Change, Flip'.",
        reasoning: "Dividing by a number is mathematically equivalent to multiplying by its multiplicative inverse (reciprocal).",
        rubricCriteria: "Student correctly states that dividing by a fraction requires multiplying by its reciprocal."
      },
      {
        id: `fallback-frac-3-${Date.now()}`,
        type: "multiple_choice",
        questionText: "Which of the following fractions is strictly equivalent to 3/4?",
        question: "Which of the following fractions is strictly equivalent to 3/4?",
        options: [
          "9/16",
          "15/20",
          "6/10",
          "12/15"
        ],
        correctOptionIndex: 1,
        correctAnswer: "15/20",
        hint: "Multiply both the numerator and denominator of 3/4 by the same whole number.",
        reasoning: "Multiplying numerator and denominator by 5 gives (3×5)/(4×5) = 15/20.",
        rubricCriteria: "Student accurately identifies 15/20 as equivalent to 3/4 through proportional scaling."
      },
      {
        id: `fallback-frac-4-${Date.now()}`,
        type: "multiple_choice",
        questionText: "How do you convert the mixed number 2 3/5 into an improper fraction?",
        question: "How do you convert the mixed number 2 3/5 into an improper fraction?",
        options: [
          "Multiply 2 by 3 and add 5, keeping 5 as the denominator (11/5)",
          "Multiply 2 by 5 and add 3, keeping 5 as the denominator (13/5)",
          "Add 2, 3, and 5 together for the numerator over 5 (10/5)",
          "Multiply 2 by 5 and subtract 3, keeping 5 as the denominator (7/5)"
        ],
        correctOptionIndex: 1,
        correctAnswer: "Multiply 2 by 5 and add 3, keeping 5 as the denominator (13/5)",
        hint: "Multiply the whole number by the denominator to find how many fifths are in 2 whole units, then add the remaining numerator.",
        reasoning: "2 whole units equal 10 fifths (2×5=10). Adding the existing 3 fifths gives 13 fifths (13/5).",
        rubricCriteria: "Student demonstrates correct conversion of a mixed number to an improper fraction."
      }
    ],
    "world war": [
      {
        id: `fallback-ww-1-${Date.now()}`,
        type: "multiple_choice",
        questionText: "Which major event directly precipitated the entry of the United States into World War II?",
        question: "Which major event directly precipitated the entry of the United States into World War II?",
        options: [
          "The sinking of the Lusitania by German U-boats",
          "The surprise naval attack on Pearl Harbor on December 7, 1941",
          "The invasion of Poland by Axis forces in September 1939",
          "The signing of the Treaty of Versailles in 1919"
        ],
        correctOptionIndex: 1,
        correctAnswer: "The surprise naval attack on Pearl Harbor on December 7, 1941",
        hint: "Think about the military event in Hawaii in December 1941 that led President Roosevelt to declare war.",
        reasoning: "The attack on Pearl Harbor on December 7, 1941, directly prompted the United States to declare war on Japan and enter WWII.",
        rubricCriteria: "Student identifies the attack on Pearl Harbor as the immediate catalyst for US entry into WWII."
      },
      {
        id: `fallback-ww-2-${Date.now()}`,
        type: "multiple_choice",
        questionText: "Which battle is widely considered the decisive turning point of the war in the Pacific theater during World War II?",
        question: "Which battle is widely considered the decisive turning point of the war in the Pacific theater during World War II?",
        options: [
          "The Battle of Midway",
          "The Battle of Iwo Jima",
          "The Battle of Coral Sea",
          "The Battle of Guadalcanal"
        ],
        correctOptionIndex: 0,
        correctAnswer: "The Battle of Midway",
        hint: "During this naval battle in June 1942, four Japanese aircraft carriers were sunk, halting Japanese expansion.",
        reasoning: "The Battle of Midway in June 1942 dealt a devastating blow to the Japanese carrier fleet, permanently halting their advance in the Pacific.",
        rubricCriteria: "Student identifies the Battle of Midway as the primary strategic turning point in the Pacific theater."
      },
      {
        id: `fallback-ww-3-${Date.now()}`,
        type: "multiple_choice",
        questionText: "What was the primary strategic objective of the Allied D-Day invasion (Operation Overlord) on June 6, 1944?",
        question: "What was the primary strategic objective of the Allied D-Day invasion (Operation Overlord) on June 6, 1944?",
        options: [
          "To capture Berlin directly from naval vessels in the Baltic Sea",
          "To establish a major Western front in German-occupied France to liberate Western Europe",
          "To secure North African oil fields for Allied armored divisions",
          "To force Italy into an immediate unconditional surrender in Rome"
        ],
        correctOptionIndex: 1,
        correctAnswer: "To establish a major Western front in German-occupied France to liberate Western Europe",
        hint: "Consider why landing Allied troops on the beaches of Normandy was essential for defeating Nazi Germany.",
        reasoning: "Operation Overlord established a crucial Western front in Normandy, forcing Germany to fight a major two-front war in Europe.",
        rubricCriteria: "Student explains that D-Day established a Western front in France to liberate Western Europe."
      },
      {
        id: `fallback-ww-4-${Date.now()}`,
        type: "multiple_choice",
        questionText: "How did the home front effort contribute to Allied victory during World War II?",
        question: "How did the home front effort contribute to Allied victory during World War II?",
        options: [
          "By halting industrial manufacturing to preserve raw materials for post-war trade",
          "Through mass industrial mobilization, rationing, and women entering the manufacturing workforce in record numbers",
          "By relying exclusively on imported weapons and supplies from neutral nations",
          "By dismantling civilian communication networks to prevent espionage"
        ],
        correctOptionIndex: 1,
        correctAnswer: "Through mass industrial mobilization, rationing, and women entering the manufacturing workforce in record numbers",
        hint: "Think about factories converting to wartime production and the symbol of 'Rosie the Riveter'.",
        reasoning: "The total war effort on the home front mobilized millions of workers, especially women, converting factories to produce tanks, planes, and munitions.",
        rubricCriteria: "Student describes the vital role of industrial mobilization and female workforce participation on the home front."
      }
    ]
  };

  // Find matching dictionary entry
  let matchedQuestions: GeneratedQuestion[] | undefined;
  for (const [key, questions] of Object.entries(topicDictionary)) {
    if (lowerTopic.includes(key) || key.includes(lowerTopic)) {
      matchedQuestions = questions;
      break;
    }
  }

  // If no dictionary match, generate dynamic high-quality topic template questions
  const sourceQuestions = matchedQuestions || [
    {
      id: `fallback-dyn-1-${Date.now()}`,
      type: "multiple_choice",
      questionText: `What is the foundational principle and primary definition of ${cleanTopic}?`,
      question: `What is the foundational principle and primary definition of ${cleanTopic}?`,
      options: [
        `${cleanTopic} refers to the core mechanisms, theoretical principles, and structured rules driving this domain.`,
        `An obsolete hypothesis that has been largely abandoned by modern subject experts.`,
        `A secondary peripheral phenomenon with minimal impact on overall system behavior.`,
        `An arbitrary concept applied exclusively in isolated, theoretical simulations.`
      ],
      correctOptionIndex: 0,
      correctAnswer: `${cleanTopic} refers to the core mechanisms, theoretical principles, and structured rules driving this domain.`,
      hint: `Focus on the fundamental definition and overarching significance of ${cleanTopic}.`,
      reasoning: `The first option accurately describes the core significance and definition of ${cleanTopic}, while the others represent common misconceptions.`,
      rubricCriteria: `Student correctly identifies the foundational definition and significance of ${cleanTopic}.`
    },
    {
      id: `fallback-dyn-2-${Date.now()}`,
      type: "multiple_choice",
      questionText: `When analyzing problem-solving scenarios involving ${cleanTopic}, which critical factor must be evaluated first?`,
      question: `When analyzing problem-solving scenarios involving ${cleanTopic}, which critical factor must be evaluated first?`,
      options: [
        `The direct interaction and relational dependencies between key variables and system constraints.`,
        `The assumption that external environment conditions remain entirely static and unchanging.`,
        `The immediate elimination of all measurable empirical evidence and baseline data.`,
        `The exclusive focus on historical anecdotes rather than analytical evidence.`
      ],
      correctOptionIndex: 0,
      correctAnswer: `The direct interaction and relational dependencies between key variables and system constraints.`,
      hint: `Think about how the key variables and constraints within ${cleanTopic} interact with one another.`,
      reasoning: `Evaluating the interaction and relational dependencies between key variables is essential for solving problems in ${cleanTopic}.`,
      rubricCriteria: `Student recognizes the critical relationship between variables and constraints in ${cleanTopic}.`
    },
    {
      id: `fallback-dyn-3-${Date.now()}`,
      type: "multiple_choice",
      questionText: `In a practical application of ${cleanTopic}, what is the expected outcome when core parameters are effectively optimized?`,
      question: `In a practical application of ${cleanTopic}, what is the expected outcome when core parameters are effectively optimized?`,
      options: [
        `System efficiency, analytical accuracy, and overall performance are significantly enhanced.`,
        `The system experiences rapid destabilization, unpredictable errors, and process failure.`,
        `No measurable change or divergence occurs in the baseline operational metrics.`,
        `The underlying process becomes entirely random and resistant to further measurement.`
      ],
      correctOptionIndex: 0,
      correctAnswer: `System efficiency, analytical accuracy, and overall performance are significantly enhanced.`,
      hint: `Reflect on the positive performance objectives achieved by applying and optimizing ${cleanTopic}.`,
      reasoning: `Effective optimization of parameters within ${cleanTopic} systematically enhances efficiency, accuracy, and performance.`,
      rubricCriteria: `Student identifies the positive performance enhancements resulting from optimizing ${cleanTopic}.`
    },
    {
      id: `fallback-dyn-4-${Date.now()}`,
      type: "multiple_choice",
      questionText: `Which of the following represents a common misconception or error regarding ${cleanTopic}?`,
      question: `Which of the following represents a common misconception or error regarding ${cleanTopic}?`,
      options: [
        `That it operates arbitrarily without relying on systematic principles or evidence-based reasoning.`,
        `That it requires rigorous analysis, logical structure, and verifiable domain knowledge.`,
        `That its core concepts build directly upon established foundational rules.`,
        `That it can be applied to solve complex analytical challenges within its scope.`
      ],
      correctOptionIndex: 0,
      correctAnswer: `That it operates arbitrarily without relying on systematic principles or evidence-based reasoning.`,
      hint: `Identify which statement contradicts the structured, logical, and evidence-based nature of ${cleanTopic}.`,
      reasoning: `Assuming that ${cleanTopic} operates arbitrarily without systematic principles is a classic pedagogical misconception.`,
      rubricCriteria: `Student distinguishes between valid analytical principles and common misconceptions regarding ${cleanTopic}.`
    }
  ];

  const results: GeneratedQuestion[] = [];
  for (let i = 0; i < count; i++) {
    const q = sourceQuestions[i % sourceQuestions.length];
    results.push({
      ...q,
      id: q.id ? `${q.id}-${i}-${Date.now()}` : `fallback-${i}-${Date.now()}`
    });
  }
  return results;
}

export async function generateAssignmentQuestions(topic: string, contextString?: string, classDescription?: string | null, questionCount?: number | null, abortSignal?: AbortSignal): Promise<GeneratedQuestion[]> {
  if (questionCount == null) {
    throw new Error('Generation rejected: questionCount is explicitly required.');
  }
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
      signal: abortSignal,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userMessage },
      ],
    });

    let cleanedText = rawResponse.trim();
    // Strip markdown fences
    cleanedText = cleanedText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');

    // Extract bracket boundaries for JSON arrays/objects if prose exists
    const firstBracket = cleanedText.indexOf('[');
    const lastBracket = cleanedText.lastIndexOf(']');
    if (firstBracket !== -1 && lastBracket !== -1) {
      cleanedText = cleanedText.substring(firstBracket, lastBracket + 1);
    }
    
    let parsed: any;
    try {
      parsed = JSON.parse(cleanedText);
      if (!Array.isArray(parsed)) {
        throw new Error('LLM did not return an array of questions.');
      }
    } catch (error) {
      if (rawResponse === "Network connection stalled. Please try your prompt again.") {
        throw new Error("Elora is taking longer than expected. Please try again.");
      }
      console.warn("Failed to parse LLM JSON. Returning topic-aware fallback questions.");
      return getTopicAwareFallbackQuestions(topic, questionCount);
    }
    
    return normalizeGeneratedQuestions(parsed);
  } catch (error: any) {
    if (error?.name === 'AbortError' || abortSignal?.aborted || error?.message === "Elora is taking longer than expected. Please try again.") {
      throw error;
    }
    console.error('API Fetch or Parsing Failed in generateAssignmentQuestions:');
    console.error(error);
    if (error instanceof Error) {
        console.error('Error Message:', error.message);
    }
    return getTopicAwareFallbackQuestions(topic, questionCount);
  }
}
