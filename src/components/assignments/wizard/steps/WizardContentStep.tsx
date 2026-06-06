import React from 'react';
import { Plus, X, ListChecks } from 'lucide-react';
import type { AssignmentTask } from '../../assignmentWizardTypes';

interface WizardContentStepProps {
  tasks: AssignmentTask[];
  setTasks: React.Dispatch<React.SetStateAction<AssignmentTask[]>>;
  errors: Record<string, string>;
  setErrors: React.Dispatch<React.SetStateAction<Record<string, string>>>;
}

const generateClientId = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
};

export default function WizardContentStep({
  tasks,
  setTasks,
  errors,
  setErrors,
}: WizardContentStepProps) {

  const handleAddTask = () => {
    setTasks([
      ...tasks,
      { id: generateClientId(), title: '', description: '', objectiveIds: [], order: tasks.length, source: 'manual', type: 'Practice' }
    ]);
    setErrors(prev => {
      const next = { ...prev };
      delete next.tasks;
      return next;
    });
  };

  const handleRemoveTask = (id: string) => {
    setTasks(tasks.filter(t => t.id !== id));
  };

  return (
    <div className="space-y-6 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-800 p-6 shadow-sm">
      <div className="mb-2">
        <h2 className="text-lg font-bold text-slate-800">3. Tasks & Content</h2>
        <p className="text-sm text-slate-500 mt-1">Add 1–3 tasks. Use Copilot if you want a scaffolded plan; you can edit or discard any suggestions.</p>
      </div>

      <div>
        <div className="flex items-center justify-between mb-3">
          <label className="text-sm font-semibold text-slate-700">Assignment Tasks <span className="text-red-500">*</span></label>
          <button
            type="button"
            onClick={handleAddTask}
            className="text-xs font-semibold text-teal-600 flex items-center gap-1 hover:text-teal-700 hover:bg-teal-50 px-3 py-1.5 rounded-lg transition-colors"
          >
            <Plus size={14} /> Add Task
          </button>
        </div>
        
        <div className="space-y-4">
          {tasks.length === 0 ? (
             <div className="text-sm text-slate-500 p-8 text-center border border-dashed border-slate-300 rounded-xl bg-slate-50">
               <ListChecks size={24} className="mx-auto mb-2 text-slate-300" />
               <p className="font-medium text-slate-600 mb-2">No tasks added yet.</p>
               <p className="text-xs">Let Copilot generate a scaffolded plan based on your objectives, or add them manually.</p>
               <button
                  type="button"
                  onClick={handleAddTask}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-white dark:bg-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 shadow-sm border border-slate-200 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-600"
                >
                  <Plus size={14} /> Add manually
                </button>
             </div>
          ) : tasks.map((task, i) => (
             <div key={task.id} className="border border-slate-200 rounded-xl p-4 bg-slate-50/50 relative group shadow-sm transition-all hover:border-slate-300">
                <button
                  type="button"
                  onClick={() => handleRemoveTask(task.id)}
                  className="absolute top-3 right-3 text-slate-400 hover:text-rose-500 hover:bg-rose-50 rounded-md p-1 transition-colors"
                  aria-label="Delete task"
                >
                  <X size={16} />
                </button>
                <div className="flex items-center gap-2 mb-2">
                  <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[10px] font-bold text-slate-600">
                    {i + 1}
                  </div>
                  <input
                    value={task.title}
                    onChange={e => {
                      const newTasks = [...tasks];
                      newTasks[i].title = e.target.value;
                      setTasks(newTasks);
                      setErrors(prev => {
                        const next = { ...prev };
                        delete next[`task_${i}_title`];
                        delete next.tasks;
                        return next;
                      });
                    }}
                    placeholder="Task Title (e.g. Read Chapter 4)"
                    className="w-full font-bold text-slate-900 bg-transparent border-none outline-none focus:ring-0 placeholder:font-normal placeholder:text-slate-400 p-0"
                  />
                </div>
                {errors[`task_${i}_title`] && (
                  <p className="text-xs font-semibold text-rose-500 mb-2 pl-7">{errors[`task_${i}_title`]}</p>
                )}
                <div className="pl-7">
                  <textarea
                    value={task.description}
                    onChange={e => {
                      const newTasks = [...tasks];
                      newTasks[i].description = e.target.value;
                      setTasks(newTasks);
                      setErrors(prev => {
                        const next = { ...prev };
                        delete next[`task_${i}_description`];
                        delete next.tasks;
                        return next;
                      });
                    }}
                    placeholder="Describe what students need to do..."
                    rows={3}
                    className="w-full min-h-[80px] text-sm text-slate-700 bg-transparent border-none outline-none focus:ring-0 placeholder:text-slate-400 p-0 resize-y"
                  />
                  {errors[`task_${i}_description`] && (
                    <p className="text-xs font-semibold text-rose-500 mt-1">{errors[`task_${i}_description`]}</p>
                  )}
                </div>
             </div>
          ))}
        </div>
        {errors.tasks && (
          <p className="mt-2 text-xs font-semibold text-rose-500">{errors.tasks}</p>
        )}
      </div>
    </div>
  );
}
