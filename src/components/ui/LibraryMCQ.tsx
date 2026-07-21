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
import { Lightbulb, Sparkles, Pencil, CheckCircle2 } from 'lucide-react';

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
  selectedIndex?: number | null;
  /** Currently selected option index (fallback for backward compatibility) */
  currentStep?: number | null;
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

  // ─── Progress Tracking Header ──────────────────────────────────────────────
  /** Total number of steps / questions in the quiz */
  totalSteps?: number;
  /** Current progress percentage */
  progressPercentage?: number;
  /** If true, renders without the card container's borders, padding, background, and shadow */
  borderless?: boolean;
  
  // ─── Open-ended support ───────────────────────────────────────────────────
  /** Current text value for open-ended questions */
  textValue?: string;
  /** Called when the textarea value changes */
  onTextChange?: (value: string) => void;
  
  // ─── Grading & robust hint mapping ───────────────────────────────────────
  correctOptionIndex?: number;
  correctAnswer?: string;
  explanation?: string;
  reasoning?: string;
}

// ─── Color Theme Map ──────────────────────────────────────────────────────────
// Every class string must be a complete literal so Tailwind JIT retains it.

const THEME = {
  teal: {
    optionBase:
      'border border-slate-200 rounded-xl p-4 mb-3 transition-all cursor-pointer flex items-center gap-3 bg-white hover:border-teal-500 hover:bg-slate-50',
    optionSelected:
      'border border-teal-500 bg-teal-50 rounded-xl p-4 mb-3 transition-all cursor-pointer flex items-center gap-3',
    optionCorrect:
      'border border-emerald-500 bg-emerald-50 rounded-xl p-4 mb-3 transition-all flex items-center gap-3',
    optionWrong:
      'border border-red-400 bg-red-50 rounded-xl p-4 mb-3 transition-all flex items-center gap-3',
    optionDimmed:
      'border border-slate-200 rounded-xl p-4 mb-3 transition-all flex items-center gap-3 opacity-40',
    indicator:
      'w-5 h-5 rounded-full border-2 border-slate-300 shrink-0 flex items-center justify-center transition-all',
    indicatorSelected:
      'w-5 h-5 rounded-full bg-teal-600 border-2 border-teal-600 shrink-0 flex items-center justify-center transition-all',
    indicatorCorrect:
      'w-5 h-5 rounded-full bg-emerald-500 border-2 border-emerald-500 shrink-0 flex items-center justify-center transition-all',
    indicatorWrong:
      'w-5 h-5 rounded-full bg-red-400 border-2 border-red-400 shrink-0 flex items-center justify-center transition-all',
    labelSelected: 'font-medium text-sm text-teal-700',
    labelDefault: 'font-medium text-sm text-slate-600',
    hintToggle:
      'flex items-center gap-2 mt-2 text-sm font-medium text-teal-600 hover:text-teal-700 transition-colors',
    hintBox:
      'bg-slate-50 border-none rounded-xl p-4 mt-3 text-slate-700 text-sm leading-relaxed',
    hintTextarea:
      'w-full text-sm text-slate-700 bg-white border border-slate-200 rounded-xl p-3 resize-none focus:outline-none focus:ring-2 focus:ring-teal-400/40 focus:border-teal-400 placeholder:text-slate-300 transition-colors',
    aiButton:
      'flex items-center gap-1.5 px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold rounded-xl transition-colors shadow-sm',
  },
  purple: {
    optionBase:
      'border border-slate-200 rounded-xl p-4 mb-3 transition-all cursor-pointer flex items-center gap-3 bg-white hover:border-[#68507B] hover:bg-slate-50',
    optionSelected:
      'border border-[#68507B] bg-[#F5EEFF] rounded-xl p-4 mb-3 transition-all cursor-pointer flex items-center gap-3',
    optionCorrect:
      'border border-emerald-500 bg-emerald-50 rounded-xl p-4 mb-3 transition-all flex items-center gap-3',
    optionWrong:
      'border border-red-400 bg-red-50 rounded-xl p-4 mb-3 transition-all flex items-center gap-3',
    optionDimmed:
      'border border-slate-200 rounded-xl p-4 mb-3 transition-all flex items-center gap-3 opacity-40',
    indicator:
      'w-5 h-5 rounded-full border-2 border-slate-300 shrink-0 flex items-center justify-center transition-all',
    indicatorSelected:
      'w-5 h-5 rounded-full bg-[#68507B] border-2 border-[#68507B] shrink-0 flex items-center justify-center transition-all',
    indicatorCorrect:
      'w-5 h-5 rounded-full bg-emerald-500 border-2 border-emerald-500 shrink-0 flex items-center justify-center transition-all',
    indicatorWrong:
      'w-5 h-5 rounded-full bg-red-400 border-2 border-red-400 shrink-0 flex items-center justify-center transition-all',
    labelSelected: 'font-medium text-sm text-[#68507B]',
    labelDefault: 'font-medium text-sm text-slate-600',
    hintToggle:
      'flex items-center gap-2 mt-2 text-sm font-medium text-[#68507B] hover:opacity-80 transition-opacity',
    hintBox:
      'bg-slate-50 border-none rounded-xl p-4 mt-3 text-slate-700 text-sm leading-relaxed',
    hintTextarea:
      'w-full text-sm text-slate-700 bg-white border border-slate-200 rounded-xl p-3 resize-none focus:outline-none focus:ring-2 focus:ring-[#68507B]/40 focus:border-[#68507B] placeholder:text-slate-300 transition-colors',
    aiButton:
      'flex items-center gap-1.5 px-3 py-1.5 bg-[#68507B] hover:opacity-90 text-white text-xs font-semibold rounded-xl transition-all shadow-sm',
  },
} as const;

// ─── Component ────────────────────────────────────────────────────────────────

// ─── Markdown Utility ────────────────────────────────────────────────────────
const renderMarkdownBold = (text: string) => {
  if (!text) return null;
  const parts = text.split(/(\*\*.*?\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      return (
        <span key={i} className="font-bold text-slate-900">
          {part.slice(2, -2)}
        </span>
      );
    }
    return part;
  });
};

export const LibraryMCQ: React.FC<LibraryMCQProps> = ({
  question,
  options,
  onSelect,
  selectedIndex,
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
  textValue,
  onTextChange,
  totalSteps,
  progressPercentage,
  borderless = false,
  correctOptionIndex,
  correctAnswer,
  explanation,
  reasoning,
}) => {
  const accentColor = role === 'teacher' ? 'teal' : 'purple';
  const t = THEME[accentColor];
  const isChecked = status === 'checked';

  // Fallback for backwards compatibility if totalSteps is not present
  const activeSelectedIndex = selectedIndex !== undefined ? selectedIndex : (totalSteps === undefined ? currentStep : null);

  // Student-side local reveal toggle
  const [hintRevealed, setHintRevealed] = useState(false);

  // Safely check both the index and the literal string for display and formatting
  const actualCorrectIndex = (() => {
    if (correctOptionIndex !== undefined) return correctOptionIndex;
    if (correctIndex !== undefined) return correctIndex;
    if (correctAnswer !== undefined && options) {
      const idx = options.indexOf(correctAnswer);
      if (idx !== -1) return idx;
    }
    return 0;
  })();

  const correctText = (() => {
    if (correctOptionIndex !== undefined && options && options[correctOptionIndex] !== undefined) {
      return options[correctOptionIndex];
    }
    if (correctAnswer !== undefined) {
      return correctAnswer;
    }
    if (correctIndex !== undefined && options && options[correctIndex] !== undefined) {
      return options[correctIndex];
    }
    return options && options[0] ? options[0] : '';
  })();

  const hintText = hint || explanation || reasoning || "No hint available for this question.";

  // ─── Option styling helpers ──────────────────────────────────────────────────

  const resolveOptionClass = (idx: number): string => {
    if (isChecked) {
      if (idx === actualCorrectIndex) return t.optionCorrect;
      if (idx === activeSelectedIndex && idx !== actualCorrectIndex) return t.optionWrong;
      return t.optionDimmed;
    }
    if (activeSelectedIndex === idx) return t.optionSelected;
    return t.optionBase;
  };

  const resolveIndicatorClass = (idx: number): string => {
    if (isChecked) {
      if (idx === actualCorrectIndex) return t.indicatorCorrect;
      if (idx === activeSelectedIndex && idx !== actualCorrectIndex) return t.indicatorWrong;
      return t.indicator;
    }
    if (activeSelectedIndex === idx) return t.indicatorSelected;
    return t.indicator;
  };

  const showDot = (idx: number): boolean => {
    if (isChecked)
      return idx === actualCorrectIndex || (idx === activeSelectedIndex && idx !== actualCorrectIndex);
    return activeSelectedIndex === idx;
  };

  // ─── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className={borderless ? className : `bg-white border border-slate-200 rounded-2xl shadow-sm p-6 sm:p-8 ${className}`}>
      {/* Header & Progress Bar */}
      {totalSteps !== undefined && currentStep !== undefined && (
        <>
          <div className="flex justify-between items-center mb-2">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
              QUESTION {currentStep} OF {totalSteps}
            </span>
            <div className="flex items-center gap-1.5">
              {progressPercentage !== undefined && (
                <span className="text-xs font-bold text-slate-400">
                  {Math.round(progressPercentage)}%
                </span>
              )}
              {isAuthoring && <Pencil size={14} className="text-slate-400" />}
            </div>
          </div>
          {progressPercentage !== undefined && (
            <div className="w-full h-2 bg-slate-100 rounded-full mb-6">
              <div
                className={`h-2 rounded-full ${accentColor === 'teal' ? 'bg-teal-500' : 'bg-[#68507B]'}`}
                style={{ width: Math.round(progressPercentage) + '%' }}
                />
            </div>
          )}
        </>
      )}

      {/* Question text */}
      {question && (
        <p className="text-2xl font-medium text-slate-700 mb-6">
          {renderMarkdownBold(question)}
        </p>
      )}

      {/* Options list or Textarea for open-ended */}
      {options && options.length > 0 ? (
        <div role="radiogroup" aria-label="Answer choices">
          {options.map((opt, idx) => (
            <button
              key={idx}
              role="radio"
              aria-checked={activeSelectedIndex === idx}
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
                  activeSelectedIndex === idx && !isChecked
                    ? t.labelSelected
                    : t.labelDefault
                }
              >
                {opt}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <textarea
          value={textValue || ''}
          onChange={(e) => onTextChange?.(e.target.value)}
          disabled={disabled || isChecked}
          placeholder="Type your answer here..."
          className={`w-full p-4 border border-gray-200 rounded-md focus:outline-none focus:ring-2 transition-all resize-y min-h-[120px] text-slate-700 bg-white ${
            accentColor === 'teal' 
              ? 'focus:ring-teal-500/50 focus:border-teal-500' 
              : 'focus:ring-[#68507B]/50 focus:border-[#68507B]'
          } ${disabled ? 'opacity-70 bg-slate-50 cursor-not-allowed' : ''}`}
        />
      )}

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
          </div>
        ) : (hint || explanation || reasoning) ? (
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
                {hintText}
              </div>
            )}
          </div>
        ) : null /* no hint available in student mode — render nothing */}
      </div>

      {/* Correct Answer Box */}
      {isChecked && correctText && (
        <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-4 mt-4 flex items-center gap-2 text-emerald-700 font-medium">
          <CheckCircle2 className="text-emerald-600" size={16} />
          <span>Correct Answer: {correctText}</span>
        </div>
      )}
    </div>
  );
};

export default LibraryMCQ;
