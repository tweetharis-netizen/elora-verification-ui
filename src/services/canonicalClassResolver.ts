/**
 * src/services/canonicalClassResolver.ts
 *
 * Authoritative Canonical Class ID Resolution Layer.
 * Ensures model output or user input never passes a display name or arbitrary string
 * as a class ID. Validates strictly against authenticated backend-authorized classes.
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
  | { status: 'missing' };

/**
 * Normalizes class search queries by stripping conversational noise ("for my", "class", etc.)
 */
export function normalizeClassQuery(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\b(?:for\s+)?(?:my\s+)?([a-z0-9\s\-]+?)\s+(?:class|classroom|period|grade)\b/i, '$1')
    .replace(/^(?:my\s+|the\s+)/i, '')
    .replace(/(?:\s+class|\s+classroom)$/i, '')
    .trim();
}

/**
 * Resolves a class reference (ID, display name, user text) against an authoritative list
 * of backend-authorized classes.
 */
export function resolveCanonicalClass(options: {
  rawClassRef?: string | null;
  authorizedClasses?: AuthorizedClass[] | null;
  activeClassId?: string | null;
}): ClassResolutionResult {
  const authorized = options.authorizedClasses || [];

  if (authorized.length === 0) {
    return { status: 'no_classes' };
  }

  const rawRef = options.rawClassRef ? options.rawClassRef.trim() : '';

  // 1. Direct Canonical ID match
  if (rawRef) {
    const directMatch = authorized.find((c) => c.id === rawRef);
    if (directMatch) {
      return {
        status: 'resolved',
        classId: directMatch.id,
        className: directMatch.name,
        classObj: directMatch,
      };
    }
  }

  // 2. Text / Display Name Match
  if (rawRef) {
    const query = normalizeClassQuery(rawRef);
    const rawLower = rawRef.toLowerCase();

    // Pass A: Exact name match (case-insensitive)
    const exactMatches = authorized.filter(
      (c) => c.name.trim().toLowerCase() === query || c.name.trim().toLowerCase() === rawLower
    );

    if (exactMatches.length === 1) {
      return {
        status: 'resolved',
        classId: exactMatches[0].id,
        className: exactMatches[0].name,
        classObj: exactMatches[0],
      };
    }
    if (exactMatches.length > 1) {
      return { status: 'ambiguous', matches: exactMatches, query: rawRef };
    }

    // Pass B: Fuzzy / Substring match
    const fuzzyMatches = authorized.filter((c) => {
      const cName = c.name.toLowerCase();
      const cSubject = (c.subject || '').toLowerCase();
      return (
        cName.includes(query) ||
        query.includes(cName) ||
        (cSubject && (cSubject === query || cSubject.includes(query) || query.includes(cSubject)))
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
      return { status: 'ambiguous', matches: fuzzyMatches, query: rawRef };
    }

    return { status: 'not_found', query: rawRef };
  }

  // 3. Fallback to authoritative active class context if available and valid
  if (options.activeClassId) {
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
