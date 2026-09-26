/**
 * src/services/copilotAssignmentRequirements.ts
 *
 * Requirements State Machine & Extraction Layer for Copilot Assignment Creation.
 * 
 * Supports natural multi-turn gathering:
 * 1. Extracts what is provided (topic, count, class, type, difficulty, duration).
 * 2. Only clarifies genuinely missing critical requirements in order (Class -> Type -> Difficulty).
 * 3. Uses authoritative active context (active class, subject, level) when available.
 * 4. Preserves accumulated state across conversation turns.
 */

import { resolveCanonicalClass, extractClassToken, AuthorizedClass, isAllClassesSentinel } from './canonicalClassResolver';

export interface AssignmentRequirementsState {
  topic?: string | null;
  subject?: string | null;
  level?: string | null;
  classId?: string | null;
  className?: string | null;
  assignmentType?: 'standard' | 'hybrid' | 'gamified' | 'open_ended' | 'objective' | 'interactive' | null;
  difficulty?: 'easy' | 'medium' | 'challenging' | null;
  questionCount?: number | null;
  duration?: number | null;
  instructions?: string | null;
  learningObjectives?: string[] | null;
  pendingField?: 'topic' | 'class' | 'type' | 'difficulty' | 'count' | null;
  isReady?: boolean;
}

export interface RequirementsEvaluationResult {
  state: AssignmentRequirementsState;
  prompt?: string;
  chips?: string[];
  isReady: boolean;
  actionPayload?: {
    action: 'GENERATE_ASSIGNMENT';
    topic: string;
    title?: string;
    level: string;
    subject: string;
    type: string;
    questionCount: number;
    classId: string | null;
    className?: string | null;
    difficulty: string;
    instructions?: string;
  };
}

const VAGUE_GENERATION_PATTERNS = [
  /^(?:i\s+(?:want|need|would\s+like)\s+to\s+)?(?:create|generate|make|draft|build|design|set\s+up)\s+(?:me\s+)?(?:a\s+|an\s+)?(?:whole\s+|brand\s+)?(?:new\s+)?(?:assignment|quiz|exam|test|worksheet|assessment|unit)\b.*$/i,
  /^(?:i\s+(?:want|need|would\s+like)\s+to\s+)?(?:create|generate|make|draft|build)\s+(?:me\s+)?something(?:\s+for\s+my\s+(?:class|students?))?[\s.?!]*$/i,
  /^(?:can\s+you\s+)?(?:create|generate|make|draft|build)\s+(?:me\s+)?(?:something|an?\s+assignment|a\s+quiz)(?:\s+for\s+my\s+(?:class|students?))?[\s.?!]*$/i,
  /^(?:help\s+me\s+)?(?:create|generate|make|draft|build)\s+(?:an?\s+assignment|a\s+quiz)[\s.?!]*$/i,
  /^let'?s\s+(?:make|create|build)\s+something(?:\s+for\s+my\s+students|\s+for\s+class)?[\s.?!]*$/i,
  /^(?:i\s+need\s+an?\s+assignment|make\s+me\s+an?\s+assignment)[\s.?!]*$/i,
];

/**
 * Checks if user message is a minimally specified, vague assignment creation request
 * that does not yet specify a topic or curriculum subject matter.
 */
export function isVagueGenerationIntent(text: string): boolean {
  const clean = text.trim();
  // If the sentence explicitly specifies a topic via about/on/covering, it is not vague!
  if (/\b(?:about|on|covering|focusing\s+on)\s+[a-zA-Z0-9]/i.test(clean)) {
    return false;
  }
  return VAGUE_GENERATION_PATTERNS.some((p) => p.test(clean));
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5,
  six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, fifteen: 15, twenty: 20,
};

/**
 * Extracts question count from text: "10 questions", "ten question", "make it 15"
 */
export function extractQuestionCount(text: string): number | null {
  const digitMatch = text.match(/\b(\d+)\s*(?:questions?|items?|problems?)\b/i);
  if (digitMatch) return parseInt(digitMatch[1], 10);

  const wordMatch = text.match(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)\s+questions?\b/i);
  if (wordMatch) {
    const val = NUMBER_WORDS[wordMatch[1].toLowerCase()];
    if (val) return val;
  }

  const makeItMatch = text.match(/\b(?:make\s+it|use|do|with)\s+(\d+)\b/i);
  if (makeItMatch) return parseInt(makeItMatch[1], 10);

  // If a number is by itself as the entire message, assume it's the count
  if (/^\s*(\d+)\s*$/.test(text)) return parseInt(text.trim(), 10);

  return null;
}

/**
 * Extracts topic from phrases like "quiz about fractions", "assignment on ecosystems"
 */
export function extractTopic(text: string): string | null {
  const changeTopicMatch = text.match(/\b(?:change\s+(?:the\s+)?topic\s+to|set\s+(?:the\s+)?topic\s+to|topic\s+(?:to|should\s+be|is))\s+([a-zA-Z0-9\s\-']+?)(?:\s+for|\s+with|\s+at|\s+and|,|\.|$)/i);
  if (changeTopicMatch) {
    const topic = changeTopicMatch[1].trim().replace(/[.,!?;:]+$/, '');
    if (topic.length > 1) return capitalizeFirst(topic);
  }

  const topicMatch = text.match(/\b(?:about|on|covering|focusing\s+on)\s+([a-zA-Z0-9\s\-']+?)(?:\s+for|\s+with|\s+at|\s+and|,|\.|$)/i);
  if (topicMatch) {
    const topic = topicMatch[1].trim().replace(/[.,!?;:]+$/, '');
    if (topic.length > 1) return capitalizeFirst(topic);
  }

  const adjunctMatch = text.match(/(?:i\s+(?:want|need|would\s+like)\s+to\s+)?\b(?:create|generate|make|draft|build)\s+(?:me\s+)?(?:a\s+|an\s+)?(?:(?:brand\s+|whole\s+)?new\s+)?([a-zA-Z0-9\s\-']+?)\s+(?:quiz|assignment|worksheet|test|assessment)\b/i);
  if (adjunctMatch) {
    const raw = adjunctMatch[1].trim().replace(/^(?:brand\s+|whole\s+)?new\s+/i, '');
    if (
      raw.length > 2 &&
      !raw.match(/^(?:my|the|this|a|an|quick|short|fun)$/i) &&
      !raw.match(/^(?:sec|grade|year|medium|easy|hard)/i)
    ) {
      return capitalizeFirst(raw);
    }
  }

  const quizForMatch = text.match(/\b(?:quiz|assignment|worksheet|test)\s+([a-zA-Z0-9\s\-']+?)(?:\s+for|\s+with|\s+at|\s+and|,|\.|$)/i);
  if (quizForMatch) {
    const topic = quizForMatch[1].trim().replace(/[.,!?;:]+$/, '');
    if (topic.length > 2 && !topic.match(/^(?:my|the|this|a|an)$/i)) {
      return capitalizeFirst(topic);
    }
  }

  return null;
}

/**
 * Extracts assignment type: Multiple choice / Objective, Open-ended, Interactive / Gamified, Hybrid
 */
export function extractAssignmentType(text: string): 'standard' | 'hybrid' | 'gamified' | 'open_ended' | 'objective' | 'interactive' | null {
  const clean = text.toLowerCase();
  if (/\b(?:multiple\s+choice|mcq|objective|single\s+choice)\b/i.test(clean)) {
    return 'objective';
  }
  if (/\b(?:open[-\s]?ended|short\s+answer|essay|written)\b/i.test(clean)) {
    return 'open_ended';
  }
  if (/\b(?:interactive|gamified|game|arcade|simulation)\b/i.test(clean)) {
    return 'interactive';
  }
  if (/\b(?:hybrid|mixed|both)\b/i.test(clean)) {
    return 'hybrid';
  }
  return null;
}

/**
 * Extracts difficulty: easy, medium, challenging
 */
export function extractDifficulty(text: string): 'easy' | 'medium' | 'challenging' | null {
  const clean = text.toLowerCase();
  if (/\b(?:easy|simple|beginner|introductory|foundational)\b/i.test(clean)) {
    return 'easy';
  }
  if (/\b(?:medium|intermediate|moderate|standard|average)\b/i.test(clean)) {
    return 'medium';
  }
  if (/\b(?:challenging|hard|advanced|difficult|complex|rigorous)\b/i.test(clean)) {
    return 'challenging';
  }
  return null;
}

/**
 * Extracts duration: "20 minutes", "half an hour"
 */
export function extractDuration(text: string): number | null {
  const minMatch = text.match(/\b(\d+)\s*(?:mins?|minutes?)\b/i);
  if (minMatch) return parseInt(minMatch[1], 10);
  if (/\bhalf\s+an?\s+hour\b/i.test(text)) return 30;
  if (/\ban?\s+hour\b/i.test(text)) return 60;
  return null;
}

/**
 * Extracts level: "Year 8", "Sec 1", "Grade 7"
 */
export function extractLevel(text: string): string | null {
  const match = text.match(/\b((?:sec(?:ondary)?|year|grade|primary)\s*\d+)\b/i);
  return match ? match[1].trim() : null;
}

/**
 * Extracts subject: "science", "math", "english", "history"
 */
export function extractSubject(text: string): string | null {
  const match = text.match(/\b(math(?:ematics)?|english|science|physics|chemistry|biology|history|geography|literature)\b/i);
  return match ? capitalizeFirst(match[1]) : null;
}

function capitalizeFirst(str: string): string {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

/**
 * Evaluates and accumulates assignment requirements across conversation turns.
 */
export function processAssignmentRequirements(options: {
  userInput: string;
  previousRequirements?: AssignmentRequirementsState | null;
  /**
   * Server-authoritative class list.
   * Pass undefined/null when classes are still loading — the resolver will return 'loading'
   * and we will defer rather than falsely treating it as 'no classes'.
   * Pass [] only when the server has confirmed the teacher has zero classes.
   */
  authorizedClasses?: AuthorizedClass[] | null;
  activeClassId?: string | null;
}): RequirementsEvaluationResult {
  const { userInput, authorizedClasses, activeClassId } = options;
  const effectiveActiveClassId = isAllClassesSentinel(activeClassId) ? null : activeClassId;

  // We deliberately keep authorizedClasses as-is (may be undefined/null) so that
  // resolveCanonicalClass can distinguish 'loading' from 'no_classes'.
  const confirmedClasses: AuthorizedClass[] = Array.isArray(authorizedClasses) ? authorizedClasses : [];
  // Use undefined (not []) when unloaded so resolver returns 'loading'
  const classesForResolver: AuthorizedClass[] | undefined =
    Array.isArray(authorizedClasses) ? authorizedClasses : undefined;
  const prev: AssignmentRequirementsState = options.previousRequirements || {};
  const current: AssignmentRequirementsState = { ...prev };

  // 1. Topic
  const isVague = isVagueGenerationIntent(userInput);
  if (!isVague) {
    if (prev.pendingField === 'topic') {
      const cleanAns = userInput.trim()
        .replace(/^(?:about|on|covering|focusing\s+on|topic\s+is|it\s+should\s+be\s+about|let'?s\s+do|let'?s\s+cover)\s+/i, '')
        .split(',')[0]
        .replace(/[.,!?;:]+$/, '')
        .trim();
      if (cleanAns.length > 1 && !isVagueGenerationIntent(cleanAns)) {
        current.topic = capitalizeFirst(cleanAns);
      }
    } else {
      const extractedTop = extractTopic(userInput);
      if (extractedTop && !isVagueGenerationIntent(extractedTop)) {
        current.topic = extractedTop;
      } else if (!current.topic && prev.pendingField === undefined) {
        // Fallback topic if simple assignment prompt
        let simple = userInput
          .replace(/^(?:i\s+(?:want|need|would\s+like)\s+to\s+)?(?:create|generate|make|draft|build)\s+(?:me\s+)?(?:a\s+|an\s+)?(?:\d+\s+questions?\s+)?(?:quiz|assignment)?\s*(?:about|on)?/i, '')
          .split(',')[0]
          .trim();
        // Remove trailing "quiz", "assignment", "for class", etc.
        simple = simple.replace(/\s+(?:quiz|assignment|worksheet|test|assessment)(?:\s+for\s+.*)?$/i, '').trim();
        simple = simple.replace(/\s+for\s+(?:sec\s*\d+|grade\s*\d+|year\s*\d+|class\s*.*)$/i, '').trim();
        if (
          simple &&
          simple.length > 2 &&
          !simple.match(/^(?:sec|grade|year|medium|easy|hard)/i) &&
          !/^(?:quiz|assignment|worksheet|test|assessment|something|an?\s+assignment|a\s+quiz)$/i.test(simple) &&
          !isVagueGenerationIntent(simple)
        ) {
          current.topic = capitalizeFirst(simple.replace(/[.,!?;:]+$/, ''));
        }
      }
    }
  }

  // 2. Question Count
  const extractedCount = extractQuestionCount(userInput);
  if (extractedCount) {
    current.questionCount = extractedCount;
  }

  // 3. Level & Subject
  const extractedLvl = extractLevel(userInput);
  if (extractedLvl) current.level = extractedLvl;
  const extractedSub = extractSubject(userInput);
  if (extractedSub) current.subject = extractedSub;

  // 4. Duration
  const extractedDur = extractDuration(userInput);
  if (extractedDur) current.duration = extractedDur;

  // 5. Assignment Type
  const extractedTyp = extractAssignmentType(userInput);
  if (extractedTyp) {
    current.assignmentType = extractedTyp;
  }

  // 6. Difficulty
  const extractedDiff = extractDifficulty(userInput);
  if (extractedDiff) {
    current.difficulty = extractedDiff;
  }

  // Check for explicit unassigned draft intent
  if (/\b(?:unassigned(?:\s+draft)?|no\s+class)\b/i.test(userInput)) {
    current.classId = 'unassigned_draft';
    current.className = 'Unassigned';
  }

  // Detect explicit class reference in the user's message.
  const hasExplicitClassQuery =
    /\b(?:for\s+(?:my\s+)?(?:[a-zA-Z0-9\s\-]+?)\s+(?:class|classroom|period|grade)|class\b)/i.test(userInput) ||
    /\bfor\s+(?:sec(?:ondary)?|year|grade|primary)\s*\d+/i.test(userInput) ||
    prev.pendingField === 'class' ||
    (confirmedClasses.length > 0 && confirmedClasses.some(c => new RegExp(`\\b${c.name.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}\\b`, 'i').test(userInput)));

  // Extract the focused class-name token from the full sentence so we don't
  // pass the entire paragraph to the resolver's fuzzy match logic.
  const classToken = hasExplicitClassQuery ? extractClassToken(userInput) : '';

  if (current.classId !== 'unassigned_draft') {
    const classRes = resolveCanonicalClass({
      rawClassRef: classToken || undefined,
      authorizedClasses: classesForResolver,
      activeClassId: effectiveActiveClassId ?? undefined,
    });

    if (classRes.status === 'resolved') {
      current.classId = classRes.classId;
      current.className = classRes.className;
      if (!current.subject && classRes.classObj?.subject) {
        current.subject = classRes.classObj.subject;
      }
      if (!current.level && (classRes.classObj?.grade || classRes.classObj?.level)) {
        current.level = classRes.classObj.grade || classRes.classObj.level;
      }
    } else if (classRes.status === 'loading') {
      // Class data is still loading — do not produce 'unknown class'; defer by
      // returning a transient clarification that will resolve once data is ready.
      // Do not set pendingField=class yet so we don't permanently wait.
      return {
        state: current,
        isReady: false,
        prompt: 'Just a moment while I look up your classes…',
      };
    } else if (classRes.status === 'ambiguous' && hasExplicitClassQuery) {
      current.pendingField = 'class';
      return {
        state: current,
        isReady: false,
        prompt: `You teach multiple ${classRes.query} classes. Which class would you like to create this for?`,
        chips: classRes.matches.map((c) => c.name),
      };
    } else if (classRes.status === 'not_found' && hasExplicitClassQuery) {
      current.pendingField = 'class';
      const cleanQ = classRes.query
        .replace(/\b(?:create|make|generate)\s+(?:an?\s+)?(?:assignment|quiz)?\s+(?:for\s+)?(?:my\s+)?/i, '')
        .replace(/\s+(?:class|classroom)\b/i, '')
        .trim();
      return {
        state: current,
        isReady: false,
        prompt: `I couldn't find a class matching "${cleanQ}" in your authorized classes. Would you like to create an unassigned draft?`,
        chips: ['Create as unassigned draft', ...confirmedClasses.slice(0, 3).map((c) => c.name)],
      };
    }
  }

  // Ensure sentinels never linger as classId
  if (current.classId && isAllClassesSentinel(current.classId)) {
    current.classId = null;
    current.className = null;
  }

  // 8. Order of Clarification
  // If teacher has confirmed zero authorized classes, notify them immediately
  if (classesForResolver !== undefined && confirmedClasses.length === 0) {
    current.pendingField = null;
    return {
      state: current,
      isReady: false,
      prompt: "I don't see an assignable class yet. Create or join a class first.",
      chips: ['Create a class'],
    };
  }

  // Check 1: Topic / Subject Matter
  if (!current.topic) {
    current.pendingField = 'topic';
    return {
      state: current,
      isReady: false,
      prompt: "Absolutely! Let's build it together 🚀 What should the assignment be about?",
      chips: ['Fractions', 'Photosynthesis', 'World War II', 'Creative Writing'],
    };
  }

  // Check 2: Class
  if (!current.classId) {
    if (classesForResolver === undefined) {
      // Classes are still loading — defer, do not ask for class yet.
      return {
        state: current,
        isReady: false,
        prompt: 'Just a moment while I look up your classes…',
      };
    }
    if (confirmedClasses.length === 0) {
      current.pendingField = null;
      return {
        state: current,
        isReady: false,
        prompt: "I don't see an assignable class yet. Create or join a class first.",
        chips: ['Create a class'],
      };
    }
    if (confirmedClasses.length === 1 && !hasExplicitClassQuery) {
      // Auto-select the only class when user didn't mention one.
      const only = confirmedClasses[0];
      current.classId = only.id;
      current.className = only.name;
      if (!current.subject && only.subject) current.subject = only.subject;
      if (!current.level && (only.grade || only.level)) current.level = only.grade || only.level;
    } else if (confirmedClasses.length > 1 && !hasExplicitClassQuery) {
      // Multi-class teacher who didn't mention a class → ask for clarification.
      current.pendingField = 'class';
      return {
        state: current,
        isReady: false,
        prompt: 'Nice! What class should this be for?',
        chips: confirmedClasses.map((c) => c.name),
      };
    }
  }

  // Check 3: Question Type
  if (!current.assignmentType) {
    current.pendingField = 'type';
    return {
      state: current,
      isReady: false,
      prompt: 'Great! What question style would you like: multiple choice, open-ended, interactive, or a hybrid?',
      chips: ['Multiple choice', 'Hybrid', 'Open-ended', 'Interactive'],
    };
  }

  // Check 4: Difficulty
  if (!current.difficulty) {
    current.pendingField = 'difficulty';
    return {
      state: current,
      isReady: false,
      prompt: 'Nice! One last choice: should I keep it easy, medium, or more challenging?',
      chips: ['Easy', 'Medium', 'Challenging'],
    };
  }

  // Check 5: Question Count
  if (!current.questionCount) {
    current.pendingField = 'count';
    return {
      state: current,
      isReady: false,
      prompt: 'How many questions would you like?',
      chips: ['5 questions', '10 questions', '15 questions'],
    };
  }

  // All required fields satisfied!
  current.isReady = true;
  current.pendingField = null;

  // Canonicalize mode for payload
  let canonicalPayloadType = 'standard';
  if (current.assignmentType === 'hybrid') {
    canonicalPayloadType = 'hybrid';
  } else if (current.assignmentType === 'interactive' || current.assignmentType === 'gamified') {
    canonicalPayloadType = 'gamified';
  } else if (current.assignmentType === 'open_ended') {
    canonicalPayloadType = 'open_ended';
  }

  const topicName = current.topic || 'General Practice';
  const displayTitle = topicName.toLowerCase().endsWith('quiz') || topicName.toLowerCase().endsWith('assignment')
    ? topicName
    : `${topicName} Quiz`;

  return {
    state: current,
    isReady: true,
    prompt: "Perfect! I'm creating it now 🚀",
    actionPayload: {
      action: 'GENERATE_ASSIGNMENT',
      topic: topicName,
      title: displayTitle,
      level: current.level || 'Sec 1',
      subject: current.subject || 'English',
      type: canonicalPayloadType,
      questionCount: current.questionCount!,
      classId: (current.classId && current.classId !== 'unassigned_draft' && !isAllClassesSentinel(current.classId)) ? current.classId : null,
      className: current.classId === 'unassigned_draft' ? 'Unassigned' : (current.className || undefined),
      difficulty: current.difficulty!,
      instructions: `Generated assignment on ${topicName} for ${current.className || 'class'} at ${current.difficulty!} difficulty.`,
    },
  };
}
