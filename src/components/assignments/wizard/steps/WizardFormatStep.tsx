import React from 'react';
import { BookOpen, Sparkles, Plus, X } from 'lucide-react';
import type { AssignmentObjective } from '../../assignmentWizardTypes';

interface WizardFormatStepProps {
  isMissionFormat: boolean;
  setIsMissionFormat: (val: boolean) => void;
  objectives: AssignmentObjective[];
  setObjectives: React.Dispatch<React.SetStateAction<AssignmentObjective[]>>;
  errors: Record<string, string>;
  setErrors: React.Dispatch<React.SetStateAction<Record<string, string>>>;
}

const generateClientId = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
};

export default function WizardFormatStep({
  isMissionFormat,
  setIsMissionFormat,
  objectives,
  setObjectives,
  errors,
  setErrors,
}: WizardFormatStepProps) {

  const handleAddObjective = () => {
    setObjectives([...objectives, { id: generateClientId(), text: '', order: objectives.length, source: 'manual' }]);
    setErrors(prev => {
      const next = { ...prev };
      delete next.objectives;
      return next;
    });
  };

  const handleUpdateObjective = (id: string, text: string) => {
    setObjectives(objectives.map(o => o.id === id ? { ...o, text } : o));
    setErrors(prev => {
      const next = { ...prev };
      delete next.objectives;
      return next;
    });
  };

  const handleRemoveObjective = (id: string) => {
    setObjectives(objectives.filter(o => o.id !== id));
  };

  return (
    <div className="space-y-8 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 p-6 shadow-sm">
      <div className="mb-2">
        <h2 className="text-lg font-bold text-slate-800 dark:text-white">2. Format & Objectives</h2>
        <p className="text-sm text-slate-500 dark:text-white/60 mt-1">Choose the assignment style and define what students will learn.</p>
      </div>

      <div>
        <label className="mb-3 block text-sm font-semibold text-slate-700 dark:text-white/80">Assignment Format</label>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <button
            onClick={() => setIsMissionFormat(false)}
            className={`flex flex-col gap-2 p-5 rounded-xl border text-left transition-all ${!isMissionFormat ? 'border-teal-600 dark:border-teal-400 bg-teal-50 dark:bg-teal-500/20 ring-1 ring-teal-600 dark:ring-teal-400' : 'border-slate-200 dark:border-white/10 bg-white dark:bg-transparent hover:border-slate-300 dark:hover:border-white/20 dark:hover:bg-white/5'}`}
          >
            <BookOpen size={24} className={!isMissionFormat ? 'text-teal-600 dark:text-teal-400' : 'text-slate-400 dark:text-white/40'} />
            <p className="font-bold text-slate-900 dark:text-white mt-2">Standard Assignment</p>
            <p className="text-sm text-slate-600 dark:text-white/60">A structured, objective-led flow for traditional tasks and worksheets.</p>
          </button>
          <button
            onClick={() => setIsMissionFormat(true)}
            className={`flex flex-col gap-2 p-5 rounded-xl border text-left transition-all ${isMissionFormat ? 'border-teal-600 dark:border-teal-400 bg-teal-50 dark:bg-teal-500/20 ring-1 ring-teal-600 dark:ring-teal-400' : 'border-slate-200 dark:border-white/10 bg-white dark:bg-transparent hover:border-slate-300 dark:hover:border-white/20 dark:hover:bg-white/5'}`}
          >
            <Sparkles size={24} className={isMissionFormat ? 'text-teal-600 dark:text-teal-400' : 'text-slate-400 dark:text-white/40'} />
            <p className="font-bold text-slate-900 dark:text-white mt-2">Gamified Mission</p>
            <p className="text-sm text-slate-600 dark:text-white/60">A playful adventure with XP rewards, badges, and difficulty levels.</p>
          </button>
        </div>
      </div>

      <div className="pt-6 border-t border-slate-100 dark:border-white/10">
        <div className="flex items-center justify-between mb-3">
          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-white/80">Learning Objectives</label>
            <p className="text-xs text-slate-500 dark:text-white/60 mt-1">Add 2–4 objectives that describe what students will be able to do.</p>
          </div>
          <button
            type="button"
            onClick={handleAddObjective}
            className="flex items-center gap-1.5 text-xs font-semibold text-teal-600 dark:text-teal-400 hover:text-teal-700 dark:hover:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-500/10 px-3 py-1.5 rounded-lg transition-colors"
          >
            <Plus size={14} /> Add Objective
          </button>
        </div>
        
        {errors.objectives && (
          <div className="mb-4 rounded-lg bg-rose-50 dark:bg-rose-500/10 p-3 border border-rose-200 dark:border-rose-500/30">
            <p className="text-sm font-semibold text-rose-600 dark:text-rose-400">{errors.objectives}</p>
          </div>
        )}
        
        {objectives.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/20 bg-slate-50 dark:bg-white/5 p-8 text-center">
            <p className="text-sm font-medium text-slate-600 dark:text-white/80 mb-2">No learning objectives added</p>
            <p className="text-xs text-slate-500 dark:text-white/60 mb-4">You can type them manually or use Copilot to auto-generate them based on your topic.</p>
            <button
              type="button"
              onClick={handleAddObjective}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white dark:bg-transparent px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-white/80 shadow-sm border border-slate-200 dark:border-white/20 hover:bg-slate-50 dark:hover:bg-white/10"
            >
              <Plus size={14} /> Add manually
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {objectives.map((obj, i) => (
              <div key={obj.id} className="flex items-start gap-3 group relative">
                <div className="flex h-10 w-8 shrink-0 items-center justify-center font-mono text-xs font-bold text-slate-400 dark:text-white/40">
                  {i + 1}.
                </div>
                <textarea
                  value={obj.text}
                  onChange={(e) => handleUpdateObjective(obj.id, e.target.value)}
                  placeholder="e.g. Understand the difference between animal and plant cells"
                  className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-transparent p-3 text-sm dark:text-white outline-none transition-colors focus:border-teal-500 dark:focus:border-teal-400 focus:ring-2 focus:ring-teal-100 dark:focus:ring-teal-500/20 resize-y min-h-[44px]"
                  rows={2}
                />
                <button
                  type="button"
                  onClick={() => handleRemoveObjective(obj.id)}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-400 dark:text-white/40 hover:bg-rose-50 dark:hover:bg-rose-500/10 hover:text-rose-500 dark:hover:text-rose-400 transition-colors"
                  aria-label="Remove objective"
                >
                  <X size={16} />
                </button>
                {obj.source === 'ai_suggested' && (
                  <div className="absolute -top-2 -right-2 bg-teal-100 dark:bg-teal-500/30 text-teal-700 dark:text-teal-200 text-[9px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider hidden group-hover:block pointer-events-none">
                    AI Suggested
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
