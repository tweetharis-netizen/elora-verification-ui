// src/pages/DocsPage.tsx
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useLocation } from 'react-router-dom';
import { useEloraTheme } from '@/theme/ThemeProvider';
import {
  fetchUserNotes,
  saveUserNote,
  deleteUserNote as apiDeleteUserNote,
  UserNote,
} from '@/services/dataService';
import {
  FilePlus,
  NotebookPen,
  Search,
  Trash2,
  Clock,
  ChevronRight,
  CheckCircle2,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type EloraRole = 'teacher' | 'student' | 'parent';

interface Doc {
  id: string;
  title: string;
  content: string;
  updatedAt: number; // unix ms
  role?: string;
}

// ─── Role accent colours (mirrors colors.ts) ──────────────────────────────────

const ROLE_ACCENT: Record<EloraRole, string> = {
  teacher: '#0f766e',
  student: '#68507b',
  parent: '#db844a',
};

const ROLE_ACCENT_LIGHT: Record<EloraRole, string> = {
  teacher: '#f0fdfa',
  student: '#f5f3ff',
  parent: '#fff7ed',
};

const ROLE_LABEL: Record<EloraRole, string> = {
  teacher: 'Classroom Notes',
  student: 'Study Notes',
  parent: 'Family Notes',
};

// ─── Helpers ──────────────────────────────────────────────────────────

function uid(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function friendlyDate(ms: number): string {
  const diff = Date.now() - ms;
  if (diff < 60_000) return 'Just now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function DocsPage() {
  const { role: paramRole } = useParams<{ role?: string }>();
  const { pathname } = useLocation();
  const { theme } = useEloraTheme();

  // Infer role from param or URL path
  const inferredRole: EloraRole = (() => {
    if (paramRole === 'teacher' || paramRole === 'student' || paramRole === 'parent') {
      return paramRole;
    }
    if (pathname.includes('/teacher')) return 'teacher';
    if (pathname.includes('/student')) return 'student';
    if (pathname.includes('/parent')) return 'parent';
    return 'teacher';
  })();

  const accent = ROLE_ACCENT[inferredRole];
  const accentLight = ROLE_ACCENT_LIGHT[inferredRole];
  const sectionLabel = ROLE_LABEL[inferredRole];

  // ── State ─────────────────────────────────────────────────────────────────
  const [docDrafts, setDocDrafts] = useState<Doc[]>([
    { id: '1', title: 'Bio-Plastics Research Draft', content: 'Initial notes on nanocellulose...', updatedAt: Date.now(), role: inferredRole },
    { id: '2', title: 'Physics Lab Report', content: '', updatedAt: Date.now(), role: inferredRole }
  ]);
  const [activeDocId, setActiveDocId] = useState('1');
  const [search, setSearch] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const saveDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load notes directly from central PostgreSQL API
  useEffect(() => {
    let isMounted = true;
    fetchUserNotes()
      .then((notes) => {
        if (!isMounted) return;
        if (notes && notes.length > 0) {
          const formatted: Doc[] = notes.map((n) => ({
            id: n.id,
            title: n.title || '',
            content: n.content || '',
            updatedAt: typeof n.updatedAt === 'number' ? n.updatedAt : new Date(n.updatedAt).getTime() || Date.now(),
            role: n.role || inferredRole,
          }));
          setDocDrafts(formatted);
          if (!formatted.some((d) => d.id === activeDocId)) {
            setActiveDocId(formatted[0].id);
          }
        }
      })
      .catch((err) => {
        console.warn('[DocsPage] Failed to fetch notes from backend:', err);
      });
    return () => {
      isMounted = false;
    };
  }, [inferredRole]);

  // ── Derived ───────────────────────────────────────────────────────────────
  const filtered = docDrafts.filter((d) => {
    const q = search.toLowerCase();
    return d.title.toLowerCase().includes(q) || d.content.toLowerCase().includes(q);
  });

  const activeDoc = docDrafts.find(d => d.id === activeDocId) || docDrafts[0];

  // ── Actions ───────────────────────────────────────────────────────────────
  const updateActiveDoc = (updates: Partial<{title: string, content: string}>) => {
    const now = Date.now();
    setDocDrafts(drafts => drafts.map(d => d.id === activeDocId ? { ...d, ...updates, updatedAt: now } : d));

    // Debounce save to PostgreSQL API
    if (saveDebounceRef.current) clearTimeout(saveDebounceRef.current);
    setIsSaving(true);
    saveDebounceRef.current = setTimeout(async () => {
      const currentDoc = docDrafts.find((d) => d.id === activeDocId);
      if (!currentDoc) return;
      const updatedDoc = { ...currentDoc, ...updates };
      try {
        await saveUserNote({
          id: updatedDoc.id,
          title: updatedDoc.title,
          content: updatedDoc.content,
          role: inferredRole,
        });
      } catch (e) {
        console.error('[DocsPage] Error saving note to backend:', e);
      } finally {
        setIsSaving(false);
      }
    }, 400);
  };

  const createDoc = useCallback(() => {
    const newDoc: Doc = {
      id: uid(),
      title: '',
      content: '',
      updatedAt: Date.now(),
      role: inferredRole,
    };
    setDocDrafts((prev) => [newDoc, ...prev]);
    setActiveDocId(newDoc.id);

    // Save immediately to backend PostgreSQL
    saveUserNote({
      id: newDoc.id,
      title: '',
      content: '',
      role: inferredRole,
    }).catch((e) => console.error('[DocsPage] Error creating note in backend:', e));

    setTimeout(() => {
      const titleEl = document.getElementById('doc-title-input') as HTMLInputElement | null;
      titleEl?.focus();
    }, 50);
  }, [inferredRole]);

  const deleteDoc = useCallback(
    (id: string) => {
      setDocDrafts((prev) => {
        const next = prev.filter((d) => d.id !== id);
        if (activeDocId === id) {
          setActiveDocId(next[0]?.id ?? '');
        }
        return next;
      });

      apiDeleteUserNote(id).catch((e) => console.error('[DocsPage] Error deleting note from backend:', e));
    },
    [activeDocId]
  );

  // Auto-grow textarea
  useEffect(() => {
    if (bodyRef.current) {
      bodyRef.current.style.height = 'auto';
      bodyRef.current.style.height = `${bodyRef.current.scrollHeight}px`;
    }
  }, [activeDoc?.content]);

  // ── Empty state when no docs ──────────────────────────────────────────────
  const isEmpty = docDrafts.length === 0;

  return (
    <div
      className="flex h-full w-full overflow-hidden"
      style={{ backgroundColor: theme.appBg, color: theme.textPrimary }}
    >
      {/* ─── Left Pane: Document List ─────────────────────────────────────── */}
      <aside
        className="flex w-64 flex-none flex-col border-r overflow-hidden"
        style={{ borderColor: theme.borderSubtle, backgroundColor: theme.appBgMuted }}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 pt-5 pb-3">
          <div className="flex items-center gap-2">
            <NotebookPen size={16} style={{ color: accent }} />
            <span className="text-[11px] font-bold uppercase tracking-widest" style={{ color: accent }}>
              {sectionLabel}
            </span>
          </div>
          <button
            onClick={createDoc}
            title="New document"
            className="flex h-7 w-7 items-center justify-center rounded-lg transition-colors hover:opacity-80"
            style={{ backgroundColor: accent + '18', color: accent }}
          >
            <FilePlus size={14} />
          </button>
        </div>

        {/* Search */}
        <div className="px-3 pb-3">
          <div
            className="flex items-center gap-2 rounded-xl border px-3 py-2 text-sm"
            style={{ borderColor: theme.borderSubtle, backgroundColor: theme.cardBg }}
          >
            <Search size={13} style={{ color: theme.textMuted }} className="shrink-0" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search docs…"
              className="flex-1 bg-transparent text-[13px] outline-none placeholder:text-slate-400"
              style={{ color: theme.textPrimary }}
            />
          </div>
        </div>

        {/* Doc list */}
        <div className="flex-1 overflow-y-auto space-y-0.5 px-2 pb-4 custom-scrollbar no-scrollbar">
          {isEmpty && (
            <div className="mt-8 flex flex-col items-center gap-2 px-4 text-center">
              <NotebookPen size={28} style={{ color: accent + '60' }} />
              <p className="text-[12px] font-medium" style={{ color: theme.textMuted }}>
                No notes yet. Create your first one!
              </p>
            </div>
          )}

          {filtered.map((doc) => {
            const isActive = doc.id === activeDocId;
            return (
              <div
                key={doc.id}
                role="button"
                tabIndex={0}
                onClick={() => setActiveDocId(doc.id)}
                onKeyDown={(e) => e.key === 'Enter' && setActiveDocId(doc.id)}
                className="group relative flex cursor-pointer flex-col gap-0.5 rounded-xl px-3 py-2.5 transition-all duration-150 select-none"
                style={
                  isActive
                    ? { backgroundColor: accentLight, borderLeft: `3px solid ${accent}` }
                    : { borderLeft: '3px solid transparent' }
                }
              >
                <div className="flex items-center justify-between">
                  <span
                    className="truncate text-[13px] font-semibold leading-snug"
                    style={{ color: isActive ? accent : theme.textPrimary }}
                  >
                    {doc.title || 'Untitled'}
                  </span>
                  <button
                    onClick={(e) => { e.stopPropagation(); deleteDoc(doc.id); }}
                    title="Delete"
                    className="ml-1 shrink-0 rounded p-0.5 opacity-0 transition-opacity group-hover:opacity-100 hover:text-rose-500"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  <Clock size={10} style={{ color: theme.textMuted }} />
                  <span className="text-[11px]" style={{ color: theme.textMuted }}>
                    {friendlyDate(doc.updatedAt)}
                  </span>
                  {isActive && (
                    <ChevronRight size={10} style={{ color: accent }} className="ml-auto" />
                  )}
                </div>
                {/* Body preview */}
                {!isActive && doc.content && (
                  <p
                    className="mt-0.5 truncate text-[11px] leading-relaxed"
                    style={{ color: theme.textMuted }}
                  >
                    {doc.content.slice(0, 60)}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </aside>

      {/* ─── Right Pane: Editor ───────────────────────────────────────────── */}
      <main className="flex flex-1 flex-col overflow-y-auto custom-scrollbar relative">
        {/* Saved Indicator */}
        <div className="absolute top-6 right-8 z-10 flex items-center justify-end">
          <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-full">
            <CheckCircle2 className="w-3.5 h-3.5"/> {isSaving ? 'Saving to Database...' : 'Synced to Database'}
          </div>
        </div>
        {activeDoc ? (
          <div className="mx-auto w-full max-w-3xl px-8 pt-14 pb-24">
            {/* Title */}
            <input
              id="doc-title-input"
              type="text"
              value={activeDoc.title}
              onChange={(e) => updateActiveDoc({ title: e.target.value })}
              placeholder="Untitled"
              className="mb-6 w-full bg-transparent text-4xl font-bold leading-tight outline-none placeholder:text-slate-300"
              style={{ color: theme.textPrimary }}
            />

            {/* Divider */}
            <div
              className="mb-6 h-px w-16 rounded-full"
              style={{ backgroundColor: accent + '50' }}
            />

            {/* Body */}
            <textarea
              ref={bodyRef}
              key={activeDoc.id}
              value={activeDoc.content}
              onChange={(e) => {
                updateActiveDoc({ content: e.target.value });
                // auto-grow
                e.target.style.height = 'auto';
                e.target.style.height = `${e.target.scrollHeight}px`;
              }}
              placeholder="Start writing…"
              className="w-full resize-none bg-transparent text-[17px] leading-[1.75] outline-none placeholder:text-slate-300"
              style={{
                color: theme.textSecondary,
                minHeight: '420px',
              }}
            />
          </div>
        ) : (
          /* Empty editor placeholder */
          <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center px-8">
            <div
              className="flex h-20 w-20 items-center justify-center rounded-3xl shadow-lg"
              style={{ backgroundColor: accentLight, color: accent }}
            >
              <NotebookPen size={36} />
            </div>
            <div>
              <h2 className="text-2xl font-bold mb-2" style={{ color: theme.textPrimary }}>
                Your workspace is empty
              </h2>
              <p className="text-base max-w-sm" style={{ color: theme.textMuted }}>
                Create your first note to start capturing ideas, lesson plans, or reminders.
              </p>
            </div>
            <button
              onClick={createDoc}
              className="mt-2 flex items-center gap-2 rounded-2xl px-6 py-3 text-sm font-semibold text-white shadow-md transition-all duration-200 hover:opacity-90 hover:shadow-lg active:scale-95"
              style={{ backgroundColor: accent }}
            >
              <FilePlus size={16} />
              Create first note
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
