/**
 * src/services/copilotCapabilityRouter.ts
 *
 * Elora Copilot — Smart Capability Routing + Unified Assistant Layer.
 *
 * Core Principles:
 * 1. Single unified entry point: the user types naturally; Elora internally decides
 *    the capability without exposing internal categories to the user.
 * 2. Reuse existing systems: integrates with timeContext, referenceMentions,
 *    copilotAssignmentReviewEngine, copilotNluIntentResolver, and learningProfileService.
 * 3. Zero-LLM deterministic routing for time/date, trivial chat, and straightforward lookups.
 * 4. Role-safe capability enforcement: mutations and learner data are strictly role-checked.
 * 5. Mention-first resolution: resolves @mentions before capability routing.
 * 6. Context minimization: only assembles the minimum context required for the selected capability.
 * 7. Follow-up understanding: pronoun resolution ("it", "that", "do the same", "why").
 * 8. Emotion + task coexistence: acknowledges emotion warmly while fulfilling the task.
 * 9. Low-confidence targeted clarification: concise questions with chips, never generic "Please clarify".
 * 10. Resilient failure recovery: graceful degradation without system jargon or "backup guidance mode".
 */

import type { ReferenceMention } from '../lib/llm/types';
import { parseReferenceMentions, normalizeReferenceMentions } from '../lib/mentions/referenceMentions';
import { getAuthoritativeTimeContext, formatRelativeDueDate, AuthoritativeTimeContext } from '../lib/timeContext';
import { resolveDisplayName } from '../utils/userGreeting';
import type { AssignmentCopilotContext } from './copilotAssignmentTypes';
import {
  type CopilotConversationMemory,
  pauseAssignmentTask,
  resumeAssignmentTask,
  startOtherTask,
  clearActiveTask,
} from './copilotConversationMemory.js';
import { processAssignmentRequirements, isVagueGenerationIntent, type AssignmentRequirementsState } from './copilotAssignmentRequirements.js';
import { isAllClassesSentinel } from './canonicalClassResolver.js';
import {
  arbitrateGenerationFlowMessage,
  buildFormatExplanation,
  CLASS_RECOMMENDATION_PATTERNS,
  PEDAGOGICAL_ADVICE_PATTERNS,
  type GenerationFlowIntent,
} from './copilotConversationArbitrator.js';

/**
 * Resilient recovery helper: if conversationMemory was lost or upgraded,
 * infer any pending requirements field by inspecting recent assistant turns.
 */
function inferPendingRequirementsFromHistory(history?: any[]): AssignmentRequirementsState | null {
  if (!history || history.length === 0) return null;
  for (let i = history.length - 1; i >= 0; i--) {
    const msg = history[i];
    if (msg.role === 'assistant' && typeof msg.content === 'string') {
      const c = msg.content.toLowerCase();
      if (c.includes('question style') || c.includes('multiple choice, open-ended') || c.includes('multiple choice, open-ended, interactive')) {
        return { pendingField: 'type' };
      }
      if (c.includes('which class') || c.includes('class should this be for')) {
        return { pendingField: 'class' };
      }
      if (c.includes('what should the assignment be about') || c.includes('build it around')) {
        return { pendingField: 'topic' };
      }
      if (c.includes('keep it easy, medium') || c.includes('what difficulty')) {
        return { pendingField: 'difficulty' };
      }
    }
  }
  return null;
}

// ── Types ────────────────────────────────────────────────────────────────────

export type CopilotCapability =
  | 'CHAT'
  | 'QUESTION'
  | 'EXPLANATION'
  | 'TIME_DATE'
  | 'CLASS_CONTEXT'
  | 'ASSIGN_TO_CLASS'
  | 'LEARNER_INTELLIGENCE'
  | 'ASSIGNMENT_REVIEW'
  | 'ASSIGNMENT_EDIT'
  | 'GAME_EDIT'
  | 'DOCUMENT_RESOURCE'
  | 'FOLLOW_UP'
  | 'EMOTIONAL_TASK_SUPPORT'
  | 'ASSIGNMENT_GENERATION'
  | 'OTHER';

export type CognitiveEmotion = 'FRUSTRATED' | 'CURIOUS' | 'DEPRESSED/SAD' | 'ANXIOUS/OVERWHELMED' | 'NEUTRAL';

export interface CapabilityDefinition {
  capability: CopilotCapability;
  allowedRoles: Array<'teacher' | 'student' | 'parent'>;
  requiresLlm: boolean;
  minContextRequirements: Array<'none' | 'time' | 'class_list' | 'learner_profile' | 'assignment_review' | 'assignment_state' | 'document_store'>;
}

export const CAPABILITY_REGISTRY: Record<CopilotCapability, CapabilityDefinition> = {
  CHAT: {
    capability: 'CHAT',
    allowedRoles: ['teacher', 'student', 'parent'],
    requiresLlm: false,
    minContextRequirements: ['none'],
  },
  QUESTION: {
    capability: 'QUESTION',
    allowedRoles: ['teacher', 'student', 'parent'],
    requiresLlm: true,
    minContextRequirements: ['none'],
  },
  EXPLANATION: {
    capability: 'EXPLANATION',
    allowedRoles: ['teacher', 'student', 'parent'],
    requiresLlm: true,
    minContextRequirements: ['none'],
  },
  TIME_DATE: {
    capability: 'TIME_DATE',
    allowedRoles: ['teacher', 'student', 'parent'],
    requiresLlm: false,
    minContextRequirements: ['time'],
  },
  CLASS_CONTEXT: {
    capability: 'CLASS_CONTEXT',
    allowedRoles: ['teacher', 'student', 'parent'],
    requiresLlm: false,
    minContextRequirements: ['class_list'],
  },
  ASSIGN_TO_CLASS: {
    capability: 'ASSIGN_TO_CLASS',
    allowedRoles: ['teacher'],
    requiresLlm: true,
    minContextRequirements: ['class_list', 'assignment_state'],
  },
  LEARNER_INTELLIGENCE: {
    capability: 'LEARNER_INTELLIGENCE',
    allowedRoles: ['teacher', 'student', 'parent'],
    requiresLlm: true,
    minContextRequirements: ['learner_profile'],
  },
  ASSIGNMENT_REVIEW: {
    capability: 'ASSIGNMENT_REVIEW',
    allowedRoles: ['teacher', 'student'],
    requiresLlm: false,
    minContextRequirements: ['assignment_review'],
  },
  ASSIGNMENT_EDIT: {
    capability: 'ASSIGNMENT_EDIT',
    allowedRoles: ['teacher'],
    requiresLlm: true,
    minContextRequirements: ['assignment_state'],
  },
  GAME_EDIT: {
    capability: 'GAME_EDIT',
    allowedRoles: ['teacher'],
    requiresLlm: true,
    minContextRequirements: ['assignment_state'],
  },
  DOCUMENT_RESOURCE: {
    capability: 'DOCUMENT_RESOURCE',
    allowedRoles: ['teacher', 'student', 'parent'],
    requiresLlm: true,
    minContextRequirements: ['document_store'],
  },
  FOLLOW_UP: {
    capability: 'FOLLOW_UP',
    allowedRoles: ['teacher', 'student', 'parent'],
    requiresLlm: true,
    minContextRequirements: ['none'],
  },
  EMOTIONAL_TASK_SUPPORT: {
    capability: 'EMOTIONAL_TASK_SUPPORT',
    allowedRoles: ['teacher', 'student', 'parent'],
    requiresLlm: true,
    minContextRequirements: ['none'],
  },
  ASSIGNMENT_GENERATION: {
    capability: 'ASSIGNMENT_GENERATION',
    allowedRoles: ['teacher'],
    requiresLlm: true,
    minContextRequirements: ['none'],
  },
  OTHER: {
    capability: 'OTHER',
    allowedRoles: ['teacher', 'student', 'parent'],
    requiresLlm: true,
    minContextRequirements: ['none'],
  },
};

export interface CapabilityRoutingInput {
  message: string;
  role: 'teacher' | 'student' | 'parent';
  activeRoute?: string;
  assignmentContext?: AssignmentCopilotContext | null;
  activeQuestionPosition?: number | null;
  conversationMemory?: CopilotConversationMemory | null;
  history?: Array<{ role: string; content?: string; text?: string }>;
  referenceMentions?: ReferenceMention[];
  authorizedClasses?: Array<{ id: string; name: string; subject?: string; description?: string }>;
  authorizedStudents?: Array<{ id: string; name: string }>;
  authorizedChildren?: Array<{ id: string; name: string }>;
  timeContext?: AuthoritativeTimeContext;
  assignmentDueDate?: string | null;
  activeClassId?: string | null;
  user?: any;
  userDisplayName?: string | null;
}

export interface CapabilityRoutingResult {
  capability: CopilotCapability;
  confidence: 'high' | 'medium' | 'low';
  resolvedRole: 'teacher' | 'student' | 'parent';
  resolvedMentions: ReferenceMention[];
  targetQuestionPosition?: number | null;
  targetQuestionId?: string | null;
  targetEntityId?: string | null;
  targetEntityType?: string | null;
  targetEntityLabel?: string | null;
  emotionalState: CognitiveEmotion;
  hasEmotionalDistress: boolean;
  hasTaskIntent: boolean;
  isMixedIntent: boolean;
  mixedIntents?: CopilotCapability[];
  followUpResolution?: {
    isFollowUp: boolean;
    pronounReferent?: string | null;
    previousActionSummary?: string | null;
    targetQuestionId?: string | null;
    targetQuestionPosition?: number | null;
  };
  clarificationRequired?: boolean;
  clarificationPrompt?: string;
  clarificationChips?: string[];
  deterministicResponse?: string | null;
  minContextRequirements: string[];
  requiresLlm: boolean;
  diagnostics: {
    chosenCapability: CopilotCapability;
    confidence: 'high' | 'medium' | 'low';
    routingLatencyMs: number;
    decisionReason: string;
    isDeterministic: boolean;
  };
}

// ── Heuristic Classifiers & Patterns ─────────────────────────────────────────

const CHAT_GREETINGS_PATTERN = /^(hi|hello|hey|yo|hi there|good morning|good afternoon|good evening|howdy|greetings)\b/i;
const CHAT_ACK_PATTERN = /^(thanks|thank you|thx|ok|okay|cool|great|awesome|perfect|sounds good|got it|nice|k|alright)\b/i;
const CHAT_HOW_ARE_YOU_PATTERN = /\b(how are you|how'?s it going|how are things|how do you do)\b/i;

const TIME_QUERY_PATTERN = /\b(what time is it|what is the time|what'?s the time|current time|tell me the time|time now)\b/i;
const DATE_QUERY_PATTERN = /\b(what day is it|what is today'?s date|what date is it|what is the date|what is today|what day of the week)\b/i;
const DUE_DATE_QUERY_PATTERN = /\b(is this due tomorrow|when is (?:this|the assignment) due|what is the due date|due date|what should i work on tonight)\b/i;

const TEACHER_CLASS_QUERY_PATTERN = /\b(?:what|which)\s+(?:classes|subjects|courses)\s+(?:do i teach|do i manage|do i have|am i responsible for|are mine)\b|\b(?:show|list)\s+(?:my\s+)?(?:classes|subjects)\b|\bwhat are my classes\b/i;
const STUDENT_CLASS_QUERY_PATTERN = /\b(?:what|which)\s+(?:classes|subjects|courses)\s+(?:am i in|do i take|do i have|am i enrolled in|am i studying)\b|\bwho are my teachers\b|\bwho teaches me\b|\b(?:show|list)\s+(?:my\s+)?(?:classes|subjects)\b|\bwhat are my classes\b/i;
const PARENT_CLASS_QUERY_PATTERN = /\b(?:what|which)\s+(?:classes|subjects|courses)\s+(?:is my child in|does my child take|is my child taking|does my child have|is my child studying)\b/i;

const LEARNER_STUDENT_QUERY_PATTERN = /\b(what should i work on|what am i good at|why did i get q\d+ wrong|why did i get question \d+ wrong|what are my strengths|what are my weak(?:nesses| areas)|what should i practice|where do i need help)\b/i;
const LEARNER_TEACHER_QUERY_PATTERN = /\b(who needs help|who is struggling|which students need help|struggling students|students behind|who needs intervention|how is (?:this|the|my) class doing|how is the class progressing|class progress|class status)\b/i;
const LEARNER_PARENT_QUERY_PATTERN = /\b(how is my child doing|how is (?:he|she|they) doing|how is my (?:son|daughter) doing|how is my child progressing)\b/i;

const GENERAL_KNOWLEDGE_PATTERN = /^(?:what is|what are|explain|describe|define|why do we use|how does|what was|state)\s+(?:formative assessment|photosynthesis|newton'?s (?:first|second|third) law|gravity|pythagorean theorem|the quadratic formula|fractions?|cellular respiration|plate tectonics|osmosis|mitosis|supply and demand|kinetic energy|potential energy)\b/i;

const GAME_EDIT_PATTERN = /\b(make the game harder|make the game easier|change the scoring|add another level|add a timer|change game theme|make it an arcade game|adjust game mechanics)\b/i;

const ASSIGNMENT_REVIEW_PATTERNS = [
  /^(?:review|check|assess|evaluate|analyse|analyze)\s+(?:this\s+|the\s+)?(?:assignment|quiz|questions?)/i,
  /^why\s+is\s+(?:q\d+|question\s*\d+)\s+(?:weak|bad|poor|flagged|an issue)/i,
  /^is\s+(?:this\s+assignment|it|q\d+|question\s*\d+)\s+too\s+(?:easy|hard|difficult|simple)/i,
  /^(?:what\s+should\s+i\s+improve|what\s+could\s+be\s+better|what\s+would\s+you\s+improve)/i,
  /^(?:what\s+is\s+the\s+biggest\s+problem|what\s+should\s+i\s+fix\s+first)/i,
  /\b(?:are\s+any\s+questions?\s+repetitive|is\s+there\s+any\s+repetition)\b/i,
];

const ASSIGNMENT_MUTATION_PATTERNS = [
  /\b(?:make|turn|convert|change|rewrite|simplify|rephrase)\s+(?:q\d+|question\s*\d+|the\s+last\s+(?:two|\d+)\s+questions?|this|it)\s+(?:easier|harder|more challenging|multiple choice|open ended)/i,
  /\b(?:add|insert)\s+(?:a|two|\d+|some)?\s*(?:new\s+)?questions?\b/i,
  /\b(?:change|update|edit|rewrite)\s+(?:the\s+)?(?:instructions?|title|description|rubric|objective)/i,
  /\b(?:add|fix|change|update)\s+(?:an?|the)?\s*(?:answer|options?|distractors?|hint|explanation)\s+(?:to|for|on|in)/i,
  /\b(?:make\s+all\s+questions?\s+(?:harder|easier)|add\s+explanations?\s+to\s+(?:all|every)\s+question)\b/i,
  /\b(?:remove|delete|drop)\s+(?:q\d+|question\s*\d+)/i,
];

const GENERATE_ASSIGNMENT_PATTERNS = [
  /\b(?:create|generate|make(?:\s+me)?|draft|build|design|set\s+up)\s+(?:a\s+|an\s+)?(?:whole\s+|brand\s+)?(?:new\s+)?(?:[a-z0-9\-]+\s+)*(?:assignment|quiz|exam|test|worksheet|assessment|unit)\b/i,
  /\b(?:start|begin)\s+(?:a\s+|an\s+)?(?:new\s+)?(?:[a-z0-9\-]+\s+)*(?:assignment|quiz|test|assessment)\b/i,
];

// ── Cognitive Emotion Detector ───────────────────────────────────────────────

export function detectCognitiveEmotion(text: string, history: Array<{ role: string; content?: string; text?: string }> = []): CognitiveEmotion {
  const combined = [
    ...history.slice(-3).map(m => String(m.content || m.text || '')),
    text
  ].join(' ').toLowerCase();

  if (/\b(sad|depressed|upset|crying|feel dumb|useless|feel stupid|hate myself|worthless)\b/i.test(combined)) {
    return 'DEPRESSED/SAD';
  }
  if (/\b(too much|overwhelmed|stressed|panicking|freaking out)\b/i.test(combined)) {
    return 'ANXIOUS/OVERWHELMED';
  }
  if (/\b(hard|don'?t get it|stupid|give up|stuck|frustrated|infuriating|annoying|confusing)\b/i.test(combined)) {
    return 'FRUSTRATED';
  }
  if (/\b(why|how come|what if|explain deeper|curious|fascinating|tell me more)\b/i.test(combined)) {
    return 'CURIOUS';
  }
  return 'NEUTRAL';
}

// ── Mention Resolution ───────────────────────────────────────────────────────

export function resolveMentionReferences(
  text: string,
  explicitMentions?: ReferenceMention[],
  authorizedClasses?: Array<{ id: string; name: string }>,
  authorizedStudents?: Array<{ id: string; name: string }>,
  authorizedChildren?: Array<{ id: string; name: string }>,
  questions?: Array<{ id: string; text?: string }>
): {
  resolvedMentions: ReferenceMention[];
  targetQuestionPosition?: number | null;
  targetQuestionId?: string | null;
  targetEntityId?: string | null;
  targetEntityType?: string | null;
  targetEntityLabel?: string | null;
} {
  const parsedInText = parseReferenceMentions(text);
  const rawList = [...(explicitMentions || []), ...parsedInText];
  const normalized = normalizeReferenceMentions(rawList);

  let targetQuestionPosition: number | null = null;
  let targetQuestionId: string | null = null;
  let targetEntityId: string | null = null;
  let targetEntityType: string | null = null;
  let targetEntityLabel: string | null = null;

  // Filter against authorization boundaries
  const resolvedMentions: ReferenceMention[] = [];

  for (const m of normalized) {
    if (m.type === 'question') {
      const qNum = parseInt(m.value, 10);
      if (!isNaN(qNum) && qNum > 0) {
        targetQuestionPosition = qNum;
        if (questions && questions.length >= qNum) {
          targetQuestionId = questions[qNum - 1].id;
        }
      }
      resolvedMentions.push(m);
    } else if (m.type === 'class') {
      // Validate class against authorizedClasses
      const match = authorizedClasses?.find(
        c => c.id === m.entityId || c.name.toLowerCase() === m.value.toLowerCase() || m.value.toLowerCase().includes(c.name.toLowerCase())
      );
      if (match) {
        targetEntityId = match.id;
        targetEntityType = 'class';
        targetEntityLabel = match.name;
        resolvedMentions.push({ ...m, entityId: match.id, value: match.name });
      }
    } else if (m.type === 'student') {
      // Validate student against authorizedStudents
      const match = authorizedStudents?.find(
        s => s.id === m.entityId || s.name.toLowerCase() === m.value.toLowerCase() || m.value.toLowerCase().includes(s.name.toLowerCase())
      );
      if (match) {
        targetEntityId = match.id;
        targetEntityType = 'student';
        targetEntityLabel = match.name;
        resolvedMentions.push({ ...m, entityId: match.id, value: match.name });
      }
    } else {
      resolvedMentions.push(m);
    }
  }

  // Also extract shorthand question references like "@Q4" or "Q4" if not already captured
  if (!targetQuestionPosition) {
    const qMatch = text.match(/(?:@|#|\bquestion\s*|\bq)(\d{1,3})\b/i);
    if (qMatch) {
      const qNum = parseInt(qMatch[1], 10);
      if (!isNaN(qNum) && qNum > 0) {
        targetQuestionPosition = qNum;
        if (questions && questions.length >= qNum) {
          targetQuestionId = questions[qNum - 1].id;
        }
      }
    }
  }

  return {
    resolvedMentions,
    targetQuestionPosition,
    targetQuestionId,
    targetEntityId,
    targetEntityType,
    targetEntityLabel,
  };
}

// ── Follow-Up & Pronoun Resolution ───────────────────────────────────────────

export function resolveFollowUpIntent(
  text: string,
  memory?: CopilotConversationMemory | null,
  activeQuestionPosition?: number | null,
  questions?: Array<{ id: string; text?: string }>
): {
  isFollowUp: boolean;
  pronounReferent?: string | null;
  previousActionSummary?: string | null;
  targetQuestionId?: string | null;
  targetQuestionPosition?: number | null;
} {
  const clean = text.trim().toLowerCase();

  // "Fix it" / "Change it" / "Make it easier" / "Explain it"
  const pronounMatch = clean.match(/\b(it|that|those|this|this one)\b/i);
  const sameToMatch = clean.match(/\b(?:do\s+the\s+same|same\s+thing|apply\s+the\s+same)\s+(?:to|for|on)\s+(?:question\s+|q|#)?\s*(\d+)\b/i);
  const whyMatch = /^(why\??|why\s+is\s+that\??|why\s+did\s+you\s+change\s+that\??)$/i.test(clean);

  if (sameToMatch) {
    const targetQNum = parseInt(sameToMatch[1], 10);
    const targetId = questions && questions.length >= targetQNum ? questions[targetQNum - 1].id : null;
    return {
      isFollowUp: true,
      pronounReferent: `Question ${targetQNum}`,
      previousActionSummary: memory?.lastAppliedSummary || 'previous change',
      targetQuestionId: targetId,
      targetQuestionPosition: targetQNum,
    };
  }

  if (whyMatch) {
    return {
      isFollowUp: true,
      pronounReferent: memory?.lastAppliedSummary || 'last proposal',
      previousActionSummary: memory?.lastAppliedSummary || null,
      targetQuestionId: memory?.lastAppliedTargetIds?.[0] || null,
    };
  }

  if (pronounMatch) {
    let resolvedQId: string | null = null;
    let resolvedPos: number | null = null;

    if (activeQuestionPosition && activeQuestionPosition > 0) {
      resolvedPos = activeQuestionPosition;
      resolvedQId = questions && questions.length >= activeQuestionPosition ? questions[activeQuestionPosition - 1].id : null;
    } else if (memory?.lastAppliedTargetIds && memory.lastAppliedTargetIds.length > 0) {
      resolvedQId = memory.lastAppliedTargetIds[0];
      if (questions) {
        const idx = questions.findIndex(q => q.id === resolvedQId);
        if (idx >= 0) resolvedPos = idx + 1;
      }
    }

    return {
      isFollowUp: true,
      pronounReferent: resolvedPos ? `Question ${resolvedPos}` : 'referenced item',
      previousActionSummary: memory?.lastAppliedSummary || null,
      targetQuestionId: resolvedQId,
      targetQuestionPosition: resolvedPos,
    };
  }

  return { isFollowUp: false };
}

// ── Time & Date Deterministic Resolver ───────────────────────────────────────

export function resolveTimeDateResponse(
  text: string,
  timeContext: AuthoritativeTimeContext,
  assignmentDueDate?: string | null
): string {
  const clean = text.trim().toLowerCase();

  // Time query
  if (TIME_QUERY_PATTERN.test(clean)) {
    return `It is currently ${timeContext.currentTimeIso} (${timeContext.timezone}).`;
  }

  // Date query
  if (DATE_QUERY_PATTERN.test(clean)) {
    return `Today is ${timeContext.dayOfWeek}, ${timeContext.currentDateIso} (${timeContext.timezone}).`;
  }

  // Due date query
  if (DUE_DATE_QUERY_PATTERN.test(clean)) {
    if (clean.includes('tonight') || clean.includes('tomorrow')) {
      if (assignmentDueDate) {
        const relative = formatRelativeDueDate(assignmentDueDate, timeContext);
        return `This assignment is due on ${assignmentDueDate}${relative ? ` (${relative})` : ''}.`;
      }
      return `There are no assignments with an immediate deadline recorded right now in your local time (${timeContext.timezone}).`;
    }

    if (assignmentDueDate) {
      const relative = formatRelativeDueDate(assignmentDueDate, timeContext);
      return `This assignment is due on ${assignmentDueDate}${relative ? ` (${relative})` : ''}.`;
    }
    return `No due date has been set for this assignment yet.`;
  }

  return `The current local time is ${timeContext.formattedDateTime} (${timeContext.timezone}).`;
}

// ── Core Capability Router ───────────────────────────────────────────────────

export async function routeCapability(input: CapabilityRoutingInput): Promise<CapabilityRoutingResult> {
  const startTime = Date.now();
  const rawText = input.message || '';
  const cleanText = rawText.trim();
  const cleanLower = cleanText.toLowerCase();
  const role = input.role || 'student';
  const timeContext = input.timeContext || getAuthoritativeTimeContext();
  const questions = input.assignmentContext?.questions || [];

  // Step 1: Normalize input
  const words = cleanLower.split(/\s+/).filter(Boolean);

  // Step 2: Resolve mentions first
  const {
    resolvedMentions,
    targetQuestionPosition: mentionQPos,
    targetQuestionId: mentionQId,
    targetEntityId,
    targetEntityType,
    targetEntityLabel,
  } = resolveMentionReferences(
    cleanText,
    input.referenceMentions,
    input.authorizedClasses,
    input.authorizedStudents,
    input.authorizedChildren,
    questions
  );

  const activeQPos = mentionQPos || input.activeQuestionPosition || null;
  const activeQId = mentionQId || (activeQPos && questions.length >= activeQPos ? questions[activeQPos - 1].id : null);

  // Step 3: Emotional detection
  const emotionalState = detectCognitiveEmotion(cleanText, input.history);
  const hasEmotionalDistress = emotionalState === 'FRUSTRATED' || emotionalState === 'ANXIOUS/OVERWHELMED' || emotionalState === 'DEPRESSED/SAD';

  // Step 4: Follow-up & pronoun resolution
  const followUp = resolveFollowUpIntent(cleanText, input.conversationMemory, activeQPos, questions);
  const effectiveQPos = activeQPos || followUp.targetQuestionPosition || null;
  const effectiveQId = activeQId || followUp.targetQuestionId || null;

  // Step 5: Detect task intent
  const hasTaskIntent =
    ASSIGNMENT_MUTATION_PATTERNS.some(p => p.test(cleanLower)) ||
    ASSIGNMENT_REVIEW_PATTERNS.some(p => p.test(cleanLower)) ||
    GAME_EDIT_PATTERN.test(cleanLower) ||
    words.length > 3;

  // ── ROUTE DECISION PIPELINE ───────────────────────────────────────────────

  // Route 1: Time / Date Request (Strictly 0 LLM calls, deterministic local timezone)
  if (TIME_QUERY_PATTERN.test(cleanLower) || DATE_QUERY_PATTERN.test(cleanLower) || DUE_DATE_QUERY_PATTERN.test(cleanLower)) {
    const reply = resolveTimeDateResponse(cleanText, timeContext, input.assignmentDueDate);
    return {
      capability: 'TIME_DATE',
      confidence: 'high',
      resolvedRole: role,
      resolvedMentions,
      targetQuestionPosition: effectiveQPos,
      targetQuestionId: effectiveQId,
      emotionalState,
      hasEmotionalDistress: false,
      hasTaskIntent: false,
      isMixedIntent: false,
      deterministicResponse: reply,
      minContextRequirements: ['time'],
      requiresLlm: false,
      diagnostics: {
        chosenCapability: 'TIME_DATE',
        confidence: 'high',
        routingLatencyMs: Date.now() - startTime,
        decisionReason: 'Deterministic time/date query pattern matched',
        isDeterministic: true,
      },
    };
  }

  // Route 2: Simple Chat / Greeting / Acknowledgment (Fast / deterministic where trivial)
  if (words.length <= 3 && (CHAT_GREETINGS_PATTERN.test(cleanLower) || CHAT_ACK_PATTERN.test(cleanLower) || CHAT_HOW_ARE_YOU_PATTERN.test(cleanLower))) {
    let directReply: string | null = null;
    if (CHAT_ACK_PATTERN.test(cleanLower)) {
      if (/^(thanks|thank you|thx)\b/i.test(cleanLower)) {
        directReply = "You're very welcome! Let me know if you need anything else.";
      } else if (/^(got it)\b/i.test(cleanLower)) {
        directReply = "Excellent! I'm here whenever you're ready for the next step.";
      } else {
        directReply = "Great! Let me know what you'd like to work on next.";
      }
    } else if (CHAT_HOW_ARE_YOU_PATTERN.test(cleanLower)) {
      directReply = "I'm doing well, thank you for asking! Ready to help you with your work today.";
    } else if (CHAT_GREETINGS_PATTERN.test(cleanLower)) {
      const timeCtx = input.timeContext || getAuthoritativeTimeContext();
      let timeSalutation = 'Good morning';
      if (timeCtx.timeOfDay === 'afternoon') timeSalutation = 'Good afternoon';
      else if (timeCtx.timeOfDay === 'evening' || timeCtx.timeOfDay === 'night') timeSalutation = 'Good evening';

      const resolvedName = input.userDisplayName || resolveDisplayName(input.user, role);
      if (resolvedName) {
        directReply = `${timeSalutation}, ${resolvedName}. How can I help you today?`;
      } else {
        directReply = `${timeSalutation}. How can I help you today?`;
      }
    }

    return {
      capability: 'CHAT',
      confidence: 'high',
      resolvedRole: role,
      resolvedMentions,
      targetQuestionPosition: effectiveQPos,
      targetQuestionId: effectiveQId,
      emotionalState,
      hasEmotionalDistress: false,
      hasTaskIntent: false,
      isMixedIntent: false,
      deterministicResponse: directReply,
      minContextRequirements: ['none'],
      requiresLlm: directReply === null,
      diagnostics: {
        chosenCapability: 'CHAT',
        confidence: 'high',
        routingLatencyMs: Date.now() - startTime,
        decisionReason: 'Trivial greeting or acknowledgment',
        isDeterministic: directReply !== null,
      },
    };
  }

  // Route 3: Class / Course Context Queries
  const isClassRecommendationQuery =
    role === 'teacher' && CLASS_RECOMMENDATION_PATTERNS.some(p => p.test(cleanLower));

  const isClassQuery =
    (role === 'teacher' && (TEACHER_CLASS_QUERY_PATTERN.test(cleanLower) || isClassRecommendationQuery)) ||
    (role === 'student' && STUDENT_CLASS_QUERY_PATTERN.test(cleanLower)) ||
    (role === 'parent' && PARENT_CLASS_QUERY_PATTERN.test(cleanLower)) ||
    (targetEntityType === 'class');

  if (isClassQuery) {
    let directResponse: string | null = null;

    if (role === 'teacher' && TEACHER_CLASS_QUERY_PATTERN.test(cleanLower)) {
      if (input.authorizedClasses && input.authorizedClasses.length > 0) {
        const classNames = input.authorizedClasses.map(c => `**${c.name}**${c.subject ? ` (${c.subject})` : ''}`).join(', ');
        directResponse = `You currently teach ${input.authorizedClasses.length} class${input.authorizedClasses.length !== 1 ? 'es' : ''}: ${classNames}. Which one would you like to review?`;
      } else {
        directResponse = `You are not currently assigned to teach any classes.`;
      }
    } else if (role === 'student' && STUDENT_CLASS_QUERY_PATTERN.test(cleanLower)) {
      if (input.authorizedClasses && input.authorizedClasses.length > 0) {
        const classNames = input.authorizedClasses.map(c => `**${c.name}**`).join(', ');
        directResponse = `You are currently enrolled in ${input.authorizedClasses.length} class${input.authorizedClasses.length !== 1 ? 'es' : ''}: ${classNames}.`;
      } else {
        directResponse = `You are not currently enrolled in any classes.`;
      }
    } else if (role === 'parent' && PARENT_CLASS_QUERY_PATTERN.test(cleanLower)) {
      if (input.authorizedChildren && input.authorizedChildren.length > 0) {
        const classNames = input.authorizedChildren.map(c => `**${c.name}**`).join(', ');
        directResponse = `Your child is currently enrolled in ${input.authorizedChildren.length} class${input.authorizedChildren.length !== 1 ? 'es' : ''}: ${classNames}.`;
      } else {
        directResponse = `Your child is not currently enrolled in any classes.`;
      }
    }

    if (input.conversationMemory?.assignmentRequirements && !input.conversationMemory.assignmentRequirements.isReady) {
      input.conversationMemory.taskState = 'PAUSED_ASSIGNMENT_TASK';
      input.conversationMemory.pausedAssignmentRequirements = { ...input.conversationMemory.assignmentRequirements };
    }

    return {
      capability: 'CLASS_CONTEXT',
      confidence: 'high',
      resolvedRole: role,
      resolvedMentions,
      targetEntityId,
      targetEntityType,
      targetEntityLabel,
      targetQuestionPosition: effectiveQPos,
      targetQuestionId: effectiveQId,
      emotionalState,
      hasEmotionalDistress,
      hasTaskIntent: true,
      isMixedIntent: false,
      deterministicResponse: directResponse,
      minContextRequirements: ['class_list'],
      requiresLlm: directResponse === null,
      diagnostics: {
        chosenCapability: 'CLASS_CONTEXT',
        confidence: 'high',
        routingLatencyMs: Date.now() - startTime,
        decisionReason: 'Class/course context query identified',
        isDeterministic: directResponse !== null,
      },
    };
  }

  // Route 3.1: Assign Assignment to Class (teacher only, high priority)
  const isAssignToClassIntent =
    role === 'teacher' &&
    /\b(assign|assign this|assign it|put this in|add (this|it) to)\b.*\b(class|classroom|group)\b/i.test(cleanLower);

  if (isAssignToClassIntent) {
    return {
      capability: 'ASSIGN_TO_CLASS',
      confidence: 'high',
      resolvedRole: role,
      resolvedMentions,
      targetEntityId,
      targetEntityType,
      targetEntityLabel,
      targetQuestionPosition: null,
      targetQuestionId: null,
      emotionalState,
      hasEmotionalDistress: false,
      hasTaskIntent: true,
      isMixedIntent: false,
      minContextRequirements: ['class_list', 'assignment_state'],
      requiresLlm: true,
      diagnostics: {
        chosenCapability: 'ASSIGN_TO_CLASS',
        confidence: 'high',
        routingLatencyMs: Date.now() - startTime,
        decisionReason: 'Teacher assign-to-class intent matched — deferred to proposeAssignToClass tool',
        isDeterministic: false,
      },
    };
  }

  // Route 3.2: Explicit Assignment Review Queries
  if (ASSIGNMENT_REVIEW_PATTERNS.some(p => p.test(cleanLower))) {
    return {
      capability: 'ASSIGNMENT_REVIEW',
      confidence: 'high',
      resolvedRole: role,
      resolvedMentions,
      targetQuestionPosition: effectiveQPos,
      targetQuestionId: effectiveQId,
      emotionalState,
      hasEmotionalDistress,
      hasTaskIntent: true,
      isMixedIntent: false,
      minContextRequirements: ['assignment_review'],
      requiresLlm: true,
      diagnostics: {
        chosenCapability: 'ASSIGNMENT_REVIEW',
        confidence: 'high',
        routingLatencyMs: Date.now() - startTime,
        decisionReason: 'Assignment review query matched',
        isDeterministic: false,
      },
    };
  }

  // Route 3.3: Pedagogical / Conceptual / Definition queries about assignments
  if (/^what\s+is\s+(?:an?\s+)?(?:assignment|quiz|rubric|assessment)\??$/i.test(cleanLower)) {
    return {
      capability: 'QUESTION',
      confidence: 'high',
      resolvedRole: role,
      resolvedMentions,
      emotionalState,
      hasEmotionalDistress: false,
      hasTaskIntent: false,
      isMixedIntent: false,
      minContextRequirements: ['none'],
      requiresLlm: true,
      diagnostics: {
        chosenCapability: 'QUESTION',
        confidence: 'high',
        routingLatencyMs: Date.now() - startTime,
        decisionReason: 'Pedagogical definition query about assignment concept',
        isDeterministic: false,
      },
    };
  }

  if (/^how\s+(?:should|can|do)\s+i\s+(?:structure|design|organize|format|plan)\s+(?:an?\s+)?(?:assignment|quiz|assessment)\??$/i.test(cleanLower)) {
    return {
      capability: 'EXPLANATION',
      confidence: 'high',
      resolvedRole: role,
      resolvedMentions,
      emotionalState,
      hasEmotionalDistress: false,
      hasTaskIntent: true,
      isMixedIntent: false,
      minContextRequirements: ['none'],
      requiresLlm: true,
      diagnostics: {
        chosenCapability: 'EXPLANATION',
        confidence: 'high',
        routingLatencyMs: Date.now() - startTime,
        decisionReason: 'Pedagogical structuring explanation query',
        isDeterministic: false,
      },
    };
  }

  if (/^can\s+you\s+help\s+me\s+(?:with\s+)?(?:my\s+|this\s+)?assignment\??$/i.test(cleanLower)) {
    return {
      capability: 'CHAT',
      confidence: 'high',
      resolvedRole: role,
      resolvedMentions,
      emotionalState,
      hasEmotionalDistress: false,
      hasTaskIntent: false,
      isMixedIntent: false,
      minContextRequirements: ['none'],
      requiresLlm: true,
      diagnostics: {
        chosenCapability: 'CHAT',
        confidence: 'high',
        routingLatencyMs: Date.now() - startTime,
        decisionReason: 'General conversational request for assistance',
        isDeterministic: false,
      },
    };
  }

  // Route 3.4: Assignment Generation (Teacher only) with natural requirements gathering and canonical resolution
  const isTaskPaused =
    input.conversationMemory?.taskState === 'PAUSED_ASSIGNMENT_TASK' ||
    input.conversationMemory?.taskState === 'OTHER_TASK';
  const pausedRequirements = input.conversationMemory?.pausedAssignmentRequirements || null;
  let currentRequirements = input.conversationMemory?.assignmentRequirements || (isTaskPaused ? pausedRequirements : null);

  if (role === 'teacher' && (!currentRequirements || !currentRequirements.pendingField)) {
    const inferred = inferPendingRequirementsFromHistory(input.history);
    if (inferred) {
      if (!currentRequirements) {
        currentRequirements = inferred;
        if (input.conversationMemory) {
          input.conversationMemory.assignmentRequirements = inferred;
          input.conversationMemory.taskState = 'ACTIVE_ASSIGNMENT_TASK';
        }
      } else if (!currentRequirements.pendingField) {
        currentRequirements.pendingField = inferred.pendingField;
      }
    }
  }

  const hasActiveGenRequirements = role === 'teacher' &&
    !!currentRequirements &&
    !currentRequirements.isReady;

  const isExplicitGenerationIntent = role === 'teacher' && (
    GENERATE_ASSIGNMENT_PATTERNS.some(p => p.test(cleanLower)) ||
    isVagueGenerationIntent(cleanText)
  );

  if (isExplicitGenerationIntent || hasActiveGenRequirements) {
    const activeReqs = currentRequirements || {};

    // ── Conversational Arbitration ─────────────────────────────────────────
    // Before blindly feeding the message to the requirements state machine,
    // classify the intent. Only REQUIREMENT_VALUE / MULTI_REQUIREMENT_UPDATE /
    // CORRECTION should reach the state machine.
    let flowIntent: GenerationFlowIntent = 'REQUIREMENT_VALUE';
    let arbitrationResult: ReturnType<typeof arbitrateGenerationFlowMessage> | null = null;

    if (hasActiveGenRequirements) {
      // Only arbitrate when we're mid-flow (not on the first explicit generation intent)
      arbitrationResult = arbitrateGenerationFlowMessage(cleanText, activeReqs);
      flowIntent = arbitrationResult.intent;
    }

    // When paused, do not let generic non-update messages hijack back to requirements gathering
    if (isTaskPaused && flowIntent === 'REQUIREMENT_VALUE' && !isExplicitGenerationIntent) {
      flowIntent = 'NORMAL_CHAT';
    }

    // ── CANCEL ──────────────────────────────────────────────────────────────
    if (flowIntent === 'CANCEL') {
      if (input.conversationMemory) {
        input.conversationMemory.taskState = 'NO_ACTIVE_TASK';
        input.conversationMemory.activeTaskType = null;
        input.conversationMemory.assignmentRequirements = null;
        input.conversationMemory.pausedAssignmentRequirements = null;
        input.conversationMemory.activeGoal = null;
        input.conversationMemory.activeEntityId = null;
      }
      return {
        capability: 'CHAT',
        confidence: 'high',
        resolvedRole: role,
        resolvedMentions,
        emotionalState,
        hasEmotionalDistress,
        hasTaskIntent: false,
        isMixedIntent: false,
        deterministicResponse: 'No problem — I\'ve cleared that. Let me know when you\'d like to create something new.',
        minContextRequirements: ['none'],
        requiresLlm: false,
        diagnostics: {
          chosenCapability: 'CHAT',
          confidence: 'high',
          routingLatencyMs: Date.now() - startTime,
          decisionReason: 'Teacher cancelled active assignment generation flow',
          isDeterministic: true,
        },
      };
    }

    // ── RESUME ───────────────────────────────────────────────────────────────
    if (flowIntent === 'RESUME') {
      const restored = input.conversationMemory?.pausedAssignmentRequirements ||
        input.conversationMemory?.assignmentRequirements ||
        currentRequirements;
      if (input.conversationMemory) {
        input.conversationMemory.taskState = 'ACTIVE_ASSIGNMENT_TASK';
        input.conversationMemory.activeTaskType = 'ASSIGNMENT_GENERATION';
        input.conversationMemory.pausedAssignmentRequirements = null;
      }

      const rawActiveClassId = input.activeClassId ||
        (targetEntityType === 'class' ? targetEntityId : null) ||
        null;
      const activeClassId = (rawActiveClassId && !isAllClassesSentinel(rawActiveClassId))
        ? rawActiveClassId
        : null;

      const evalResult = processAssignmentRequirements({
        userInput: '', // Empty input so no new fields are parsed or overwritten
        previousRequirements: restored,
        authorizedClasses: input.authorizedClasses as any,
        activeClassId,
      });

      if (input.conversationMemory) {
        input.conversationMemory.assignmentRequirements = evalResult.state;
      }

      const chips = evalResult.chips || [];
      const topicPrefix = restored?.topic ? `Continuing with your **${restored.topic}** assignment:` : "Resuming where we left off:";
      const deterministicResponse = chips.length > 0
        ? `${topicPrefix} ${evalResult.prompt}\n\n<ACTION_PAYLOAD> ${JSON.stringify({ chips, pendingField: evalResult.state.pendingField })} </ACTION_PAYLOAD>`
        : `${topicPrefix} ${evalResult.prompt}`;

      return {
        capability: 'ASSIGNMENT_GENERATION',
        confidence: 'high',
        resolvedRole: role,
        resolvedMentions,
        targetEntityId: evalResult.state.classId || null,
        targetEntityType: evalResult.state.classId ? 'class' : null,
        targetEntityLabel: evalResult.state.className || null,
        targetQuestionPosition: null,
        targetQuestionId: null,
        emotionalState,
        hasEmotionalDistress: false,
        hasTaskIntent: true,
        isMixedIntent: false,
        clarificationRequired: evalResult.state.pendingField === 'class',
        clarificationPrompt: evalResult.state.pendingField === 'class' ? evalResult.prompt : undefined,
        clarificationChips: chips.length > 0 ? chips : undefined,
        minContextRequirements: ['none'],
        requiresLlm: false,
        deterministicResponse,
        diagnostics: {
          chosenCapability: 'ASSIGNMENT_GENERATION',
          confidence: 'high',
          routingLatencyMs: Date.now() - startTime,
          decisionReason: 'Resumed paused assignment task',
          isDeterministic: true,
        },
      };
    }

    // ── NEW TASK ─────────────────────────────────────────────────────────────
    if (flowIntent === 'NEW_TASK') {
      if (arbitrationResult?.newTaskType) {
        // Distinct new task (e.g. lesson plan, communication, rubric)
        // Transition memory to OTHER_TASK while keeping paused assignment intact
        if (input.conversationMemory) {
          input.conversationMemory.taskState = 'OTHER_TASK';
          input.conversationMemory.activeTaskType = arbitrationResult.newTaskType;
          input.conversationMemory.activeGoal = arbitrationResult.newTaskType;
          input.conversationMemory.pausedAssignmentRequirements = activeReqs ? { ...activeReqs } : null;
          input.conversationMemory.assignmentRequirements = null;
        }
        return {
          capability: 'CHAT',
          confidence: 'high',
          resolvedRole: role,
          resolvedMentions,
          emotionalState,
          hasEmotionalDistress: false,
          hasTaskIntent: true,
          isMixedIntent: false,
          minContextRequirements: ['none'],
          requiresLlm: true,
          diagnostics: {
            chosenCapability: 'CHAT',
            confidence: 'high',
            routingLatencyMs: Date.now() - startTime,
            decisionReason: `Distinct new task (${arbitrationResult.newTaskType}) started — paused assignment task preserved`,
            isDeterministic: false,
          },
        };
      } else {
        // Reset only requirements, start a fresh assignment
        if (input.conversationMemory) {
          input.conversationMemory.assignmentRequirements = null;
          input.conversationMemory.pausedAssignmentRequirements = null;
          input.conversationMemory.taskState = 'ACTIVE_ASSIGNMENT_TASK';
          input.conversationMemory.activeGoal = 'ASSIGNMENT_GENERATION';
        }
        // Fall through to process the new assignment message fresh
      }
    }

    // ── CLASS_RECOMMENDATION ──────────────────────────────────────────────────
    if (flowIntent === 'CLASS_RECOMMENDATION') {
      if (input.conversationMemory) {
        input.conversationMemory.taskState = 'PAUSED_ASSIGNMENT_TASK';
        input.conversationMemory.pausedAssignmentRequirements = activeReqs ? { ...activeReqs } : null;
      }
      return {
        capability: 'CLASS_CONTEXT',
        confidence: 'high',
        resolvedRole: role,
        resolvedMentions,
        targetEntityId,
        targetEntityType,
        targetEntityLabel,
        emotionalState,
        hasEmotionalDistress: false,
        hasTaskIntent: false,
        isMixedIntent: false,
        minContextRequirements: ['class_list'],
        requiresLlm: true,
        diagnostics: {
          chosenCapability: 'CLASS_CONTEXT',
          confidence: 'high',
          routingLatencyMs: Date.now() - startTime,
          decisionReason: 'Class recommendation consultation during assignment flow — paused task and provided class context',
          isDeterministic: false,
        },
      };
    }

    // ── PEDAGOGICAL_ADVICE ────────────────────────────────────────────────────
    if (flowIntent === 'PEDAGOGICAL_ADVICE') {
      if (input.conversationMemory) {
        input.conversationMemory.taskState = 'PAUSED_ASSIGNMENT_TASK';
        input.conversationMemory.pausedAssignmentRequirements = activeReqs ? { ...activeReqs } : null;
      }
      return {
        capability: 'QUESTION',
        confidence: 'high',
        resolvedRole: role,
        resolvedMentions,
        emotionalState,
        hasEmotionalDistress: false,
        hasTaskIntent: false,
        isMixedIntent: false,
        minContextRequirements: ['none'],
        requiresLlm: true,
        diagnostics: {
          chosenCapability: 'QUESTION',
          confidence: 'high',
          routingLatencyMs: Date.now() - startTime,
          decisionReason: 'Pedagogical advice question during assignment flow — paused task and provided guidance',
          isDeterministic: false,
        },
      };
    }

    // ── RECOMMENDATION ───────────────────────────────────────────────────────
    if (flowIntent === 'RECOMMENDATION' && arbitrationResult?.recommendationText) {
      // Requirements state is PRESERVED — we just answer with a recommendation,
      // then follow up with the same question we were asking.
      const chips = arbitrationResult.recommendationChips || [];
      const deterministicResponse = chips.length > 0
        ? `${arbitrationResult.recommendationText}\n\n<ACTION_PAYLOAD> ${JSON.stringify({ chips, pendingField: activeReqs?.pendingField || 'type' })} </ACTION_PAYLOAD>`
        : arbitrationResult.recommendationText;

      return {
        capability: 'ASSIGNMENT_GENERATION',
        confidence: 'high',
        resolvedRole: role,
        resolvedMentions,
        emotionalState,
        hasEmotionalDistress: false,
        hasTaskIntent: true,
        isMixedIntent: false,
        clarificationRequired: false,
        clarificationChips: chips.length > 0 ? chips : undefined,
        deterministicResponse,
        minContextRequirements: ['none'],
        requiresLlm: false,
        diagnostics: {
          chosenCapability: 'ASSIGNMENT_GENERATION',
          confidence: 'high',
          routingLatencyMs: Date.now() - startTime,
          decisionReason: 'Recommendation request during generation flow — responded with contextual advice',
          isDeterministic: true,
        },
      };
    }

    // ── EXPLANATION ──────────────────────────────────────────────────────────
    if (flowIntent === 'EXPLANATION') {
      const topic = arbitrationResult?.explanationTopic;
      const { text: explText, followUpChips } = buildFormatExplanation(topic, activeReqs);
      const deterministicResponse = followUpChips.length > 0
        ? `${explText}\n\n<ACTION_PAYLOAD> ${JSON.stringify({ chips: followUpChips, pendingField: activeReqs?.pendingField || 'type' })} </ACTION_PAYLOAD>`
        : explText;

      return {
        capability: 'EXPLANATION',
        confidence: 'high',
        resolvedRole: role,
        resolvedMentions,
        emotionalState,
        hasEmotionalDistress: false,
        hasTaskIntent: false,
        isMixedIntent: false,
        // Pass chips so the UI can render them after the explanation
        clarificationChips: followUpChips.length > 0 ? followUpChips : undefined,
        deterministicResponse,
        minContextRequirements: ['none'],
        requiresLlm: false,
        diagnostics: {
          chosenCapability: 'EXPLANATION',
          confidence: 'high',
          routingLatencyMs: Date.now() - startTime,
          decisionReason: `Explanation request during generation flow for: ${topic || 'format'}`,
          isDeterministic: true,
        },
      };
    }

    // ── QUESTION (general knowledge side question) ────────────────────────────
    if (flowIntent === 'QUESTION') {
      if (input.conversationMemory) {
        input.conversationMemory.taskState = 'PAUSED_ASSIGNMENT_TASK';
        input.conversationMemory.pausedAssignmentRequirements = activeReqs ? { ...activeReqs } : null;
      }
      return {
        capability: 'QUESTION',
        confidence: 'high',
        resolvedRole: role,
        resolvedMentions,
        emotionalState,
        hasEmotionalDistress,
        hasTaskIntent: false,
        isMixedIntent: false,
        minContextRequirements: ['none'],
        requiresLlm: true,
        diagnostics: {
          chosenCapability: 'QUESTION',
          confidence: 'high',
          routingLatencyMs: Date.now() - startTime,
          decisionReason: 'General knowledge question during generation flow — answered without touching state',
          isDeterministic: false,
        },
      };
    }

    // ── SMALL TALK ───────────────────────────────────────────────────────────
    if (flowIntent === 'SMALL_TALK') {
      // Acknowledge warmly, then re-emit the pending question
      // We do this by falling through to the requirements state machine
      // which will re-ask the pending field.
    }

    // ── NORMAL_CHAT (conversational or general lesson assistance) ────────────
    if (flowIntent === 'NORMAL_CHAT') {
      if (input.conversationMemory) {
        input.conversationMemory.taskState = 'PAUSED_ASSIGNMENT_TASK';
        input.conversationMemory.pausedAssignmentRequirements = activeReqs ? { ...activeReqs } : null;
      }
      return {
        capability: 'CHAT',
        confidence: 'high',
        resolvedRole: role,
        resolvedMentions,
        emotionalState,
        hasEmotionalDistress,
        hasTaskIntent: false,
        isMixedIntent: false,
        minContextRequirements: ['none'],
        requiresLlm: true,
        diagnostics: {
          chosenCapability: 'CHAT',
          confidence: 'high',
          routingLatencyMs: Date.now() - startTime,
          decisionReason: 'Conversational help or lesson guidance during generation flow — preserved task state',
          isDeterministic: false,
        },
      };
    }

    // ── OTHER (e.g. ASSIGNMENT_EDIT command during flow) ──────────────────────
    if (flowIntent === 'OTHER' && !isExplicitGenerationIntent) {
      // Do not hijack with generation flow; fall through to subsequent routes (e.g. Route 7 ASSIGNMENT_EDIT)
      // Requirements in conversationMemory remain intact
    } else {
    // ── REQUIREMENT_VALUE / MULTI_REQUIREMENT_UPDATE / CORRECTION / SMALL_TALK / NEW_TASK ──
    // All of these reach the state machine.
    if (input.conversationMemory) {
      input.conversationMemory.taskState = 'ACTIVE_ASSIGNMENT_TASK';
      input.conversationMemory.activeTaskType = 'ASSIGNMENT_GENERATION';
      input.conversationMemory.pausedAssignmentRequirements = null;
    }

    const rawActiveClassId = input.activeClassId ||
      (targetEntityType === 'class' ? targetEntityId : null) ||
      null;
    const activeClassId = (rawActiveClassId && !isAllClassesSentinel(rawActiveClassId))
      ? rawActiveClassId
      : null;

    // For NEW_TASK: reset to null so state machine starts fresh
    const previousRequirements =
      flowIntent === 'NEW_TASK' ? null : (input.conversationMemory?.assignmentRequirements || currentRequirements || null);

    const evalResult = processAssignmentRequirements({
      userInput: cleanText,
      previousRequirements,
      authorizedClasses: input.authorizedClasses as any,
      activeClassId,
    });

    if (input.conversationMemory) {
      input.conversationMemory.assignmentRequirements = evalResult.state;
      input.conversationMemory.activeGoal = 'ASSIGNMENT_GENERATION';
      if (evalResult.state.classId) {
        input.conversationMemory.activeEntityId = evalResult.state.classId;
      }
    }

    if (!evalResult.isReady) {
      // Determine the natural clarification prompt text.
      // For SMALL_TALK: add a warm prefix acknowledgment.
      let promptText = evalResult.prompt || 'What class should this be for?';

      if (flowIntent === 'SMALL_TALK') {
        // Warm acknowledgment + re-ask, no duplication
        // Just keep the prompt as-is; UI will show the warm context naturally.
      }

      // Chips are passed separately and attached via ACTION_PAYLOAD for clean UI rendering.
      const chips = evalResult.chips || [];
      const deterministicResponse = chips.length > 0
        ? `${promptText}\n\n<ACTION_PAYLOAD> ${JSON.stringify({ chips, pendingField: evalResult.state.pendingField })} </ACTION_PAYLOAD>`
        : promptText;

      // Only class clarification is a hard block (clarificationRequired=true).
      const isClassClarification = evalResult.state.pendingField === 'class';

      return {
        capability: 'ASSIGNMENT_GENERATION',
        confidence: 'high',
        resolvedRole: role,
        resolvedMentions,
        targetEntityId: evalResult.state.classId || null,
        targetEntityType: evalResult.state.classId ? 'class' : null,
        targetEntityLabel: evalResult.state.className || null,
        targetQuestionPosition: null,
        targetQuestionId: null,
        emotionalState,
        hasEmotionalDistress: false,
        hasTaskIntent: true,
        isMixedIntent: false,
        clarificationRequired: isClassClarification,
        clarificationPrompt: isClassClarification ? evalResult.prompt : undefined,
        // ALWAYS pass chips separately so UI renders them as interactive chips,
        // not duplicated inside a text list.
        clarificationChips: chips.length > 0 ? chips : undefined,
        minContextRequirements: ['none'],
        requiresLlm: false,
        deterministicResponse,
        diagnostics: {
          chosenCapability: 'ASSIGNMENT_GENERATION',
          confidence: 'high',
          routingLatencyMs: Date.now() - startTime,
          decisionReason: `Teacher assignment generation clarifying: ${evalResult.state.pendingField || 'missing parameter'} (arbitrated: ${flowIntent})`,
          isDeterministic: true,
        },
      };
    }

    const deterministicResponse = `${evalResult.prompt}\n\n<ACTION_PAYLOAD> ${JSON.stringify(evalResult.actionPayload)} </ACTION_PAYLOAD>`;

    return {
      capability: 'ASSIGNMENT_GENERATION',
      confidence: 'high',
      resolvedRole: role,
      resolvedMentions,
      targetEntityId: evalResult.state.classId || null,
      targetEntityType: evalResult.state.classId ? 'class' : null,
      targetEntityLabel: evalResult.state.className || null,
      targetQuestionPosition: null,
      targetQuestionId: null,
      emotionalState,
      hasEmotionalDistress: false,
      hasTaskIntent: true,
      isMixedIntent: false,
      clarificationRequired: false,
      minContextRequirements: ['none'],
      requiresLlm: false,
      deterministicResponse,
      diagnostics: {
        chosenCapability: 'ASSIGNMENT_GENERATION',
        confidence: 'high',
        routingLatencyMs: Date.now() - startTime,
        decisionReason: 'Teacher assignment generation requirements complete and ready',
        isDeterministic: true,
      },
    };
    }
  }

  // Route 4: Learner Intelligence Queries
  const isLearnerQuery =
    (role === 'student' && LEARNER_STUDENT_QUERY_PATTERN.test(cleanLower)) ||
    (role === 'teacher' && LEARNER_TEACHER_QUERY_PATTERN.test(cleanLower)) ||
    (role === 'parent' && LEARNER_PARENT_QUERY_PATTERN.test(cleanLower));

  if (isLearnerQuery) {
    return {
      capability: 'LEARNER_INTELLIGENCE',
      confidence: 'high',
      resolvedRole: role,
      resolvedMentions,
      targetEntityId,
      targetEntityType,
      targetQuestionPosition: effectiveQPos,
      targetQuestionId: effectiveQId,
      emotionalState,
      hasEmotionalDistress,
      hasTaskIntent: true,
      isMixedIntent: false,
      minContextRequirements: ['learner_profile'],
      requiresLlm: true,
      diagnostics: {
        chosenCapability: 'LEARNER_INTELLIGENCE',
        confidence: 'high',
        routingLatencyMs: Date.now() - startTime,
        decisionReason: 'Learner evidence/profile query identified',
        isDeterministic: false,
      },
    };
  }

  // Route 5: Low-Confidence / Ambiguous Question Change ("Change Q4", "Fix Q4", "Edit Q4")
  const ambiguousEditMatch = cleanLower.match(/^(?:change|edit|modify|update|fix)\s+(?:question\s+|q|#)?\s*(\d+)\s*\.?$/i);
  if (ambiguousEditMatch) {
    const qNum = parseInt(ambiguousEditMatch[1], 10);
    const validQ = questions.length === 0 || (qNum >= 1 && qNum <= questions.length);

    if (validQ) {
      return {
        capability: 'ASSIGNMENT_EDIT',
        confidence: 'low',
        resolvedRole: role,
        resolvedMentions,
        targetQuestionPosition: qNum,
        targetQuestionId: questions.length >= qNum ? questions[qNum - 1].id : null,
        emotionalState,
        hasEmotionalDistress: false,
        hasTaskIntent: true,
        isMixedIntent: false,
        clarificationRequired: true,
        clarificationPrompt: `What would you like to change in Question ${qNum}: the wording, difficulty, or answer choices?`,
        clarificationChips: [
          `Make Q${qNum} easier`,
          `Fix Q${qNum} wording`,
          `Change Q${qNum} answer choices`,
          `Change Q${qNum} question type`,
        ],
        deterministicResponse: `What would you like to change in Question ${qNum}: the wording, difficulty, or answer choices?`,
        minContextRequirements: ['assignment_state'],
        requiresLlm: false,
        diagnostics: {
          chosenCapability: 'ASSIGNMENT_EDIT',
          confidence: 'low',
          routingLatencyMs: Date.now() - startTime,
          decisionReason: 'Ambiguous question modification command requires targeted clarification',
          isDeterministic: true,
        },
      };
    } else {
      return {
        capability: 'ASSIGNMENT_EDIT',
        confidence: 'low',
        resolvedRole: role,
        resolvedMentions,
        targetQuestionPosition: qNum,
        emotionalState,
        hasEmotionalDistress: false,
        hasTaskIntent: true,
        isMixedIntent: false,
        clarificationRequired: true,
        clarificationPrompt: `This assignment has ${questions.length} question${questions.length !== 1 ? 's' : ''}. Which question did you mean?`,
        clarificationChips: questions.slice(0, 4).map((_, i) => `Question ${i + 1}`),
        deterministicResponse: `This assignment has ${questions.length} question${questions.length !== 1 ? 's' : ''}. Which question did you mean?`,
        minContextRequirements: ['assignment_state'],
        requiresLlm: false,
        diagnostics: {
          chosenCapability: 'ASSIGNMENT_EDIT',
          confidence: 'low',
          routingLatencyMs: Date.now() - startTime,
          decisionReason: 'Out-of-range question index requires clarification',
          isDeterministic: true,
        },
      };
    }
  }

  // Route 6: Mixed Requests (e.g. "Q4 is confusing. Can you explain why, and then make it easier?")
  const hasExplainIntent = /\b(explain|why|tell me why|what does|how does)\b/i.test(cleanLower);
  const hasEditIntent = ASSIGNMENT_MUTATION_PATTERNS.some(p => p.test(cleanLower)) || /\b(make it easier|make it harder|fix it)\b/i.test(cleanLower);

  if (hasExplainIntent && hasEditIntent && (effectiveQPos || effectiveQId)) {
    return {
      capability: role === 'teacher' ? 'ASSIGNMENT_EDIT' : 'EXPLANATION',
      confidence: 'high',
      resolvedRole: role,
      resolvedMentions,
      targetQuestionPosition: effectiveQPos,
      targetQuestionId: effectiveQId,
      emotionalState,
      hasEmotionalDistress,
      hasTaskIntent: true,
      isMixedIntent: true,
      mixedIntents: ['EXPLANATION', 'ASSIGNMENT_EDIT'],
      minContextRequirements: ['assignment_state'],
      requiresLlm: true,
      diagnostics: {
        chosenCapability: role === 'teacher' ? 'ASSIGNMENT_EDIT' : 'EXPLANATION',
        confidence: 'high',
        routingLatencyMs: Date.now() - startTime,
        decisionReason: 'Mixed intent: explanation + staged modification',
        isDeterministic: false,
      },
    };
  }

  // Route 7: Assignment Mutations (Teachers only)
  const isMutation = ASSIGNMENT_MUTATION_PATTERNS.some(p => p.test(cleanLower));
  if (isMutation) {
    if (role !== 'teacher') {
      // Security: Students and parents cannot mutate assignments
      return {
        capability: 'QUESTION',
        confidence: 'high',
        resolvedRole: role,
        resolvedMentions,
        targetQuestionPosition: effectiveQPos,
        targetQuestionId: effectiveQId,
        emotionalState,
        hasEmotionalDistress,
        hasTaskIntent: true,
        isMixedIntent: false,
        deterministicResponse: `I can't change the official assignment questions from a student or parent account, but I'm happy to help explain Question ${effectiveQPos || ''} or guide you step by step!`,
        minContextRequirements: ['none'],
        requiresLlm: false,
        diagnostics: {
          chosenCapability: 'QUESTION',
          confidence: 'high',
          routingLatencyMs: Date.now() - startTime,
          decisionReason: 'Non-teacher role attempted assignment mutation — redirected safely to guidance',
          isDeterministic: true,
        },
      };
    }

    return {
      capability: 'ASSIGNMENT_EDIT',
      confidence: 'high',
      resolvedRole: role,
      resolvedMentions,
      targetQuestionPosition: effectiveQPos,
      targetQuestionId: effectiveQId,
      emotionalState,
      hasEmotionalDistress,
      hasTaskIntent: true,
      isMixedIntent: false,
      minContextRequirements: ['assignment_state'],
      requiresLlm: true,
      diagnostics: {
        chosenCapability: 'ASSIGNMENT_EDIT',
        confidence: 'high',
        routingLatencyMs: Date.now() - startTime,
        decisionReason: 'Teacher assignment edit command matched',
        isDeterministic: false,
      },
    };
  }

  // Route 8: Game Editing Commands
  if (GAME_EDIT_PATTERN.test(cleanLower)) {
    if (role !== 'teacher') {
      return {
        capability: 'QUESTION',
        confidence: 'high',
        resolvedRole: role,
        resolvedMentions,
        emotionalState,
        hasEmotionalDistress,
        hasTaskIntent: false,
        isMixedIntent: false,
        deterministicResponse: "Only teachers can modify game mechanics or scoring rules for assignments. Let me know if you want tips on playing!",
        minContextRequirements: ['none'],
        requiresLlm: false,
        diagnostics: {
          chosenCapability: 'QUESTION',
          confidence: 'high',
          routingLatencyMs: Date.now() - startTime,
          decisionReason: 'Non-teacher role attempted game edit',
          isDeterministic: true,
        },
      };
    }

    return {
      capability: 'GAME_EDIT',
      confidence: 'high',
      resolvedRole: role,
      resolvedMentions,
      emotionalState,
      hasEmotionalDistress,
      hasTaskIntent: true,
      isMixedIntent: false,
      minContextRequirements: ['assignment_state'],
      requiresLlm: true,
      diagnostics: {
        chosenCapability: 'GAME_EDIT',
        confidence: 'high',
        routingLatencyMs: Date.now() - startTime,
        decisionReason: 'Game edit command matched',
        isDeterministic: false,
      },
    };
  }

  // Route 9: Assignment Review Queries
  const isReview = ASSIGNMENT_REVIEW_PATTERNS.some(p => p.test(cleanLower));
  if (isReview) {
    return {
      capability: 'ASSIGNMENT_REVIEW',
      confidence: 'high',
      resolvedRole: role,
      resolvedMentions,
      targetQuestionPosition: effectiveQPos,
      targetQuestionId: effectiveQId,
      emotionalState,
      hasEmotionalDistress,
      hasTaskIntent: true,
      isMixedIntent: false,
      minContextRequirements: ['assignment_review'],
      requiresLlm: true,
      diagnostics: {
        chosenCapability: 'ASSIGNMENT_REVIEW',
        confidence: 'high',
        routingLatencyMs: Date.now() - startTime,
        decisionReason: 'Assignment review query matched',
        isDeterministic: false,
      },
    };
  }

  // Route 10: Follow-up Commands ("Do the same to Q6", "Fix it", "Why?")
  if (followUp.isFollowUp) {
    return {
      capability: 'FOLLOW_UP',
      confidence: 'high',
      resolvedRole: role,
      resolvedMentions,
      targetQuestionPosition: effectiveQPos,
      targetQuestionId: effectiveQId,
      emotionalState,
      hasEmotionalDistress,
      hasTaskIntent: true,
      isMixedIntent: false,
      followUpResolution: followUp,
      minContextRequirements: ['assignment_state'],
      requiresLlm: true,
      diagnostics: {
        chosenCapability: 'FOLLOW_UP',
        confidence: 'high',
        routingLatencyMs: Date.now() - startTime,
        decisionReason: 'Follow-up or pronoun resolution identified',
        isDeterministic: false,
      },
    };
  }

  // Route 11: General Pedagogical Questions (Photosynthesis, Newton's laws, Fractions)
  if (GENERAL_KNOWLEDGE_PATTERN.test(cleanLower) || (words.length >= 3 && /^(?:what|why|how|who|where)\s+(?:is|are|was|were|do|does)/i.test(cleanLower) && !cleanLower.includes('assignment') && !cleanLower.includes('question') && !cleanLower.includes('quiz'))) {
    return {
      capability: 'QUESTION',
      confidence: 'high',
      resolvedRole: role,
      resolvedMentions,
      emotionalState,
      hasEmotionalDistress,
      hasTaskIntent: true,
      isMixedIntent: false,
      minContextRequirements: ['none'],
      requiresLlm: true,
      diagnostics: {
        chosenCapability: 'QUESTION',
        confidence: 'high',
        routingLatencyMs: Date.now() - startTime,
        decisionReason: 'General knowledge / pedagogical question — minimal context applied',
        isDeterministic: false,
      },
    };
  }

  // Route 12: Emotional + Task Support
  if (hasEmotionalDistress && hasTaskIntent) {
    return {
      capability: 'EMOTIONAL_TASK_SUPPORT',
      confidence: 'high',
      resolvedRole: role,
      resolvedMentions,
      targetQuestionPosition: effectiveQPos,
      targetQuestionId: effectiveQId,
      emotionalState,
      hasEmotionalDistress: true,
      hasTaskIntent: true,
      isMixedIntent: false,
      minContextRequirements: effectiveQPos ? ['assignment_state'] : ['none'],
      requiresLlm: true,
      diagnostics: {
        chosenCapability: 'EMOTIONAL_TASK_SUPPORT',
        confidence: 'high',
        routingLatencyMs: Date.now() - startTime,
        decisionReason: 'Emotional distress accompanied by task intent — empathy and task coexisting',
        isDeterministic: false,
      },
    };
  }

  // Fallback Route: Natural Pedagogical Chat
  return {
    capability: 'CHAT',
    confidence: 'medium',
    resolvedRole: role,
    resolvedMentions,
    targetQuestionPosition: effectiveQPos,
    targetQuestionId: effectiveQId,
    emotionalState,
    hasEmotionalDistress,
    hasTaskIntent,
    isMixedIntent: false,
    minContextRequirements: ['none'],
    requiresLlm: true,
    diagnostics: {
      chosenCapability: 'CHAT',
      confidence: 'medium',
      routingLatencyMs: Date.now() - startTime,
      decisionReason: 'Standard natural conversational fallback',
      isDeterministic: false,
    },
  };
}
