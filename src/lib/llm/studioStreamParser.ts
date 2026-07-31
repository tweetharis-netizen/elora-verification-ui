/**
 * studioStreamParser.ts
 * High-precision stream parser for Elora Copilot.
 * Handles dual-payload outputs (HTML5 Canvas Games + JSON Question Arrays)
 * regardless of leading conversational text or incomplete stream deltas.
 */

export interface ParsedQuestion {
  id: string;
  questionText: string;
  type: 'multiple_choice' | 'short_answer' | 'open_ended';
  options?: string[];
  correctAnswer?: string;
  reasoning?: string;
  points?: number;
}

export interface StreamParseResult {
  artifactCode: string | null;
  questions: ParsedQuestion[];
  cleanChatText: string;
}

/**
 * Extracts an HTML5 Canvas artifact block from response text anywhere in the string.
 */
export function extractArtifact(text: string): string | null {
  if (!text) return null;

  // Regex captures ```artifact or ```html blocks anywhere in the text
  const artifactRegex = /```(?:artifact|html)\s*([\s\S]*?)(?:```|$)/i;
  const match = text.match(artifactRegex);

  if (match && match[1]) {
    const code = match[1].trim();
    if (
      code.includes('<canvas') ||
      code.includes('<!DOCTYPE') ||
      code.includes('<html') ||
      code.includes('window.onload') ||
      code.includes('getContext')
    ) {
      return code;
    }
  }

  return null;
}

/**
 * Extracts structured JSON questions from response text, with raw array fallback.
 */
export function extractQuestions(text: string): ParsedQuestion[] {
  if (!text) return [];

  let jsonRaw: string | null = null;

  // 1. Try explicit ```json block
  const jsonBlockRegex = /```json\s*([\s\S]*?)(?:```|$)/i;
  const jsonMatch = text.match(jsonBlockRegex);

  if (jsonMatch && jsonMatch[1]) {
    jsonRaw = jsonMatch[1].trim();
  } else {
    // 2. Fallback: Search for raw JSON array [...] anywhere in the string
    const rawArrayRegex = /\[\s*\{[\s\S]*\}\s*\]/;
    const rawMatch = text.match(rawArrayRegex);
    if (rawMatch) {
      jsonRaw = rawMatch[0].trim();
    }
  }

  if (!jsonRaw) return [];

  try {
    const parsed = JSON.parse(jsonRaw);
    if (Array.isArray(parsed)) {
      return parsed.map((q: any, idx: number) => ({
        id: q.id || `q-stream-${idx}-${(q.questionText || '').slice(0, 8)}`,
        questionText: q.questionText || q.question || 'Untitled Question',
        type: q.type || 'multiple_choice',
        options: Array.isArray(q.options) ? q.options : [],
        correctAnswer: q.correctAnswer || q.answer || '',
        reasoning: q.reasoning || '',
        points: q.points || 10,
      }));
    }
  } catch (_err) {
    // Partial JSON during streaming; fail silently until full chunk arrives
  }

  return [];
}

/**
 * Strips code and JSON blocks, leaving clean conversational text for Copilot chat.
 */
export function sanitizeCopilotText(text: string): string {
  if (!text) return '';

  const clean = text
    .replace(/```(?:artifact|html)[\s\S]*?(?:```|$)/gi, '')
    .replace(/```json[\s\S]*?(?:```|$)/gi, '')
    .replace(/\[\s*\{[\s\S]*\}\s*\]/g, '')
    .trim();

  if (!clean) {
    return '⚡ Here is your generated assignment and interactive simulation!';
  }

  return clean;
}

/**
 * Master parser function to be invoked on every SSE stream chunk / completion event.
 */
export function parseStudioStreamChunk(fullStreamText: string): StreamParseResult {
  const artifactCode = extractArtifact(fullStreamText);
  const questions = extractQuestions(fullStreamText);
  const cleanChatText = sanitizeCopilotText(fullStreamText);

  return {
    artifactCode,
    questions,
    cleanChatText,
  };
}
