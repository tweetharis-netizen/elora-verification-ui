import React from 'react';
import { type DifficultyTier, DIFFICULTY_META } from '../assignments/assignmentWizardTypes';

interface DifficultySelectorProps {
  value?: DifficultyTier;
  onChange: (tier: DifficultyTier) => void;
}

export default function DifficultySelector({ value, onChange }: DifficultySelectorProps) {
  const tiers: DifficultyTier[] = ['warm_up', 'challenge', 'boss'];

  return (
    <div className="flex flex-col gap-2.5">
      {tiers.map((tier) => {
        const meta = DIFFICULTY_META[tier];
        const selected = value === tier;
        const tierClasses: Record<DifficultyTier, { bg: string; border: string; text: string; ring: string }> = {
          warm_up:   { bg: 'bg-emerald-50 dark:bg-emerald-500/20', border: 'border-emerald-200 dark:border-emerald-500/50', text: 'text-emerald-700 dark:text-emerald-400', ring: 'ring-emerald-500 dark:ring-emerald-400' },
          challenge: { bg: 'bg-blue-50 dark:bg-blue-500/20', border: 'border-blue-200 dark:border-blue-500/50', text: 'text-blue-700 dark:text-blue-400', ring: 'ring-blue-500 dark:ring-blue-400' },
          boss:      { bg: 'bg-amber-50 dark:bg-amber-500/20', border: 'border-amber-300 dark:border-amber-500/50', text: 'text-amber-700 dark:text-amber-400', ring: 'ring-amber-500 dark:ring-amber-400' },
        };
        const classes = tierClasses[tier];

        return (
          <button
            key={tier}
            type="button"
            onClick={() => onChange(tier)}
            className={`
              flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition-all duration-200
              hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1
              ${selected ? `shadow-sm ring-1 ${classes.ring} ${classes.border} ${classes.bg}` : 'border-slate-200 bg-white hover:border-slate-300 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10 dark:hover:border-white/20'}
            `}
            aria-pressed={selected}
          >
            {/* Stars */}
            <div className={`flex shrink-0 gap-0.5 ${selected ? classes.text : 'text-slate-400 dark:text-white/40'}`}>
              {Array.from({ length: 3 }).map((_, i) => (
                <span
                  key={i}
                  className="text-base leading-none"
                  style={{ opacity: i < meta.stars ? 1 : 0.2 }}
                >
                  ★
                </span>
              ))}
            </div>

            <div className="min-w-0 flex-1">
              <p
                className={`text-sm font-semibold ${selected ? classes.text : 'text-slate-700 dark:text-white/90'}`}
              >
                {meta.label}
                <span className="ml-1.5 text-[10px] font-normal opacity-70">
                  ~{meta.suggestedMinutes} min
                </span>
              </p>
              <p className="truncate text-[11px] text-slate-500 dark:text-white/60">{meta.description}</p>
            </div>
          </button>
        );
      })}
    </div>
  );
}
