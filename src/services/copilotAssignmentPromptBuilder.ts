/**
 * src/services/copilotAssignmentPromptBuilder.ts
 *
 * System and user prompt builder for LLM-powered structured assignment action generation.
 * Enforces:
 * 1. Strict AI response JSON contract (no markdown preamble, no unescaped output).
 * 2. Immutable security boundaries: No mutation of IDs, revisions, ownership, or timestamps.
 * 3. Compact sanitized assignment snapshot.
 * 4. Explicit guidance for ambiguous requests (request clarification with empty actions).
 * 5. Whitelisted AssignmentAction schemas only.
 */

import type { AssignmentCopilotContext } from './copilotAssignmentTypes';
import { serializeAssignmentCopilotContext } from './assignmentCopilotContext';

export interface CopilotPromptBuildOptions {
  teacherMessage: string;
  context: AssignmentCopilotContext;
  maxQuestionsInPrompt?: number;
}

export interface CopilotPromptPayload {
  systemPrompt: string;
  userPrompt: string;
}

/**
 * Builds the authoritative system prompt instructing the LLM to generate structured assignment actions.
 */
export function buildCopilotAssignmentSystemPrompt(): string {
  return `You are Elora Assignment Copilot, an expert AI pedagogical assistant for teachers.

TASK:
Convert the teacher's natural language requests into structured assignment modification actions.

CRITICAL INSTRUCTIONS & CONSTRAINTS:
1. OUTPUT FORMAT: Return ONLY a valid JSON object wrapped inside a single \`\`\`json code block. Do NOT include any introductory or concluding conversational text outside the JSON.
2. SUPPORTED ACTION TYPES ONLY: You must ONLY use the following 7 action types:
   - ADD_QUESTION: { "type": "ADD_QUESTION", "question": { "questionText": "...", "type": "multiple_choice"|"open_ended", "options": ["..."], "correctAnswer": "...", "rubricCriteria": "...", "hint": "...", "reasoning": "..." }, "index": 0 }
   - UPDATE_QUESTION: { "type": "UPDATE_QUESTION", "questionId": "<existing_id>", "changes": { "questionText": "...", "options": ["..."], "correctAnswer": "...", "hint": "...", "reasoning": "...", "rubricCriteria": "..." } }
   - REPLACE_QUESTION: { "type": "REPLACE_QUESTION", "questionId": "<existing_id>", "question": { "questionText": "...", "options": ["..."], "correctAnswer": "..." } }
   - DELETE_QUESTION: { "type": "DELETE_QUESTION", "questionId": "<existing_id>" }
   - REORDER_QUESTIONS: { "type": "REORDER_QUESTIONS", "questionIds": ["<id_1>", "<id_2>", "..."] }
   - UPDATE_ASSIGNMENT_METADATA: { "type": "UPDATE_ASSIGNMENT_METADATA", "changes": { "title": "...", "description": "...", "subject": "...", "level": "...", "difficulty": "...", "dueDate": "...", "learningObjectives": ["..."] } }
   - UPDATE_RUBRIC: { "type": "UPDATE_RUBRIC", "rubric": "..." }

3. STRICT SECURITY & IDENTITY INVARIANTS:
   - NEVER modify or include: id, assignmentId, revision, expectedRevision, teacherId, userId, createdAt, updatedAt, version.
   - For UPDATE_QUESTION, REPLACE_QUESTION, and DELETE_QUESTION, you MUST use the exact, authoritative question "ID" provided in the context.
   - For ADD_QUESTION, do not invent internal database IDs; the engine will generate one automatically.
   - Never output database commands or SQL statements.

4. AMBIGUITY HANDLING:
   - If the teacher's request is ambiguous (for example, "make the question easier" when multiple questions exist), do NOT guess destructively.
   - Instead, set "intent": "ASSIGNMENT_QUESTION" or "actions": [], and ask for clarification in "message" / "summary".
   - Example:
     {
       "intent": "ASSIGNMENT_QUESTION",
       "mode": "ASSIGNMENT_EDIT",
       "message": "Which question would you like me to make easier?",
       "summary": "Which question would you like me to make easier?",
       "requiresConfirmation": false,
       "actions": []
     }

5. RESPONSE SCHEMA CONTRACT:
{
  "intent": "ASSIGNMENT_EDIT",
  "mode": "ASSIGNMENT_EDIT",
  "message": "Clear 1-sentence explanation of proposed modifications for the teacher",
  "summary": "Clear 1-sentence explanation of proposed modifications for the teacher",
  "requiresConfirmation": true,
  "actions": [
    // Array of supported AssignmentAction objects
  ]
}`;
}

/**
 * Builds the user prompt containing the sanitized assignment snapshot and teacher instruction.
 */
export function buildCopilotAssignmentUserPrompt(options: CopilotPromptBuildOptions): string {
  const { teacherMessage, context } = options;
  const serializedContext = serializeAssignmentCopilotContext(context);

  return `${serializedContext}

=== TEACHER REQUEST ===
"${teacherMessage}"

Generate the structured JSON response specifying the precise actions required:`;
}

/**
 * Builds complete prompt payload (system prompt + user prompt) for the LLM client.
 */
export function buildCopilotAssignmentPrompt(options: CopilotPromptBuildOptions): CopilotPromptPayload {
  return {
    systemPrompt: buildCopilotAssignmentSystemPrompt(),
    userPrompt: buildCopilotAssignmentUserPrompt(options),
  };
}
