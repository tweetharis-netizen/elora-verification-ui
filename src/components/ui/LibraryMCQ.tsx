// src/components/ui/LibraryMCQ.tsx
// ─────────────────────────────────────────────────────────────────────────────
// Shared Multiple-Choice Question component used by both the Teacher
// Assignment Studio (isAuthoring=true, accentColor='teal') and the Student
// Deep-Focus Assignment View (isAuthoring=false, accentColor='purple').
//
// TAILWIND JIT NOTE: Dynamic class names (e.g. `border-${color}-500`) are
// tree-shaken at build time and never reach the browser. All theme variants
// must be expressed as complete, static class strings inside a lookup map.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useState } from 'react';
import { Lightbulb, Sparkles } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

export type LibraryMCQAccentColor = 'teal' | 'purple';
export type LibraryMCQStatus = 'idle' | 'answering' | 'checked';

export interface LibraryMCQProps {
  /** The question stem to display */
  question: string;
  /** Ordered list of answer options */
  options: string[];
  /** Called when the user selects an option (passes the 0-based index) */
  onSelect: (index: number) => void;
  /** Currently selected option index (null = nothing selected) */
  currentStep: number | null;
  /**
   * Role-based accent color.
   * - 'teacher' → Teacher Assignment Studio (Teal)
   * - 'student' → Student Deep-Focus View (Purple)
   */
  role?: 'teacher' | 'student';
  /**
   * When 'checked', the component shows correct / incorrect highlight states.
   * Requires correctIndex to also be passed.
   */
  status?: LibraryMCQStatus;
  /** Index of the correct answer (used when status === 'checked') */
  correctIndex?: number;
  /** Whether interaction is disabled (e.g. after answer submitted) */
  disabled?: boolean;
  /** Optional extra class applied to the outermost container */
  className?: string;

  // ─── Hint authoring / display ───────────────────────────────────────────────
  /**
   * When true, renders an editable <textarea> for the hint and an
   * "Generate with AI" button. When false (student mode), shows a toggle
   * button only when `hint` is non-empty.
   */
  isAuthoring?: boolean;
  /** The hint text. Teachers write it; students reveal it. */
  hint?: string;
  /**
   * Called by the authoring textarea's onChange.
   * Only fires when isAuthoring=true.
   */
  onHintChange?: (value: string) => void;
  /**
   * Called when the teacher clicks "Generate with AI".
   * Only fires when isAuthoring=true.
   */
  onGenerateHint?: () => void;
}

// ─── Color Theme Map ──────────────────────────────────────────────────────────
// Every class string must be a complete literal so Tailwind JIT retains it.

const THEME = {
  teal: {
    optionBase:
      'border border-slate-200 rounded-md p-4 mb-3 transition-colors cursor-pointer flex items-center gap-3 bg-white hover:border-teal-500 hover:bg-teal-50/50',
    optionSelected:
      'border border-teal-500 bg-teal-50/50 rounded-md p-4 mb-3 transition-colors cursor-pointer flex items-center gap-3',
    optionCorrect:
      'border border-emerald-500 bg-emerald-50/80 rounded-md p-4 mb-3 transition-colors flex items-center gap-3',
    optionWrong:
      'border border-red-400 bg-red-50/80 rounded-md p-4 mb-3 transition-colors flex items-center gap-3',
    optionDimmed:
      'border border-slate-200 rounded-md p-4 mb-3 transition-colors flex items-center gap-3 opacity-40',
    indicator:
      'w-5 h-5 rounded-full border-2 border-slate-300 shrink-0 flex items-center justify-center transition-colors',
    indicatorSelected:
      'w-5 h-5 rounded-full bg-teal-500 border-2 border-teal-500 shrink-0 flex items-center justify-center',
    indicatorCorrect:
      'w-5 h-5 rounded-full bg-emerald-500 border-2 border-emerald-500 shrink-0 flex items-center justify-center',
    indicatorWrong:
      'w-5 h-5 rounded-full bg-red-400 border-2 border-red-400 shrink-0 flex items-center justify-center',
    labelSelected: 'font-medium text-sm text-teal-700',
    labelDefault: 'font-medium text-sm text-slate-600',
    hintToggle:
      'flex items-center gap-1.5 text-sm font-medium text-teal-600 hover:text-teal-700 transition-colors',
    hintBox:
      'mt-2 p-3 bg-teal-50/60 border border-teal-100 rounded-md text-sm text-teal-800 leading-relaxed',
    hintTextarea:
      'w-full text-sm text-slate-700 bg-white border border-slate-200 rounded-md p-3 resize-none focus:outline-none focus:ring-2 focus:ring-teal-400/40 focus:border-teal-400 placeholder:text-slate-300 transition-colors',
    aiButton:
      'flex items-center gap-1.5 px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold rounded-md transition-colors shadow-sm',
  },
  purple: {
    optionBase:
      'border border-slate-200 rounded-md p-4 mb-3 transition-colors cursor-pointer flex items-center gap-3 bg-white hover:border-purple-500 hover:bg-purple-50/50',
    optionSelected:
      'border border-purple-500 bg-purple-50/50 rounded-md p-4 mb-3 transition-colors cursor-pointer flex items-center gap-3',
    optionCorrect:
      'border border-emerald-500 bg-emerald-50/80 rounded-md p-4 mb-3 transition-colors flex items-center gap-3',
    optionWrong:
      'border border-red-400 bg-red-50/80 rounded-md p-4 mb-3 transition-colors flex items-center gap-3',
    optionDimmed:
      'border border-slate-200 rounded-md p-4 mb-3 transition-colors flex items-center gap-3 opacity-40',
    indicator:
      'w-5 h-5 rounded-full border-2 border-slate-300 shrink-0 flex items-center justify-center transition-colors',
    indicatorSelected:
      'w-5 h-5 rounded-full bg-purple-500 border-2 border-purple-500 shrink-0 flex items-center justify-center',
    indicatorCorrect:
      'w-5 h-5 rounded-full bg-emerald-500 border-2 border-emerald-500 shrink-0 flex items-center justify-center',
    indicatorWrong:
      'w-5 h-5 rounded-full bg-red-400 border-2 border-red-400 shrink-0 flex items-center justify-center',
    labelSelected: 'font-medium text-sm text-purple-700',
    labelDefault: 'font-medium text-sm text-slate-600',
    hintToggle:
      'flex items-center gap-1.5 text-sm font-medium text-purple-600 hover:text-purple-700 transition-colors',
    hintBox:
      'mt-2 p-3 bg-purple-50/60 border border-purple-100 rounded-md text-sm text-purple-900 leading-relaxed',
    hintTextarea:
      'w-full text-sm text-slate-700 bg-white border border-slate-200 rounded-md p-3 resize-none focus:outline-none focus:ring-2 focus:ring-purple-400/40 focus:border-purple-400 placeholder:text-slate-300 transition-colors',
    aiButton:
      'flex items-center gap-1.5 px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold rounded-md transition-colors shadow-sm',
  },
} as const;

// ─── Component ────────────────────────────────────────────────────────────────

export const LibraryMCQ: React.FC<LibraryMCQProps> = ({
  question,
  options,
  onSelect,
  currentStep,
  role = 'student',
  status = 'idle',
  correctIndex,
  disabled = false,
  className = '',
  isAuthoring = false,
  hint = '',
  onHintChange,
  onGenerateHint,
}) => {
  const accentColor = role === 'teacher' ? 'teal' : 'purple';
  const t = THEME[accentColor];
  const isChecked = status === 'checked';

  // Student-side local reveal toggle
  const [hintRevealed, setHintRevealed] = useState(false);

  // ─── Option styling helpers ──────────────────────────────────────────────────

  const resolveOptionClass = (idx: number): string => {
    if (isChecked) {
      if (idx === correctIndex) return t.optionCorrect;
      if (idx === currentStep && idx !== correctIndex) return t.optionWrong;
      return t.optionDimmed;
    }
    if (currentStep === idx) return t.optionSelected;
    return t.optionBase;
  };

  const resolveIndicatorClass = (idx: number): string => {
    if (isChecked) {
      if (idx === correctIndex) return t.indicatorCorrect;
      if (idx === currentStep && idx !== correctIndex) return t.indicatorWrong;
      return t.indicator;
    }
    if (currentStep === idx) return t.indicatorSelected;
    return t.indicator;
  };

  const showDot = (idx: number): boolean => {
    if (isChecked)
      return idx === correctIndex || (idx === currentStep && idx !== correctIndex);
    return currentStep === idx;
  };

  // ─── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className={`bg-white border border-slate-200 rounded-xl shadow-sm p-6 ${className}`}>
      {/* Question stem — only rendered when non-empty (parent may handle display) */}
      {question && (
        <p className="text-base font-semibold text-slate-900 leading-relaxed mb-5">
          {question}
        </p>
      )}

      {/* Options list */}
      <div role="radiogroup" aria-label="Answer choices">
        {options.map((opt, idx) => (
          <button
            key={idx}
            role="radio"
            aria-checked={currentStep === idx}
            onClick={() => !disabled && !isChecked && onSelect(idx)}
            disabled={disabled || isChecked}
            className={`w-full text-left ${resolveOptionClass(idx)}`}
          >
            {/* Radio indicator */}
            <span className={resolveIndicatorClass(idx)}>
              {showDot(idx) && (
                <span className="w-2 h-2 rounded-full bg-white block" />
              )}
            </span>

            {/* Option text */}
            <span
              className={
                currentStep === idx && !isChecked
                  ? t.labelSelected
                  : t.labelDefault
              }
            >
              {opt}
            </span>
          </button>
        ))}
      </div>

      {/* ─── Hint section ──────────────────────────────────────────────────────── */}
      <div className="mt-4">
        {isAuthoring ? (
          /* ── Teacher authoring mode: editable textarea + AI generate button ── */
          <div className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 uppercase tracking-wider">
              <Lightbulb size={13} className="text-teal-500" />
              Hint for students
            </label>
            <textarea
              value={hint}
              onChange={(e) => onHintChange?.(e.target.value)}
              rows={2}
              placeholder="Write a Socratic hint that nudges without revealing the answer…"
              className={t.hintTextarea}
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => onGenerateHint?.()}
                className={t.aiButton}
              >
                <Sparkles size={12} />
                Generate with AI
              </button>
            </div>
          </div>
        ) : hint ? (
          /* ── Student consumption mode: toggle button + reveal panel ─────────── */
          <div>
            <button
              type="button"
              onClick={() => setHintRevealed((prev) => !prev)}
              className={t.hintToggle}
            >
              <Lightbulb size={15} />
              {hintRevealed ? 'Hide hint' : 'Need a hint?'}
            </button>
            {hintRevealed && (
              <div className={t.hintBox}>
                {hint}
              </div>
            )}
          </div>
        ) : null /* no hint available in student mode — render nothing */}
      </div>
    </div>
  );
};

export default LibraryMCQ;
