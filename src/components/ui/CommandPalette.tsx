/**
 * src/components/ui/CommandPalette.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * Global Command Palette — activated by Cmd+K / Ctrl+K.
 * Role-aware commands, keyboard navigation (↑↓ Enter Esc),
 * strict zinc-scale dark aesthetic with --elora-accent accent bar.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Command,
  FileText,
  GraduationCap,
  Lightbulb,
  PlusCircle,
  Search,
  Sparkles,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { useAuth, type UserRole } from '@/auth/AuthContext';
import { useDemoMode } from '@/hooks/useDemoMode';

// ─── Types ────────────────────────────────────────────────────────────────────

interface CommandItem {
  id: string;
  label: string;
  description?: string;
  icon: React.ElementType;
  action: () => void;
  keywords?: string[];
}

// ─── Role-based command definitions ──────────────────────────────────────────

function useCommands(role: UserRole | null, isDemo: boolean, navigate: ReturnType<typeof useNavigate>): CommandItem[] {
  const base = React.useMemo(() => {
    if (role === 'teacher') {
      const prefix = isDemo ? '/teacher/demo' : '/teacher';
      return [
        {
          id: 'create-assignment',
          label: 'Create Assignment',
          description: 'Draft a new assignment for your class',
          icon: PlusCircle,
          action: () => navigate(`${prefix}/assignments`),
          keywords: ['new', 'add', 'draft', 'task'],
        },
        {
          id: 'view-insights',
          label: 'View Insights',
          description: 'Analyse class performance and student progress',
          icon: TrendingUp,
          action: () => navigate(`${prefix}/overview`),
          keywords: ['analytics', 'reports', 'stats', 'progress'],
        },
        {
          id: 'manage-classes',
          label: 'Manage Classes',
          description: 'View and manage all your classes',
          icon: Users,
          action: () => navigate(`${prefix}/classes`),
          keywords: ['classes', 'students', 'classroom'],
        },
        {
          id: 'open-copilot',
          label: 'Open Copilot',
          description: 'Launch the AI teaching assistant',
          icon: Sparkles,
          action: () => navigate(`${prefix}/copilot`),
          keywords: ['ai', 'assistant', 'help', 'elora'],
        },
      ];
    }

    if (role === 'student') {
      const prefix = isDemo ? '/student/demo' : '/student';
      return [
        {
          id: 'launch-practice',
          label: 'Launch Practice',
          description: 'Start a practice session or quiz',
          icon: GraduationCap,
          action: () => navigate(`${prefix}#practice`),
          keywords: ['quiz', 'practice', 'game', 'study'],
        },
        {
          id: 'join-class',
          label: 'Join Class',
          description: 'Enroll in a new class using an access code',
          icon: BookOpen,
          action: () => navigate(`${prefix}#join`),
          keywords: ['enroll', 'code', 'class', 'join'],
        },
        {
          id: 'view-synthesis',
          label: 'View Daily Synthesis',
          description: 'Review your AI-curated learning summary',
          icon: Lightbulb,
          action: () => navigate(`${prefix}#synthesis`),
          keywords: ['summary', 'review', 'synthesis', 'recap'],
        },
        {
          id: 'open-assignments',
          label: 'My Assignments',
          description: 'See all pending and completed assignments',
          icon: FileText,
          action: () => navigate(`${prefix}/assignments`),
          keywords: ['homework', 'tasks', 'due'],
        },
        {
          id: 'open-copilot',
          label: 'Open Copilot',
          description: 'Chat with your AI study companion',
          icon: Sparkles,
          action: () => navigate(`${prefix}/copilot`),
          keywords: ['ai', 'assistant', 'help', 'elora'],
        },
      ];
    }

    if (role === 'parent') {
      const prefix = isDemo ? '/parent/demo' : '/parent';
      return [
        {
          id: 'view-progress',
          label: "View Child's Progress",
          description: 'Check reports and recent scores',
          icon: TrendingUp,
          action: () => navigate(`${prefix}#progress`),
          keywords: ['reports', 'score', 'progress', 'grade'],
        },
        {
          id: 'open-copilot',
          label: 'Open Copilot',
          description: 'Ask the AI assistant about your child',
          icon: Sparkles,
          action: () => navigate(`${prefix}/copilot`),
          keywords: ['ai', 'help', 'assistant'],
        },
      ];
    }

    return [];
  }, [role, isDemo, navigate]);

  return base;
}

// ─── Palette Box ─────────────────────────────────────────────────────────────

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
}

export function CommandPalette({ isOpen, onClose }: CommandPaletteProps) {
  const { role } = useAuth();
  const isDemo = useDemoMode();
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const allCommands = useCommands(role, isDemo, navigate);

  const filtered = React.useMemo(() => {
    if (!query.trim()) return allCommands;
    const q = query.toLowerCase();
    return allCommands.filter(
      (cmd) =>
        cmd.label.toLowerCase().includes(q) ||
        cmd.description?.toLowerCase().includes(q) ||
        cmd.keywords?.some((k) => k.includes(q)),
    );
  }, [allCommands, query]);

  // Reset on open
  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  // Keep active item in view
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const item = list.children[activeIndex] as HTMLElement | undefined;
    item?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  const commit = useCallback(
    (index: number) => {
      const cmd = filtered[index];
      if (!cmd) return;
      onClose();
      cmd.action();
    },
    [filtered, onClose],
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((i) => (i + 1) % Math.max(filtered.length, 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((i) => (i - 1 + Math.max(filtered.length, 1)) % Math.max(filtered.length, 1));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        commit(activeIndex);
      } else if (e.key === 'Escape') {
        onClose();
      }
    },
    [activeIndex, commit, filtered.length, onClose],
  );

  if (!isOpen) return null;

  return (
    /* ── Overlay ── */
    <div
      id="command-palette-overlay"
      className="fixed inset-0 z-50 flex items-start justify-center pt-[20vh] backdrop-blur-sm"
      style={{ backgroundColor: 'rgba(9,9,11,0.60)' }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Command Palette"
    >
      {/* ── Palette Box ── */}
      <div
        id="command-palette-box"
        className="relative w-full max-w-xl overflow-hidden rounded-sm border shadow-2xl"
        style={{
          backgroundColor: 'var(--palette-bg, #18181b)',
          borderColor: 'var(--palette-border, #27272a)',
          boxShadow: '0 25px 60px rgba(0,0,0,0.55), 0 0 0 1px rgba(255,255,255,0.04)',
        }}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        {/* ── Search bar ── */}
        <div
          className="flex items-center gap-3 border-b px-4 py-3"
          style={{ borderColor: 'var(--palette-border, #27272a)' }}
        >
          <Search size={16} className="shrink-0 text-zinc-500" />
          <input
            ref={inputRef}
            id="command-palette-input"
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Type a command…"
            className="flex-1 bg-transparent text-sm text-zinc-100 placeholder-zinc-600 outline-none"
            autoComplete="off"
            spellCheck={false}
          />
          <div className="flex items-center gap-1 text-zinc-600">
            <kbd className="flex h-5 items-center gap-0.5 rounded border border-zinc-700 px-1.5 font-mono text-[10px] text-zinc-500">
              <Command size={9} />K
            </kbd>
          </div>
          <button
            onClick={onClose}
            className="rounded p-1 text-zinc-600 transition-colors hover:bg-zinc-800 hover:text-zinc-300"
            aria-label="Close palette"
          >
            <X size={15} />
          </button>
        </div>

        {/* ── Command list ── */}
        <ul
          ref={listRef}
          id="command-palette-list"
          role="listbox"
          className="max-h-72 overflow-y-auto py-1"
        >
          {filtered.length === 0 && (
            <li className="px-4 py-8 text-center text-sm text-zinc-600">
              No commands match <em className="text-zinc-500">"{query}"</em>
            </li>
          )}
          {filtered.map((cmd, i) => {
            const isActive = i === activeIndex;
            const Icon = cmd.icon;
            return (
              <li
                key={cmd.id}
                id={`cmd-item-${cmd.id}`}
                role="option"
                aria-selected={isActive}
                onMouseEnter={() => setActiveIndex(i)}
                onClick={() => commit(i)}
                className="relative flex cursor-pointer items-center gap-3 px-4 py-2.5 transition-colors duration-100"
                style={{
                  backgroundColor: isActive ? 'rgba(255,255,255,0.05)' : 'transparent',
                  color: isActive ? '#f4f4f5' : '#a1a1aa',
                }}
              >
                {/* 2px vertical accent bar on active row */}
                {isActive && (
                  <span
                    className="animate-luminous-breath absolute left-0 top-1/2 h-6 w-[2px] -translate-y-1/2 rounded-r-full"
                    style={{ backgroundColor: 'var(--elora-accent, #a58ec9)' }}
                  />
                )}

                {/* Icon */}
                <span
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border transition-colors"
                  style={{
                    backgroundColor: isActive
                      ? 'color-mix(in srgb, var(--elora-accent, #a58ec9) 14%, transparent)'
                      : 'rgba(255,255,255,0.04)',
                    borderColor: isActive
                      ? 'color-mix(in srgb, var(--elora-accent, #a58ec9) 40%, transparent)'
                      : '#27272a',
                    color: isActive ? 'var(--elora-accent, #a58ec9)' : '#71717a',
                  }}
                >
                  <Icon size={14} />
                </span>

                {/* Text */}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{cmd.label}</div>
                  {cmd.description && (
                    <div className="truncate text-xs text-zinc-600">{cmd.description}</div>
                  )}
                </div>

                {/* Enter hint on active */}
                {isActive && (
                  <kbd className="shrink-0 rounded border border-zinc-700 px-1.5 font-mono text-[10px] text-zinc-600">
                    ↵
                  </kbd>
                )}
              </li>
            );
          })}
        </ul>

        {/* ── Footer hint ── */}
        <div
          className="flex items-center justify-between border-t px-4 py-2 text-[11px] text-zinc-600"
          style={{ borderColor: 'var(--palette-border, #27272a)' }}
        >
          <span className="flex items-center gap-1.5">
            <kbd className="rounded border border-zinc-700 px-1 font-mono text-[10px]">↑↓</kbd>
            navigate
            <kbd className="rounded border border-zinc-700 px-1 font-mono text-[10px]">↵</kbd>
            select
            <kbd className="rounded border border-zinc-700 px-1 font-mono text-[10px]">Esc</kbd>
            close
          </span>
          <span className="text-zinc-700">
            {filtered.length} command{filtered.length !== 1 ? 's' : ''}
          </span>
        </div>
      </div>
    </div>
  );
}

// ─── Global listener hook (used in shell layouts) ────────────────────────────

export function useCommandPalette() {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => setIsOpen(false), []);

  return { isOpen, open, close };
}
