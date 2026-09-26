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
  | 'RECOMMENDATION'          // User is asking Copilot to recommend / decide
  | 'EXPLANATION'             // User is asking what something means
  | 'MULTI_REQUIREMENT_UPDATE'// User answered multiple fields at once
  | 'CORRECTION'              // User is changing a previously set value
  | 'CONFIRMATION'            // User confirms or agrees with a suggestion
  | 'CANCEL'                  // User wants to cancel the current flow
  | 'NEW_TASK'                // User wants to create a different assignment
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
  /** For RESUME: whether there is a recoverable pending state */
  canResume?: boolean;
  /** Diagnostic string for logging */
  reason: string;
}

// ── Pattern Libraries ─────────────────────────────────────────────────────────

const RECOMMENDATION_PATTERNS = [
  /\b(?:what\s+would\s+you\s+recommend|what\s+do\s+you\s+recommend|what\s+do\s+you\s+suggest)\b/i,
  /\b(?:which\s+would\s+you\s+(?:use|choose|pick|prefer))\b/i,
  /\b(?:which\s+(?:one\s+)?(?:would|should)\s+you\s+(?:use|choose|pick|recommend))\b/i,
  /\b(?:which\s+one\s+should\s+i\s+(?:choose|pick|use))\b/i,
  /\b(?:which\s+one\s+(?:makes?\s+more\s+sense|is\s+better|do\s+you\s+prefer))\b/i,
  /\b(?:what\s+do\s+you\s+think|help\s+me\s+decide|you\s+choose|you\s+decide|you\s+pick)\b/i,
  /\b(?:surprise\s+me|pick\s+(?:for\s+)?me|choose\s+(?:for\s+)?me)\b/i,
  /\b(?:what\s+(?:is\s+)?better\s+for\s+this|what\s+fits?\s+(?:this\s+)?best|what\s+makes?\s+sense\s+(?:here|for\s+this))\b/i,
  /\bwhat'?s?\s+best(?:\s+for\s+this)?\b/i,
  /\b(?:i\s+(?:'?d?\s+)?(?:rather|prefer)\s+(?:you|elora)\s+decide|let\s+(?:you|elora)\s+decide)\b/i,
  /\bnot\s+sure\b/i,
  /\booo+\s+what\b/i, // "ooo what would you recommend"
  /^(?:whatever|whichever|either|any(?:thing)?)\s+(?:is\s+)?(?:fine|works?|you\s+think|makes\s+sense)/i,
  /\b(?:recommend|reckon|suggest|advise)\b.*\?/i,
];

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
  // Check CORRECTION before NEW_TASK — "actually make it 15 questions" is a correction,
  // not a new task. We only classify as CORRECTION if we can detect the specific field.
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

  // ── 5. NEW TASK ───────────────────────────────────────────────────────────
  // "Actually start over", "create a different one", "forget about fractions"
  if (NEW_TASK_PATTERNS.some(p => p.test(text))) {
    return {
      intent: 'NEW_TASK',
      shouldResetRequirements: true,
      reason: 'User wants to start a new, different assignment — reset requirements',
    };
  }

  // ── 6. RECOMMENDATION ─────────────────────────────────────────────────────
  if (RECOMMENDATION_PATTERNS.some(p => p.test(text))) {
    const { text: recText, chips: recChips } = buildContextualRecommendation(
      requirements.pendingField,
      requirements
    );
    return {
      intent: 'RECOMMENDATION',
      recommendationText: recText,
      recommendationChips: recChips,
      reason: 'User asked for a recommendation — providing contextual advice',
    };
  }

  // ── 7. EXPLANATION ────────────────────────────────────────────────────────
  if (EXPLANATION_PATTERNS.some(p => p.test(text))) {
    const topic = extractExplanationTopic(text);
    return {
      intent: 'EXPLANATION',
      explanationTopic: topic || undefined,
      reason: `User asked for an explanation of: ${topic || 'assignment format'}`,
    };
  }

  // ── 8. MULTI-REQUIREMENT UPDATE ───────────────────────────────────────────
  // Check before fallback CORRECTION — "Hybrid, medium, and make it 15 questions"
  // should be treated as multi-update, not a correction.
  if (MULTI_REQUIREMENT_INDICATORS.some(p => p.test(text))) {
    return {
      intent: 'MULTI_REQUIREMENT_UPDATE',
      reason: 'Message contains multiple requirement values — pass to state machine to extract all',
    };
  }

  // ── 9. CORRECTION (fallback, field unknown) ───────────────────────────────
  // If correction pattern matches but we couldn't determine the specific field,
  // still classify as CORRECTION and let the state machine figure it out.
  if (CORRECTION_PATTERNS.some(p => p.test(text))) {
    return {
      intent: 'CORRECTION',
      reason: 'User is correcting a previously set requirement (field undetermined)',
    };
  }

  // ── 10. General lesson or pedagogical assistance (preserve task state) ───
  if (/\b(?:help\s+(?:me\s+)?with\s+(?:my\s+|a\s+)?lesson|plan\s+(?:a\s+)?lesson|lesson\s+plan(?:ning)?)\b/i.test(text)) {
    return {
      intent: 'NORMAL_CHAT',
      reason: 'General lesson or teaching help request — handle without disrupting generation state',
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

  // ── 12. QUESTION (general knowledge during flow) ──────────────────────────
  // "What is photosynthesis?", "Explain Newton's first law", "What's the weather?"
  const isGeneralQuestion =
    /^(?:what(?:'s|\s+is|\s+are)|explain|describe|define|who\s+is|who'?s|when\s+did|why\s+does|how\s+does|how'?s)\b/i.test(text) &&
    !text.match(/\b(?:quiz|assignment|worksheet|assessment|class|fractions?|algebra|ecosystems?)\b/i);

  if (isGeneralQuestion && text.length > 12) {
    return {
      intent: 'QUESTION',
      reason: 'General knowledge question during generation flow — answer without touching state',
    };
  }

  // ── 13. Default: treat as REQUIREMENT VALUE ───────────────────────────────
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
