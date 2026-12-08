import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { RotateCcw, ArrowRight } from 'lucide-react';

interface StepOption {
  id: string;
  expression: string;
  isCorrect: boolean;
  markCode: string;
  feedback: string;
}

interface WorkingStep {
  id: string;
  label: string;
  markType: string;
  defaultOptionId: string;
  options: [StepOption, StepOption];
}

interface PracticeProblem {
  id: string;
  tabLabel: string;
  levelBadge: string;
  topic: string;
  prompt: string;
  totalMarks: number;
  steps: WorkingStep[];
}

const PRACTICE_PROBLEMS: PracticeProblem[] = [
  {
    id: 'amath-inequality',
    tabLabel: 'Q1 · A-Math',
    levelBadge: 'SEC 3 G3 A-MATH',
    topic: 'Quadratic Inequalities',
    prompt: 'Solve 2x² − 5x − 3 > 0.',
    totalMarks: 3,
    steps: [
      {
        id: 'step-1',
        label: 'Step 1 · Factorise',
        markType: 'M1',
        defaultOptionId: 's1-correct',
        options: [
          {
            id: 's1-correct',
            expression: '(2x + 1)(x − 3) > 0',
            isCorrect: true,
            markCode: 'M1',
            feedback: 'Factorisation is valid: middle term −6x + x = −5x.',
          },
          {
            id: 's1-wrong',
            expression: '(2x − 1)(x + 3) > 0',
            isCorrect: false,
            markCode: 'M1',
            feedback: 'Sign error on middle term: expands to 2x² + 5x − 3, not −5x.',
          },
        ],
      },
      {
        id: 'step-2',
        label: 'Step 2 · Critical values',
        markType: 'M1',
        defaultOptionId: 's2-correct',
        options: [
          {
            id: 's2-correct',
            expression: 'x = −½, 3',
            isCorrect: true,
            markCode: 'M1',
            feedback: 'Critical values from 2x + 1 = 0 and x − 3 = 0 are correct.',
          },
          {
            id: 's2-wrong',
            expression: 'x = ½, −3',
            isCorrect: false,
            markCode: 'M1',
            feedback: 'Sign error when solving 2x + 1 = 0 and x − 3 = 0.',
          },
        ],
      },
      {
        id: 'step-3',
        label: 'Step 3 · Final range',
        markType: 'A1',
        defaultOptionId: 's3-wrong',
        options: [
          {
            id: 's3-wrong',
            expression: '−½ < x < 3',
            isCorrect: false,
            markCode: 'A1',
            feedback: 'Range error: y = 2x² − 5x − 3 opens upward, so y > 0 lies outside the roots, not between them.',
          },
          {
            id: 's3-correct',
            expression: 'x < −½ or x > 3',
            isCorrect: true,
            markCode: 'A1',
            feedback: 'Correct outer range for (2x + 1)(x − 3) > 0.',
          },
        ],
      },
    ],
  },
  {
    id: 'emath-quadratic',
    tabLabel: 'Q2 · E-Math',
    levelBadge: 'SEC 3 G3 E-MATH',
    topic: 'Quadratic Equations',
    prompt: 'Solve x² − 5x + 6 = 0.',
    totalMarks: 3,
    steps: [
      {
        id: 'e-step-1',
        label: 'Step 1 · Factorise',
        markType: 'M1',
        defaultOptionId: 'es1-correct',
        options: [
          {
            id: 'es1-correct',
            expression: '(x − 2)(x − 3) = 0',
            isCorrect: true,
            markCode: 'M1',
            feedback: 'Factors sum to −5 and multiply to +6.',
          },
          {
            id: 'es1-wrong',
            expression: '(x − 1)(x − 6) = 0',
            isCorrect: false,
            markCode: 'M1',
            feedback: 'Product is +6, but −1 + (−6) = −7 instead of −5.',
          },
        ],
      },
      {
        id: 'e-step-2',
        label: 'Step 2 · Zero-product rule',
        markType: 'M1',
        defaultOptionId: 'es2-correct',
        options: [
          {
            id: 'es2-correct',
            expression: 'x − 2 = 0 or x − 3 = 0',
            isCorrect: true,
            markCode: 'M1',
            feedback: 'Each factor is correctly equated to zero.',
          },
          {
            id: 'es2-wrong',
            expression: 'x − 2 = 6 or x − 3 = 6',
            isCorrect: false,
            markCode: 'M1',
            feedback: 'Method error: zero-product property only applies when the right side is 0.',
          },
        ],
      },
      {
        id: 'e-step-3',
        label: 'Step 3 · Final roots',
        markType: 'A1',
        defaultOptionId: 'es3-wrong',
        options: [
          {
            id: 'es3-wrong',
            expression: 'x = −2 or x = −3',
            isCorrect: false,
            markCode: 'A1',
            feedback: 'Sign error: solving x − 2 = 0 gives x = 2, not −2.',
          },
          {
            id: 'es3-correct',
            expression: 'x = 2 or x = 3',
            isCorrect: true,
            markCode: 'A1',
            feedback: 'Both roots are accurate.',
          },
        ],
      },
    ],
  },
  {
    id: 'physics-kinematics',
    tabLabel: 'Q3 · Physics',
    levelBadge: 'SEC 4 G3 PHYSICS',
    topic: 'Kinematics',
    prompt: 'A car starts at 4 m/s and accelerates at 2 m/s² for 5 s. Find its final velocity.',
    totalMarks: 3,
    steps: [
      {
        id: 'p-step-1',
        label: 'Step 1 · Equation',
        markType: 'M1',
        defaultOptionId: 'ps1-correct',
        options: [
          {
            id: 'ps1-correct',
            expression: 'v = u + at',
            isCorrect: true,
            markCode: 'M1',
            feedback: 'Correct kinematics equation linking u, a, t, and v.',
          },
          {
            id: 'ps1-wrong',
            expression: 'v = ut + ½at²',
            isCorrect: false,
            markCode: 'M1',
            feedback: 'Formula error: ut + ½at² gives displacement s, not final velocity v.',
          },
        ],
      },
      {
        id: 'p-step-2',
        label: 'Step 2 · Substitution',
        markType: 'M1',
        defaultOptionId: 'ps2-correct',
        options: [
          {
            id: 'ps2-correct',
            expression: 'v = 4 + (2)(5)',
            isCorrect: true,
            markCode: 'M1',
            feedback: 'Substituted u = 4 m/s, a = 2 m/s², and t = 5 s accurately.',
          },
          {
            id: 'ps2-wrong',
            expression: 'v = 5 + (2)(4)',
            isCorrect: false,
            markCode: 'M1',
            feedback: 'Substitution error: swapped initial velocity u (4) and time t (5).',
          },
        ],
      },
      {
        id: 'p-step-3',
        label: 'Step 3 · Final value',
        markType: 'A1',
        defaultOptionId: 'ps3-wrong',
        options: [
          {
            id: 'ps3-wrong',
            expression: 'v = 10 m/s',
            isCorrect: false,
            markCode: 'A1',
            feedback: 'Calculation error: 2 × 5 = 10, but you forgot to add initial velocity u = 4 m/s.',
          },
          {
            id: 'ps3-correct',
            expression: 'v = 14 m/s',
            isCorrect: true,
            markCode: 'A1',
            feedback: 'Accurate final velocity with correct SI units (m/s).',
          },
        ],
      },
    ],
  },
];

function buildInitialSelections(): Record<string, string> {
  const initial: Record<string, string> = {};
  for (const problem of PRACTICE_PROBLEMS) {
    for (const step of problem.steps) {
      initial[step.id] = step.defaultOptionId;
    }
  }
  return initial;
}

interface StepCheckerCardProps {
  cardRef?: React.RefObject<HTMLDivElement | null>;
  isHighlighted?: boolean;
}

export const StepCheckerCard: React.FC<StepCheckerCardProps> = ({
  cardRef,
  isHighlighted = false,
}) => {
  const [activeProblemIndex, setActiveProblemIndex] = useState(0);
  const [selections, setSelections] = useState<Record<string, string>>(buildInitialSelections);
  const [isChecked, setIsChecked] = useState(true);

  const problem = PRACTICE_PROBLEMS[activeProblemIndex];

  const evaluatedSteps = problem.steps.map((step) => {
    const selectedId = selections[step.id] || step.defaultOptionId;
    const selectedOption =
      step.options.find((opt) => opt.id === selectedId) || step.options[0];
    return {
      step,
      selectedOption,
    };
  });

  const earnedMarks = evaluatedSteps.filter((item) => item.selectedOption.isCorrect).length;

  const handleSelectOption = (stepId: string, optionId: string) => {
    setSelections((prev) => ({
      ...prev,
      [stepId]: optionId,
    }));
    setIsChecked(true);
  };

  const handleResetProblem = () => {
    setSelections((prev) => {
      const next = { ...prev };
      for (const step of problem.steps) {
        next[step.id] = step.defaultOptionId;
      }
      return next;
    });
    setIsChecked(true);
  };

  return (
    <div
      id="step-checker"
      ref={cardRef}
      tabIndex={-1}
      aria-label="Interactive MOE Step-Checker"
      className={`w-full rounded-2xl bg-white text-elora-400 border shadow-2xl transition-all duration-300 focus:outline-none ${
        isHighlighted
          ? 'border-[#DDB76A] ring-4 ring-[#DDB76A]/35'
          : 'border-white/20 ring-1 ring-black/5'
      }`}
    >
      {/* Question Tabs */}
      <div className="flex items-center justify-between gap-2 px-4 sm:px-5 pt-4 pb-3 border-b border-elora-400/10 flex-wrap">
        <div className="flex items-center gap-1.5" role="tablist" aria-label="Sample MOE questions">
          {PRACTICE_PROBLEMS.map((item, idx) => {
            const active = idx === activeProblemIndex;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setActiveProblemIndex(idx);
                  setIsChecked(true);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-300 ${
                  active
                    ? 'bg-elora-400 text-white'
                    : 'bg-elora-400/5 text-elora-300 hover:bg-elora-400/10'
                }`}
              >
                {item.tabLabel}
              </button>
            );
          })}
        </div>

        <span
          aria-live="polite"
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold ${
            earnedMarks === problem.totalMarks
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              : 'bg-amber-50 text-amber-900 border border-amber-200'
          }`}
        >
          {earnedMarks} / {problem.totalMarks} marks
        </span>
      </div>

      {/* Problem Header */}
      <div className="px-4 sm:px-5 pt-4 pb-3 bg-[#FBF9F4] border-b border-elora-400/10">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-elora-200">
            {problem.levelBadge} · {problem.topic}
          </span>
          <span className="text-[11px] font-medium text-elora-300/70">
            Tap any step to test
          </span>
        </div>
        <p className="text-base sm:text-lg font-semibold text-elora-400 tracking-tight">
          {problem.prompt}
        </p>
      </div>

      {/* 3 Checkable Working Steps */}
      <div className="p-4 sm:p-5 space-y-3.5" aria-live="polite">
        {evaluatedSteps.map(({ step, selectedOption }) => {
          const pass = selectedOption.isCorrect;

          return (
            <div
              key={step.id}
              className={`rounded-xl border p-3.5 transition-colors ${
                !isChecked
                  ? 'border-elora-400/15 bg-white'
                  : pass
                  ? 'border-emerald-200 bg-emerald-50/45'
                  : 'border-rose-200 bg-rose-50/55'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <span className="text-xs font-semibold text-elora-300">
                  {step.label}
                </span>
                {isChecked && (
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-bold ${
                      pass
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-rose-100 text-rose-800'
                    }`}
                  >
                    {pass ? `✓ ${selectedOption.markCode}` : `✗ ${selectedOption.markCode}`}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {step.options.map((opt) => {
                  const selected = opt.id === selectedOption.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => handleSelectOption(step.id, opt.id)}
                      className={`text-left px-3 py-2 rounded-lg border text-sm font-mono transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-300 ${
                        selected
                          ? opt.isCorrect && isChecked
                            ? 'bg-white border-emerald-500 text-elora-400 font-semibold shadow-xs'
                            : !opt.isCorrect && isChecked
                            ? 'bg-white border-rose-500 text-rose-900 font-semibold shadow-xs'
                            : 'bg-elora-400 text-white border-elora-400 font-semibold'
                          : 'bg-white/80 border-elora-400/15 text-elora-300 hover:border-elora-200 hover:bg-white'
                      }`}
                    >
                      {opt.expression}
                    </button>
                  );
                })}
              </div>

              {isChecked && (
                <p
                  className={`mt-2.5 text-xs leading-relaxed ${
                    pass ? 'text-emerald-900' : 'text-rose-900 font-medium'
                  }`}
                >
                  {selectedOption.feedback}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Card Footer */}
      <div className="px-4 sm:px-5 py-3.5 bg-[#F7F5ED] border-t border-elora-400/10 rounded-b-2xl flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={handleResetProblem}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-elora-300 hover:text-elora-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-300 rounded px-1.5 py-1"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          Reset example
        </button>

        <Link
          to="/demo/student"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-elora-400 hover:text-elora-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-300 rounded px-1.5 py-1"
        >
          Try full student workspace
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
};
