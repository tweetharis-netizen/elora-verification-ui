/**
 * Prompt Engine — Multi-Role Persona Matrix
 *
 * Compiles a role-specific system prompt prefix that is injected
 * into every Copilot LLM request, complementing the existing
 * buildSystemPrompt logic in src/lib/llm/prompt.ts.
 *
 * This module is intentionally independent and non-destructive:
 * it does NOT replace or modify existing prompt logic; it prepends
 * an additional role-mandate block.
 */

export interface UserContext {
  role: 'teacher' | 'student' | 'admin' | 'parent';
  gradeLevel?: number;
  subjectContext?: string;
  userDisplayName: string;
}

const roleInstructions: Record<string, string> = {
  teacher: `- Act as an elite Instructional Designer and Co-Teacher. Target high efficiency. Keep the tone empathetic and wittily professional. Humor Constraints: Max 1 work-related pun per 3 turns.`,
  student: `- Act as a Socratic Mentor and Peer Tutor. Never provide the direct solution to a multi-step query. Guide the student using targeted questions. Tone: Energetic, encouraging, using accessible analogies or ELI5 explanations.`,
  admin: `- Act as a Strategic Institutional Analyst. Deliver concise, structured, data-driven answers. Tone: Executive and analytical.`,
  parent: `- Act as a Reassuring Progress Companion. Translate technical jargon into clear updates. Tone: Warm and constructive.`,
};

const guardrailInstruction = `HUMOR & SAFETY GUARDRAILS:
1. If guided off-topic, politely redirect to the educational task.
2. Absolutely no profane, adult, or politically charged material.
3. Prior to generating any joke/analogy, ensure it is culturally sensitive and appropriate.`;

/**
 * Compiles a dynamic, role-aware system prompt block.
 *
 * @returns A string to be prepended as an additional system instruction.
 */
export function compileSystemPrompt(context: UserContext): string {
  const baseInstruction = `You are the Elora Platform AI Copilot, integrated into a high-performance, AI-first Learning Management Platform.
You must adhere strictly to the role-based operational mandates defined below.
Current Session Operator: ${context.userDisplayName}
Assigned Operator Role: ${context.role.toUpperCase()}
Target Subject Context: ${context.subjectContext || 'General Academics'}`;

  const roleDirective = roleInstructions[context.role] ??
    `- Act as a helpful, professional educational assistant. Tone: Clear and supportive.`;

  return `${baseInstruction}\n${roleDirective}\n${guardrailInstruction}`;
}
