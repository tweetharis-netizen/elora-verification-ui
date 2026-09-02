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

import type { AssignmentCopilotContext, NluIntentResolution } from './copilotAssignmentTypes';
import { serializeAssignmentCopilotContext } from './assignmentCopilotContext';
import { callEloraCopilot } from '../lib/api/eloraCopilotClient';

export interface ResolveIntentInput {
  message: string;
  context: AssignmentCopilotContext;
  /** If set, the Copilot has a specific question pre-selected (1-based position) */
  activeQuestionPosition?: number | null;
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
  const { message, context, activeQuestionPosition } = input;
  const serialized = serializeAssignmentCopilotContext(context);
  const questionCtx = activeQuestionPosition != null && activeQuestionPosition > 0
    ? `\nACTIVE CONTEXT: The teacher has Question ${activeQuestionPosition} selected in the editor.`
    : '';

  return `${serialized}${questionCtx}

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
        return { status: 'edit', confidence, interpretation };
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
      default:
        return null;
    }
  } catch {
    return null;
  }
}

// ── Deterministic Pre-Screen ──────────────────────────────────────────────────

/**
 * Fast deterministic pre-screen to avoid LLM call for clear-cut cases.
 * Returns a resolution immediately for obvious patterns, or null to proceed to LLM.
 */
function deterministicPreScreen(
  message: string,
  context: AssignmentCopilotContext,
  activeQuestionPosition?: number | null
): NluIntentResolution | null {
  const text = message.trim().toLowerCase();

  // Undo is handled upstream — don't route it
  if (text === 'undo' || text === 'undo changes' || text === 'revert' || text === 'undo last change') {
    return null; // handled in AssignmentCanvas directly
  }

  // Clear analysis requests
  if (
    /^(review|check|assess|evaluate|analyse|analyze)\s+(this\s+|the\s+)?(assignment|quiz|questions?)/i.test(text) ||
    /\b(review|check)\s+(this\s+|the\s+)?assignment\b/i.test(text) ||
    /^how\s+(is|good\s+is)\s+(this|the)\s+(assignment|quiz)/i.test(text) ||
    /^(find|identify|show)\s+(weak|bad|repetitive|similar)\s+questions?/i.test(text) ||
    /(what\s+could\s+be\s+(better|improved)|how\s+can\s+i\s+improve\s+(this|the)\s+(assignment|quiz))/i.test(text) ||
    /^(rate|grade|score|critique)\s+(this|the)\s+(assignment|quiz)/i.test(text) ||
    /\b(give\s+me\s+)?feedback\s+on\s+(this|the)\s+(assignment|quiz)\b/i.test(text)
  ) {
    const analysisType = /\b(weak|bad|poor)\b/i.test(text)
      ? 'find_weak'
      : /\b(coverage|curriculum|standard|objective)\b/i.test(text)
      ? 'check_coverage'
      : 'review';
    return { status: 'analysis', analysisType };
  }

  // Clear chat — topic questions with no reference to the assignment
  if (
    /^(what|who|where|when|why|how)\s+(is|are|was|were|does|do)\s+(?!this|the\s+assignment|the\s+quiz|question)/i.test(text) &&
    !/\b(question|assignment|quiz|q\d+|harder|easier|change|make|add|remove|fix)\b/i.test(text)
  ) {
    return { status: 'chat' };
  }

  // Ambiguous single-word or very short messages with no context
  if (text.length < 10 && !activeQuestionPosition) {
    // Let LLM handle these
    return null;
  }

  // "Change question N" alone with no additional info → clarification
  const changeAloneMatch = text.match(/^(change|edit|modify|update|fix)\s+question\s+(\d+)\s*\.?$/i);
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

  // "Change it" / "Fix it" with active question selected → medium confidence edit
  if (activeQuestionPosition && /^(change|fix|edit|update|improve)\s+it\s*\.?$/i.test(text)) {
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
  const preScreened = deterministicPreScreen(message, context, activeQuestionPosition);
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
