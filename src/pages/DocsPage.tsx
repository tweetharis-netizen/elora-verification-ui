// src/pages/DocsPage.tsx
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useLocation } from 'react-router-dom';
import { useEloraTheme } from '@/theme/ThemeProvider';
import {
  FilePlus,
  NotebookPen,
  Search,
  Trash2,
  Clock,
  ChevronRight,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type EloraRole = 'teacher' | 'student' | 'parent';

interface Doc {
  id: string;
  title: string;
  body: string;
  updatedAt: number; // unix ms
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

// ─── Storage helpers ──────────────────────────────────────────────────────────

const STORAGE_KEY = (role: EloraRole) => `elora_docs_${role}`;

function loadDocs(role: EloraRole): Doc[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY(role));
    if (raw) return JSON.parse(raw) as Doc[];
  } catch {
    // ignore
  }
  return [];
}

function saveDocs(role: EloraRole, docs: Doc[]) {
  try {
    localStorage.setItem(STORAGE_KEY(role), JSON.stringify(docs));
  } catch {
    // ignore
  }
}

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
  const [docs, setDocs] = useState<Doc[]>(() => loadDocs(inferredRole));
  const [activeId, setActiveId] = useState<string | null>(() => {
    const loaded = loadDocs(inferredRole);
    return loaded[0]?.id ?? null;
  });
  const [search, setSearch] = useState('');
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const autoSaveRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Derived ───────────────────────────────────────────────────────────────
  const filtered = docs.filter((d) => {
    const q = search.toLowerCase();
    return d.title.toLowerCase().includes(q) || d.body.toLowerCase().includes(q);
  });

  const activeDoc = docs.find((d) => d.id === activeId) ?? null;

  // ── Persistence ───────────────────────────────────────────────────────────
  useEffect(() => {
    saveDocs(inferredRole, docs);
  }, [docs, inferredRole]);

  // ── Actions ───────────────────────────────────────────────────────────────
  const createDoc = useCallback(() => {
    const newDoc: Doc = {
      id: uid(),
      title: '',
      body: '',
      updatedAt: Date.now(),
    };
    setDocs((prev) => [newDoc, ...prev]);
    setActiveId(newDoc.id);
    setTimeout(() => {
      const titleEl = document.getElementById('doc-title-input') as HTMLInputElement | null;
      titleEl?.focus();
    }, 50);
  }, []);

  const deleteDoc = useCallback(
    (id: string) => {
      setDocs((prev) => {
        const next = prev.filter((d) => d.id !== id);
        if (activeId === id) {
          setActiveId(next[0]?.id ?? null);
        }
        return next;
      });
    },
    [activeId]
  );

  const updateTitle = useCallback((value: string) => {
    setDocs((prev) =>
      prev.map((d) => (d.id === activeId ? { ...d, title: value, updatedAt: Date.now() } : d))
    );
  }, [activeId]);

  const updateBody = useCallback((value: string) => {
    if (autoSaveRef.current) clearTimeout(autoSaveRef.current);
    autoSaveRef.current = setTimeout(() => {
      setDocs((prev) =>
        prev.map((d) => (d.id === activeId ? { ...d, body: value, updatedAt: Date.now() } : d))
      );
    }, 300);
  }, [activeId]);

  // Auto-grow textarea
  useEffect(() => {
    if (bodyRef.current) {
      bodyRef.current.style.height = 'auto';
      bodyRef.current.style.height = `${bodyRef.current.scrollHeight}px`;
    }
  }, [activeDoc?.body]);

  // ── Empty state when no docs ──────────────────────────────────────────────
  const isEmpty = docs.length === 0;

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
            const isActive = doc.id === activeId;
            return (
              <div
                key={doc.id}
                role="button"
                tabIndex={0}
                onClick={() => setActiveId(doc.id)}
                onKeyDown={(e) => e.key === 'Enter' && setActiveId(doc.id)}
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
                {!isActive && doc.body && (
                  <p
                    className="mt-0.5 truncate text-[11px] leading-relaxed"
                    style={{ color: theme.textMuted }}
                  >
                    {doc.body.slice(0, 60)}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </aside>

      {/* ─── Right Pane: Editor ───────────────────────────────────────────── */}
      <main className="flex flex-1 flex-col overflow-y-auto custom-scrollbar">
        {activeDoc ? (
          <div className="mx-auto w-full max-w-3xl px-8 pt-14 pb-24">
            {/* Title */}
            <input
              id="doc-title-input"
              type="text"
              value={activeDoc.title}
              onChange={(e) => updateTitle(e.target.value)}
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
              defaultValue={activeDoc.body}
              onChange={(e) => {
                updateBody(e.target.value);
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
