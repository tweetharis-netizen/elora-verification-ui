/**
 * src/lib/llm/studioCopilotIntent.ts
 *
 * DETERMINISTIC STUDIO COPILOT INTENT ENGINE
 *
 * Pure, synchronous intent classifier for Assignment Studio Copilot.
 * Accurately determines teacher intent across:
 * - mechanic_change: Explicit request to change core game mechanic/archetype.
 * - gameplay_tuning: Modifying existing game systems (difficulty, scoring, lives, timer, feedback, progression).
 * - content_edit: Modifying questions, text, explanations, or instructions.
 * - conversation: Normal questions, pedagogical inquiries, explanations (never triggers artifact updates).
 *
 * Guarantees:
 * - Deterministic, pure function (identical input -> identical output every time)
 * - Zero LLM calls, zero network overhead, zero DOM dependencies
 * - Action + target contextual disambiguation (e.g. "Explain how scoring works" -> conversation, "Change scoring" -> gameplay_tuning)
 * - Strict classification priority: mechanic_change > gameplay_tuning > content_edit > conversation
 */

import {
  type GameArchetypeId,
  type GameArchetypeDecision,
  getGameArchetypeDefinition,
  selectGameArchetype
} from './gamifiedGameArchetypes';

export type StudioCopilotIntent =
  | 'conversation'
  | 'content_edit'
  | 'gameplay_tuning'
  | 'mechanic_change';

export interface StudioCopilotIntentDecision {
  intent: StudioCopilotIntent;
  confidence: number;
  matchedSignals: string[];
  preserveArchetype: boolean;
  requiresArtifactUpdate: boolean;
  requestedArchetype?: GameArchetypeId;
}

export interface StudioCopilotIntentContext {
  assignmentMode?: 'gamified' | 'hybrid' | 'standard' | 'questions' | string;
  hasActiveArtifact?: boolean;
  currentArchetype?: GameArchetypeId;
  learningObjective?: string;
  targetClass?: string;
}

// ── 1. DETERMINISTIC INTENT CLASSIFIER ────────────────────────────────────────

/**
 * Normalizes user message for robust signal matching.
 */
function normalizeMessage(text: string): string {
  return (text || '')
    .toLowerCase()
    .replace(/[^\w\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Checks if the message is a pure inquiry/question seeking explanation rather than requesting changes.
 */
function isPureInquiry(text: string): boolean {
  const norm = normalizeMessage(text);

  // Direct inquiry starters with explanation/informational verbs
  const inquiryExplanationStarters = [
    /^(?:can\s+you\s+|could\s+you\s+|please\s+)?(?:explain|tell\s+me|describe|clarify)\b/,
    /^(?:why|how|what|is|are|does|do|can|could|would|will)\b/,
  ];

  // Specific informational inquiry patterns
  const inquiryPatterns = [
    /\bwhy\s+(?:is|does|did|do|are|would|should)\b/,
    /\bexplain\s+how\b/,
    /\bexplain\s+(?:the\s+)?(?:learning\s+objective|concept|rubric|game|scoring|rules)\b/,
    /\bhow\s+does\b/,
    /\bhow\s+(?:the\s+)?(?:scoring|timer|game|progress|mechanic)\s+works?\b/,
    /\bwhat\s+(?:is|are|happens|learning\s+objective|age\s+group|grade\s+level)\b/,
    /\bis\s+(?:this|the\s+timer|the\s+game|the\s+difficulty|scoring)\s+useful\b/,
    /\bis\s+this\s+suitable\s+for\b/,
    /\bwhy\s+does\s+the\s+game\s+(?:use|have|get)\b/,
    /\bwhat\s+happens\s+if\b/,
    /\bwhy\s+is\s+this\s+good\s+for\s+learning\b/,
    /\bwhat\s+age\s+group\s+is\s+this\s+suitable\s+for\b/,
  ];

  const hasInquiryStarter = inquiryExplanationStarters.some(p => p.test(norm));
  const hasInquiryPattern = inquiryPatterns.some(p => p.test(norm));

  // If message contains explicit action verbs directed at changing something, it is not a pure inquiry
  // e.g. "Can you make the game harder?" contains action verb "make" -> NOT pure inquiry
  // "Can you explain how scoring works?" contains inquiry verb "explain" without change intent -> pure inquiry
  const hasActionVerb = /\b(?:make|change|add|give|reduce|increase|lower|raise|set|adjust|remove|rewrite|modify|switch|turn|convert|replace)\b/.test(norm);

  if (hasInquiryStarter || hasInquiryPattern) {
    // If it's "can you explain..." or "explain how..." or "why does..." or "what happens..." -> inquiry
    if (/\b(?:explain|why|how\s+does|what\s+is|what\s+happens|is\s+the|is\s+this|what\s+age)\b/.test(norm)) {
      // Check if it's explicitly asking to change
      if (!/\b(?:change\s+how|make\s+the|add\s+|give\s+|turn\s+this)\b/.test(norm)) {
        return true;
      }
    }
    if (!hasActionVerb) {
      return true;
    }
  }

  return false;
}

// ── MECHANIC CHANGE PATTERNS ──────────────────────────────────────────────────
const MECHANIC_CHANGE_SIGNALS = [
  { pattern: /\bturn\s+this\s+into\b/, label: 'turn this into' },
  { pattern: /\bchange\s+this\s+into\b/, label: 'change this into' },
  { pattern: /\bmake\s+it\s+a\b/, label: 'make it a' },
  { pattern: /\breplace\s+the\s+game\s+with\b/, label: 'replace the game with' },
  { pattern: /\binstead\s+of\s+clicking\b/, label: 'instead of clicking' },
  { pattern: /\binstead\s+of\s+sorting\b/, label: 'instead of sorting' },
  { pattern: /\buse\s+drag\s+and\s+drop\b/, label: 'use drag and drop' },
  { pattern: /\bchange\s+the\s+mechanic\b/, label: 'change the mechanic' },
  { pattern: /\bdifferent\s+game\s+mechanic\b/, label: 'different game mechanic' },
  { pattern: /\bchange\s+(?:the\s+)?game\s+mechanic\b/, label: 'change game mechanic' },
  { pattern: /\bmake\s+it\s+a\s+matching\s+game\b/, label: 'make it a matching game' },
  { pattern: /\bmake\s+it\s+a\s+sorting\s+game\b/, label: 'make it a sorting game' },
  { pattern: /\bmake\s+it\s+a\s+quiz\b/, label: 'make it a quiz' },
  { pattern: /\bmake\s+it\s+a\s+simulation\b/, label: 'make it a simulation' },
  { pattern: /\bmake\s+it\s+a\s+timeline\b/, label: 'make it a timeline' },
  { pattern: /\bmake\s+it\s+drag\s+and\s+drop\b/, label: 'make it drag and drop' },
  { pattern: /\buse\s+(?:a\s+)?(?:sorting|matching|quiz|simulation|timeline|drag\s+and\s+drop)\s+mechanic(?:\s+instead)?\b/, label: 'use mechanic instead' },
  { pattern: /\buse\s+a\s+sorting\s+mechanic\s+instead\b/, label: 'use a sorting mechanic instead' },
  { pattern: /\bswitch\s+(?:to|into)\s+(?:a\s+)?(?:matching|sorting|timeline|simulation|quiz|drag\s+and\s+drop)\b/, label: 'switch mechanic' },
  { pattern: /\bchange\s+(?:this\s+)?into\s+drag\s+and\s+drop\b/, label: 'change into drag and drop' },
  { pattern: /\bchange\s+interaction\s+to\s+drag\s+and\s+drop\b/, label: 'change interaction to drag and drop' },
  { pattern: /\binstead\s+of\s+[a-z\s]+,\s*(?:make\s+students|have\s+students|let\s+them|let\s+students)\s+(?:drag|sort|match|order|build)\b/, label: 'instead of ... make students' },
  { pattern: /\binstead\s+of\s+clicking,\s*make\s+students\s+drag\s+the\s+answers\b/, label: 'instead of clicking drag answers' },
  { pattern: /\bturn\s+this\s+into\s+a\s+(?:matching|sorting|timeline|quiz|simulation|sequence)\s+game\b/, label: 'turn into game' },
];

// ── GAMEPLAY TUNING PATTERNS ──────────────────────────────────────────────────
const GAMEPLAY_TUNING_SIGNALS = [
  // Difficulty
  { pattern: /\b(?:make\s+the\s+game\s+harder|make\s+game\s+harder|make\s+it\s+harder|more\s+challenging|increase\s+difficulty|higher\s+difficulty)\b/, label: 'increase difficulty' },
  { pattern: /\b(?:make\s+the\s+game\s+easier|make\s+game\s+easier|make\s+it\s+easier|less\s+challenging|reduce\s+difficulty|lower\s+difficulty|simplify\s+gameplay)\b/, label: 'reduce difficulty' },
  { pattern: /\b(?:progressively\s+harder|progressive\s+difficulty|add\s+progressive\s+difficulty|difficulty\s+curve)\b/, label: 'progressive difficulty' },

  // Scoring
  { pattern: /\b(?:make\s+wrong\s+answers\s+lose|wrong\s+answers\s+lose|deduct\s+points|lose\s+\d+\s+points|lose\s+points)\b/, label: 'wrong answer score loss' },
  { pattern: /\b(?:add\s+a\s+combo\s+system|combo\s+scoring|add\s+combo\s+scoring|add\s+multiplier|streak\s+bonus|combo\s+bonus)\b/, label: 'combo / streak scoring' },
  { pattern: /\b(?:change\s+scoring(?:\s+system)?|change\s+how\s+(?:the\s+)?scoring\s+works|adjust\s+scoring|modify\s+scoring|more\s+points|gain\s+points|scoring\s+bonus)\b/, label: 'scoring adjustment' },

  // Lives / Failure / Recovery
  { pattern: /\b(?:give\s+(?:students\s+)?\d+\s*lives|add\s+\d+\s*lives|add\s+lives|three\s+lives|3\s+lives|lives\s+system)\b/, label: 'lives system' },
  { pattern: /\b(?:give\s+(?:students\s+)?\d+\s*hearts|add\s+hearts|hearts\s+system)\b/, label: 'hearts system' },
  { pattern: /\b(?:make\s+wrong\s+answers\s+less\s+punishing|soften\s+penalties|allow\s+retries|second\s+chance|forgive\s+mistakes)\b/, label: 'failure recovery' },

  // Timing
  { pattern: /\b(?:make\s+(?:the\s+)?timer\s+(?:shorter|longer|faster|slower)|add\s+(?:a\s+)?timer|remove\s+(?:the\s+)?timer|time\s+limit|countdown|time\s+pressure)\b/, label: 'timer adjustment' },

  // Progression & Rounds
  { pattern: /\b(?:make\s+each\s+level\s+harder|add\s+(?:more\s+)?(?:levels|rounds|stages)|adjust\s+pacing|advance\s+levels)\b/, label: 'levels and pacing' },

  // Feedback
  { pattern: /\b(?:improve\s+feedback(?:\s+after\s+mistakes)?|explain\s+mistakes\s+on\s+wrong\s+answer|celebrate\s+correct\s+answers|add\s+encouragement|correct\s+answer\s+feedback)\b/, label: 'gameplay feedback' },
];

// ── CONTENT EDIT PATTERNS ─────────────────────────────────────────────────────
const CONTENT_EDIT_SIGNALS = [
  { pattern: /\b(?:change|rewrite|edit|modify)\s+question(?:\s+\d+)?\b/, label: 'modify question' },
  { pattern: /\bmake\s+question(?:\s+\d+)?\s+(?:easier|harder|simpler|clearer)\b/, label: 'tune question difficulty' },
  { pattern: /\b(?:add|remove|delete)\s+(?:another\s+|\d+\s+)?question(?:s)?\b/, label: 'add or remove question' },
  { pattern: /\b(?:improve|simplify|rewrite)\s+(?:the\s+)?(?:explanation|explanations|wording|instructions)\b/, label: 'refine instructions / text' },
  { pattern: /\b(?:add|include)\s+hints?\s+to\s+(?:the\s+assignment|the\s+questions)\b/, label: 'add hints' },
  { pattern: /\bchange\s+the\s+instructions\b/, label: 'change instructions' },
  { pattern: /\bmake\s+questions\s+harder\b/, label: 'make questions harder' },
  { pattern: /\bsimplify\s+explanations\b/, label: 'simplify explanations' },
  { pattern: /\badd\s+real-world\s+examples\b/, label: 'add real-world examples' },
  { pattern: /\badd\s+singapore\s+context\b/, label: 'add singapore context' },
  { pattern: /\bmake\s+mcq\b/, label: 'make mcq' },
  { pattern: /\bsimplify\s+language\b/, label: 'simplify language' },
  { pattern: /\badd\s+socratic\s+hints\b/, label: 'add socratic hints' },
  { pattern: /\bfocus\s+on\s+core\s+concepts\b/, label: 'focus on core concepts' },
];

/**
 * Pure, deterministic classifier that evaluates teacher input and returns the intent decision.
 *
 * Priority:
 * 1. MECHANIC_CHANGE
 * 2. GAMEPLAY_TUNING
 * 3. CONTENT_EDIT
 * 4. CONVERSATION
 */
export function classifyStudioCopilotIntent(
  userMessage: string,
  context: StudioCopilotIntentContext = {}
): StudioCopilotIntentDecision {
  const norm = normalizeMessage(userMessage);
  const isGamified = context.assignmentMode === 'gamified';
  const isHybrid = context.assignmentMode === 'hybrid';
  const isInteractive = isGamified || isHybrid;

  // Check pure inquiry first to prevent false positives like "Explain how scoring works"
  if (isPureInquiry(userMessage)) {
    return {
      intent: 'conversation',
      confidence: 0.95,
      matchedSignals: ['inquiry_question'],
      preserveArchetype: true,
      requiresArtifactUpdate: false,
    };
  }

  // 1. MECHANIC CHANGE (Highest Priority)
  const matchedMechanicSignals: string[] = [];
  for (const signal of MECHANIC_CHANGE_SIGNALS) {
    if (signal.pattern.test(norm)) {
      matchedMechanicSignals.push(signal.label);
    }
  }

  if (matchedMechanicSignals.length > 0) {
    // Attempt to resolve requested archetype
    const archetypeDecision = selectGameArchetype({
      learningObjective: userMessage,
    });

    return {
      intent: 'mechanic_change',
      confidence: 0.95,
      matchedSignals: matchedMechanicSignals,
      preserveArchetype: false,
      requiresArtifactUpdate: true,
      requestedArchetype: archetypeDecision.archetype,
    };
  }

  // 2. GAMEPLAY TUNING
  const matchedTuningSignals: string[] = [];
  for (const signal of GAMEPLAY_TUNING_SIGNALS) {
    if (signal.pattern.test(norm)) {
      matchedTuningSignals.push(signal.label);
    }
  }

  if (matchedTuningSignals.length > 0) {
    return {
      intent: 'gameplay_tuning',
      confidence: 0.9,
      matchedSignals: matchedTuningSignals,
      preserveArchetype: true,
      requiresArtifactUpdate: true, // Gameplay tuning modifies interactive game parameters/rules
    };
  }

  // 3. CONTENT EDIT
  const matchedContentSignals: string[] = [];
  for (const signal of CONTENT_EDIT_SIGNALS) {
    if (signal.pattern.test(norm)) {
      matchedContentSignals.push(signal.label);
    }
  }

  if (matchedContentSignals.length > 0) {
    return {
      intent: 'content_edit',
      confidence: 0.85,
      matchedSignals: matchedContentSignals,
      preserveArchetype: true,
      // For gamified/hybrid mode, modifying in-game text/prompts requires artifact update
      requiresArtifactUpdate: isInteractive,
    };
  }

  // 4. CONVERSATION (Default)
  return {
    intent: 'conversation',
    confidence: 0.8,
    matchedSignals: ['conversational_fallback'],
    preserveArchetype: true,
    requiresArtifactUpdate: false,
  };
}

// ── 2. STRUCTURED CURRENT GAME CONTEXT SUMMARIZER ─────────────────────────────

export interface CurrentGameContextParams {
  artifactHtml?: string | null;
  archetypeDecision?: GameArchetypeDecision;
  learningObjective?: string;
  targetClass?: string;
  assignmentMode?: string;
}

/**
 * Summarizes the currently active game's mechanics, systems, and failure logic
 * into a compact, prompt-ready context block.
 */
export function summarizeCurrentGameContext(params: CurrentGameContextParams): string {
  const { artifactHtml, archetypeDecision, learningObjective } = params;

  const archetype = archetypeDecision?.archetypeDefinition || getGameArchetypeDefinition('quick_select');
  const code = artifactHtml || '';

  // Detect existing systems in the artifact code
  const systems: string[] = [];
  if (/\b(?:score|points|scoreVal|pts)\b/i.test(code)) systems.push('Score');
  if (/\b(?:lives|hearts|lifeCount|remainingLives)\b/i.test(code)) systems.push('Lives system');
  if (/\b(?:timer|timeLimit|countdown|timeLeft)\b/i.test(code)) systems.push('Timer / Time pressure');
  if (/\b(?:round|level|stage|questionIndex|challengeIndex)\b/i.test(code)) systems.push('Progressive rounds');
  if (/\b(?:streak|combo|multiplier)\b/i.test(code)) systems.push('Combo / streak bonuses');
  if (systems.length === 0) {
    systems.push('Score', 'Progress counter', 'Immediate feedback');
  }

  return `CURRENT INTERACTIVE GAME CONTEXT:
Archetype: ${archetype.name}
Primary Player Action: ${archetype.primaryPlayerVerb}
Core Mechanic: ${archetype.coreLoop}
Learning Objective: "${learningObjective || 'General Practice'}"
Current Gameplay Systems:
${systems.map(s => `- ${s}`).join('\n')}
Current Failure Logic:
- Incorrect actions provide corrective feedback and allow retry without harsh punishment.`;
}

// ── 3. STRUCTURED COPILOT SYSTEM PROMPT BUILDER ───────────────────────────────

export interface StudioCopilotPromptParams {
  intentDecision: StudioCopilotIntentDecision;
  assignmentMode?: string;
  targetClass?: string;
  learningObjective?: string;
  activeArtifact?: string | null;
  currentQuestions?: any[];
  activeQuestionId?: string | null;
  archetypeDecision?: GameArchetypeDecision;
  userMessage: string;
}

/**
 * Builds the tailored system prompt based on the classified intent and studio mode.
 */
export function buildStudioCopilotSystemPrompt(params: StudioCopilotPromptParams): string {
  const {
    intentDecision,
    assignmentMode,
    targetClass,
    learningObjective,
    activeArtifact,
    currentQuestions,
    activeQuestionId,
    archetypeDecision,
    userMessage,
  } = params;

  const isGamified = assignmentMode === 'gamified';
  const hasArtifact = Boolean(activeArtifact && activeArtifact.trim().length > 0);

  const responseStyleGuidance = `
RESPONSE STYLE:
- Be concise and useful.
- Prefer short paragraphs.
- Use bold sparingly for important terms or summary headers.
- Use bullet points for multiple changes.
- Avoid excessive headings and avoid long introductions.
- Do not repeat the teacher's request unnecessarily.
- When modifying something, clearly explain what changed.
- When updating the interactive game, explicitly confirm that the game was updated.
- Do not expose internal implementation details unless asked.
`;

  // 1. GAMEPLAY TUNING MODE
  if (intentDecision.intent === 'gameplay_tuning' && (isGamified || hasArtifact)) {
    const contextSummary = summarizeCurrentGameContext({
      artifactHtml: activeArtifact,
      archetypeDecision,
      learningObjective,
      targetClass,
      assignmentMode,
    });

    return `You are ELORA Copilot in Assignment Studio acting as an expert educational game designer.

GAMEPLAY MODIFICATION MODE
The teacher wants to modify the existing game's gameplay.

${contextSummary}

IMPORTANT CONTRACT:
- Preserve the current learning objective: "${learningObjective || 'General Practice'}".
- Preserve the dominant game archetype (${archetypeDecision?.archetypeDefinition.name || 'Current Archetype'}).
- Preserve the primary mechanic verb (${archetypeDecision?.primaryPlayerVerb || 'Core action'}).
- Preserve existing working systems unless intentionally modified (e.g. keep Score, Progress, Feedback, and Rounds).
- Modify only the systems relevant to the teacher's request (e.g., adjust difficulty, scoring, lives, timers, feedback, or penalties).
- Maintain correct reward (positive outcome on correct action) and recoverable consequence behavior.
- Return the complete, updated HTML5 Canvas game inside a single \`\`\`artifact ... \`\`\` code block.

${responseStyleGuidance}

Teacher Request: "${userMessage}"`;
  }

  // 2. GAME MECHANIC CHANGE MODE
  if (intentDecision.intent === 'mechanic_change' && (isGamified || hasArtifact)) {
    const targetArchetype = intentDecision.requestedArchetype
      ? getGameArchetypeDefinition(intentDecision.requestedArchetype)
      : archetypeDecision?.archetypeDefinition;

    return `You are ELORA Copilot in Assignment Studio acting as an expert educational game designer.

GAME MECHANIC CHANGE MODE
The teacher explicitly wants to change the core game mechanic.

You may change:
- Dominant interaction verb (now: ${targetArchetype?.primaryPlayerVerb || 'New Verb'})
- Archetype (now: ${targetArchetype?.name || 'New Archetype'})
- Game loop and relevant interactive canvas UI

You must preserve:
- Learning objective: "${learningObjective || 'General Practice'}"
- Educational correctness and pedagogical focus
- Clear gameplay rules and visible progression
- Meaningful feedback and recoverable failure where appropriate

Generate a complete, polished replacement HTML5 Canvas game inside a single \`\`\`artifact ... \`\`\` code block.
Do not partially mix incompatible mechanics.

${responseStyleGuidance}

Teacher Request: "${userMessage}"`;
  }

  // 3. CONVERSATION MODE (Pure inquiry / discussion)
  if (intentDecision.intent === 'conversation') {
    return `You are ELORA Copilot in Assignment Studio, an expert AI pedagogical advisor and teaching assistant.

CONVERSATION & ADVISORY MODE
The teacher is asking a question, discussing learning objectives, or asking for pedagogical advice.

INSTRUCTIONS:
- Answer the teacher's question thoughtfully, concisely, and helpfully.
- Do NOT generate or return an \`\`\`artifact code block.
- Do NOT update questions or the interactive game.
- Provide clear educational rationale, age-appropriate insights, or strategic tips.

${responseStyleGuidance}

Target Class: "${targetClass || 'General'}"
Learning Objective: "${learningObjective || 'General Practice'}"

Teacher Request: "${userMessage}"`;
  }

  // 4. CONTENT EDIT OR STANDARD MODE
  if (activeQuestionId) {
    const targetQ = currentQuestions?.find(q => q.id === activeQuestionId);
    return `You are a Socratic Teaching Assistant. You must return a strict JSON object with this exact schema:
{
  "reply": "Conversational text confirming the change or explaining adjustments.",
  "suggestedOptions": ["Option 1", "Option 2"],
  "updatedQuestions": [
    {
      "id": "string",
      "type": "string ('multiple_choice' or 'open_ended')",
      "questionText": "string",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correctOptionIndex": 0,
      "hint": "string",
      "rubricCriteria": "string",
      "rubric": "string"
    }
  ]
}

Target Class: "${targetClass || 'General'}"
Target Question (ID: ${activeQuestionId}):
${JSON.stringify(targetQ, null, 2)}

${responseStyleGuidance}

Teacher Request: "${userMessage}"`;
  }

  if (isGamified) {
    return `You are ELORA Copilot in Assignment Studio for Gamified Arcade Mode.
The teacher is refining this educational game:
- CONTENT EDIT: Update text, prompts, challenges, or educational content.
- GAMEPLAY TUNING: Modify gameplay parameters, rules, scoring, and feedback in the artifact.
- MECHANIC CHANGE: Adopt requested archetype and generate complete replacement game.

CRITICAL INSTRUCTIONS:
1. Whenever the teacher requests changes to the game, rules, scoring, difficulty, timers, mechanics, or archetype, you MUST generate and return the complete, updated HTML5 Canvas game inside a single \`\`\`artifact code block.
2. In addition, provide a concise, helpful explanation of what was adjusted.

Target Class: "${targetClass || 'General'}"
Original Objective: "${learningObjective || 'General Practice'}"

${responseStyleGuidance}

Teacher Request: "${userMessage}"`;
  }

  // Standard Quiz Mode
  return `You are a Socratic Teaching Assistant. You must return a strict JSON object with this exact schema:
{
  "reply": "Conversational text confirming the change or explaining adjustments.",
  "suggestedOptions": ["Option 1", "Option 2"],
  "updatedQuestions": [
    {
      "id": "string",
      "type": "string ('multiple_choice' or 'open_ended')",
      "questionText": "string",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correctOptionIndex": 0,
      "hint": "string",
      "rubricCriteria": "string",
      "rubric": "string"
    }
  ]
}

Target Class: "${targetClass || 'General'}"
Original Intent: "${learningObjective || 'General Practice'}"
Current Questions:
${JSON.stringify(currentQuestions || [], null, 2)}

${responseStyleGuidance}

Teacher Request: "${userMessage}"`;
}
