import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { RotateCcw, ArrowRight } from 'lucide-react';

interface WorkingLine {
  id: string;
  lineNumber: number;
  expression: string;
  fixedExpression?: string;
  isErrorLine: boolean;
}

const WORKING_LINES: WorkingLine[] = [
  {
    id: 'line-1',
    lineNumber: 1,
    expression: '(2x + 1)(x – 3) > 0',
    isErrorLine: false,
  },
  {
    id: 'line-2',
    lineNumber: 2,
    expression: 'Critical values: x = –½, 3',
    isErrorLine: false,
  },
  {
    id: 'line-3',
    lineNumber: 3,
    expression: '∴ –½ < x < 3',
    fixedExpression: '∴ x < –½ or x > 3',
    isErrorLine: true,
  },
];

interface StepCheckerCardProps {
  cardRef?: React.RefObject<HTMLDivElement | null>;
  isHighlighted?: boolean;
}

export const StepCheckerCard: React.FC<StepCheckerCardProps> = ({
  cardRef,
  isHighlighted = false,
}) => {
  const [selectedLineId, setSelectedLineId] = useState<string | null>(null);
  const [isFixed, setIsFixed] = useState(false);

  const earnedMarks = isFixed ? 3 : 2;

  const handleLineClick = (lineId: string) => {
    if (isFixed) return;
    setSelectedLineId(lineId);
  };

  const handleApplyFix = () => {
    setSelectedLineId('line-3');
    setIsFixed(true);
  };

  const handleReset = () => {
    setSelectedLineId(null);
    setIsFixed(false);
  };

  return (
    <div
      id="step-checker"
      ref={cardRef}
      tabIndex={-1}
      aria-label="Interactive MOE Step-Checker"
      className={`w-full overflow-hidden rounded-2xl bg-white text-elora-400 border shadow-2xl transition-all duration-300 focus:outline-none ${
        isHighlighted
          ? 'border-[#DDB76A] ring-4 ring-[#DDB76A]/35'
          : 'border-white/20 ring-1 ring-black/5'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-3.5 border-b border-elora-400/10">
        <span className="text-[11px] font-bold uppercase tracking-wider text-elora-200">
          SEC 3 G3 A-MATH · QUADRATICS
        </span>

        <span
          aria-live="polite"
          className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold shrink-0 transition-colors ${
            isFixed
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              : 'bg-amber-50 text-amber-900 border border-amber-200'
          }`}
        >
          {earnedMarks} / 3 marks
        </span>
      </div>

      {/* Question & Prompt */}
      <div className="px-5 py-4 bg-[#FBF9F4] border-b border-elora-400/10">
        <p className="text-lg sm:text-xl font-semibold text-elora-400 tracking-tight">
          Solve 2x² – 5x – 3 &gt; 0.
        </p>
        <p className="mt-1 text-xs sm:text-sm text-elora-300/80">
          {isFixed
            ? "Fixed — full 3/3 marks. That's how Elora catches exact lost marks."
            : 'This student scored 2/3. Tap the line where they lost the mark.'}
        </p>
      </div>

      {/* Working Lines */}
      <div aria-live="polite">
        {WORKING_LINES.map((line) => {
          const isSelected = selectedLineId === line.id;
          const showValidNudge = !isFixed && isSelected && !line.isErrorLine;
          const showErrorCallout = !isFixed && isSelected && line.isErrorLine;
          const showFixedState = isFixed && line.isErrorLine;

          const displayExpression =
            showFixedState && line.fixedExpression ? line.fixedExpression : line.expression;

          return (
            <div
              key={line.id}
              className={`border-t border-elora-400/10 first:border-t-0 border-l-[3px] transition-colors ${
                showErrorCallout
                  ? 'bg-rose-50/75 border-l-rose-500'
                  : showFixedState
                  ? 'bg-emerald-50/60 border-l-emerald-600'
                  : showValidNudge
                  ? 'bg-emerald-50/35 border-l-emerald-500/70'
                  : 'border-l-transparent'
              }`}
            >
              <button
                type="button"
                onClick={() => handleLineClick(line.id)}
                disabled={isFixed}
                aria-pressed={isSelected}
                className={`w-full text-left px-5 py-3.5 flex items-center justify-between gap-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-elora-300 ${
                  isFixed
                    ? 'cursor-default'
                    : 'cursor-pointer hover:bg-[#FBF9F4]/80'
                }`}
              >
                <div className="flex items-baseline gap-3.5 min-w-0">
                  <span className="text-xs font-mono text-elora-300/50 select-none shrink-0">
                    {line.lineNumber}
                  </span>
                  <span
                    className={`font-mono text-sm sm:text-[15px] leading-relaxed break-words ${
                      showErrorCallout
                        ? 'text-rose-950 font-semibold'
                        : showFixedState
                        ? 'text-emerald-950 font-semibold'
                        : 'text-elora-400 font-medium'
                    }`}
                  >
                    {displayExpression}
                  </span>
                </div>

                {showFixedState && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-bold bg-emerald-100 text-emerald-800 shrink-0">
                    ✓ A1
                  </span>
                )}
              </button>

              {showValidNudge && (
                <div className="px-5 pb-3.5 pl-11">
                  <p className="text-xs font-medium text-emerald-800">
                    ✓ M1 · Valid step — keep checking the other lines.
                  </p>
                </div>
              )}

              {showErrorCallout && (
                <div className="px-5 pb-4 pl-11 space-y-3">
                  <p className="text-xs sm:text-[13px] leading-relaxed text-rose-900 font-medium">
                    <span className="font-bold text-amber-900 bg-amber-100/90 px-1.5 py-0.5 rounded mr-1.5">
                      ✗ –1 A1
                    </span>
                    Range error — Parabola opens upward, so &gt; 0 lies outside the roots.
                  </p>
                  <button
                    type="button"
                    onClick={handleApplyFix}
                    className="inline-flex items-center gap-1.5 bg-elora-400 hover:bg-elora-300 text-white text-xs font-semibold px-3.5 py-2 rounded-lg transition-colors shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-300"
                  >
                    Apply fix
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Footer revealed once fixed */}
      {isFixed && (
        <div className="px-5 py-3.5 bg-[#F7F5ED] border-t border-elora-400/10 rounded-b-2xl space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-elora-300 hover:text-elora-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-300 rounded px-1.5 py-1"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Reset
            </button>

            <Link
              to="/signup"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-elora-400 hover:text-elora-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-300 rounded px-1.5 py-1"
            >
              Practise more questions
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>
          <p className="text-[11px] text-elora-300/70 text-right">
            Create a free account to save progress &amp; practise full sets.
          </p>
        </div>
      )}
    </div>
  );
};
