import React, { useState } from 'react';
import { type MissionReward } from '../assignments/assignmentWizardTypes';

const XP_OPTIONS = [50, 100, 150, 200, 300];
const BADGE_OPTIONS = ['🏆', '⭐', '🎯', '🔥', '💎', '🌟', '🚀', '🧩', '📖', '⚔️'];

interface RewardConfiguratorProps {
  value?: MissionReward;
  onChange: (reward: MissionReward) => void;
}

export default function RewardConfigurator({ value, onChange }: RewardConfiguratorProps) {
  const [labelInput, setLabelInput] = useState(value?.label ?? '');

  const reward: MissionReward = value ?? { xp: 100, badge: '🏆', label: 'Mission Complete' };

  const update = (patch: Partial<MissionReward>) => {
    onChange({ ...reward, ...patch });
  };

  return (
    <div className="space-y-4">
      {/* Badge picker */}
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-white/60">Badge</p>
        <div className="flex flex-wrap gap-2">
          {BADGE_OPTIONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => update({ badge: emoji })}
              className={`flex h-10 w-10 items-center justify-center rounded-xl text-xl transition-all
                ${reward.badge === emoji
                  ? 'bg-teal-100 dark:bg-teal-500/30 ring-2 ring-teal-500 ring-offset-1 dark:ring-offset-elora-400 scale-110'
                  : 'bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10'
                }
              `}
              aria-label={`Select badge ${emoji}`}
              aria-pressed={reward.badge === emoji}
            >
              {emoji}
            </button>
          ))}
        </div>
      </div>

      {/* XP picker */}
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-white/60">
          XP Reward
        </p>
        <div className="flex flex-wrap gap-2">
          {XP_OPTIONS.map((xp) => (
            <button
              key={xp}
              type="button"
              onClick={() => update({ xp })}
              className={`rounded-lg border-2 px-3 py-1.5 text-sm font-bold transition-all
                ${reward.xp === xp
                  ? 'border-teal-500 bg-teal-50 dark:bg-teal-500/20 text-teal-700 dark:text-teal-400'
                  : 'border-slate-200 dark:border-white/10 bg-white dark:bg-transparent text-slate-600 dark:text-white/70 hover:border-slate-300 dark:hover:border-white/20'
                }
              `}
            >
              +{xp} XP
            </button>
          ))}
        </div>
      </div>

      {/* Label */}
      <div>
        <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-white/60">
          Achievement label
        </label>
        <input
          type="text"
          value={labelInput}
          onChange={(e) => {
            setLabelInput(e.target.value);
            update({ label: e.target.value });
          }}
          placeholder="e.g. Algebra Explorer"
          maxLength={40}
          className="h-10 w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-3 text-sm text-slate-800 dark:text-white outline-none transition-colors focus:border-teal-400 focus:ring-1 focus:ring-teal-200 dark:focus:ring-teal-500"
        />
      </div>

      {/* Preview */}
      <div className="flex items-center gap-3 rounded-xl border border-dashed border-teal-300 dark:border-teal-500/50 bg-teal-50 dark:bg-teal-500/10 px-4 py-3">
        <span className="text-2xl">{reward.badge ?? '🏆'}</span>
        <div>
          <p className="text-sm font-bold text-teal-900 dark:text-teal-400">{reward.label || 'Mission Complete'}</p>
          <p className="text-xs text-teal-700 dark:text-teal-500/80">+{reward.xp} XP on completion</p>
        </div>
      </div>
    </div>
  );
}
