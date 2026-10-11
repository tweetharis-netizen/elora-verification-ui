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
import { Lightbulb, Pencil, CheckCircle2 } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

export type LibraryMCQAccentColor = 'teal' | 'purple';
export type LibraryMCQStatus = 'idle' | 'answering' | 'checked';

export interface LibraryMCQProps {
  /** The question stem to display */
  question?: string;
  /** Ordered list of answer options */
  options?: string[];
  /** Called when the user selects an option (passes the 0-based index) */
  onSelect?: (index: number) => void;
  /** Currently selected option index (null = nothing selected) */
  selectedIndex?: number | null;
  /** Currently selected option index (fallback for backward compatibility) */
  currentStep?: number | string | null;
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
  totalSteps?: number | string;
  /** Current progress percentage */
  progressPercentage?: number | string;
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
  /** Prevent client-side right/wrong reveal until the server has graded the response. */
  revealCorrectAnswer?: boolean;
  explanation?: string;
  reasoning?: string;
}

// ─── Defensive Helpers ───────────────────────────────────────────────────────

/** Safely extracts a displayable string from any primitive, object, or nullish value */
export function safeExtractString(val: unknown): string {
  if (typeof val === 'string') return val;
  if (val == null) return '';
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if (typeof obj.text === 'string') return obj.text;
    if (typeof obj.prompt === 'string') return obj.prompt;
    if (typeof obj.questionText === 'string') return obj.questionText;
    if (typeof obj.question === 'string') return obj.question;
    if (typeof obj.label === 'string' && typeof obj.value === 'string') return `${obj.label}: ${obj.value}`;
    if (typeof obj.value === 'string') return obj.value;
    if (typeof obj.label === 'string') return obj.label;
    if (typeof obj.content === 'string') return obj.content;
    if (typeof obj.title === 'string') return obj.title;
    if (typeof obj.hint === 'string') return obj.hint;
    if (typeof obj.explanation === 'string') return obj.explanation;
    if (typeof obj.reasoning === 'string') return obj.reasoning;
    if (typeof (obj as any).toString === 'function') {
      const str = (obj as any).toString();
      if (str !== '[object Object]') return str;
    }
  }
  return '';
}

/** Safely normalizes raw options (array of strings/objects, key-value maps, stringified JSON arrays, etc.) into clean string[] */
export function safeNormalizeOptions(rawOptions: unknown): string[] {
  if (!rawOptions) return [];
  if (Array.isArray(rawOptions)) {
    return rawOptions
      .map(safeExtractString)
      .filter((opt) => typeof opt === 'string' && opt.trim().length > 0);
  }
  if (typeof rawOptions === 'string') {
    const trimmed = rawOptions.trim();
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return safeNormalizeOptions(parsed);
        }
      } catch {
        // Fall back to treating as a standard single-string option
      }
    }
    return trimmed.length > 0 ? [trimmed] : [];
  }
  if (typeof rawOptions === 'object') {
    return Object.values(rawOptions as Record<string, unknown>)
      .map(safeExtractString)
      .filter((opt) => typeof opt === 'string' && opt.trim().length > 0);
  }
  return [];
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

// ─── Markdown Utility ────────────────────────────────────────────────────────
const renderMarkdownBold = (rawText: unknown) => {
  const text = safeExtractString(rawText);
  if (!text || !text.trim()) return null;
  const parts = text.split(/(\*\*.*?\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      return (
        <span key={i} className="font-bold text-slate-900 dark:text-white">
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
  revealCorrectAnswer = true,
  explanation,
  reasoning,
}) => {
  const accentColor = role === 'teacher' ? 'teal' : 'purple';
  const t = THEME[accentColor];
  const isChecked = status === 'checked';

  // Defensive sanitization of all incoming data boundaries
  const safeOptions = safeNormalizeOptions(options);
  const safeQuestion = safeExtractString(question);
  const safeHint = safeExtractString(hint);
  const safeExplanation = safeExtractString(explanation);
  const safeReasoning = safeExtractString(reasoning);
  const safeCorrectAnswer = safeExtractString(correctAnswer);

  // Fallback for backwards compatibility if totalSteps is not present
  const activeSelectedIndex = selectedIndex !== undefined ? selectedIndex : (totalSteps === undefined ? (typeof currentStep === 'number' ? currentStep : null) : null);

  // Student-side local reveal toggle
  const [hintRevealed, setHintRevealed] = useState(false);

  // Safely compute correct option index with range validation
  const actualCorrectIndex = (() => {
    if (!revealCorrectAnswer) return -1;
    if (typeof correctOptionIndex === 'number' && !isNaN(correctOptionIndex) && correctOptionIndex >= 0) {
      return correctOptionIndex;
    }
    if (typeof correctIndex === 'number' && !isNaN(correctIndex) && correctIndex >= 0) {
      return correctIndex;
    }
    if (safeCorrectAnswer && safeOptions.length > 0) {
      const idx = safeOptions.indexOf(safeCorrectAnswer);
      if (idx !== -1) return idx;
    }
    return 0;
  })();

  // Safely extract string for correct text label
  const correctText = (() => {
    if (!revealCorrectAnswer) return '';
    if (typeof correctOptionIndex === 'number' && safeOptions[correctOptionIndex] !== undefined) {
      return safeOptions[correctOptionIndex];
    }
    if (safeCorrectAnswer) {
      return safeCorrectAnswer;
    }
    if (typeof correctIndex === 'number' && safeOptions[correctIndex] !== undefined) {
      return safeOptions[correctIndex];
    }
    return safeOptions.length > 0 ? safeOptions[0] : '';
  })();

  const hintText = safeHint || safeExplanation || safeReasoning || "No hint available for this question.";

  // Safe percentage parsing
  const numericProgress = typeof progressPercentage === 'number' 
    ? progressPercentage 
    : typeof progressPercentage === 'string' 
    ? parseFloat(progressPercentage) 
    : undefined;
  const isProgressValid = numericProgress !== undefined && !isNaN(numericProgress);

  // ─── Option styling helpers ──────────────────────────────────────────────────

  const resolveOptionClass = (idx: number): string => {
    if (isChecked && !revealCorrectAnswer) {
      return idx === activeSelectedIndex ? t.optionSelected : t.optionBase;
    }
    if (isChecked) {
      if (idx === actualCorrectIndex) return t.optionCorrect;
      if (idx === activeSelectedIndex && idx !== actualCorrectIndex) return t.optionWrong;
      return t.optionDimmed;
    }
    if (activeSelectedIndex === idx) return t.optionSelected;
    return t.optionBase;
  };

  const resolveIndicatorClass = (idx: number): string => {
    if (isChecked && !revealCorrectAnswer) {
      return idx === activeSelectedIndex ? t.indicatorSelected : t.indicator;
    }
    if (isChecked) {
      if (idx === actualCorrectIndex) return t.indicatorCorrect;
      if (idx === activeSelectedIndex && idx !== actualCorrectIndex) return t.indicatorWrong;
      return t.indicator;
    }
    if (activeSelectedIndex === idx) return t.indicatorSelected;
    return t.indicator;
  };

  const showDot = (idx: number): boolean => {
    if (isChecked && !revealCorrectAnswer) return idx === activeSelectedIndex;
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
              QUESTION {safeExtractString(currentStep)} OF {safeExtractString(totalSteps)}
            </span>
            <div className="flex items-center gap-1.5">
              {isProgressValid && (
                <span className="text-xs font-bold text-slate-400">
                  {Math.round(numericProgress)}%
                </span>
              )}
              {isAuthoring && <Pencil size={14} className="text-slate-400" />}
            </div>
          </div>
          {isProgressValid && (
            <div className="w-full h-2 bg-slate-100 rounded-full mb-6">
              <div
                className={`h-2 rounded-full ${accentColor === 'teal' ? 'bg-teal-500' : 'bg-[#68507B]'}`}
                style={{ width: Math.round(numericProgress) + '%' }}
              />
            </div>
          )}
        </>
      )}

      {/* Question text */}
      {safeQuestion && (
        <p className="text-2xl font-medium text-slate-700 mb-6">
          {renderMarkdownBold(safeQuestion)}
        </p>
      )}

      {/* Options list or Textarea for open-ended */}
      {safeOptions.length > 0 ? (
        <div role="radiogroup" aria-label="Answer choices">
          {safeOptions.map((opt, idx) => (
            <button
              key={idx}
              role="radio"
              aria-checked={activeSelectedIndex === idx}
              onClick={() => !disabled && !isChecked && onSelect && onSelect(idx)}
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
      ) : !isAuthoring && (textValue !== undefined || onTextChange !== undefined) ? (
        <textarea
          value={safeExtractString(textValue)}
          onChange={(e) => onTextChange?.(e.target.value)}
          disabled={disabled || isChecked}
          placeholder="Type your answer here..."
          className={`w-full p-4 border border-gray-200 rounded-md focus:outline-none focus:ring-2 transition-all resize-y min-h-[120px] text-slate-700 bg-white ${
            accentColor === 'teal' 
              ? 'focus:ring-teal-500/50 focus:border-teal-500' 
              : 'focus:ring-[#68507B]/50 focus:border-[#68507B]'
          } ${disabled ? 'opacity-70 bg-slate-50 cursor-not-allowed' : ''}`}
        />
      ) : null}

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
              value={safeHint}
              onChange={(e) => onHintChange?.(e.target.value)}
              rows={2}
              placeholder="Write a Socratic hint that nudges without revealing the answer…"
              className={t.hintTextarea}
            />
          </div>
        ) : (safeHint || safeExplanation || safeReasoning) ? (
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
          <span>{`Correct Answer: ${correctText}`}</span>
        </div>
      )}
    </div>
  );
};

export default LibraryMCQ;
