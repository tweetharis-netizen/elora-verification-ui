import React from 'react';
import { Activity, Clock, AlertTriangle, Sparkles } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export function ExecutiveInsights() {
    const navigate = useNavigate();

    const handleCopilotIntervention = () => {
        navigate('/teacher/copilot', {
            state: {
                initialPrompt: "Generate a targeted intervention plan for the students struggling with Application questions."
            }
        });
    };

    return (
        <section className="mb-6 animate-in fade-in zoom-in duration-300">
            <div className="relative overflow-hidden rounded-2xl bg-white/40 dark:bg-zinc-900/40 backdrop-blur-xl border border-[#EAE7DD] dark:border-zinc-800 shadow-sm p-5 lg:p-6">
                
                {/* Header */}
                <div className="flex items-center gap-2 mb-6">
                    <Activity className="w-5 h-5 text-teal-600 dark:text-teal-400" />
                    <h2 className="text-[18px] font-semibold tracking-tight text-slate-900 dark:text-white">
                        Executive Insights Grid
                    </h2>
                    <span className="ml-2 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-teal-50 text-teal-700 border border-teal-100 dark:bg-teal-950/30 dark:text-teal-400 dark:border-teal-900/50">
                        Live Telemetry
                    </span>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 w-full">
                    
                    {/* Mastery Tile */}
                    <div className="relative overflow-hidden rounded-xl bg-teal-50/10 dark:bg-teal-950/10 border border-teal-200/50 dark:border-teal-900/50 p-4">
                        <div className="flex items-center justify-between mb-4">
                            <span className="text-xs font-semibold text-slate-500 uppercase tracking-widest">Class Mastery</span>
                            <div className="w-6 h-6 rounded-full flex items-center justify-center bg-teal-100/50 text-teal-700">
                                <Activity size={12} />
                            </div>
                        </div>
                        <div className="flex items-end gap-3">
                            <div className="relative w-16 h-16 flex items-center justify-center">
                                <svg className="w-16 h-16 transform -rotate-90">
                                    <circle cx="32" cy="32" r="28" stroke="currentColor" strokeWidth="6" fill="transparent" className="text-teal-100 dark:text-teal-950" />
                                    <circle cx="32" cy="32" r="28" stroke="currentColor" strokeWidth="6" fill="transparent" strokeDasharray="175" strokeDashoffset={175 - (175 * 0.78)} strokeLinecap="round" className="text-teal-500" />
                                </svg>
                                <span className="absolute text-lg font-bold text-slate-800 dark:text-slate-100">78%</span>
                            </div>
                            <div className="pb-1">
                                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">Active Listening Quiz</p>
                                <p className="text-xs text-slate-500 dark:text-slate-400">On track for mastery</p>
                            </div>
                        </div>
                    </div>

                    {/* Time-to-Completion Tile */}
                    <div className="relative overflow-hidden rounded-xl bg-teal-50/10 dark:bg-teal-950/10 border border-teal-200/50 dark:border-teal-900/50 p-4">
                        <div className="flex items-center justify-between mb-4">
                            <span className="text-xs font-semibold text-slate-500 uppercase tracking-widest">Pace & Time</span>
                            <div className="w-6 h-6 rounded-full flex items-center justify-center bg-teal-100/50 text-teal-700">
                                <Clock size={12} />
                            </div>
                        </div>
                        <div className="mt-2">
                            <div className="flex items-baseline gap-2">
                                <span className="text-3xl font-bold tracking-tight text-slate-800 dark:text-slate-100">4.2</span>
                                <span className="text-sm font-medium text-slate-500">mins avg</span>
                            </div>
                            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">12% faster than class average</p>
                        </div>
                    </div>

                    {/* Risk Index Tile */}
                    <div className="relative overflow-hidden rounded-xl bg-rose-50/50 dark:bg-rose-950/20 border border-rose-200/50 dark:border-rose-900/50 p-4 flex flex-col justify-between">
                        <div>
                            <div className="flex items-center justify-between mb-2">
                                <span className="text-xs font-semibold text-rose-600 dark:text-rose-400 uppercase tracking-widest">Risk Index</span>
                                <div className="w-6 h-6 rounded-full flex items-center justify-center bg-rose-100/80 text-rose-600">
                                    <AlertTriangle size={12} />
                                </div>
                            </div>
                            <p className="text-sm font-medium text-slate-800 dark:text-slate-200 leading-snug">
                                <span className="font-bold text-rose-600">40%</span> of class struggled with Application questions.
                            </p>
                        </div>
                        <button
                            onClick={handleCopilotIntervention}
                            className="mt-4 w-full flex flex-wrap items-center justify-center gap-2 px-3 py-2 rounded-lg bg-white dark:bg-zinc-800 border border-teal-200/80 dark:border-teal-800 text-sm font-semibold text-teal-700 dark:text-teal-400 shadow-sm hover:shadow-md hover:border-teal-300 dark:hover:border-teal-700 hover:-translate-y-0.5 active:scale-95 transition-all"
                        >
                            <Sparkles size={14} className="text-teal-500 shrink-0" />
                            <span className="text-center">Ask Elora for an Intervention Plan</span>
                        </button>
                    </div>

                </div>
            </div>
        </section>
    );
}
