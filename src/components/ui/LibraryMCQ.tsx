// src/components/ui/LibraryMCQ.tsx
// ─────────────────────────────────────────────────────────────────────────────
// Shared Multiple-Choice Question component used by both the Teacher
// Assignment Studio and the Student Deep-Focus Assignment View.
//
// TAILWIND JIT NOTE: Dynamic class names (e.g. `border-${color}-500`) are
// tree-shaken at build time and never reach the browser. All theme variants
// must be expressed as complete, static class strings inside a lookup map.
// ─────────────────────────────────────────────────────────────────────────────

import React from 'react';

// ─── Types ────────────────────────────────────────────────────────────────────

export type LibraryMCQAccentColor = 'teal' | 'purple';

export interface LibraryMCQOption {
  /** Display text for this choice */
  label: string;
  /** Unique value / index passed back to onSelect */
  value: number;
}

export type LibraryMCQStatus = 'idle' | 'answering' | 'checked';

export interface LibraryMCQProps {
  /** The question stem to display */
  question: string;
  /** Ordered list of answer options */
  options: string[];
  /** Called when the student selects an option (passes the 0-based index) */
  onSelect: (index: number) => void;
  /** Currently selected option index (null = nothing selected) */
  currentStep: number | null;
  /**
   * Role-based accent color.
   * - 'teal'   -> Teacher Assignment Studio
   * - 'purple' -> Student Deep-Focus View
   */
  accentColor?: LibraryMCQAccentColor;
  /**
   * Optional: when 'checked', the component can show correct/incorrect
   * highlight states (pass correctIndex + status for full feedback mode).
   */
  status?: LibraryMCQStatus;
  /** Index of the correct answer (used when status === 'checked') */
  correctIndex?: number;
  /** Whether interaction is disabled (e.g. after submitting) */
  disabled?: boolean;
  /** Optional: extra class applied to the outermost container */
  className?: string;
}

// ─── Color Theme Map ──────────────────────────────────────────────────────────
// Every class string must be complete so Tailwind JIT keeps them in the bundle.

const THEME = {
  teal: {
    optionBase:
      'border border-slate-200 rounded-md p-4 mb-3 transition-colors cursor-pointer flex items-center gap-3 bg-white hover:border-teal-500 hover:bg-teal-50/50',
    optionSelected:
      'border border-teal-500 bg-teal-50/50 rounded-md p-4 mb-3 transition-colors cursor-pointer flex items-center gap-3',
    optionCorrect:
      'border border-emerald-500 bg-emerald-50/80 rounded-md p-4 mb-3 transition-colors flex items-center gap-3 opacity-100',
    optionWrong:
      'border border-red-400 bg-red-50/80 rounded-md p-4 mb-3 transition-colors flex items-center gap-3',
    optionDimmed:
      'border border-slate-200 rounded-md p-4 mb-3 transition-colors flex items-center gap-3 opacity-40',
    indicator:
      'w-5 h-5 rounded-full border-2 border-slate-300 shrink-0 flex items-center justify-center transition-colors',
    indicatorSelected: 'w-5 h-5 rounded-full bg-teal-500 border-2 border-teal-500 shrink-0 flex items-center justify-center',
    indicatorCorrect: 'w-5 h-5 rounded-full bg-emerald-500 border-2 border-emerald-500 shrink-0 flex items-center justify-center',
    indicatorWrong: 'w-5 h-5 rounded-full bg-red-400 border-2 border-red-400 shrink-0 flex items-center justify-center',
    labelSelected: 'font-medium text-sm text-teal-700',
    labelDefault: 'font-medium text-sm text-slate-700',
  },
  purple: {
    optionBase:
      'border border-slate-200 rounded-md p-4 mb-3 transition-colors cursor-pointer flex items-center gap-3 bg-white hover:border-purple-500 hover:bg-purple-50/50',
    optionSelected:
      'border border-purple-500 bg-purple-50/50 rounded-md p-4 mb-3 transition-colors cursor-pointer flex items-center gap-3',
    optionCorrect:
      'border border-emerald-500 bg-emerald-50/80 rounded-md p-4 mb-3 transition-colors flex items-center gap-3 opacity-100',
    optionWrong:
      'border border-red-400 bg-red-50/80 rounded-md p-4 mb-3 transition-colors flex items-center gap-3',
    optionDimmed:
      'border border-slate-200 rounded-md p-4 mb-3 transition-colors flex items-center gap-3 opacity-40',
    indicator:
      'w-5 h-5 rounded-full border-2 border-slate-300 shrink-0 flex items-center justify-center transition-colors',
    indicatorSelected: 'w-5 h-5 rounded-full bg-purple-500 border-2 border-purple-500 shrink-0 flex items-center justify-center',
    indicatorCorrect: 'w-5 h-5 rounded-full bg-emerald-500 border-2 border-emerald-500 shrink-0 flex items-center justify-center',
    indicatorWrong: 'w-5 h-5 rounded-full bg-red-400 border-2 border-red-400 shrink-0 flex items-center justify-center',
    labelSelected: 'font-medium text-sm text-purple-700',
    labelDefault: 'font-medium text-sm text-slate-700',
  },
} as const;

// ─── Component ────────────────────────────────────────────────────────────────

export const LibraryMCQ: React.FC<LibraryMCQProps> = ({
  question,
  options,
  onSelect,
  currentStep,
  accentColor = 'purple',
  status = 'idle',
  correctIndex,
  disabled = false,
  className = '',
}) => {
  const t = THEME[accentColor];
  const isChecked = status === 'checked';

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
    if (isChecked) return idx === correctIndex || (idx === currentStep && idx !== correctIndex);
    return currentStep === idx;
  };

  return (
    <div className={`bg-white border border-slate-200 rounded-lg p-6 ${className}`}>
      {/* Question stem */}
      <p className="text-base font-semibold text-slate-800 leading-relaxed mb-5">
        {question}
      </p>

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

            {/* Option label */}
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
    </div>
  );
};

export default LibraryMCQ;
