import React from 'react';
import { ChevronRight, FileText, AlertCircle, Clock, CheckCircle2 } from 'lucide-react';

export type AssignmentRowRole = 'teacher' | 'student' | 'parent';

interface AssignmentRowBaseProps {
    role: AssignmentRowRole;
    title: string;
    typeLabel: string;
    className: string;
    topic: string;
    statusLabel: string;
    status: 'overdue' | 'due_soon' | 'completed' | 'active' | 'attention';
    dueDate: string;
    metrics: {
        label1: string;
        value1: string;
        label2: string;
        value2: string;
        label3: string;
        value3: string;
    };
    progressPercent: number;
    onClick: () => void;
    missionType?: string;
    difficulty?: string;
    rewardXp?: number;
    rewardBadge?: string;
    rewardLabel?: string;
}

export function AssignmentRowBase({
    role,
    title,
    typeLabel,
    className,
    topic,
    statusLabel,
    status,
    dueDate,
    metrics,
    progressPercent,
    onClick,
    missionType,
    difficulty,
    rewardXp,
    rewardBadge,
    rewardLabel
}: AssignmentRowBaseProps) {
    const roleConfig = {
        teacher: {
            primary: 'text-teal-700',
            bg: 'bg-teal-500/10',
            hoverBorder: 'hover:border-teal-600/40',
            progress: 'bg-teal-600',
            btn: 'bg-teal-600 hover:bg-teal-700 text-white'
        },
        student: {
            primary: 'text-[#68507B]',
            bg: 'bg-[#68507B]/10',
            hoverBorder: 'hover:border-[#68507B]/40',
            progress: 'bg-[#68507B]',
            btn: 'bg-[#68507B] hover:bg-[#523F62] text-white'
        },
        parent: {
            primary: 'text-[#DB844A]',
            bg: 'bg-[#DB844A]/10',
            hoverBorder: 'hover:border-[#DB844A]/40',
            progress: 'bg-[#DB844A]',
            btn: 'bg-[#DB844A] hover:bg-[#C27038] text-white'
        }
    };

    const config = roleConfig[role];

    const statusIcons = {
        overdue: <AlertCircle size={14} className="text-rose-500" />,
        due_soon: <Clock size={14} className="text-amber-500" />,
        completed: <CheckCircle2 size={14} className="text-emerald-500" />,
        active: <div className={`h-1.5 w-1.5 rounded-full ${config.progress}`} />,
        attention: <AlertCircle size={14} className="text-amber-500" />
    };

    const statusColors = {
        overdue: 'bg-rose-50 text-rose-700 border-rose-100',
        due_soon: 'bg-amber-50 text-amber-700 border-amber-100',
        completed: 'bg-emerald-50 text-emerald-700 border-emerald-100',
        active: 'bg-slate-50 text-slate-700 border-slate-100',
        attention: 'bg-amber-50 text-amber-700 border-amber-100'
    };

    const getStarsCount = (diff?: string) => {
        if (!diff) return 0;
        const lower = diff.toLowerCase();
        if (lower === 'hard' || lower === 'advanced' || lower === 'difficult') return 3;
        if (lower === 'medium' || lower === 'intermediate') return 2;
        return 1;
    };

    const stars = getStarsCount(difficulty);

    // Compute dynamic action label
    let primaryActionLabel = "View details";
    if (role === 'student') {
        if (status === 'completed') primaryActionLabel = "Review Feedback";
        else if (progressPercent > 0) primaryActionLabel = "Continue";
        else primaryActionLabel = "Start Assignment";
    } else if (role === 'teacher') {
        if (status === 'completed') primaryActionLabel = "Review Results";
        else if (status === 'overdue' || status === 'due_soon') primaryActionLabel = "Remind Students";
        else primaryActionLabel = "Edit Details";
    } else if (role === 'parent') {
        if (status === 'completed') primaryActionLabel = "View Results";
        else primaryActionLabel = "Message Teacher";
    }

    return (
        <article
            onClick={onClick}
            className={`group rounded-2xl border border-slate-200 bg-white p-5 lg:p-6 shadow-[0_2px_10px_rgb(0,0,0,0.02)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_8px_30px_rgb(0,0,0,0.06)] cursor-pointer ${config.hoverBorder} ${status === 'completed' ? 'bg-slate-50/50' : ''}`}
        >
            <div className="flex flex-col gap-5">
                {/* Header: Gamification Tags & Status */}
                <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                        {missionType ? (
                            <>
                                <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider border border-transparent ${config.bg} ${config.primary}`}>
                                    🚀 {missionType.replace('_', ' ')}
                                </span>
                                {difficulty && (
                                    <span className="rounded-full bg-amber-50 text-amber-700 px-2.5 py-1 text-[11px] font-semibold border border-amber-100 flex items-center gap-1">
                                        <span className="text-amber-500">{'★'.repeat(stars)}</span>
                                        <span className="text-slate-300">{'☆'.repeat(Math.max(0, 3 - stars))}</span>
                                    </span>
                                )}
                                {rewardXp != null && (
                                    <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold tracking-wider border border-transparent ${config.bg} ${config.primary}`}>
                                        +{rewardXp} XP
                                    </span>
                                )}
                            </>
                        ) : (
                            <span className="rounded-full bg-slate-100 text-slate-600 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider border border-slate-200">
                                📚 Standard Task
                            </span>
                        )}
                    </div>
                    <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider border ${statusColors[status]}`}>
                        {statusIcons[status]}
                        <span>{statusLabel}</span>
                    </div>
                </div>

                {/* Main Content Area */}
                <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)_auto] gap-6 lg:gap-8 items-center">
                    
                    {/* Left: Core Info */}
                    <div className="flex items-start gap-4 h-full lg:pr-6 lg:border-r border-slate-100">
                        <div className={`h-12 w-12 rounded-xl flex items-center justify-center shrink-0 ${status === 'overdue' ? 'bg-rose-50' : config.bg}`}>
                            {missionType ? (
                                <span className="text-2xl shrink-0">{rewardBadge || '🎯'}</span>
                            ) : (
                                <FileText size={22} className={status === 'overdue' ? 'text-rose-600' : config.primary} />
                            )}
                        </div>
                        <div className="min-w-0 pt-0.5">
                            <h3 className="text-[18px] lg:text-[20px] font-bold tracking-tight text-slate-900 truncate group-hover:text-slate-800 transition-colors">
                                {title}
                            </h3>
                            <div className="mt-1 flex items-center gap-2 flex-wrap text-[13px] font-medium text-slate-500">
                                <span className="text-slate-700 font-semibold">{className}</span>
                                <span>•</span>
                                <span className="truncate max-w-[200px]">{topic}</span>
                                {dueDate && dueDate !== 'No date' && (
                                    <>
                                        <span>•</span>
                                        <span className={`flex items-center gap-1 ${status === 'overdue' ? 'text-rose-600 font-bold' : status === 'due_soon' ? 'text-amber-600 font-bold' : ''}`}>
                                            <Clock size={12} /> {dueDate}
                                        </span>
                                    </>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Middle: Metrics */}
                    <div className="h-full lg:px-6 lg:border-r border-slate-100">
                        <div className="grid grid-cols-3 gap-4 h-full">
                            <div>
                                <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-400 mb-1">{metrics.label1}</p>
                                <p className="text-[17px] font-bold text-slate-800 tabular-nums font-mono [font-family:'JetBrains_Mono','Geist_Mono',ui-monospace,SFMono-Regular,Menlo,monospace]">{metrics.value1}</p>
                            </div>
                            <div>
                                <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-400 mb-1">{metrics.label2}</p>
                                <p className="text-[17px] font-bold text-slate-800 tabular-nums font-mono [font-family:'JetBrains_Mono','Geist_Mono',ui-monospace,SFMono-Regular,Menlo,monospace]">{metrics.value2}</p>
                            </div>
                            <div>
                                <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-400 mb-1">{metrics.label3}</p>
                                <p className="text-[17px] font-bold text-slate-800 tabular-nums font-mono [font-family:'JetBrains_Mono','Geist_Mono',ui-monospace,SFMono-Regular,Menlo,monospace]">{metrics.value3}</p>
                            </div>
                        </div>
                    </div>

                    {/* Right: Actions */}
                    <div className="flex items-center justify-end lg:pl-2">
                        <button
                            className={`inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-[13px] font-bold shadow-sm transition-all duration-200 active:scale-95 ${
                                status === 'completed' 
                                ? 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50' 
                                : config.btn
                            }`}
                        >
                            {primaryActionLabel}
                            <ChevronRight size={16} className={status === 'completed' ? 'text-slate-400' : 'text-white/70'} />
                        </button>
                    </div>
                </div>

                {/* Footer: Progress */}
                {(status !== 'completed' && progressPercent > 0) && (
                    <div className="mt-2 pt-4 border-t border-slate-100 flex items-center gap-4">
                        <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                            <div
                                className={`h-full transition-all duration-500 ease-out ${config.progress}`}
                                style={{ width: `${progressPercent}%` }}
                            />
                        </div>
                        <span className="text-[12px] font-bold text-slate-600 tabular-nums font-mono [font-family:'JetBrains_Mono','Geist_Mono',ui-monospace,SFMono-Regular,Menlo,monospace]">
                            {progressPercent}%
                        </span>
                    </div>
                )}
            </div>
        </article>
    );
}
