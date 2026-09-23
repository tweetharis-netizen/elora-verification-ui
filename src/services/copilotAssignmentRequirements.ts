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

import { resolveCanonicalClass, extractClassToken, AuthorizedClass } from './canonicalClassResolver';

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
  pendingField?: 'class' | 'type' | 'difficulty' | null;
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

  const makeItMatch = text.match(/\b(?:make\s+it|use)\s+(\d+)\b/i);
  if (makeItMatch) return parseInt(makeItMatch[1], 10);

  return null;
}

/**
 * Extracts topic from phrases like "quiz about fractions", "assignment on ecosystems"
 */
export function extractTopic(text: string): string | null {
  const topicMatch = text.match(/\b(?:about|on|covering|focusing\s+on)\s+([a-zA-Z0-9\s\-',]+?)(?:\s+for|\s+with|\s+at|\.|$)/i);
  if (topicMatch) {
    const topic = topicMatch[1].trim().replace(/[.,!?;:]+$/, '');
    if (topic.length > 1) return capitalizeFirst(topic);
  }

  const quizForMatch = text.match(/\b(?:quiz|assignment|worksheet|test)\s+([a-zA-Z0-9\s\-',]+?)(?:\s+for|\.|$)/i);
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
  // We deliberately keep authorizedClasses as-is (may be undefined/null) so that
  // resolveCanonicalClass can distinguish 'loading' from 'no_classes'.
  const confirmedClasses: AuthorizedClass[] = Array.isArray(authorizedClasses) ? authorizedClasses : [];
  // Use undefined (not []) when unloaded so resolver returns 'loading'
  const classesForResolver: AuthorizedClass[] | undefined =
    Array.isArray(authorizedClasses) ? authorizedClasses : undefined;
  const prev: AssignmentRequirementsState = options.previousRequirements || {};
  const current: AssignmentRequirementsState = { ...prev };

  // 1. Topic
  const extractedTop = extractTopic(userInput);
  if (extractedTop) {
    current.topic = extractedTop;
  } else if (!current.topic && prev.pendingField === undefined) {
    // Fallback topic if simple assignment prompt
    const simple = userInput.replace(/^(?:create|generate|make|draft)\s+(?:me\s+)?(?:a\s+|an\s+)?(?:\d+\s+questions?\s+)?(?:quiz|assignment)?\s*(?:about|on)?/i, '').trim();
    if (simple && simple.length > 2 && !simple.match(/^(?:sec|grade|year|medium|easy|hard)/i)) {
      current.topic = capitalizeFirst(simple.replace(/[.,!?;:]+$/, ''));
    }
  }

  // 2. Question Count
  const extractedCount = extractQuestionCount(userInput);
  if (extractedCount) {
    current.questionCount = extractedCount;
  } else if (!current.questionCount) {
    current.questionCount = 10; // Sensible default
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

  // 7. Class Resolution
  // Detect explicit class reference in the user's message.
  const hasExplicitClassQuery = /\b(?:for\s+(?:my\s+)?(?:[a-zA-Z0-9\s\-]+?)\s+(?:class|classroom|period|grade)|class\b)/i.test(userInput) || prev.pendingField === 'class';

  // Extract the focused class-name token from the full sentence so we don't
  // pass the entire paragraph to the resolver's fuzzy match logic.
  const classToken = hasExplicitClassQuery ? extractClassToken(userInput) : '';

  if (current.classId !== 'unassigned_draft') {
    const classRes = resolveCanonicalClass({
      rawClassRef: classToken || undefined,
      authorizedClasses: classesForResolver,
      activeClassId: activeClassId ?? undefined,
    });

    if (classRes.status === 'resolved') {
      current.classId = classRes.classId;
      current.className = classRes.className;
      if (!current.subject && classRes.classObj.subject) {
        current.subject = classRes.classObj.subject;
      }
      if (!current.level && (classRes.classObj.grade || classRes.classObj.level)) {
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
    } else if (!current.classId && activeClassId) {
      // Bind authoritative active class if user did not explicitly choose one.
      const activeRes = resolveCanonicalClass({
        authorizedClasses: classesForResolver,
        activeClassId,
      });
      if (activeRes.status === 'resolved') {
        current.classId = activeRes.classId;
        current.className = activeRes.className;
        if (!current.subject && activeRes.classObj.subject) {
          current.subject = activeRes.classObj.subject;
        }
        if (!current.level && (activeRes.classObj.grade || activeRes.classObj.level)) {
          current.level = activeRes.classObj.grade || activeRes.classObj.level;
        }
      }
    }
  }

  // 8. Order of Clarification
  // Check 1: Class
  // We only block on class when:
  //  (a) classes are still loading (transient — defer),
  //  (b) teacher genuinely has zero classes (ask them to create one),
  //  (c) user mentioned a class explicitly but it couldn't be resolved (handled above in section 7).
  // We do NOT block when:
  //  - user never mentioned a class + has multiple classes → proceed as unassigned draft (classId stays null),
  //  - user never mentioned a class + has exactly one class → auto-select it.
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
        prompt: 'What class should this be for?',
        chips: confirmedClasses.map((c) => c.name),
      };
    }
  }

  // Check 2: Question Type
  if (!current.assignmentType) {
    current.pendingField = 'type';
    return {
      state: current,
      isReady: false,
      prompt: 'What question style would you like: multiple choice, open-ended, interactive, or mixed?',
      chips: ['Multiple choice', 'Open-ended', 'Interactive', 'Hybrid'],
    };
  }

  // Check 3: Difficulty
  if (!current.difficulty) {
    current.pendingField = 'difficulty';
    return {
      state: current,
      isReady: false,
      prompt: 'What difficulty should I use: easy, medium, or challenging?',
      chips: ['Easy', 'Medium', 'Challenging'],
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
    prompt: "Great, I'm creating it now.",
    actionPayload: {
      action: 'GENERATE_ASSIGNMENT',
      topic: topicName,
      title: displayTitle,
      level: current.level || 'Sec 1',
      subject: current.subject || 'English',
      type: canonicalPayloadType,
      questionCount: current.questionCount || 10,
      classId: current.classId === 'unassigned_draft' ? null : (current.classId || null),
      className: current.classId === 'unassigned_draft' ? 'Unassigned' : (current.className || undefined),
      difficulty: current.difficulty || 'medium',
      instructions: `Generated assignment on ${topicName} for ${current.className || 'class'} at ${current.difficulty || 'medium'} difficulty.`,
    },
  };
}
