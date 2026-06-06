import React from 'react';
import { Check } from 'lucide-react';
import { type MissionType, MISSION_TYPE_META } from '../assignments/assignmentWizardTypes';

interface MissionTypeCardProps {
  type: MissionType;
  selected: boolean;
  onSelect: (type: MissionType) => void;
}

export default function MissionTypeCard({ type, selected, onSelect }: MissionTypeCardProps) {
  const meta = MISSION_TYPE_META[type];

  const typeClasses: Record<MissionType, { bg: string, text: string, ring: string, border: string, bgIcon: string }> = {
    quest:        { bg: 'bg-amber-50 dark:bg-amber-500/20', text: 'text-amber-700 dark:text-amber-400', ring: 'ring-amber-500 dark:ring-amber-400', border: 'border-amber-300 dark:border-amber-500/50', bgIcon: 'bg-amber-100 dark:bg-amber-500/30' },
    puzzle:       { bg: 'bg-violet-50 dark:bg-violet-500/20', text: 'text-violet-700 dark:text-violet-400', ring: 'ring-violet-500 dark:ring-violet-400', border: 'border-violet-300 dark:border-violet-500/50', bgIcon: 'bg-violet-100 dark:bg-violet-500/30' },
    story:        { bg: 'bg-pink-50 dark:bg-pink-500/20', text: 'text-pink-700 dark:text-pink-400', ring: 'ring-pink-500 dark:ring-pink-400', border: 'border-pink-300 dark:border-pink-500/50', bgIcon: 'bg-pink-100 dark:bg-pink-500/30' },
    practice_run: { bg: 'bg-teal-50 dark:bg-teal-500/20', text: 'text-teal-700 dark:text-teal-400', ring: 'ring-teal-500 dark:ring-teal-400', border: 'border-teal-300 dark:border-teal-500/50', bgIcon: 'bg-teal-100 dark:bg-teal-500/30' },
    reflection:   { bg: 'bg-slate-50 dark:bg-white/10', text: 'text-slate-700 dark:text-white', ring: 'ring-slate-500 dark:ring-white/40', border: 'border-slate-300 dark:border-white/20', bgIcon: 'bg-slate-200 dark:bg-white/20' },
  };
  const classes = typeClasses[type];

  return (
    <button
      type="button"
      onClick={() => onSelect(type)}
      className={`
        relative w-full h-full flex flex-col items-start text-left rounded-xl border p-4 transition-all duration-200
        focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2
        hover:shadow-sm group
        ${selected
          ? `shadow-sm scale-[1.01] ${classes.bg} ${classes.border} ${classes.ring}`
          : 'border-slate-200 bg-white hover:border-slate-300 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10 dark:hover:border-white/20'
        }
      `}
      aria-pressed={selected}
    >
      {selected && (
        <span
          className={`absolute top-2 right-2 flex h-5 w-5 items-center justify-center rounded-full ${classes.bgIcon}`}
        >
          <Check size={11} className={classes.text} strokeWidth={3} />
        </span>
      )}

      <div
        className={`mb-3 flex h-10 w-10 items-center justify-center rounded-lg text-xl shadow-sm transition-colors ${selected ? classes.bgIcon : 'bg-slate-100 dark:bg-white/10'}`}
      >
        {meta.icon}
      </div>

      <p
        className={`mb-1 text-sm font-bold ${selected ? classes.text : 'text-slate-700 dark:text-white/90'}`}
      >
        {meta.label}
      </p>
      <p className="text-[11px] leading-[1.4] text-slate-500 dark:text-white/60">{meta.description}</p>
    </button>
  );
}
