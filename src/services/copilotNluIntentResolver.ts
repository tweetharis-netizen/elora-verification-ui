/**
 * src/services/copilotNluIntentResolver.ts
 *
 * NLU Intent Resolver for Assignment Studio Copilot.
 *
 * Replaces the regex-based detectCopilotIntent() as the primary routing layer.
 * Uses a single, fast LLM call with the compact assignment context to classify
 * the teacher's request into one of five typed resolution states:
 *
 *   - 'edit'                → route to generateAssignmentActions()
 *   - 'clarification_needed' → show clarification card with chips
 *   - 'analysis'            → route to copilotAssignmentFeedbackService
 *   - 'unsupported'         → show graceful explanation
 *   - 'chat'                → fall through to generic pedagogical LLM response
 *
 * Guarantees:
 *   - Never mutates assignment state
 *   - Returns a safe fallback on any LLM/parse error
 *   - Supports AbortSignal for cancellation
 *   - Supports customLlmCaller for testing
 */

import type { AssignmentCopilotContext, NluIntentResolution, CopilotGoal } from './copilotAssignmentTypes';
import { serializeAssignmentCopilotContext } from './assignmentCopilotContext';
import { callEloraCopilot } from '../lib/api/eloraCopilotClient';
import type { CopilotConversationMemory } from './copilotConversationMemory';
import { buildMemoryContextHint } from './copilotConversationMemory';
import {
  resolveQuestionReference,
  extractQuestionReferencesFromText,
} from './assignmentQuestionReferenceResolver';
import { reviewAssignment, reviewQuestion } from './copilotAssignmentReviewEngine';

export interface ResolveIntentInput {
  message: string;
  context: AssignmentCopilotContext;
  /** If set, the Copilot has a specific question pre-selected (1-based position) */
  activeQuestionPosition?: number | null;
  /** Optional: multi-turn conversation memory */
  conversationMemory?: CopilotConversationMemory | null;
  signal?: AbortSignal;
  customLlmCaller?: (payload: { systemPrompt: string; userPrompt: string; signal?: AbortSignal }) => Promise<string>;
}

// ── System Prompt ────────────────────────────────────────────────────────────

function buildNluSystemPrompt(): string {
  return `You are Elora NLU, the intent classification layer for an AI-powered assignment editor.

Your ONLY job is to classify the teacher's request and return a structured JSON object.
Do NOT generate the actual changes. Do NOT write questions. Do NOT modify anything.

CLASSIFICATION RULES:

1. "edit" — The teacher wants to modify the assignment in any of these ways:
   - Add / remove / rewrite / improve / simplify / make harder or easier questions
   - Change question type (e.g. multiple choice → open ended)
   - Add / change / remove answers, options, distractors, explanations, hints
   - Move or reorder questions
   - Change title, description, instructions, objectives, difficulty level, duration
   - Add new questions on a specific topic
   - Mass operations ("make all questions harder", "add explanations to every question")
   - Compound requests combining multiple edit operations
   
2. "clarification_needed" — The request is too vague to safely act on:
   - "Change question 4" with no indication of WHAT to change
   - "Fix it" with no context about which question or what is wrong
   - Reference to a question that doesn't exist
   - Truly ambiguous intent where guessing would likely produce the wrong result
   
   IMPORTANT: Do NOT ask for clarification if the request is clear enough to proceed.
   Examples that should be "edit" not clarification:
   - "Make question 3 easier" → clear edit
   - "Add an answer to question 1" → clear edit
   - "Make the assignment more challenging" → clear edit (assignment-wide)
   - "Add explanations to all questions" → clear edit
   
3. "analysis" — The teacher wants Elora to review or analyse the assignment:
   - "How is this assignment?"
   - "Review my assignment"
   - "Find weak questions"
   - "Check the answer keys"
   - "Is the coverage good?"
   - "What could be improved?"
   - "Are the questions repetitive?"
   - "Rate this assignment"
   
4. "unsupported" — The request is explicitly asking for something Copilot cannot do:
   - Changing the scoring system or grading scale
   - Publishing or distributing the assignment
   - Adding students to a class
   - Creating rubrics for external systems
   - Anything requiring permissions Copilot doesn't have
   
5. "chat" — General pedagogical conversation not related to editing this assignment:
   - "What is photosynthesis?"
   - "Can you explain the Pythagorean theorem?"
   - "How should I teach fractions?"

CONFIDENCE LEVELS (for "edit" only):
- "high": The request clearly specifies what to change and on which question(s) or the whole assignment
- "medium": The request is actionable but you're making a reasonable interpretation; state it
- "low": You can proceed but the scope is broad — flag it and Elora should explain what it will do

OUTPUT FORMAT — Return ONLY a valid JSON object, no other text:

For edit (high confidence):
{"status":"edit","confidence":"high"}

For edit (with constraints explicitly requested by the teacher, e.g. "but keep it under 20 mins" or "preserve answers"):
{"status":"edit","confidence":"high","constraints":["under 20 minutes","preserve answers"]}

For edit (medium confidence, with interpretation):
{"status":"edit","confidence":"medium","interpretation":"I'll interpret this as making all multiple choice questions harder by replacing obvious distractors"}

For clarification_needed:
{"status":"clarification_needed","question":"What would you like to change about Question 4?","chips":["Wording","Difficulty","Answer","Question type"]}

For analysis:
{"status":"analysis","analysisType":"review"}
(analysisType options: "review" | "find_weak" | "check_coverage" | "general")

For unsupported:
{"status":"unsupported","explanation":"I can't change the scoring system from Copilot yet, but I can modify the questions, answer keys, and instructions."}

For chat:
{"status":"chat"}`;
}

function buildNluUserPrompt(input: ResolveIntentInput): string {
  const { message, context, activeQuestionPosition, conversationMemory } = input;
  const serialized = serializeAssignmentCopilotContext(context);
  const questionCtx = activeQuestionPosition != null && activeQuestionPosition > 0
    ? `\nACTIVE CONTEXT: The teacher has Question ${activeQuestionPosition} selected in the editor.`
    : '';
  const memoryHint = buildMemoryContextHint(conversationMemory);
  const memorySection = memoryHint ? `\n${memoryHint}\n` : '';

  return `${serialized}${questionCtx}${memorySection}
=== TEACHER MESSAGE ===
"${message}"

Classify this request and return ONLY the JSON object:`;
}

// ── JSON Extraction ───────────────────────────────────────────────────────────

function extractNluJson(rawText: string): NluIntentResolution | null {
  if (!rawText || typeof rawText !== 'string') return null;

  const trimmed = rawText.trim();

  // Try markdown code block first
  const codeBlockMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = codeBlockMatch ? codeBlockMatch[1].trim() : trimmed;

  // Find JSON object boundaries
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) return null;

  try {
    const parsed = JSON.parse(candidate.substring(firstBrace, lastBrace + 1));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;

    const status = parsed.status;
    if (typeof status !== 'string') return null;

    switch (status) {
      case 'edit': {
        const confidence = parsed.confidence === 'high' || parsed.confidence === 'medium' || parsed.confidence === 'low'
          ? parsed.confidence
          : 'medium';
        const interpretation = typeof parsed.interpretation === 'string' ? parsed.interpretation : undefined;
        let goal: CopilotGoal | undefined = undefined;
        if (Array.isArray(parsed.constraints) && parsed.constraints.length > 0) {
          goal = {
            requestType: 'CHANGE',
            scope: 'ASSIGNMENT',
            targetQuestionIds: null,
            referenceType: 'ALL',
            constraints: parsed.constraints.filter((c: unknown) => typeof c === 'string'),
          };
        }
        return { status: 'edit', confidence, interpretation, goal };
      }
      case 'clarification_needed': {
        const question = typeof parsed.question === 'string' && parsed.question.trim()
          ? parsed.question.trim()
          : 'What would you like to change?';
        const chips = Array.isArray(parsed.chips)
          ? parsed.chips.filter((c: unknown) => typeof c === 'string').slice(0, 4)
          : [];
        return { status: 'clarification_needed', question, chips };
      }
      case 'analysis': {
        const validTypes = ['review', 'find_weak', 'check_coverage', 'general'];
        const analysisType = validTypes.includes(parsed.analysisType) ? parsed.analysisType : 'general';
        return { status: 'analysis', analysisType };
      }
      case 'unsupported': {
        const explanation = typeof parsed.explanation === 'string' && parsed.explanation.trim()
          ? parsed.explanation.trim()
          : "I can't do that from Copilot, but I can help you modify questions, answers, and assignment metadata.";
        return { status: 'unsupported', explanation };
      }
      case 'chat': {
        return { status: 'chat' };
      }
      case 'undo': {
        return { status: 'undo' };
      }
      case 'explain': {
        return { status: 'explain' };
      }
      case 'correction': {
        return { status: 'correction' };
      }
      default:
        return null;
    }
  } catch {
    return null;
  }
}

// ── Goal Resolution ───────────────────────────────────────────────────────────

/**
 * Pure deterministic mapping from user message + context + memory to a structured CopilotGoal.
 */
export function resolveGoal(
  message: string,
  context: AssignmentCopilotContext,
  conversationMemory?: CopilotConversationMemory | null,
  activeQuestionPosition?: number | null
): CopilotGoal {
  const text = (message || '').trim().toLowerCase();
  const questions = context?.questions || [];

  // 1. Request Type
  let requestType: CopilotGoal['requestType'] = 'CHANGE';
  if (/^(undo|revert)\b/i.test(text)) {
    requestType = 'UNDO';
  } else if (/^(what\s+did\s+you\s+change|what\s+changed|what\s+did\s+you\s+do|explain|why\s+is\b)/i.test(text)) {
    requestType = 'EXPLAIN';
  } else if (
    /^(review|check|assess|evaluate|analyse|analyze|how\s+is|what\s+could\s+be\s+better|what\s+would\s+you\s+improve|make\s+it\s+better|rate\b|are\s+any|is\s+(?:q|question).*too|does\s+this\s+cover)/i.test(text)
  ) {
    requestType = 'ANALYZE';
  } else if (/^(change|edit|modify)\s+(?:question\s+|q|#)?\s*\d+\s*\.?$/i.test(text)) {
    requestType = 'CLARIFY';
  } else if (/^(thanks|thank you|ok|okay|cool|great|hello|hi)\b/i.test(text) && text.split(/\s+/).length <= 3) {
    requestType = 'CHAT';
  }

  // 2. Relative references: e.g. "last two questions", "last 2 questions", "last three questions"
  const relativeMatch = text.match(/\b(?:the\s+)?last\s+(two|three|four|five|\d+)\s+questions?\b/i);
  if (relativeMatch) {
    const rawCount = relativeMatch[1].toLowerCase();
    const wordMap: Record<string, number> = { two: 2, three: 3, four: 4, five: 5 };
    const count = wordMap[rawCount] || parseInt(rawCount, 10) || 1;
    const sliced = questions.slice(-count);
    return {
      requestType,
      scope: 'QUESTION',
      targetQuestionIds: sliced.map((q) => q.id),
      referenceType: 'RELATIVE',
    };
  }

  // 3. "Do the same to Q{N}"
  const sameToMatch = text.match(/\b(?:do\s+the\s+same|same\s+thing|apply\s+the\s+same)\s+(?:to|for|on)\s+(?:question|q|#)?\s*(\d+)\b/i);
  if (sameToMatch) {
    const qNum = parseInt(sameToMatch[1], 10);
    const resolved = resolveQuestionReference(String(qNum), questions);
    return {
      requestType: 'CHANGE',
      scope: 'QUESTION',
      targetQuestionIds: resolved ? [resolved.questionId] : [],
      referenceType: 'EXPLICIT',
    };
  }

  // 4. "No, I meant Q{N}"
  const correctionMatch = text.match(/^(?:no[,\s]+(?:i\s+meant\s+)?|actually[,\s]+(?:i\s+meant\s+)?)(?:question|q|#)?\s*(\d+)/i);
  if (correctionMatch) {
    const qNum = parseInt(correctionMatch[1], 10);
    const resolved = resolveQuestionReference(String(qNum), questions);
    return {
      requestType: 'CHANGE',
      scope: 'QUESTION',
      targetQuestionIds: resolved ? [resolved.questionId] : [],
      referenceType: 'EXPLICIT',
    };
  }

  // 5. "All questions"
  if (/\ball\s+questions\b/i.test(text)) {
    return {
      requestType,
      scope: 'ASSIGNMENT',
      targetQuestionIds: questions.map((q) => q.id),
      referenceType: 'ALL',
    };
  }

  // 6. Explicit question references ("Q4", "question 1", "first question")
  const extracted = extractQuestionReferencesFromText(text, questions);
  if (extracted.length > 0) {
    return {
      requestType,
      scope: 'QUESTION',
      targetQuestionIds: extracted.map((e) => e.questionId),
      referenceType: 'EXPLICIT',
    };
  }

  // 7. Pronouns ("it", "that", "those", "this") referencing previous action or active question
  if (/\b(it|that|those|this\s+question|this)\b/i.test(text)) {
    if (context?.selectedQuestion) {
      return {
        requestType,
        scope: 'QUESTION',
        targetQuestionIds: [context.selectedQuestion.id],
        referenceType: 'PRONOUN',
      };
    }
    if (activeQuestionPosition && activeQuestionPosition > 0 && activeQuestionPosition <= questions.length) {
      return {
        requestType,
        scope: 'QUESTION',
        targetQuestionIds: [questions[activeQuestionPosition - 1].id],
        referenceType: 'PRONOUN',
      };
    }
    if (conversationMemory?.lastAppliedTargetIds && conversationMemory.lastAppliedTargetIds.length > 0) {
      return {
        requestType,
        scope: 'PREVIOUS_ACTION',
        targetQuestionIds: [...conversationMemory.lastAppliedTargetIds],
        referenceType: 'PRONOUN',
      };
    }
  }

  // 8. Assignment-level requests (adding questions, setting title, overall review)
  if (
    /\b(add\s+(?:two|\d+|a|some)\s+questions?|title|description|instructions?|subject|level|rubric|overall)\b/i.test(text) ||
    requestType === 'ANALYZE'
  ) {
    return {
      requestType,
      scope: 'ASSIGNMENT',
      targetQuestionIds: null,
      referenceType: 'ALL',
    };
  }

  // 9. If active question is selected
  if (activeQuestionPosition && activeQuestionPosition > 0 && activeQuestionPosition <= questions.length) {
    return {
      requestType,
      scope: 'QUESTION',
      targetQuestionIds: [questions[activeQuestionPosition - 1].id],
      referenceType: 'ORDINAL',
    };
  }

  return {
    requestType,
    scope: 'ASSIGNMENT',
    targetQuestionIds: null,
    referenceType: 'ALL',
  };
}

// ── Deterministic Pre-Screen ──────────────────────────────────────────────────

/**
 * Fast deterministic pre-screen to avoid LLM call for clear-cut cases.
 * Returns a resolution immediately for obvious patterns, or null to proceed to LLM.
 */
export function deterministicPreScreen(
  message: string,
  context: AssignmentCopilotContext,
  activeQuestionPosition?: number | null,
  conversationMemory?: CopilotConversationMemory | null
): NluIntentResolution | null {
  const text = message.trim().toLowerCase();

  // 1. Undo
  if (/^(undo|undo that|revert|revert that|undo last change|undo changes|revert changes)\b/i.test(text)) {
    return { status: 'undo' };
  }

  // 2. Explain
  if (
    /^(what\s+did\s+you\s+change|what\s+changed|what\s+did\s+you\s+do|explain\s+(your\s+|the\s+)?changes?|why\s+did\s+you\s+change\s+that)\b/i.test(text)
  ) {
    return {
      status: 'explain',
      targetQuestionIds: conversationMemory?.lastAppliedTargetIds || [],
    };
  }

  // 2b. Question-specific explain ("Why is Q4 weak?")
  const whyWeakMatch = text.match(/^(?:why\s+is|explain\s+why)\s+(?:question\s+|q|#)?\s*(\d+)\s+(?:weak|bad|poor|flagged|an\s+issue)/i);
  if (whyWeakMatch) {
    const qNum = parseInt(whyWeakMatch[1], 10);
    const resolved = resolveQuestionReference(String(qNum), context.questions);
    return {
      status: 'explain',
      targetQuestionIds: resolved ? [resolved.questionId] : [],
    };
  }

  // 3. Correction ("No, I meant Q5")
  const correctionMatch = text.match(/^(?:no[,\s]+(?:i\s+meant\s+)?|actually[,\s]+(?:i\s+meant\s+)?)(?:question\s+|q|#)?\s*(\d+)/i);
  if (correctionMatch) {
    const qNum = parseInt(correctionMatch[1], 10);
    const resolved = resolveQuestionReference(String(qNum), context.questions);
    return {
      status: 'correction',
      targetQuestionIds: resolved ? [resolved.questionId] : [],
      correctedInstruction: message,
    };
  }

  // 4. "Do the same to Q{N}" (with memory)
  const sameToMatch = text.match(/\b(?:do\s+the\s+same|same\s+thing|apply\s+the\s+same)\s+(?:to|for|on)\s+(?:question\s+|q|#)?\s*(\d+)\b/i);
  if (sameToMatch) {
    const qNum = parseInt(sameToMatch[1], 10);
    const resolved = resolveQuestionReference(String(qNum), context.questions);
    const prevSummary = conversationMemory?.lastAppliedSummary;
    const goal: CopilotGoal = {
      requestType: 'CHANGE',
      scope: 'QUESTION',
      targetQuestionIds: resolved ? [resolved.questionId] : [],
      referenceType: 'EXPLICIT',
    };
    return {
      status: 'edit',
      confidence: 'high',
      interpretation: prevSummary ? `Apply same modification (${prevSummary}) to Question ${qNum}` : `Apply previous change to Question ${qNum}`,
      goal,
    };
  }

  // 5. Short trivial chat / conversational acknowledgment (≤ 3 words)
  const words = text.split(/\s+/).filter(Boolean);
  if (
    words.length <= 3 &&
    /^(thanks|thank you|ok|okay|great|cool|awesome|perfect|sounds good|got it|nice|k)\b/i.test(text)
  ) {
    return { status: 'chat' };
  }

  // 6a. Targeted Repetition ("Are Q2 and Q5 repetitive?", "Do Q2 and Q5 overlap?")
  const repPairMatch = text.match(/\b(?:are|do)\s+(?:question\s+|q|#)?\s*(\d+)\s+and\s+(?:question\s+|q|#)?\s*(\d+)\s+(?:repetitive|similar|overlap|repeat)\b/i);
  if (repPairMatch) {
    const q1Num = parseInt(repPairMatch[1], 10);
    const q2Num = parseInt(repPairMatch[2], 10);
    const r1 = resolveQuestionReference(String(q1Num), context.questions);
    const r2 = resolveQuestionReference(String(q2Num), context.questions);
    return {
      status: 'analysis',
      analysisType: 'repetition',
      targetQuestionIds: [r1?.questionId, r2?.questionId].filter(Boolean) as string[],
    };
  }

  // 6b. Targeted Question Difficulty/Quality Check ("Is Q3 too easy?")
  const isTooEasyMatch = text.match(/^is\s+(?:question\s+|q|#)?\s*(\d+)\s+(?:too\s+)?(easy|hard|difficult|simple)/i);
  if (isTooEasyMatch) {
    const qNum = parseInt(isTooEasyMatch[1], 10);
    const resolved = resolveQuestionReference(String(qNum), context.questions);
    return {
      status: 'analysis',
      analysisType: 'find_weak',
      targetQuestionIds: resolved ? [resolved.questionId] : [],
    };
  }

  // 6c-1. "What should I fix first?" / "What is the biggest problem?" / "Where should I start?"
  if (
    /^(?:what\s+should\s+i\s+fix\s+first|what\s+is\s+the\s+biggest\s+(?:problem|issue)|where\s+should\s+i\s+start|prioritize\s+issues)\b/i.test(text)
  ) {
    return {
      status: 'analysis',
      analysisType: 'prioritize',
      explanation: 'I will analyze the assignment and identify the highest priority issue to address first based on pedagogical impact.',
    };
  }

  // 6c-1b. "Fix the biggest problem" / "Fix the most critical issue"
  if (
    /^(?:fix|address|resolve|improve)\s+(?:the\s+)?(?:biggest|largest|most\s+critical|worst|main|top)\s+(?:problem|issue|finding)\b/i.test(text)
  ) {
    const review = reviewAssignment(context);
    const topIssue = review.highestPriorityIssue;
    if (topIssue) {
      const targetQIds = topIssue.affectedQuestionIds && topIssue.affectedQuestionIds.length > 0
        ? topIssue.affectedQuestionIds
        : null;
      return {
        status: 'edit',
        confidence: 'high',
        interpretation: `Fix highest priority issue: ${topIssue.title} (${topIssue.priorityLevel})`,
        goal: {
          requestType: 'CHANGE',
          scope: targetQIds ? 'QUESTION' : 'ASSIGNMENT',
          targetQuestionIds: targetQIds,
          referenceType: 'EXPLICIT',
        },
      };
    }
  }

  // 6c-1c. "Compare QX and QY" / "Which is better, QX or QY"
  const compareMatch = text.match(/^(?:compare\s+(?:q|question\s*)?(\d+)\s+and\s+(?:q|question\s*)?(\d+)|which\s+is\s+better,?\s+(?:q|question\s*)?(\d+)\s+or\s+(?:q|question\s*)?(\d+))/i);
  if (compareMatch) {
    const qA = compareMatch[1] || compareMatch[3];
    const qB = compareMatch[2] || compareMatch[4];
    const resolvedA = resolveQuestionReference(qA, context.questions);
    const resolvedB = resolveQuestionReference(qB, context.questions);

    if (resolvedA && resolvedB) {
      return {
        status: 'analysis',
        analysisType: 'compare',
        targetQuestionIds: [resolvedA.questionId, resolvedB.questionId],
        explanation: `Comparing Question ${qA} and Question ${qB} for pedagogical strength.`,
      };
    }
  }

  // 6c-2. "Fix everything" / "Fix all issues" / "Address all findings"
  if (
    /^(?:fix|improve|address|resolve)\s+(?:everything|all\s+issues|all\s+findings|all\s+problems)\b/i.test(text)
  ) {
    const review = reviewAssignment(context);
    const meaningfulIssues = review.issues.filter(i => i.severity === 'warning' || i.severity === 'suggestion').slice(0, 3);
    
    if (meaningfulIssues.length > 0) {
      const targetQIds = Array.from(new Set(meaningfulIssues.flatMap(i => i.affectedQuestionIds || [])));
      const issueTitles = meaningfulIssues.map(i => i.title).join(', ');
      
      return {
        status: 'edit',
        confidence: 'high',
        interpretation: `Address top ${meaningfulIssues.length} issues: ${issueTitles}`,
        goal: {
          requestType: 'CHANGE',
          scope: targetQIds.length > 0 ? 'QUESTION' : 'ASSIGNMENT',
          targetQuestionIds: targetQIds.length > 0 ? targetQIds : null,
          referenceType: 'FIX_EVERYTHING',
        },
      };
    } else {
       return {
          status: 'unsupported',
          explanation: 'I analyzed the assignment and found it to be in great shape! If you have specific changes in mind, let me know.'
       };
    }
  }

  // 6c-1d. Concept alignment query ("Is this actually testing proportional reasoning?", "Does this test X?", "Does Q3 test X?")
  const conceptAlignMatch = text.match(/\b(?:is\s+(?:this|it|q\d+|question\s*\d+)?\s*actually\s+testing|does\s+(?:this|it|q\d+|question\s*\d+)\s+test|are\s+we\s+testing|what\s+concepts?\s+does\s+(?:this|it|q\d+|question\s*\d+)\s+test)\s*([a-z0-9\s_-]+)?\b/i);
  if (conceptAlignMatch) {
    const rawConcept = (conceptAlignMatch[1] || '').trim().replace(/[?.!]+$/, '');
    const qMatch = text.match(/(?:question\s*|q\s*)(\d+)/i);
    let targetQuestionIds: string[] | undefined;
    if (qMatch) {
      const resolved = resolveQuestionReference(qMatch[1], context.questions);
      if (resolved) targetQuestionIds = [resolved.questionId];
    } else if (context.selectedQuestion) {
      targetQuestionIds = [context.selectedQuestion.id];
    }
    return {
      status: 'analysis',
      analysisType: 'concept_alignment',
      targetQuestionIds,
      concept: rawConcept || undefined,
      explanation: rawConcept ? `Analyzing alignment for concept: "${rawConcept}"` : 'Analyzing concept alignment for this assignment',
    };
  }

  // 6d. Multi-turn: "Fix the second issue" / "Fix issue 2" / "Fix the 2nd one"
  const fixIssueMatch = text.match(/^(?:fix|address|resolve|improve)\s+(?:the\s+)?(?:issue|finding|problem|area)?\s*#?\s*(first|1st|second|2nd|third|3rd|fourth|4th|fifth|5th|\d+)(?:st|nd|rd|th)?(?:\s+(?:issue|problem|finding|area))?\s*\.?$/i);
  if (fixIssueMatch) {
    const rawIdx = fixIssueMatch[1].toLowerCase();
    const wordIdxMap: Record<string, number> = {
      first: 0, '1st': 0, '1': 0,
      second: 1, '2nd': 1, '2': 1,
      third: 2, '3rd': 2, '3': 2,
      fourth: 3, '4th': 3, '4': 3,
      fifth: 4, '5th': 4, '5': 4,
    };
    const targetIdx = wordIdxMap[rawIdx] ?? (parseInt(rawIdx, 10) - 1);
    const findings = (conversationMemory?.lastReviewFindings && conversationMemory.lastReviewFindings.length > 0)
      ? conversationMemory.lastReviewFindings
      : reviewAssignment(context).issues;
    if (findings && targetIdx >= 0 && targetIdx < findings.length) {
      const targetFinding = findings[targetIdx];
      const targetQIds = targetFinding.affectedQuestionIds && targetFinding.affectedQuestionIds.length > 0
        ? targetFinding.affectedQuestionIds
        : null;
      return {
        status: 'edit',
        confidence: 'high',
        interpretation: `Fix review issue #${targetIdx + 1}: ${targetFinding.title} (${targetFinding.recommendedAction})`,
        goal: {
          requestType: 'CHANGE',
          scope: targetQIds ? 'QUESTION' : 'ASSIGNMENT',
          targetQuestionIds: targetQIds,
          referenceType: 'EXPLICIT',
        },
      };
    }
  }

  // 6e. "Make the difficulty more balanced" / "Balance the difficulty"
  if (/\b(?:make\s+(?:the\s+)?difficulty\s+(?:more\s+)?balanced|balance\s+(?:the\s+)?difficulty)\b/i.test(text)) {
    return {
      status: 'edit',
      confidence: 'high',
      interpretation: 'Balance assignment difficulty across entry-level, core, and extension questions',
      goal: {
        requestType: 'CHANGE',
        scope: 'ASSIGNMENT',
        targetQuestionIds: null,
        referenceType: 'ALL',
      },
    };
  }

  // 6f. "Make the weak questions better" / "Improve the weak questions" / "Improve weak area"
  if (
    /\b(?:make\s+the\s+weak\s+questions?\s+better|improve\s+(?:the\s+)?weak\s+(?:questions?|areas?|concepts?)|fix\s+(?:the\s+)?weak\s+(?:areas?|questions?|concepts?)|address\s+(?:the\s+)?weak\s+(?:areas?|questions?|concepts?))\b/i.test(text)
  ) {
    const review = reviewAssignment(context);
    const weakQIds = Array.from(new Set(
      review.issues
        .filter(i => i.severity === 'warning' || i.severity === 'suggestion')
        .flatMap(i => i.affectedQuestionIds)
    ));
    const missingConcept = context.conceptCoverage?.weakOrMissing?.[0];
    const interpretation = weakQIds.length > 0
      ? 'Improve weak questions identified in assignment review'
      : missingConcept
        ? `Improve coverage for weak concept: "${missingConcept}"`
        : 'Improve assignment weak areas';
    return {
      status: 'edit',
      confidence: 'high',
      interpretation,
      goal: {
        requestType: 'CHANGE',
        scope: weakQIds.length > 0 ? 'QUESTION' : 'ASSIGNMENT',
        targetQuestionIds: weakQIds.length > 0 ? weakQIds : null,
        referenceType: 'EXPLICIT',
      },
    };
  }

  // 6f-2. "Add a question for the missing concept" / "Cover the missing concept"
  const missingConceptMatch = text.match(/\b(?:add\s+(?:a\s+)?question\s+(?:for|about|covering)\s+(?:the\s+)?missing\s+concept|cover\s+(?:the\s+)?missing\s+concept)\b/i);
  if (missingConceptMatch) {
    const missing = context.conceptCoverage?.weakOrMissing?.[0] || 'core concepts';
    return {
      status: 'edit',
      confidence: 'high',
      interpretation: `Add a question covering the missing concept: "${missing}"`,
      goal: {
        requestType: 'CHANGE',
        scope: 'ASSIGNMENT',
        targetQuestionIds: null,
        referenceType: 'EXPLICIT',
      },
    };
  }

  // 6f-3. "Fix the misconception" / "Fix misconception"
  const fixMisconceptionMatch = text.match(/\b(?:fix|address|target)\s+(?:the\s+)?misconception(?:\s+(?:in|for|on)\s+(?:question\s+|q|#)?\s*(\d+))?\b/i);
  if (fixMisconceptionMatch) {
    const qNumStr = fixMisconceptionMatch[1];
    let targetQuestionIds: string[] | null = null;
    if (qNumStr) {
      const resolved = resolveQuestionReference(qNumStr, context.questions);
      if (resolved) targetQuestionIds = [resolved.questionId];
    } else if (context.selectedQuestion) {
      targetQuestionIds = [context.selectedQuestion.id];
    } else if (context.questions.length > 0) {
      const qWithM = context.questions.find(q => q.misconception || (Array.isArray(q.misconceptions) && q.misconceptions.length > 0));
      if (qWithM) targetQuestionIds = [qWithM.id];
    }
    return {
      status: 'edit',
      confidence: 'high',
      interpretation: targetQuestionIds ? `Fix targeted misconception on question` : 'Fix targeted misconception across the assignment',
      goal: {
        requestType: 'CHANGE',
        scope: targetQuestionIds ? 'QUESTION' : 'ASSIGNMENT',
        targetQuestionIds,
        referenceType: 'EXPLICIT',
      },
    };
  }

  // 6g. "Improve the distractors" / "Fix the distractors in Q5"
  const distractorMatch = text.match(/\b(?:improve|fix|change|update)\s+(?:the\s+)?distractors?(?:\s+(?:in|for|on)\s+(?:question\s+|q|#)?\s*(\d+))?\b/i);
  if (distractorMatch) {
    const qNumStr = distractorMatch[1];
    if (qNumStr) {
      const qNum = parseInt(qNumStr, 10);
      const resolved = resolveQuestionReference(String(qNum), context.questions);
      return {
        status: 'edit',
        confidence: 'high',
        interpretation: `Improve distractors for Question ${qNum}`,
        goal: {
          requestType: 'CHANGE',
          scope: 'QUESTION',
          targetQuestionIds: resolved ? [resolved.questionId] : [],
          referenceType: 'EXPLICIT',
        },
      };
    } else {
      const mcqIds = context.questions.filter(q => q.type === 'multiple_choice' || (Array.isArray(q.options) && q.options.length > 0)).map(q => q.id);
      return {
        status: 'edit',
        confidence: 'high',
        interpretation: 'Improve plausible distractors across multiple-choice questions',
        goal: {
          requestType: 'CHANGE',
          scope: 'QUESTION',
          targetQuestionIds: mcqIds.length > 0 ? mcqIds : null,
          referenceType: 'EXPLICIT',
        },
      };
    }
  }

  // 6h. "Improve Q4" (focused question improvement)
  const improveAloneMatch = text.match(/^improve\s+(?:question\s+|q|#)?\s*(\d+)\s*\.?$/i);
  if (improveAloneMatch) {
    const qNum = parseInt(improveAloneMatch[1], 10);
    const resolved = resolveQuestionReference(String(qNum), context.questions);
    if (resolved) {
      const qReview = reviewQuestion(resolved.questionId, context);
      const clearIssue = qReview?.issues.find(i => i.severity === 'warning') || qReview?.issues[0];
      if (clearIssue) {
        return {
          status: 'edit',
          confidence: 'high',
          interpretation: `Improve Question ${qNum}: ${clearIssue.title} (${clearIssue.recommendedAction})`,
          goal: {
            requestType: 'CHANGE',
            scope: 'QUESTION',
            targetQuestionIds: [resolved.questionId],
            referenceType: 'EXPLICIT',
          },
        };
      }
      return {
        status: 'clarification_needed',
        question: `What would you like to improve about Question ${qNum}?`,
        chips: [`Make Q${qNum} easier`, `Fix Q${qNum} wording`, `Improve Q${qNum} distractors`, `Add explanation to Q${qNum}`],
      };
    }
  }

  // 6i. Clear analysis requests
  if (
    /^(review|check|assess|evaluate|analyse|analyze)\s+(this\s+|the\s+)?(assignment|quiz|questions?)/i.test(text) ||
    /\b(review|check)\s+(this\s+|the\s+)?assignment\b/i.test(text) ||
    /^how\s+(is|good\s+is)\s+(this|the)\s+(assignment|quiz)/i.test(text) ||
    /^(find|identify|show)\s+(weak|bad|repetitive|similar)\s+questions?/i.test(text) ||
    /(what\s+could\s+be\s+(better|improved)|what\s+would\s+you\s+improve|what\s+should\s+i\s+improve|how\s+can\s+i\s+improve\s+(this|the)\s+(assignment|quiz))/i.test(text) ||
    /^(rate|grade|score|critique)\s+(this|the)\s+(assignment|quiz)/i.test(text) ||
    /\b(give\s+me\s+)?feedback\s+on\s+(this|the)\s+(assignment|quiz)\b/i.test(text) ||
    /^(make\s+it\s+better|improve\s+(this\s+)?assignment)\b/i.test(text) ||
    /\b(?:what(?:'s|\s+is)\s+too\s+easy|what\s+is\s+too\s+hard)\b/i.test(text) ||
    /\b(?:are\s+any\s+questions?\s+repetitive|is\s+there\s+any\s+repetition)\b/i.test(text) ||
    /\b(?:does\s+this\s+cover\s+the\s+objectives?|coverage\s+of\s+objectives?)\b/i.test(text)
  ) {
    const analysisType = /\b(weak|bad|poor|too\s+easy|too\s+hard)\b/i.test(text)
      ? 'find_weak'
      : /\b(repetitive|repetition|similar)\b/i.test(text)
      ? 'repetition'
      : /\b(coverage|curriculum|standard|objective)\b/i.test(text)
      ? 'check_coverage'
      : 'review';
    return { status: 'analysis', analysisType };
  }

  // 7. Clear chat — topic questions with no reference to the assignment
  if (
    /^(what|who|where|when|why|how)\s+(is|are|was|were|does|do)\s+(?!this|the\s+assignment|the\s+quiz|question)/i.test(text) &&
    !/\b(question|assignment|quiz|q\d+|harder|easier|change|make|add|remove|fix)\b/i.test(text)
  ) {
    return { status: 'chat' };
  }

  // 8. "Change question N" alone with no additional info → clarification
  const changeAloneMatch = text.match(/^(change|edit|modify|update|fix)\s+(?:question\s+|q|#)?(\d+)\s*\.?$/i);
  if (changeAloneMatch) {
    const qNum = parseInt(changeAloneMatch[2], 10);
    const validQ = qNum >= 1 && qNum <= context.questions.length;
    if (validQ) {
      return {
        status: 'clarification_needed',
        question: `What would you like to change about Question ${qNum}?`,
        chips: [`Make Q${qNum} easier`, `Fix Q${qNum} wording`, `Change Q${qNum} answer`, `Change Q${qNum} type`],
      };
    }
    // Invalid question number
    return {
      status: 'clarification_needed',
      question: `This assignment only has ${context.questions.length} question${context.questions.length !== 1 ? 's' : ''}. Which one did you mean?`,
      chips: context.questions.slice(0, 4).map((_, i) => `Question ${i + 1}`),
    };
  }

  // 9. "Change it" / "Fix it" alone
  if (/^(change|fix|edit|update|improve)\s+it\s*\.?$/i.test(text)) {
    if (activeQuestionPosition) {
      return {
        status: 'clarification_needed',
        question: `What would you like to change about Question ${activeQuestionPosition}?`,
        chips: [
          `Make Q${activeQuestionPosition} easier`,
          `Fix Q${activeQuestionPosition} wording`,
          `Improve Q${activeQuestionPosition} distractors`,
          `Change Q${activeQuestionPosition} answer`,
        ],
      };
    }
    return {
      status: 'clarification_needed',
      question: 'Which question would you like to modify?',
      chips: context.questions.slice(0, 4).map((_, i) => `Question ${i + 1}`),
    };
  }

  // 10. Direct, unambiguous edit commands
  if (
    /\b(make|turn|convert|change|rewrite|simplify|rephrase)\s+(?:q\d+|question\s+\d+|the\s+last\s+(?:two|\d+)\s+questions?|this|it)\s+(?:easier|harder|more\s+challenging|multiple\s+choice|open\s+ended)\b/i.test(text) ||
    /\b(add|fix|change)\s+(?:an?|the)?\s*answer\s+(?:to|for|on)\s+(?:q\d+|question\s+\d+)\b/i.test(text) ||
    /\badd\s+(?:two|\d+|a|some)\s+questions?\s+(?:about|on|covering)\b/i.test(text) ||
    /\b(make\s+(?:all\s+)?questions?\s+(?:harder|easier)|add\s+explanations?\s+to\s+(?:all|every)\s+question)\b/i.test(text)
  ) {
    const goal = resolveGoal(message, context, conversationMemory, activeQuestionPosition);
    return {
      status: 'edit',
      confidence: 'high',
      goal,
    };
  }

  return null; // proceed to LLM
}

// ── Main Export ───────────────────────────────────────────────────────────────

/**
 * Resolves the intent of a teacher's message in the context of the current assignment.
 * Returns a typed NluIntentResolution that drives Copilot pipeline routing.
 *
 * Safe fallback: on any error, returns { status: 'edit', confidence: 'high' } so the
 * action generation pipeline can attempt to handle the request rather than silently failing.
 */
export async function resolveNluIntent(input: ResolveIntentInput): Promise<NluIntentResolution> {
  const { message, context, signal, customLlmCaller, activeQuestionPosition } = input;

  if (!message || typeof message !== 'string' || message.trim().length === 0) {
    return { status: 'edit', confidence: 'high' };
  }

  // 1. Fast deterministic pre-screen — avoids LLM call for obvious cases
  const preScreened = deterministicPreScreen(message, context, activeQuestionPosition, input.conversationMemory);
  if (preScreened !== null) {
    return preScreened;
  }

  // 2. LLM-based classification
  const systemPrompt = buildNluSystemPrompt();
  const userPrompt = buildNluUserPrompt(input);

  try {
    let rawResponse = '';

    if (customLlmCaller) {
      rawResponse = await customLlmCaller({ systemPrompt, userPrompt, signal });
    } else {
      rawResponse = await callEloraCopilot({
        role: 'teacher',
        useCase: 'teacher_chat',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        signal,
      });
    }

    if (signal?.aborted) {
      return { status: 'edit', confidence: 'high' };
    }

    const resolution = extractNluJson(rawResponse);
    if (resolution) {
      return resolution;
    }

    // Fallback: if we can't parse the NLU response, treat as high-confidence edit
    // and let the action generation pipeline decide what to do
    console.warn('[NLU] Failed to parse resolution from LLM, falling back to edit');
    return { status: 'edit', confidence: 'high' };
  } catch (err: any) {
    if (err?.name === 'AbortError' || signal?.aborted) {
      return { status: 'edit', confidence: 'high' };
    }
    console.warn('[NLU] LLM call failed, falling back to edit:', err?.message);
    return { status: 'edit', confidence: 'high' };
  }
}
