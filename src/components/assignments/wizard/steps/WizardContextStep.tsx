import React from 'react';
import { ClassSelector } from '../../../classroom/ClassSelector';
import type { AssignmentBasicsState, AssignmentClassOption } from '../../assignmentWizardTypes';

interface WizardContextStepProps {
  classes: AssignmentClassOption[];
  isLoadingClasses?: boolean;
  basics: AssignmentBasicsState;
  setBasics: React.Dispatch<React.SetStateAction<AssignmentBasicsState>>;
  errors: Record<string, string>;
  setErrors: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  handleKeyDown: (e: React.KeyboardEvent) => void;
}

export default function WizardContextStep({
  classes,
  isLoadingClasses,
  basics,
  setBasics,
  errors,
  setErrors,
  handleKeyDown,
}: WizardContextStepProps) {
  return (
    <div className="space-y-6 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-800 p-6 shadow-sm">
      <div className="mb-2">
        <h2 className="text-lg font-bold text-slate-800">1. Set the basics</h2>
        <p className="text-sm text-slate-500 mt-1">Select the class, topic, and when this assignment is due.</p>
      </div>
      <div>
        <label className="mb-2 block text-sm font-semibold text-slate-700">
          Select a class <span className="text-red-500">*</span>
        </label>
        <ClassSelector
          classes={classes}
          selectedClassId={basics.classId}
          onSelect={(classId) => {
            setBasics((b) => ({ ...b, classId }));
            setErrors((prev) => {
              const next = { ...prev };
              delete next.classId;
              return next;
            });
          }}
          placeholder="Select a class"
          isLoading={isLoadingClasses}
          error={!!errors.classId}
          themeColor="#14b8a6"
        />
        {errors.classId && <p className="mt-2 text-xs font-semibold text-rose-500">{errors.classId}</p>}
      </div>
      <div>
        <label htmlFor="topic" className="mb-2 block text-sm font-semibold text-slate-700">
          Topic or unit <span className="text-red-500">*</span>
        </label>
        <input
          id="topic"
          type="text"
          value={basics.topic}
          onChange={(e) => {
            const val = e.target.value;
            setBasics((b) => ({ ...b, topic: val }));
            setErrors((prev) => {
              const next = { ...prev };
              delete next.topic;
              return next;
            });
          }}
          placeholder="e.g. Fractions, Cell Biology..."
          onKeyDown={handleKeyDown}
          className="w-full rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 px-4 py-3 text-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100 dark:text-slate-100"
        />
        {errors.topic && <p className="mt-2 text-xs font-semibold text-rose-500">{errors.topic}</p>}
      </div>
      <div>
        <label htmlFor="dueDate" className="mb-2 block text-sm font-semibold text-slate-700">
          Due date <span className="text-red-500">*</span>
        </label>
        <input
          id="dueDate"
          type="date"
          value={basics.dueDate}
          onChange={(e) => {
            const val = e.target.value;
            setBasics((b) => ({ ...b, dueDate: val }));
            setErrors((prev) => {
              const next = { ...prev };
              delete next.dueDate;
              return next;
            });
          }}
          onKeyDown={handleKeyDown}
          className="w-full rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 px-4 py-3 text-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100 dark:text-slate-100"
        />
        {errors.dueDate && <p className="mt-2 text-xs font-semibold text-rose-500">{errors.dueDate}</p>}
      </div>
    </div>
  );
}
