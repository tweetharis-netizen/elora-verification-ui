import React from 'react';
import { Sparkles, Loader2, X, Shield, Star, BookOpen } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import type { AssignmentBasicsState, AssignmentClassOption, AssignmentTask, MissionType, DifficultyTier } from '../assignmentWizardTypes';
import { MISSION_TYPE_META, DIFFICULTY_META } from '../assignmentWizardTypes';
interface CopilotSidebarProps {
  step: string;
  basics: { topic: string; classId: string | null; estimatedDuration?: number };
  classes: AssignmentClassOption[];
  selectedClass?: AssignmentClassOption;
  tasks: AssignmentTask[];
  suggesting: boolean;
  copilotRationale: string | null;
  pendingSuggestion: any;
  discardReason: string | null;
  handleCopilotAction: (action: string) => void;
  applyPendingSuggestion: (mode: 'insert' | 'replace') => void;
  handleDiscardSuggestion: (reason?: any) => void;
  submitClarification: (answer: string) => void;
  setCopilotRationale: (rationale: string | null) => void;
  setPendingSuggestion: (s: any) => void;
  clearClarification: () => void;
  clarificationQuestion: string | null;
  clarificationOptions: string[] | null;
}

export default function CopilotSidebar({
  step,
  basics,
  classes,
  selectedClass,
  tasks,
  suggesting,
  copilotRationale,
  pendingSuggestion,
  discardReason,
  handleCopilotAction,
  applyPendingSuggestion,
  handleDiscardSuggestion,
  submitClarification,
  setCopilotRationale,
  setPendingSuggestion,
  clearClarification,
  clarificationQuestion,
  clarificationOptions
}: CopilotSidebarProps) {
  const isReview = step === 'review';

  return (
    <div className="flex flex-col h-full bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-white/10 shadow-sm overflow-hidden">
        {/* Copilot Header */}
        <div className="flex items-center gap-3 p-4 border-b border-slate-100 dark:border-white/10 bg-slate-50/50 dark:bg-white/5 shrink-0">
          <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full shadow-sm ${isReview ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400' : 'bg-teal-50 dark:bg-teal-500/20 text-teal-600 dark:text-teal-400'}`}>
            <Sparkles size={16} />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-800 dark:text-white/90 leading-tight">
              {isReview ? 'Quality Coach' : 'Elora Copilot'}
            </h3>
            {selectedClass ? (
              <p className="text-[11px] font-medium text-slate-500 dark:text-white/60 truncate">
                {selectedClass.name} • {basics.topic || 'General'} {basics.estimatedDuration ? ` • ${basics.estimatedDuration} min` : ''}
              </p>
            ) : (
              <p className="text-[11px] font-medium text-slate-500 dark:text-white/60 truncate">AI Teaching Assistant</p>
            )}
          </div>
        </div>

        {/* Copilot Body Container */}
        <div className={`flex-1 overflow-y-auto overflow-x-hidden p-4 scrollbar-thin scrollbar-track-transparent ${isReview ? 'bg-amber-50/10 dark:bg-amber-500/5 scrollbar-thumb-amber-200 dark:scrollbar-thumb-amber-500/20' : 'bg-white dark:bg-transparent scrollbar-thumb-slate-200 dark:scrollbar-thumb-white/10'}`}>
          <div className="space-y-4">
            {/* Prompt / Empty State */}
            {(!classes || classes.length === 0) ? (
              <div className="rounded-xl border border-rose-100 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 p-4 text-xs font-medium text-rose-600 dark:text-rose-400 leading-relaxed shadow-sm">
                I’m not seeing any classes yet. Make sure you’ve selected or created a class in the main dashboard.
              </div>
            ) : !basics.topic ? (
              <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 p-4 shadow-sm">
                <p className="text-xs font-semibold text-slate-700 dark:text-white/90 leading-relaxed mb-3">
                  Select a class and topic to get started. I can help you:
                </p>
                <ul className="text-[11px] text-slate-500 dark:text-white/60 space-y-2 list-disc pl-4 marker:text-slate-300 dark:marker:text-white/40">
                  <li>Suggest aligned mission formats</li>
                  <li>Draft standards-aligned learning objectives</li>
                  <li>Create scaffolded tasks and variants</li>
                </ul>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 p-4 shadow-sm">
                <p className="text-xs font-semibold text-slate-700 dark:text-white/90 leading-relaxed mb-4">
                  {step === 'context' && "Use Copilot to suggest formats or ideas once you've set the basics."}
                  {step === 'format' && "Use Copilot to draft objectives if you're not sure how to phrase them."}
                  {step === 'content' && "Need task ideas? Let me outline a scaffolded lesson plan."}
                  {step === 'gamification' && "Let me suggest a narrative and reward to fit this topic."}
                  {step === 'review' && "I can review your assignment for clarity and engagement."}
                </p>

                {/* Action Buttons */}
                {step === 'format' && (
                  <button
                    onClick={() => handleCopilotAction('format')}
                    disabled={suggesting}
                    className="w-full flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-white/80 shadow-sm hover:bg-white dark:hover:bg-white/10 hover:border-teal-200 dark:hover:border-teal-500/50 hover:text-teal-700 dark:hover:text-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-500 transition-all disabled:opacity-50"
                  >
                    {suggesting ? <Loader2 size={14} className="animate-spin text-teal-600 dark:text-teal-400" /> : <Sparkles size={14} className="text-teal-600 dark:text-teal-400" />}
                    {suggesting ? 'Drafting...' : 'Draft Objectives'}
                  </button>
                )}
                {step === 'content' && (
                  <div className="space-y-2">
                    <button
                      onClick={() => handleCopilotAction('content')}
                      disabled={suggesting}
                      className="w-full flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-white/80 shadow-sm hover:bg-white dark:hover:bg-white/10 hover:border-teal-200 dark:hover:border-teal-500/50 hover:text-teal-700 dark:hover:text-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-500 transition-all disabled:opacity-50"
                    >
                      {suggesting ? <Loader2 size={14} className="animate-spin text-teal-600 dark:text-teal-400" /> : <Sparkles size={14} className="text-teal-600 dark:text-teal-400" />}
                      {suggesting ? 'Thinking...' : 'Draft Scaffolded Tasks'}
                    </button>
                    {tasks.length > 0 && (
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleCopilotAction('support')}
                          disabled={suggesting}
                          className="flex-1 flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-2 py-2 text-[11px] font-semibold text-slate-600 dark:text-white/70 shadow-sm hover:bg-slate-50 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-white focus:outline-none focus:ring-2 focus:ring-slate-400 transition-all disabled:opacity-50"
                        >
                          Support Variant
                        </button>
                        <button
                          onClick={() => handleCopilotAction('challenge')}
                          disabled={suggesting}
                          className="flex-1 flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-2 py-2 text-[11px] font-semibold text-slate-600 dark:text-white/70 shadow-sm hover:bg-slate-50 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-white focus:outline-none focus:ring-2 focus:ring-slate-400 transition-all disabled:opacity-50"
                        >
                          Challenge Variant
                        </button>
                      </div>
                    )}
                  </div>
                )}
                {step === 'gamification' && (
                  <button
                    onClick={() => handleCopilotAction('gamification')}
                    disabled={suggesting}
                    className="w-full flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-white/80 shadow-sm hover:bg-white dark:hover:bg-white/10 hover:border-teal-200 dark:hover:border-teal-500/50 hover:text-teal-700 dark:hover:text-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-500 transition-all disabled:opacity-50"
                  >
                    {suggesting ? <Loader2 size={14} className="animate-spin text-teal-600 dark:text-teal-400" /> : <Sparkles size={14} className="text-teal-600 dark:text-teal-400" />}
                    {suggesting ? 'Thinking...' : 'Pitch Mission Idea'}
                  </button>
                )}
                {step === 'review' && (
                  <button
                    onClick={() => handleCopilotAction('review')}
                    disabled={suggesting}
                    className="w-full flex items-center justify-center gap-2 rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 px-4 py-2.5 text-xs font-bold text-amber-700 dark:text-amber-400 shadow-sm hover:bg-white dark:hover:bg-amber-500/20 hover:border-amber-300 dark:hover:border-amber-500/50 hover:text-amber-800 dark:hover:text-amber-300 focus:outline-none focus:ring-2 focus:ring-amber-500 transition-all disabled:opacity-50"
                  >
                    {suggesting ? <Loader2 size={14} className="animate-spin text-amber-600 dark:text-amber-400" /> : <Shield size={14} className="text-amber-600 dark:text-amber-400" />}
                    {suggesting ? 'Reviewing...' : 'Review Assignment Quality'}
                  </button>
                )}
              </div>
            )}
            
            <AnimatePresence>
              {clarificationQuestion && (
                <motion.div
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                >
                  <div className="rounded-2xl border p-5 bg-white dark:bg-slate-800 shadow-sm border-indigo-200 dark:border-indigo-500/30 ring-1 ring-indigo-50 dark:ring-indigo-500/10">
                    <h4 className="text-[10px] font-bold mb-3 uppercase tracking-wider flex justify-between items-center text-indigo-800 dark:text-indigo-400">
                      Clarification Needed
                      <button onClick={clearClarification} className="text-slate-400 dark:text-white/40 hover:text-slate-600 dark:hover:text-white/80 focus:outline-none focus:ring-2 focus:ring-slate-200 rounded p-1"><X size={14}/></button>
                    </h4>
                    <p className="text-xs text-indigo-600 dark:text-indigo-300 font-semibold mb-1">I’m not fully sure yet—help me by answering this quick question.</p>
                    <p className="text-[13px] text-slate-700 dark:text-white/80 mb-4 leading-relaxed font-medium">
                      {clarificationQuestion}
                    </p>
                    {clarificationOptions && clarificationOptions.length > 0 ? (
                      <div className="flex flex-col gap-2">
                        {clarificationOptions.map(opt => (
                           <button 
                             key={opt}
                             onClick={() => submitClarification(opt)}
                             className="w-full text-left px-3 py-2.5 text-xs font-semibold rounded-xl border border-indigo-100 dark:border-indigo-500/20 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 transition-colors"
                           >
                             {opt}
                           </button>
                        ))}
                      </div>
                    ) : (
                      <div className="flex gap-2">
                        <input 
                          type="text"
                          id="clarification-input"
                          placeholder="Your answer..."
                          className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-white placeholder:text-slate-400"
                          onKeyDown={(e) => {
                             if (e.key === 'Enter' && e.currentTarget.value.trim()) {
                               submitClarification(e.currentTarget.value.trim());
                               e.currentTarget.value = '';
                             }
                          }}
                        />
                        <button 
                          onClick={() => {
                             const el = document.getElementById('clarification-input') as HTMLInputElement;
                             if (el && el.value.trim()) {
                               submitClarification(el.value.trim());
                               el.value = '';
                             }
                          }}
                          className="px-4 py-2 bg-indigo-600 text-white font-bold text-xs rounded-xl shadow-sm hover:bg-indigo-700 transition-colors"
                        >
                          Confirm
                        </button>
                      </div>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence>
              {pendingSuggestion && (
                <motion.div
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  className="overflow-hidden"
                >
                  <div className={`mt-2 rounded-2xl border p-5 bg-white dark:bg-white/5 shadow-sm ${isReview ? 'border-amber-200 dark:border-amber-500/30 ring-1 ring-amber-50 dark:ring-amber-500/10' : 'border-teal-100 dark:border-teal-500/30 ring-1 ring-teal-50 dark:ring-teal-500/10'}`}>
                    <h4 className={`text-xs font-bold mb-3 uppercase tracking-wider flex justify-between items-center ${isReview ? 'text-amber-800 dark:text-amber-400' : 'text-teal-800 dark:text-teal-400'}`}>
                      {pendingSuggestion.type === 'format' && 'Drafted Objectives'}
                      {pendingSuggestion.type.startsWith('content') && 'Suggested Tasks'}
                      {pendingSuggestion.type === 'gamification' && 'Mission Idea'}
                      {pendingSuggestion.type === 'review' && 'Quality Feedback'}
                      {!['format', 'content', 'content_append', 'gamification', 'review'].includes(pendingSuggestion.type) && 'Suggestion'}
                      
                      <button onClick={() => handleDiscardSuggestion()} className="text-slate-400 dark:text-white/40 hover:text-slate-600 dark:hover:text-white/80 focus:outline-none focus:ring-2 focus:ring-slate-200 rounded p-1"><X size={14}/></button>
                    </h4>
                    <div className="text-[13px] text-slate-700 dark:text-white/80 mb-5 break-words whitespace-pre-wrap leading-relaxed max-h-64 overflow-y-auto pr-2 scrollbar-thin scrollbar-thumb-slate-200 dark:scrollbar-thumb-white/10 scrollbar-track-transparent">
                      {pendingSuggestion.notes && pendingSuggestion.notes.length > 0 && (
                        <div className="mb-4 p-3 rounded-lg bg-teal-50/50 dark:bg-teal-500/5 border border-teal-100 dark:border-teal-500/20 shadow-sm relative">
                          <span className="absolute -top-2.5 left-3 bg-white dark:bg-slate-800 px-2 text-[10px] font-bold uppercase tracking-widest text-teal-600 dark:text-teal-400">Coach tip</span>
                          <div className="text-xs text-slate-700 dark:text-white/80 italic space-y-1">
                            {pendingSuggestion.notes.map((n: string, i: number) => <p key={i} className="mb-1 last:mb-0 leading-relaxed">{n}</p>)}
                          </div>
                        </div>
                      )}
                      {pendingSuggestion.type === 'format' && (
                        <ul className="list-disc pl-4 space-y-1.5 marker:text-slate-300 dark:marker:text-white/40">
                          {pendingSuggestion.data.map((o: any, i: number) => <li key={i}>{o.text}</li>)}
                        </ul>
                      )}
                      {pendingSuggestion.type.startsWith('content') && (
                        <ul className="space-y-3">
                          {pendingSuggestion.data.map((t: any, i: number) => (
                            <li key={i} className="border-l-2 border-teal-300 dark:border-teal-500 pl-3">
                              <span className="font-semibold block mb-0.5 text-slate-800 dark:text-white/90">{t.title}</span>
                              <span className="text-xs text-slate-500 dark:text-white/60">{t.description}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {pendingSuggestion.type === 'gamification' && (
                        <div className="space-y-1.5">
                          <div><strong className="text-slate-800 dark:text-white">Mission:</strong> {MISSION_TYPE_META[pendingSuggestion.data.missionType as MissionType].label}</div>
                          <div><strong className="text-slate-800 dark:text-white">Difficulty:</strong> {DIFFICULTY_META[pendingSuggestion.data.difficulty as DifficultyTier]?.label || 'Standard'}</div>
                          <div><strong className="text-slate-800 dark:text-white">Reward:</strong> <span className="bg-amber-50 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400 px-1.5 py-0.5 rounded font-medium border border-amber-200 dark:border-amber-500/30">{pendingSuggestion.data.reward.badge} {pendingSuggestion.data.reward.xp} XP</span></div>
                        </div>
                      )}
                      {pendingSuggestion.type === 'review' && (
                        <div className="text-amber-700 dark:text-amber-400 text-sm font-semibold">
                          <p>Quality Coach has provided {pendingSuggestion.data.length} feedback notes.</p>
                          <p className="mt-2 text-xs opacity-80">See the Quality Coach Feedback card in the main window.</p>
                        </div>
                      )}
                    </div>
                    
                    {pendingSuggestion.type !== 'review' && (
                      <div className="flex flex-col gap-2.5">
                        <div className="flex gap-2">
                          <button onClick={() => applyPendingSuggestion('insert')} className="flex-1 py-2 bg-teal-600 dark:bg-teal-500 text-white hover:bg-teal-700 dark:hover:bg-teal-400 rounded-xl text-xs font-bold shadow-sm focus:outline-none focus:ring-2 focus:ring-offset-1 focus:ring-teal-500 transition-colors">
                            {pendingSuggestion.type === 'content_append' ? 'Add Tasks' : 'Insert'}
                          </button>
                          {pendingSuggestion.type !== 'content_append' && (
                            <button onClick={() => applyPendingSuggestion('replace')} className="flex-1 py-2 bg-white dark:bg-transparent border border-slate-200 dark:border-white/20 text-slate-700 dark:text-white/80 hover:bg-slate-50 dark:hover:bg-white/5 hover:text-slate-900 dark:hover:text-white rounded-xl text-xs font-bold shadow-sm focus:outline-none focus:ring-2 focus:ring-offset-1 focus:ring-slate-300 transition-colors">
                              Replace Existing
                            </button>
                          )}
                        </div>
                        {discardReason ? (
                          <div className="mt-2 space-y-1.5 p-3 bg-slate-50 dark:bg-white/5 rounded-xl border border-slate-100 dark:border-white/10">
                            <p className="text-[10px] text-slate-500 dark:text-white/60 font-semibold uppercase tracking-wider">Why discarding?</p>
                            <div className="flex flex-wrap gap-1.5">
                              {(['too_long', 'wrong_format', 'not_relevant'] as const).map((r) => (
                                <button
                                  key={r}
                                  onClick={() => handleDiscardSuggestion(r)}
                                  className="px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 focus:outline-none focus:ring-2 focus:ring-rose-400 transition-colors"
                                >
                                  {r === 'too_long' ? 'Too long' : r === 'wrong_format' ? 'Wrong format' : 'Not relevant'}
                                </button>
                              ))}
                              <button
                                onClick={() => handleDiscardSuggestion('other')}
                                className="px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-slate-200 dark:border-white/20 text-slate-600 dark:text-white/80 bg-white dark:bg-transparent hover:bg-slate-100 dark:hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-slate-300 transition-colors"
                              >
                                Skip
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            onClick={() => handleDiscardSuggestion()}
                            className="text-[11px] font-semibold text-slate-400 dark:text-white/40 hover:text-rose-600 dark:hover:text-rose-400 focus:outline-none focus:underline transition-colors text-center mt-1"
                          >
                            Discard Suggestion
                          </button>
                        )}
                      </div>
                    )}
                    {pendingSuggestion.type === 'review' && (
                      <button
                        onClick={() => setPendingSuggestion(null)}
                        className="w-full py-2 bg-amber-50 dark:bg-amber-500/20 border border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-500/30 hover:border-amber-300 dark:hover:border-amber-500/50 rounded-xl text-xs font-bold focus:outline-none focus:ring-2 focus:ring-amber-400 transition-colors shadow-sm"
                      >
                        Got it — Dismiss
                      </button>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence>
              {copilotRationale && !pendingSuggestion && (
                <motion.div
                  initial={{ opacity: 0, y: -5 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  className="overflow-hidden"
                >
                  <div className={`mt-2 rounded-xl border p-4 relative shadow-sm ${isReview ? 'border-amber-100 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10' : 'border-teal-100 dark:border-teal-500/30 bg-teal-50 dark:bg-teal-500/10'}`}>
                    <button onClick={() => setCopilotRationale(null)} className={`absolute top-2 right-2 focus:outline-none rounded p-0.5 transition-colors ${isReview ? 'text-amber-400 dark:text-amber-500 hover:text-amber-600 dark:hover:text-amber-400 focus:ring-2 focus:ring-amber-200' : 'text-teal-400 dark:text-teal-500 hover:text-teal-600 dark:hover:text-teal-400 focus:ring-2 focus:ring-teal-200'}`}>
                      <X size={14} />
                    </button>
                    <p className={`text-[13px] leading-relaxed pr-4 break-words ${isReview ? 'text-amber-800 dark:text-amber-200' : 'text-teal-800 dark:text-teal-200'}`}>{copilotRationale}</p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
    </div>
  );
}
