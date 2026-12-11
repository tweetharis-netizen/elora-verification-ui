// src/hooks/useDemoMode.ts
// ── Detect demo mode from the URL ─────────────────────────────────────────────
// isDemo is true when:
//   • The current path starts with /teacher/demo  (dedicated demo route)
//   • OR the query-string contains ?demo=true
//
// This is a tiny, pure hook with no side-effects.

export function useDemoMode(): boolean {
    const loc = window.location.pathname;
    return (
        loc.startsWith('/practise') ||
        loc.startsWith('/demo') ||
        loc.startsWith('/student/demo') ||
        loc.startsWith('/teacher/demo')
    );
}
