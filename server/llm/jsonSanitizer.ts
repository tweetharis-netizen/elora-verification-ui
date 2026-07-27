/**
 * Server-side Schema-Validated Tool Call Recovery & JSON Sanitizer.
 * Cleans LLM code fences, trailing commas, and whitespace before JSON parsing.
 */
export function sanitizeAndParseJson<T = any>(raw: string, fallback?: T): T {
  if (typeof raw !== 'string' || !raw.trim()) {
    if (fallback !== undefined) return fallback;
    throw new Error('Cannot parse empty or non-string input');
  }

  let cleaned = raw.trim();

  // Strip Markdown code block fences (e.g. ```json ... ```)
  cleaned = cleaned
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();

  // Fix common LLM JSON syntax errors: trailing commas in objects or arrays
  cleaned = cleaned.replace(/,\s*([}\]])/g, '$1');

  try {
    return JSON.parse(cleaned);
  } catch (err) {
    if (fallback !== undefined) return fallback;
    throw new Error(`JSON parse error: ${(err as Error).message}. Raw content snippet: ${raw.slice(0, 100)}`);
  }
}
