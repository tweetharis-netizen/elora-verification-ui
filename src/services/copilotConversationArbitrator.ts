/**
 * src/services/copilotConversationArbitrator.ts
 *
 * Conversational Arbitration Layer for Elora Normal Copilot.
 *
 * Purpose:
 *   When an assignment-generation flow is active (pending requirements),
 *   not every incoming message is a requirement answer. This module classifies
 *   the user's intent BEFORE the requirements state machine processes it,
 *   ensuring that:
 *     - Recommendation requests → smart contextual recommendations
 *     - Explanation requests → clear explanations
 *     - Side questions → answered without destroying task state
 *     - Corrections → update the right field
 *     - Multi-field answers → captured efficiently
 *     - Cancel/new task → clean state transitions
 *     - Actual requirement values → passed to the state machine as normal
 *
 * This layer is ONLY consulted when there is an active (non-ready)
 * assignment-generation flow. Outside of that, normal routing applies.
 *
 * Design principles:
 *   - Pure function, no side effects
 *   - Does not modify or access any external state
 *   - Pattern-based classification (no LLM cost for most paths)
 *   - Contextual recommendation text uses available requirements state
 */

import type { AssignmentRequirementsState } from './copilotAssignmentRequirements';

// ── Intent Classification ─────────────────────────────────────────────────────

export type GenerationFlowIntent =
  | 'REQUIREMENT_VALUE'       // User is answering the pending field question
  | 'RECOMMENDATION'          // Recommendation WITHIN the assignment task (e.g. question type, count)
  | 'CLASS_RECOMMENDATION'    // General class recommendation / teaching advice (e.g. "What would you suggest for my class?")
  | 'PEDAGOGICAL_ADVICE'      // Normal pedagogical / teaching advice (e.g. "How can I help weak readers?")
  | 'EXPLANATION'             // User is asking what something means
  | 'MULTI_REQUIREMENT_UPDATE'// User answered multiple fields at once
  | 'CORRECTION'              // User is changing a previously set value
  | 'CONFIRMATION'            // User confirms or agrees with a suggestion
  | 'CANCEL'                  // User wants to cancel the current flow
  | 'NEW_TASK'                // User wants to start a different task or create a different assignment
  | 'RESUME'                  // User wants to continue the paused flow
  | 'QUESTION'                // User asked a general knowledge question
  | 'SMALL_TALK'              // Casual chat, greetings, acknowledgments
  | 'NORMAL_CHAT'             // Non-task conversational message
  | 'OTHER';                  // Unclassifiable, fall through to normal routing

export interface ArbitratorResult {
  intent: GenerationFlowIntent;
  /** For RECOMMENDATION: the generated contextual recommendation text */
  recommendationText?: string;
  /** For RECOMMENDATION: chip labels to offer after the recommendation */
  recommendationChips?: string[];
  /** For EXPLANATION: the topic to explain (e.g. "hybrid", "open-ended") */
  explanationTopic?: string;
  /** For CORRECTION: the field being corrected and its new value tokens */
  correctedField?: 'topic' | 'questionCount' | 'assignmentType' | 'difficulty' | 'class' | 'duration';
  /** For CANCEL/NEW_TASK: whether to reset requirements state */
  shouldResetRequirements?: boolean;
  /** For NEW_TASK: the name/category of the new task */
  newTaskType?: string;
  /** For RESUME: whether there is a recoverable pending state */
  canResume?: boolean;
  /** Diagnostic string for logging */
  reason: string;
}

// ── Pattern Libraries ─────────────────────────────────────────────────────────

/**
 * Class recommendations and general class teaching advice.
 * These MUST remain normal chat and use class context independently of assignment generation.
 */
export const CLASS_RECOMMENDATION_PATTERNS = [
  /\bwhat\s+(?:would|do)\s+you\s+(?:suggest|recommend)\s+for\s+(?:my\s+|the\s+)?class\b/i,
  /\bwhat\s+(?:should|can)\s+i\s+(?:teach|do\s+with|plan\s+for)\s+(?:my\s+|the\s+)?class\b/i,
  /\bwhat\s+are\s+some\s+good\s+activities\s+for\s+(?:sec|primary|grade|year|class)\b/i,
  /\b(?:recommend|suggest)\s+(?:something\s+)?for\s+(?:my\s+|the\s+)?class\b/i,
  /\bany\s+(?:recommendations|suggestions|ideas)\s+for\s+(?:my\s+|the\s+)?class\b/i,
  /\bwhat\s+topics?\s+should\s+i\s+teach(?:\s+this\s+month|\s+next|\s+now)?\b/i,
  /\bwhat\s+(?:activities|lessons?)\s+would\s+work\s+for\s+(?:my\s+class|sec\s+\d+|grade\s+\d+)\b/i,
];

/**
 * Pedagogical and teaching advice patterns.
 * e.g. "How can I help weak readers?", "How can I make fractions more engaging?", "What assessment strategies work well here?"
 */
export const PEDAGOGICAL_ADVICE_PATTERNS = [
  /\b(?:how\s+can\s+i|how\s+do\s+i|how\s+to|what\s+are\s+some\s+good\s+ways\s+to)\s+(?:help|teach|support|engage|differentiate|scaffold|reach)\b/i,
  /\b(?:how\s+can\s+i\s+make\b.*\bengaging)\b/i,
  /\b(?:how\s+(?:can\s+i|to)\s+help\s+(?:weak|struggling|behind|low.?performing)\s+(?:readers|students|learners))\b/i,
  /\b(?:any\s+ideas\s+for\s+(?:struggling|weak|behind)\s+students)\b/i,
  /\b(?:what\s+assessment\s+strategies\s+work\s+well)\b/i,
  /\b(?:what\s+are\s+some\s+good\s+ways\s+to\s+teach)\b/i,
  /\b(?:what\s+about\s+supporting\s+(?:weaker|struggling)\s+students)\b/i,
  /\b(?:how\s+to\s+handle|how\s+to\s+deal\s+with)\s+(?:misconceptions|struggling|falling\s+behind)\b/i,
];

/**
 * Recommendations WITHIN an active assignment task (asking about parameters of the assignment being built).
 */
const ASSIGNMENT_RECOMMENDATION_PATTERNS = [
  // Explicitly asking about question type / format / style
  /\b(?:recommend|suggest|choose|pick|better|use)\b.*\b(?:question\s+type|assignment\s+type|type|format|style|hybrid|multiple\s+choice|mcq|open.?ended|interactive)\b/i,
  /\b(?:what\s+(?:question\s+)?(?:type|format|style)\s+(?:would|should|do)\s+you\s+(?:recommend|suggest|choose|pick|use))\b/i,
  /\b(?:which\s+(?:type|format|style)\s+(?:would|should|do)\s+you\s+(?:recommend|suggest|choose|pick|use))\b/i,
  /\b(?:what\s+would\s+you\s+recommend\s+for\s+the\s+question\s+type)\b/i,
  /\b(?:which\s+(?:would|should)\s+you\s+(?:use|choose|pick|prefer))\b/i,
  /\b(?:which\s+one\s+(?:makes?\s+more\s+sense|is\s+better|do\s+you\s+prefer))\b/i,
  /\b(?:which\s+one\s+should\s+i\s+(?:choose|pick|use))\b/i,

  // Explicitly asking about question count / length
  /\b(?:how\s+many\s+questions?|what\s+count|what\s+number\s+of\s+questions?|how\s+many\s+items?)\s+(?:would|should|do)\s+you\s+(?:suggest|recommend)\b/i,
  /\b(?:how\s+many\s+questions?|what\s+number\s+of\s+questions?)\b.*\b(?:suggest|recommend|think|ideal|make\s+sense)\b/i,

  // Explicitly asking about difficulty level
  /\b(?:what\s+difficulty|which\s+difficulty)\b.*\b(?:suggest|recommend|make\s+sense|ideal)\b/i,
  /\b(?:what\s+difficulty\s+(?:would\s+make\s+sense|would\s+you\s+suggest|should\s+i\s+use))\b/i,

  // Explicitly asking what makes sense for this assignment/quiz
  /\b(?:what\s+(?:is\s+)?better\s+for\s+this|what\s+fits?\s+(?:this\s+)?best|what\s+makes?\s+sense\s+for\s+this(?:\s+assignment|\s+quiz)?)\b/i,
  /\bwhat'?s?\s+best\s+for\s+this(?:\s+assignment|\s+quiz)?\b/i,

  // "You decide" / "you choose" / "surprise me"
  /^(?:you\s+(?:choose|decide|pick)|surprise\s+me|pick\s+(?:for\s+)?me|choose\s+(?:for\s+)?me|whatever\s+you\s+think|up\s+to\s+you)\.?$/i,
  /^(?:whatever|whichever|either|any(?:thing)?)\s+(?:is\s+)?(?:fine|works?|you\s+think|makes\s+sense)/i,
  /\b(?:i(?:'?d|\s+would)?\s*(?:rather|prefer)\s+(?:that\s+)?(?:you|elora)\s+(?:decide|choose|pick)|let\s+(?:you|elora)\s+(?:decide|choose|pick))\b/i,
  /^\s*not\s+sure\s*\.?$/i,
  /\b(?:i'?m\s+not\s+sure|i\s+don'?t\s+know)\s+(?:what\s+(?:assignment|quiz)\s+to\s+make|what\s+to\s+(?:do|choose|pick|create|make))\b/i,
];

/**
 * Fallback recommendation query: e.g. "what would you recommend?" (short, without specifying class/pedagogy).
 */
const GENERIC_RECOMMENDATION_PATTERN =
  /^(?:(?:not\s+sure|hmm+|well|idk|i\s+don'?t\s+know|i'?m\s+not\s+sure|ooo+)[,\s]*)?(?:what\s+(?:would|do|should)\s+you\s+(?:recommend|suggest|choose|pick)|help\s+me\s+decide|what\s+do\s+you\s+think|any\s+recommendations?|any\s+suggestions?)[\s\?\.]*$/i;


const EXPLANATION_PATTERNS = [
  // "What is hybrid?" and "What's hybrid?" (contraction form)
  /\bwhat(?:'s|\s+is|\s+are|\s+does?)\s+(?:an?\s+)?(?:hybrid|open.?ended|multiple\s+choice|mcq|interactive|gamified)\b/i,
  /\b(?:explain|tell\s+me\s+about|describe)\s+(?:hybrid|open.?ended|multiple\s+choice|interactive|gamified)\b/i,
  /\bwhat'?s?\s+(?:the\s+)?difference\s+between\b/i,
  /\bhow\s+(?:does?\s+)?(?:hybrid|open.?ended|multiple\s+choice|interactive|gamified)\s+(?:work|look|differ)/i,
  /\bwhat\s+(?:kind|type|sort)\s+of\s+questions?\s+(?:does?\s+)?(?:hybrid|open.?ended|interactive)\b/i,
  /\bwhat\s+(?:is|are)\s+(?:the\s+)?(?:benefits?|advantage|pros?|cons?|downsides?)\s+of\b/i,
];

const CANCEL_PATTERNS = [
  /^(?:never\s+mind|nevermind|forget\s+it|forget\s+this|cancel|stop|not\s+anymore|actually\s+no|no\s+thanks)\.?$/i,
  /\b(?:cancel\s+(?:this|that|the\s+assignment|the\s+quiz)|stop\s+(?:creating|making|generating))\b/i,
  /\b(?:don'?t\s+(?:bother|worry\s+about\s+it)|skip\s+(?:it|this))\b/i,
];

const RESUME_PATTERNS = [
  /\b(?:continue|carry\s+on|go\s+(?:back|ahead|on)|resume|let'?s\s+continue|proceed)\b/i,
  /\b(?:back\s+to\s+(?:the\s+)?(?:quiz|assignment|task)|continue\s+(?:with\s+)?(?:the\s+)?(quiz|assignment))\b/i,
  /\b(?:where\s+were\s+we|what\s+were\s+we\s+(?:doing|working\s+on))\b/i,
];

const NEW_TASK_PATTERNS = [
  /\b(?:start\s+(?:over|again|fresh)|create\s+a\s+(?:different|new|another))\b/i,
  /\b(?:forget\s+(?:about\s+)?(?:that|this|the\s+fractions|the\s+quiz)|let'?s?\s+do\s+something\s+(?:else|different))\b/i,
  // "actually start a new..." or "actually let's create a different..." — but NOT "actually make it N questions"
  /\b(?:actually|instead)\s+(?:let'?s?|start|begin)\b/i,
  /\b(?:actually|instead)\s+create\b/i,
];

const CORRECTION_PATTERNS = [
  /\bactually\s+(?:make\s+it|use|change\s+it\s+to|set\s+it\s+to|let'?s\s+(?:do|use|make))\b/i,
  /\b(?:change\s+(?:it\s+)?to|make\s+it|update\s+(?:it\s+)?to)\s+/i,
  /\bno[,.]?\s+(?:actually|wait|i\s+meant?)\b/i,
  /\b(?:i\s+changed\s+my\s+mind|on\s+second\s+thought)\b/i,
];

const SMALL_TALK_PATTERNS = [
  /^(?:ok|okay|cool|great|awesome|perfect|sounds\s+good|got\s+it|nice|alright|sure|yep|yeah|yes|nope|k)\.?$/i,
  /^(?:thanks?|thank\s+you|thx)\.?$/i,
  /^(?:hi|hello|hey|howdy)[\s!.,]?$/i,
];

const MULTI_REQUIREMENT_INDICATORS = [
  /\band\s+(?:make|set|use)\b/i,
  /,\s*(?:medium|easy|challenging|hard)\b/i,
  /\b(?:hybrid|objective|open.ended|interactive)\b.*\b(?:medium|easy|challenging)\b/i,
  /\b(?:medium|easy|challenging)\b.*\b(?:hybrid|objective|open.ended|interactive)\b/i,
  /\b(?:and\s+(?:make|change|set)\s+(?:it|the)\s+(?:count|number\s+of\s+questions?|questions?))/i,
];

// ── Recommendation Text Builder ───────────────────────────────────────────────

/**
 * Builds a contextual, intelligent recommendation for the pending field
 * based on available requirements state. Never claims objective truth.
 */
export function buildContextualRecommendation(
  pendingField: 'topic' | 'class' | 'type' | 'difficulty' | 'count' | null | undefined,
  requirements: AssignmentRequirementsState
): { text: string; chips: string[] } {
  const topic = requirements.topic || null;
  const count = requirements.questionCount;
  const level = requirements.level || requirements.className || null;
  const className = requirements.className || null;
  const existingType = requirements.assignmentType;
  const existingDifficulty = requirements.difficulty;

  // ── Topic recommendation ──────────────────────────────────────────────────
  if (pendingField === 'topic' || (!pendingField && !topic)) {
    const subjectPrefix = requirements.subject ? `for ${requirements.subject}` : 'for your students';
    return {
      text: `Popular topics ${subjectPrefix} include **Fractions & Decimals**, **Reading Comprehension**, **Ecosystems**, or **Creative Writing**. What concept or theme would you like to focus on?`,
      chips: ['Fractions', 'Decimals & Percentages', 'Reading Comprehension', 'Ecosystems'],
    };
  }

  // ── Class recommendation ──────────────────────────────────────────────────
  if (pendingField === 'class' || (!pendingField && !requirements.classId)) {
    return {
      text: "I can tailor this assignment to any of your classes! Which class should I create this for?",
      chips: className ? [className] : ['Sec 1 English', 'Sec 2 Math'],
    };
  }

  // ── Type recommendation ───────────────────────────────────────────────────
  if (pendingField === 'type' || (!pendingField && !existingType)) {
    const contextParts: string[] = [];
    if (topic) contextParts.push(count ? `a ${count}-question ${topic} quiz` : `a ${topic} quiz`);
    else contextParts.push(count ? `a ${count}-question quiz` : `a quiz`);
    if (className) contextParts.push(`for ${className}`);

    const contextSummary = contextParts.join(' ');

    let text: string;

    // Give context-sensitive advice
    if (count && count <= 5) {
      text = `For ${contextSummary}, I'd lean toward **multiple choice** for a quick focused check — it's fast to answer and easy to grade. **Hybrid** adds a bit more variety if you want some short reasoning too. Either works well at this length.`;
    } else if (count && count >= 15) {
      text = `For ${contextSummary}, **hybrid** tends to work well — it mixes quick questions with some deeper ones, giving you a fuller picture of understanding. **Multiple choice** is a solid pick if you want fast grading. **Open-ended** is better if reasoning matters more than coverage.`;
    } else {
      // Standard default recommendation
      text = `For ${contextSummary}, I'd lean **hybrid** if you want a mix of quick checks and a little deeper thinking. **Multiple choice** is great if you mainly want fast practice and straightforward grading. I'd go with hybrid here.`;
    }

    return {
      text,
      chips: ['Multiple choice', 'Hybrid', 'Open-ended', 'Interactive'],
    };
  }

  // ── Difficulty recommendation ─────────────────────────────────────────────
  if (pendingField === 'difficulty' || (!pendingField && !existingDifficulty)) {
    const typeLabel = existingType === 'objective' ? 'multiple choice'
      : existingType === 'hybrid' ? 'hybrid'
      : existingType === 'open_ended' ? 'open-ended'
      : existingType === 'interactive' ? 'interactive'
      : 'this format';

    let text: string;

    if (level && /\bsec(?:ondary)?\s*[12]\b/i.test(level)) {
      text = `For ${topic || 'this topic'} with ${typeLabel} questions at ${level} level, I'd suggest **medium** — it's appropriately challenging without being overwhelming. Use **easy** if this is a quick confidence-builder, or **challenging** if you want to stretch their thinking.`;
    } else if (level && /\bsec(?:ondary)?\s*[34]\b|year\s*[89]|grade\s*[89]/i.test(level)) {
      text = `For ${topic || 'this topic'} at ${level || 'this level'}, **medium** is a safe baseline. If you want to push students or use this for assessment, **challenging** is worth considering. **Easy** works well for revision or warm-up.`;
    } else {
      const countStr = count ? ` with ${count} ${typeLabel} questions` : ` with ${typeLabel} questions`;
      text = `For ${topic || 'this topic'}${countStr}, **medium** is usually a good starting point — challenging enough to test understanding without being frustrating. Use **easy** for a warm-up or **challenging** if you want to stretch them.`;
    }

    return {
      text,
      chips: ['Easy', 'Medium', 'Challenging'],
    };
  }

  // Generic fallback recommendation
  return {
    text: "I'd be happy to make a suggestion. Could you share what you're aiming for — a quick practice check, a deeper assessment, or something else?",
    chips: [],
  };
}

/**
 * Identifies the assignment type topic being asked about in an explanation request.
 */
function extractExplanationTopic(text: string): string | null {
  const lower = text.toLowerCase();
  if (/\bhybrid\b/i.test(lower)) return 'hybrid';
  if (/\bopen.?ended\b/i.test(lower)) return 'open-ended';
  if (/\bmultiple\s+choice|mcq\b/i.test(lower)) return 'multiple choice';
  if (/\binteractive|gamified\b/i.test(lower)) return 'interactive';
  if (/\bdifference\s+between\b/i.test(lower)) {
    // Try to extract both sides
    const match = text.match(/difference\s+between\s+(.+?)\s+and\s+(.+?)[\?\.!]?$/i);
    if (match) return `${match[1].trim()} vs ${match[2].trim()}`;
  }
  return null;
}

/**
 * Detects if the user message is correcting a previously set requirement field.
 */
function detectCorrectedField(
  text: string,
  requirements: AssignmentRequirementsState
): 'topic' | 'questionCount' | 'assignmentType' | 'difficulty' | 'class' | 'duration' | null {
  const lower = text.toLowerCase();

  // Topic correction: "change the topic to decimals", "actually change topic to fractions"
  if (/\b(?:actually\s+)?(?:change\s+(?:the\s+)?topic\s+to|set\s+(?:the\s+)?topic\s+to|topic\s+(?:to|should\s+be|is))\s+/i.test(lower)) {
    return 'topic';
  }

  // Count correction: "actually make it 15", "change it to 20 questions"
  if (/\b(?:actually\s+)?(?:make\s+it|change\s+(?:it\s+)?to|use)\s+\d+(?:\s+questions?)?\b/i.test(lower)) {
    return 'questionCount';
  }

  // Type correction: "actually make it open-ended instead"
  if (/\b(?:actually\s+)?(?:make\s+it|change\s+(?:it\s+)?to|use)\b.*\b(?:hybrid|multiple\s+choice|open.?ended|interactive|gamified)\b/i.test(lower)) {
    return 'assignmentType';
  }

  // Difficulty correction
  if (/\b(?:actually\s+)?(?:make\s+it|change\s+(?:it\s+)?to|use)\b.*\b(?:easy|medium|challenging|hard)\b/i.test(lower)) {
    return 'difficulty';
  }

  // Class correction: "actually use my other class", "put it in my other class"
  if (/\b(?:actually\s+)?(?:use|change\s+to|put\s+it\s+in|switch\s+to)\s+(?:my\s+)?(?:other|different)\s+class\b/i.test(lower)) {
    return 'class';
  }

  return null;
}

// ── Core Arbitrator ───────────────────────────────────────────────────────────

/**
 * Classifies the conversational intent of a message during an active
 * assignment-generation flow.
 *
 * @param userMessage - The raw user message text.
 * @param requirements - Current (possibly partially filled) requirements state.
 * @returns ArbitratorResult describing how to handle this message.
 */
export function arbitrateGenerationFlowMessage(
  userMessage: string,
  requirements: AssignmentRequirementsState
): ArbitratorResult {
  const text = userMessage.trim();
  const lower = text.toLowerCase();

  // ── 1. CANCEL ─────────────────────────────────────────────────────────────
  if (CANCEL_PATTERNS.some(p => p.test(text))) {
    return {
      intent: 'CANCEL',
      shouldResetRequirements: true,
      reason: 'User explicitly cancelled the active generation flow',
    };
  }

  // ── 2. SMALL TALK (acknowledge without disrupting flow) ───────────────────
  if (SMALL_TALK_PATTERNS.some(p => p.test(text))) {
    return {
      intent: 'SMALL_TALK',
      reason: 'Brief acknowledgment or social message — preserve task state',
    };
  }

  // ── 3. RESUME ─────────────────────────────────────────────────────────────
  if (RESUME_PATTERNS.some(p => p.test(text))) {
    return {
      intent: 'RESUME',
      canResume: !!requirements.topic || !!requirements.classId || !!requirements.assignmentType,
      reason: 'User wants to resume the active assignment generation flow',
    };
  }

  // ── 4. MULTI-REQUIREMENT UPDATE ───────────────────────────────────────────
  // Must be checked before CORRECTION so "Hybrid, medium, and make it 15 questions"
  // is not intercepted by the CORRECTION "make it" pattern.
  if (MULTI_REQUIREMENT_INDICATORS.some(p => p.test(text))) {
    return {
      intent: 'MULTI_REQUIREMENT_UPDATE',
      reason: 'Message contains multiple requirement values — pass to state machine to extract all',
    };
  }

  // ── 5. CORRECTION ─────────────────────────────────────────────────────────
  // "make it 15 questions", "change it to hybrid", "use hard difficulty", "actually make this for Sec 2 Math"
  if (CORRECTION_PATTERNS.some(p => p.test(text))) {
    const correctedField = detectCorrectedField(text, requirements);
    if (correctedField) {
      return {
        intent: 'CORRECTION',
        correctedField,
        reason: `User is correcting a previously set requirement: ${correctedField}`,
      };
    }
  }

  // ── 6. NEW TASK (distinct tasks like lesson plans, emails, or resetting) ───
  // Genuine new tasks must not overwrite current assignment into a lesson plan!
  if (/\b(?:create|plan|design|draft|write)\s+(?:a\s+|an\s+)?(?:lesson\s+plan|unit\s+plan|curriculum)\b/i.test(text)) {
    return {
      intent: 'NEW_TASK',
      newTaskType: 'LESSON_PLAN',
      shouldResetRequirements: false, // preserve assignment so it can be resumed
      reason: 'User started a lesson planning task — do not overwrite assignment requirements',
    };
  }

  if (/\b(?:draft|write|compose)\s+(?:a\s+|an\s+)?(?:email|message|letter|announcement)\s+(?:to\s+)?(?:parents?|guardians?|students?)\b/i.test(text)) {
    return {
      intent: 'NEW_TASK',
      newTaskType: 'COMMUNICATION',
      shouldResetRequirements: false,
      reason: 'User requested communication task — do not overwrite assignment requirements',
    };
  }

  if (/\b(?:create|generate|design)\s+(?:a\s+|an\s+)?(?:rubric|scoring\s+guide|grading\s+matrix)\b/i.test(text)) {
    return {
      intent: 'NEW_TASK',
      newTaskType: 'RUBRIC',
      shouldResetRequirements: false,
      reason: 'User requested rubric generation — do not overwrite assignment requirements',
    };
  }

  if (NEW_TASK_PATTERNS.some(p => p.test(text))) {
    return {
      intent: 'NEW_TASK',
      shouldResetRequirements: true,
      reason: 'User wants to start a new, different assignment — reset requirements',
    };
  }

  // ── 7. CLASS RECOMMENDATION (MUST remain normal chat / class advice) ────────
  // "What would you suggest for my class?", "What should I teach my class?", "What are some good activities for Sec 1 English?"
  if (CLASS_RECOMMENDATION_PATTERNS.some(p => p.test(text))) {
    return {
      intent: 'CLASS_RECOMMENDATION',
      reason: 'Teacher asked for class-level teaching suggestion — handle naturally with class context without mutating assignment state',
    };
  }

  // ── 8. PEDAGOGICAL ADVICE (MUST remain normal chat / pedagogical advice) ───
  // "How can I help weak readers?", "How can I make fractions more engaging?", "What assessment strategies work well here?"
  if (PEDAGOGICAL_ADVICE_PATTERNS.some(p => p.test(text))) {
    return {
      intent: 'PEDAGOGICAL_ADVICE',
      reason: 'Teacher asked for pedagogical advice — answer naturally without mutating assignment state',
    };
  }

  // ── 9. RECOMMENDATION WITHIN ASSIGNMENT TASK ──────────────────────────────
  // "What question type would you recommend?", "How many questions would you suggest?", "What difficulty would make sense?"
  const isAssignmentRec =
    ASSIGNMENT_RECOMMENDATION_PATTERNS.some(p => p.test(text)) ||
    (GENERIC_RECOMMENDATION_PATTERN.test(text) && !/\b(?:class|students?|readers?|teaching)\b/i.test(text));

  if (isAssignmentRec) {
    const { text: recText, chips: recChips } = buildContextualRecommendation(
      requirements.pendingField,
      requirements
    );
    return {
      intent: 'RECOMMENDATION',
      recommendationText: recText,
      recommendationChips: recChips,
      reason: 'User asked for a recommendation for an assignment parameter — providing contextual advice',
    };
  }

  // ── 10. EXPLANATION ───────────────────────────────────────────────────────
  if (EXPLANATION_PATTERNS.some(p => p.test(text))) {
    const topic = extractExplanationTopic(text);
    return {
      intent: 'EXPLANATION',
      explanationTopic: topic || undefined,
      reason: `User asked for an explanation of: ${topic || 'assignment format'}`,
    };
  }

  // ── 11. Assignment edit / mutation (do not hijack) ────────────────────────
  if (
    /\b(?:add|insert)\s+(?:a|two|\d+|some)?\s*(?:new\s+)?questions?\b/i.test(text) ||
    /\b(?:remove|delete|drop)\s+(?:q\d+|question\s*\d+)/i.test(text) ||
    /\b(?:make|turn|convert|change|rewrite)\s+(?:q\d+|question\s*\d+|all\s+questions?)\b/i.test(text)
  ) {
    return {
      intent: 'OTHER',
      reason: 'Assignment edit / mutation command — fall through to edit capability',
    };
  }

  // ── 12. General lesson assistance (preserve task state) ───────────────────
  if (/\b(?:help\s+(?:me\s+)?with\s+(?:my\s+|a\s+)?lesson|plan\s+(?:a\s+)?lesson|lesson\s+plan(?:ning)?)\b/i.test(text)) {
    return {
      intent: 'NORMAL_CHAT',
      reason: 'General lesson or teaching help request — handle without disrupting generation state',
    };
  }

  // ── 13. QUESTION (general knowledge / concept inquiries) ──────────────────
  // "What is photosynthesis?", "Explain Newton's first law", "What is an ecosystem?"
  const isQuestionForm =
    /^(?:what(?:'s|\s+is|\s+are)|explain|describe|define|who\s+is|who'?s|when\s+did|why\s+does|how\s+does|how'?s)\b/i.test(text);

  if (isQuestionForm && !/\b(?:my\s+quiz|this\s+quiz|the\s+quiz|this\s+assignment|the\s+assignment)\b/i.test(text)) {
    return {
      intent: 'QUESTION',
      reason: 'General knowledge or concept question during generation flow — answer without touching state',
    };
  }

  // ── 14. REQUIREMENT VALUE VALIDATION ──────────────────────────────────────
  // Guard against non-requirement questions or conversational phrases being
  // erroneously treated as answers to pending fields.
  const isConversationalQuestion =
    text.endsWith('?') ||
    /^(?:what|how|why|when|who|where|can\s+you|could\s+you|tell\s+me|give\s+me|any\s+ideas|do\s+you)\b/i.test(text);

  if (isConversationalQuestion) {
    return {
      intent: 'NORMAL_CHAT',
      reason: 'Message is a conversational question, not an answer to the pending requirement field',
    };
  }

  // Pending field semantic checks:
  if (requirements.pendingField === 'count') {
    const hasCountToken = /\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|twenty-five|thirty)\b/i.test(text);
    if (!hasCountToken) {
      return {
        intent: 'NORMAL_CHAT',
        reason: 'Message does not contain a question count — treat as normal chat',
      };
    }
  } else if (requirements.pendingField === 'type') {
    const hasTypeToken = /\b(?:multiple\s*choice|mcq|hybrid|open.?ended|interactive|gamified|standard)\b/i.test(text);
    if (!hasTypeToken) {
      return {
        intent: 'NORMAL_CHAT',
        reason: 'Message does not contain an assignment type — treat as normal chat',
      };
    }
  } else if (requirements.pendingField === 'difficulty') {
    const hasDiffToken = /\b(?:easy|medium|challenging|hard|beginner|intermediate|advanced)\b/i.test(text);
    if (!hasDiffToken) {
      return {
        intent: 'NORMAL_CHAT',
        reason: 'Message does not contain a difficulty level — treat as normal chat',
      };
    }
  }

  // ── 15. Valid REQUIREMENT VALUE ───────────────────────────────────────────
  return {
    intent: 'REQUIREMENT_VALUE',
    reason: 'Message appears to be answering the pending requirement field',
  };
}

// ── Explanation Text Builder ──────────────────────────────────────────────────

/**
 * Returns a concise, pedagogically accurate explanation of an assignment format,
 * then follows up with a question to return to the flow.
 */
export function buildFormatExplanation(
  topic: string | undefined,
  requirements: AssignmentRequirementsState
): { text: string; followUpChips: string[] } {
  const assignmentTopic = requirements.topic || 'this topic';
  const countStr = requirements.questionCount ? `${requirements.questionCount}-question ` : '';

  if (!topic || topic === 'hybrid') {
    const defaultChips = ['Multiple choice', 'Hybrid', 'Open-ended', 'Interactive'];
    return {
      text: `**Hybrid** mixes different question types in one assignment — for example, some multiple choice for quick checks and some short-answer or written questions for deeper reasoning. It gives you variety and a fuller picture of what students understand.\n\nWant to use hybrid for this ${countStr}${assignmentTopic} quiz, or would you prefer something else?`,
      followUpChips: defaultChips,
    };
  }

  if (topic === 'multiple choice' || topic === 'mcq') {
    return {
      text: `**Multiple choice** (or MCQ) gives students a question and a set of answer options to pick from. It's fast to answer, easy to grade automatically, and works well for testing recall and understanding across many topics. Great for quizzes where you want fast results.\n\nWould you like to use multiple choice for this quiz?`,
      followUpChips: ['Yes, multiple choice', 'No, show me other options'],
    };
  }

  if (topic === 'open-ended') {
    return {
      text: `**Open-ended** questions ask students to write their own answers — no fixed choices. This tests deeper reasoning, explanation, and communication skills, but takes more time to answer and grade.\n\nWould you like to use open-ended for this quiz?`,
      followUpChips: ['Yes, open-ended', 'No, show me other options'],
    };
  }

  if (topic === 'interactive') {
    return {
      text: `**Interactive** assignments use a game-based or simulation format — students answer through activities, challenges, or a gamified interface. More engaging and fun, especially for practice. Takes a bit more setup.\n\nWant to try interactive for this one?`,
      followUpChips: ['Yes, interactive', 'No, show me other options'],
    };
  }

  // Difference between two types
  if (topic.includes(' vs ')) {
    const [a, b] = topic.split(' vs ').map(s => s.trim());
    return {
      text: buildDifferenceExplanation(a, b, assignmentTopic, countStr),
      followUpChips: ['Multiple choice', 'Hybrid', 'Open-ended', 'Interactive'],
    };
  }

  return {
    text: `Great question! The main formats available are **multiple choice** (fast, auto-graded), **hybrid** (mixed types), **open-ended** (written responses), and **interactive** (game-based). Each has different tradeoffs around depth, engagement, and grading effort.\n\nWhich would you like for this ${countStr}${assignmentTopic} quiz?`,
    followUpChips: ['Multiple choice', 'Hybrid', 'Open-ended', 'Interactive'],
  };
}

function buildDifferenceExplanation(a: string, b: string, topic: string, countStr: string): string {
  const aLabel = a.toLowerCase();
  const bLabel = b.toLowerCase();

  if ((aLabel.includes('hybrid') && bLabel.includes('multiple')) ||
      (bLabel.includes('hybrid') && aLabel.includes('multiple'))) {
    return `**Multiple choice** gives students a set of options to pick from — quick to answer, easy to grade automatically. **Hybrid** mixes multiple choice with short-answer or written questions, so you get both the speed of MCQ and a glimpse of deeper reasoning.\n\nFor this ${countStr}${topic} quiz, which sounds right?`;
  }

  if ((aLabel.includes('open') && bLabel.includes('multiple')) ||
      (bLabel.includes('open') && aLabel.includes('multiple'))) {
    return `**Multiple choice** is structured and fast — students pick from given answers. **Open-ended** is more flexible — students write their own answers, which shows deeper thinking but takes longer to answer and grade.\n\nFor ${countStr ? countStr + 'questions on ' : ''}${topic}, which fits what you're after?`;
  }

  return `Both formats work well, but they test different things. Would you like me to explain more about either one, or shall we go with one of them?`;
}
