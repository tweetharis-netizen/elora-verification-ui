/**
 * src/services/canonicalClassResolver.ts
 *
 * Authoritative Canonical Class ID Resolution Layer.
 * Ensures model output or user input never passes a display name or arbitrary string
 * as a class ID. Validates strictly against authenticated backend-authorized classes.
 *
 * Resolution precedence (deterministic):
 *  1. Explicit canonical class ID verified against authorized list.
 *  2. Explicit user class-reference token resolved against authorized classes.
 *  3. Authoritative activeClassId when user did not specify a class.
 *  4. Otherwise: missing | ambiguous | not_found.
 *
 * Key safety contract:
 *  - `no_classes`  = authorized list is definitively empty (confirmed server state).
 *  - `loading`     = class data is transiently unavailable; NEVER converted to not_found.
 *  - `not_found`   = user referenced a class name genuinely absent from authorized list.
 *  - `missing`     = no class was specified and no active class context was available.
 */

export interface AuthorizedClass {
  id: string;
  name: string;
  subject?: string | null;
  grade?: string | null;
  level?: string | null;
  teacher_id?: string | null;
  [key: string]: any;
}

export type ClassResolutionResult =
  | { status: 'resolved'; classId: string; className: string; classObj: AuthorizedClass }
  | { status: 'ambiguous'; matches: AuthorizedClass[]; query: string }
  | { status: 'not_found'; query: string }
  | { status: 'no_classes' }
  | { status: 'loading' }
  | { status: 'missing' };

export const ALL_CLASSES_SENTINELS = new Set([
  'all',
  'all-classes',
  'all_classes',
  'all classes',
  'allclasses',
]);

/**
 * Checks whether a given class ID or class reference represents the "All Classes" sentinel.
 * Evaluates true for null, undefined, empty, or any sentinel string like "all", "all-classes", "All Classes".
 */
export function isAllClassesSentinel(val: string | null | undefined): boolean {
  if (!val) return true;
  const clean = val.trim().toLowerCase();
  return ALL_CLASSES_SENTINELS.has(clean);
}

// ---------------------------------------------------------------------------
// Normalization helpers
// ---------------------------------------------------------------------------

/**
 * Normalizes a short class-reference token by stripping conversational wrappers:
 *   "my Sec 1 English class"  →  "sec 1 english"
 *   "Sec 1 English."          →  "sec 1 english"
 *   "  Sec 1 English  "       →  "sec 1 english"
 */
export function normalizeClassQuery(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    // Remove trailing punctuation first
    .replace(/[.,!?;:]+$/, '')
    // Strip "for (my) <name> class/classroom/period/grade"
    .replace(/\b(?:for\s+)?(?:my\s+)?([a-z0-9\s\-'()]+?)\s+(?:class|classroom|period|grade)\b/i, '$1')
    // Remove leading "my " / "the "
    .replace(/^(?:my\s+|the\s+)/i, '')
    // Remove trailing " class" / " classroom"
    .replace(/\s+(?:class|classroom)$/i, '')
    // Remove leading "for (my) "
    .replace(/^for\s+(?:my\s+)?/i, '')
    .trim();
}

/** Patterns for extracting a class-name candidate from a longer sentence. */
const CLASS_REFERENCE_PATTERNS: ReadonlyArray<RegExp> = [
  // "for my Sec 1 English class" / "for my English class"
  /\bfor\s+(?:my\s+)?([a-zA-Z0-9][a-zA-Z0-9\s\-'()]{1,50}?)\s+(?:class|classroom|group)\b/i,
  // "my Sec 1 English class"
  /\bmy\s+([a-zA-Z0-9][a-zA-Z0-9\s\-'()]{1,50}?)\s+(?:class|classroom|group)\b/i,
  // "the Sec 1 English class"
  /\bthe\s+([a-zA-Z0-9][a-zA-Z0-9\s\-'()]{1,50}?)\s+(?:class|classroom|group)\b/i,
  // "in Sec 1 English" / "to Year 8 Math"
  /\b(?:in|to|for)\s+((?:sec(?:ondary)?|year|grade|primary)\s*\d+\s*[a-zA-Z0-9\s\-'()]{0,40}?)\b(?=\s|$|[.,!?;:])/i,
];

/**
 * Extracts the most specific class-reference candidate from a longer user sentence.
 * Returns the raw input unchanged when it is already short (likely already a token).
 *
 * Examples:
 *   "Create a 10 question quiz about fractions for my Sec 1 English class"
 *     → "Sec 1 English"
 *   "Sec 1 English"
 *     → "Sec 1 English"  (short; returned unchanged)
 */
export function extractClassToken(userSentence: string): string {
  const trimmed = userSentence.trim();
  // Short inputs (≤25 chars) are likely already a class-name token — return directly.
  // For anything longer, try to extract the class-name from patterns.
  if (trimmed.length <= 25) {
    return trimmed;
  }

  for (const pattern of CLASS_REFERENCE_PATTERNS) {
    const m = trimmed.match(pattern);
    if (m && m[1]) {
      const candidate = m[1].replace(/[.,!?;:]+$/, '').trim();
      if (candidate.length >= 2) {
        return candidate;
      }
    }
  }

  // No specific class token found; return original so caller can decide.
  return trimmed;
}

// ---------------------------------------------------------------------------
// Primary resolution function
// ---------------------------------------------------------------------------

/**
 * Resolves a class reference (canonical ID, display name, or natural-language text)
 * against an authoritative list of backend-authorized classes.
 *
 * IMPORTANT: pass `authorizedClasses: undefined` (not `[]`) when class data is still
 * loading — this returns `{ status: 'loading' }` instead of `{ status: 'no_classes' }`,
 * preventing the system from falsely reporting an unknown class.
 *
 * @param options.rawClassRef        Raw reference string (full sentence or class name token).
 * @param options.authorizedClasses  Server-authoritative class list.
 *                                   undefined/null → loading; [] → confirmed empty.
 * @param options.activeClassId      Canonical ID of the teacher's current context class.
 */
export function resolveCanonicalClass(options: {
  rawClassRef?: string | null;
  authorizedClasses?: AuthorizedClass[] | null;
  activeClassId?: string | null;
}): ClassResolutionResult {
  // Distinguish transient unavailability (null/undefined) from confirmed empty ([]).
  if (options.authorizedClasses === undefined || options.authorizedClasses === null) {
    return { status: 'loading' };
  }

  const authorized = options.authorizedClasses;

  if (authorized.length === 0) {
    return { status: 'no_classes' };
  }

  const rawRef = options.rawClassRef ? options.rawClassRef.trim() : '';

  if (rawRef) {
    // If the reference is a sentinel for "All Classes", it means no specific class is targeted.
    if (isAllClassesSentinel(rawRef) || isAllClassesSentinel(normalizeClassQuery(rawRef))) {
      return { status: 'missing' };
    }

    // 1. Direct canonical ID match — fastest, most authoritative.
    const directMatch = authorized.find((c) => c.id === rawRef);
    if (directMatch) {
      return {
        status: 'resolved',
        classId: directMatch.id,
        className: directMatch.name,
        classObj: directMatch,
      };
    }

    // 2. Extract a focused class-name token from the raw sentence.
    const token = extractClassToken(rawRef);
    if (isAllClassesSentinel(token)) {
      return { status: 'missing' };
    }
    const normalizedToken = normalizeClassQuery(token);
    const tokenLower = token.toLowerCase();
    const rawLower = rawRef.toLowerCase();

    // Pass A: Exact name match (case-insensitive, both raw and normalized forms).
    const exactMatches = authorized.filter((c) => {
      const cName = c.name.trim().toLowerCase();
      const cNameNorm = normalizeClassQuery(c.name);
      return (
        cName === normalizedToken ||
        cName === tokenLower ||
        cNameNorm === normalizedToken ||
        cName === rawLower
      );
    });

    if (exactMatches.length === 1) {
      return {
        status: 'resolved',
        classId: exactMatches[0].id,
        className: exactMatches[0].name,
        classObj: exactMatches[0],
      };
    }
    if (exactMatches.length > 1) {
      return { status: 'ambiguous', matches: exactMatches, query: token };
    }

    // Pass B: Substring / partial match.
    // Guard: skip if token is very long — it is likely still a full sentence and
    // substring-matching would risk picking the wrong class.
    if (normalizedToken.length > 1 && normalizedToken.length <= 60) {
      const fuzzyMatches = authorized.filter((c) => {
        const cName = c.name.toLowerCase();
        const cNameNorm = normalizeClassQuery(c.name);
        const cSubject = (c.subject || '').toLowerCase();
        return (
          cName.includes(normalizedToken) ||
          normalizedToken.includes(cName) ||
          cNameNorm.includes(normalizedToken) ||
          normalizedToken.includes(cNameNorm) ||
          (cSubject && cSubject.length > 1 && (
            cSubject === normalizedToken ||
            cSubject.includes(normalizedToken) ||
            normalizedToken.includes(cSubject)
          ))
        );
      });

      if (fuzzyMatches.length === 1) {
        return {
          status: 'resolved',
          classId: fuzzyMatches[0].id,
          className: fuzzyMatches[0].name,
          classObj: fuzzyMatches[0],
        };
      }
      if (fuzzyMatches.length > 1) {
        return { status: 'ambiguous', matches: fuzzyMatches, query: token };
      }
    }

    return { status: 'not_found', query: token };
  }

  // 3. Fallback to authoritative active class context when no explicit reference given.
  if (options.activeClassId && !isAllClassesSentinel(options.activeClassId)) {
    const activeMatch = authorized.find((c) => c.id === options.activeClassId);
    if (activeMatch) {
      return {
        status: 'resolved',
        classId: activeMatch.id,
        className: activeMatch.name,
        classObj: activeMatch,
      };
    }
  }

  return { status: 'missing' };
}
