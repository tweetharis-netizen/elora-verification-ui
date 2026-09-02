/**
 * src/services/copilotIntentService.ts
 *
 * Deterministic intent detection service for Copilot interactions in Assignment Studio.
 * Classifies teacher messages into structured operational intents without invoking an LLM.
 */

import type { CopilotIntent } from './copilotAssignmentTypes';

/**
 * Detects the intent of a teacher's message directed to Copilot.
 * Uses high-precision deterministic regex heuristics.
 */
export function detectCopilotIntent(message: string): CopilotIntent {
  if (!message || typeof message !== 'string') {
    return 'UNKNOWN';
  }

  const text = message.trim().toLowerCase();
  if (text.length === 0) {
    return 'UNKNOWN';
  }

  // ── 1. ASSIGNMENT_GENERATION ───────────────────────────────────────────────
  // Explicit requests to generate or create an entirely new assignment from scratch
  const generationPatterns = [
    /\b(create|generate|make|draft|build|design)\s+(a\s+|an\s+)?(whole\s+|brand\s+)?(new\s+)?(\d+[- ](?:question|item|mcq|point)\s+)?(assignment|quiz|exam|test|worksheet|assessment|unit)\b/i,
    /\b(create|generate|make|draft|build)\s+(a\s+|an\s+)?(year|grade|\d+(th|st|nd|rd)?\s+grade)\s+(\d+[- ](?:question|item|mcq)\s+)?(assignment|quiz|test|assessment)\b/i,
    /\bstart\s+(a\s+|an\s+)?(new\s+)?(\d+[- ](?:question|item|mcq)\s+)?(assignment|quiz|test)\b/i,
  ];

  for (const pattern of generationPatterns) {
    if (pattern.test(text)) {
      return 'ASSIGNMENT_GENERATION';
    }
  }

  // ── 2. ASSIGNMENT_EDIT ─────────────────────────────────────────────────────
  // Action requests that mutate the currently active assignment's questions, rubric, or metadata
  const editPatterns = [
    // Add / insert questions
    /\b(add|insert|append|include|give me)\s+(\w+\s+)*(question|questions|mcq|mcqs|multiple choice|short answer|prompt|reflection)/i,
    /\b(add|insert)\s+\d+\s+(more\s+)?(question|questions|mcq|mcqs)/i,
    
    // Remove / delete questions
    /\b(remove|delete|drop|cut|eliminate|get rid of)\s+(\w+\s+)*(question|questions|q\d+|\d+)/i,
    
    // Replace / rewrite / modify questions
    /\b(replace|rewrite|rephrase|tweak|modify|revise|change|update|fix|edit)\s+(\w+\s+)*(question|questions|q\d+|prompt|choice|choices|option|options|answer|hint|explanation|reasoning)/i,
    /\b(improve|enhance|refine|simplify)\s+(the\s+)?(questions?|question\s+\d+|q\d+|explanation|explanations|hints?|options?|rubric)\b/i,
    
    // Difficulty / pedagogical adjustments to questions
    /\b(make|set|turn)\s+(\w+\s+)*(question\s+\d+|question|questions|q\d+|it|this|them|all questions)\s+(harder|easier|more difficult|simpler|more challenging|shorter|longer|more rigorous)/i,
    /\b(make|set|turn)\s+(the\s+|all\s+)?(questions?|it|this|them)\s+(harder|easier|more difficult|simpler|more challenging|shorter|longer|more rigorous)/i,
    /\b(increase|decrease|raise|lower)\s+(the\s+)?(difficulty|complexity|challenge|rigor)\s*(of\s+.*)?/i,
    
    // Reorder / move questions
    /\b(reorder|shuffle|swap|move|arrange|reorganize|re-order)\s+(\w+\s+)*(questions|question|q\d+)/i,
    
    // Rubric updates
    /\b(update|change|add|edit|revise|tweak|replace|modify)\s+(the\s+)?(rubric|grading rubric|criteria|rubric criteria)/i,
    
    // Metadata updates
    /\b(change|update|set|edit|modify)\s+(the\s+)?(title|description|subject|level|grade level|due date|difficulty|learning objectives|metadata)\b/i,
    /\b(change|update|edit)\s+(the\s+)?assignment\s+(title|name|details|description|subject|level)\b/i,
  ];

  for (const pattern of editPatterns) {
    if (pattern.test(text)) {
      return 'ASSIGNMENT_EDIT';
    }
  }

  // ── 3. ASSIGNMENT_QUESTION ─────────────────────────────────────────────────
  // Informational queries about the open assignment
  const queryPatterns = [
    /\bhow many\s+(questions|items|mcqs)\b/i,
    /\bwhat is\s+(question\s+\d+|q\d+|the rubric|the title|the description)\b/i,
    /\b(explain|clarify|elaborate on|describe|tell me about|what does)\s+(the\s+)?(question\s+\d+|q\d+|questions?|rubric|grading criteria|answers?)\b/i,
    /\b(can you|could you)\s+explain\s+(the\s+)?(question\s+\d+|q\d+|questions?|rubric|answers?)\b/i,
    /\bwhich questions?\s+(test|cover|focus on|are about)\b/i,
    /\bshow me\s+(the questions?|the rubric|the answers?)\b/i,
    /\bcheck\s+(my|the)?\s*questions?\b/i,
  ];

  for (const pattern of queryPatterns) {
    if (pattern.test(text)) {
      return 'ASSIGNMENT_QUESTION';
    }
  }

  // ── 4. CHAT ────────────────────────────────────────────────────────────────
  // Pedagogical explanations, general conversation, teaching assistance
  return 'CHAT';
}
