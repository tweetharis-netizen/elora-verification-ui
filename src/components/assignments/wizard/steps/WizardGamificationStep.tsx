import React from 'react';
import MissionTypeCard from '../../../missions/MissionTypeCard';
import DifficultySelector from '../../../missions/DifficultySelector';
import RewardConfigurator from '../../../missions/RewardConfigurator';
import { MISSION_TYPE_META, type MissionType, type DifficultyTier, type MissionReward } from '../../assignmentWizardTypes';

interface WizardGamificationStepProps {
  missionType?: MissionType;
  setMissionType: React.Dispatch<React.SetStateAction<MissionType | undefined>>;
  difficulty?: DifficultyTier;
  setDifficulty: React.Dispatch<React.SetStateAction<DifficultyTier | undefined>>;
  reward?: MissionReward;
  setReward: React.Dispatch<React.SetStateAction<MissionReward | undefined>>;
  errors: Record<string, string>;
  setErrors: React.Dispatch<React.SetStateAction<Record<string, string>>>;
}

export default function WizardGamificationStep({
  missionType,
  setMissionType,
  difficulty,
  setDifficulty,
  reward,
  setReward,
  errors,
  setErrors,
}: WizardGamificationStepProps) {
  return (
    <div className="space-y-8 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-800 p-6 shadow-sm">
      <div className="mb-2">
        <h2 className="text-lg font-bold text-slate-800 dark:text-white">4. Gamification (Mission Layer)</h2>
        <p className="text-sm text-slate-500 dark:text-white/60 mt-1">Wrap your tasks in a fun narrative and offer XP rewards to boost engagement. (Optional)</p>
      </div>

      <div>
        <label className="mb-3 block text-sm font-semibold text-slate-700 dark:text-white/90">Mission Type</label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {(Object.keys(MISSION_TYPE_META) as MissionType[]).map((type) => (
            <MissionTypeCard
              key={type}
              type={type}
              selected={missionType === type}
              onSelect={(type) => {
                setMissionType(type);
                setErrors((prev) => {
                  const next = { ...prev };
                  delete next.missionType;
                  return next;
                });
              }}
            />
          ))}
        </div>
        {errors.missionType && <p className="mt-2 text-xs font-semibold text-rose-500">{errors.missionType}</p>}
      </div>

      <div className="pt-6 border-t border-slate-100 dark:border-white/10">
        <label className="mb-3 block text-sm font-semibold text-slate-700 dark:text-white/90">Difficulty Level</label>
        <DifficultySelector
          value={difficulty}
          onChange={(diff) => {
            setDifficulty(diff);
            setErrors((prev) => {
              const next = { ...prev };
              delete next.difficulty;
              return next;
            });
          }}
        />
        {errors.difficulty && <p className="mt-2 text-xs font-semibold text-rose-500">{errors.difficulty}</p>}
      </div>

      <div className="pt-6 border-t border-slate-100 dark:border-white/10">
        <label className="mb-1 block text-sm font-semibold text-slate-700 dark:text-white/90">Mission Reward</label>
        <p className="text-xs text-slate-500 dark:text-white/60 mb-4">Set the badge, XP, and a fun achievement label students will unlock.</p>
        <RewardConfigurator
          value={reward}
          onChange={(r) => {
            setReward(r);
            setErrors((prev) => {
              const next = { ...prev };
              delete next.rewardLabel;
              delete next.rewardXp;
              return next;
            });
          }}
        />
        {(errors.rewardLabel || errors.rewardXp) && (
          <p className="mt-2 text-xs font-semibold text-rose-500">{errors.rewardLabel || errors.rewardXp}</p>
        )}
      </div>
    </div>
  );
}
