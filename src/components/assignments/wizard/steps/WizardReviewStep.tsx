import React from 'react';
import { BookOpen, Trophy } from 'lucide-react';
import { MISSION_TYPE_META, DIFFICULTY_META, type AssignmentTask, type AssignmentBasicsState, type MissionType, type DifficultyTier, type MissionReward } from '../../assignmentWizardTypes';

interface WizardReviewStepProps {
  isMissionFormat: boolean;
  basics: AssignmentBasicsState;
  selectedClassName?: string;
  title: string;
  missionType?: MissionType;
  difficulty?: DifficultyTier;
  reward?: MissionReward;
  tasks: AssignmentTask[];
  reviewNotes?: any[];
  applyReviewTaskFix?: (tasks: any[], mode: 'insert' | 'replace') => void;
}

export default function WizardReviewStep({
  isMissionFormat,
  basics,
  selectedClassName,
  title,
  missionType,
  difficulty,
  reward,
  tasks,
  reviewNotes,
  applyReviewTaskFix,
}: WizardReviewStepProps) {
  const [appliedFixes, setAppliedFixes] = React.useState<Set<number>>(new Set());

  const handleApplyFix = (tasksToApply: any[], mode: 'insert' | 'replace', index: number) => {
    if (applyReviewTaskFix) {
      applyReviewTaskFix(tasksToApply, mode);
      setAppliedFixes(prev => {
        const next = new Set(prev);
        next.add(index);
        return next;
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="mb-2">
        <h2 className="text-lg font-bold text-slate-800">5. Review & Publish</h2>
        <p className="text-sm text-slate-500 mt-1">Review your assignment settings before saving or publishing to students.</p>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-800 p-6 shadow-sm">
        <div className="flex items-center gap-4 mb-6">
          <div className="flex h-14 w-14 items-center justify-center rounded-xl text-2xl shadow-sm bg-teal-100 text-teal-600">
            {isMissionFormat ? (missionType ? MISSION_TYPE_META[missionType].icon : '🚀') : <BookOpen size={24} />}
          </div>
          <div>
            <p className="text-lg font-bold text-slate-900">{title || `${basics.topic} ${isMissionFormat ? 'Mission' : 'Assignment'}`}</p>
            <p className="text-sm text-slate-500 mt-1">
              {selectedClassName} · {isMissionFormat && missionType ? MISSION_TYPE_META[missionType].label : 'Standard'} · Due {new Date(basics.dueDate + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-xl bg-slate-50 p-4 border border-slate-100">
            <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1.5">Tasks & Content</p>
            <p className="text-sm font-bold text-slate-700">{tasks.length} tasks planned</p>
          </div>
          {isMissionFormat && (
             <>
                <div className="rounded-xl bg-slate-50 p-4 border border-slate-100">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1.5">Difficulty</p>
                  <p className="text-sm font-bold text-slate-700">{difficulty ? DIFFICULTY_META[difficulty]?.label : 'Standard'}</p>
                </div>
                <div className="rounded-xl bg-slate-50 p-4 col-span-1 sm:col-span-2 border border-slate-100 flex items-center gap-2">
                  <Trophy size={16} className="text-amber-500 shrink-0" />
                  <p className="text-sm font-bold text-slate-700">Reward: {reward?.badge} {reward?.label} (+{reward?.xp} XP)</p>
                </div>
             </>
          )}
        </div>
      </div>

      {reviewNotes && reviewNotes.length > 0 && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50/50 dark:bg-amber-500/5 p-6 shadow-sm">
          <div className="flex items-center gap-3 mb-4">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-100 text-amber-600">
              <span className="font-bold text-sm">QC</span>
            </div>
            <h3 className="text-sm font-bold text-slate-800">Quality Coach Feedback</h3>
          </div>
          <div className="space-y-4">
            {reviewNotes.map((note, idx) => (
              <div key={idx} className="bg-white rounded-lg p-4 shadow-sm border border-amber-100 relative">
                <span className="absolute top-4 right-4 text-[10px] font-bold uppercase tracking-widest text-amber-500 bg-amber-50 px-2 py-0.5 rounded-full">{note.theme}</span>
                <p className="text-sm text-slate-700 pr-16 leading-relaxed mb-3">{note.feedback}</p>
                
                {note.suggestedTasks && note.suggestedTasks.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-slate-100">
                    <p className="text-xs font-bold text-slate-500 mb-2">Suggested Fix (Task):</p>
                    <div className="bg-slate-50 rounded p-2 text-xs text-slate-600 mb-3 border border-slate-200">
                      <span className="font-semibold text-slate-800">{note.suggestedTasks[0].title}</span>: {note.suggestedTasks[0].instructions}
                    </div>
                    {appliedFixes.has(idx) ? (
                       <p className="text-xs font-bold text-emerald-600 flex items-center gap-1"><span className="text-emerald-500">✓</span> Fix Applied</p>
                    ) : (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleApplyFix(note.suggestedTasks, 'replace', idx)}
                          className="px-3 py-1.5 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-lg shadow-sm transition-colors"
                        >
                          Replace All Tasks
                        </button>
                        <button
                          type="button"
                          onClick={() => handleApplyFix(note.suggestedTasks, 'insert', idx)}
                          className="px-3 py-1.5 text-xs font-bold text-amber-700 bg-amber-100 hover:bg-amber-200 rounded-lg shadow-sm transition-colors"
                        >
                          Append Task
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
