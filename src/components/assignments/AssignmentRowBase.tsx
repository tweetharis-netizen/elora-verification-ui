import React, { useState, useRef, useEffect } from 'react';
import { ChevronRight, FileText, AlertCircle, Clock, CheckCircle2, Pencil, Trash2, MoreHorizontal } from 'lucide-react';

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
    onEdit?: () => void;
    onDelete?: () => void;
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
    onEdit,
    onDelete,
    missionType,
    difficulty,
    rewardXp,
    rewardBadge,
    rewardLabel
}: AssignmentRowBaseProps) {
    const [showRemindModal, setShowRemindModal] = useState(false);
    const [remindSuccess, setRemindSuccess] = useState(false);
    const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
    const moreMenuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleOutsideClick = (e: MouseEvent) => {
            if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
                setIsMoreMenuOpen(false);
            }
        };
        if (isMoreMenuOpen) {
            document.addEventListener('mousedown', handleOutsideClick);
        }
        return () => {
            document.removeEventListener('mousedown', handleOutsideClick);
        };
    }, [isMoreMenuOpen]);
    const roleConfig = {
        teacher: {
            primary: 'text-teal-700',
            bg: 'bg-teal-500/10',
            hoverBorder: 'hover:border-teal-500/40',
            progress: 'bg-teal-500',
            btn: 'bg-teal-600 hover:bg-teal-700 text-white shadow-teal-500/20'
        },
        student: {
            primary: 'text-[#68507B]',
            bg: 'bg-[#68507B]/10',
            hoverBorder: 'hover:border-[#68507B]/40',
            progress: 'bg-[#68507B]',
            btn: 'bg-[#68507B] hover:bg-[#523F62] text-white shadow-[#68507B]/20'
        },
        parent: {
            primary: 'text-[#DB844A]',
            bg: 'bg-[#DB844A]/10',
            hoverBorder: 'hover:border-[#DB844A]/40',
            progress: 'bg-[#DB844A]',
            btn: 'bg-[#DB844A] hover:bg-[#C27038] text-white shadow-[#DB844A]/20'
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
        else if (progressPercent > 0 || statusLabel.toLowerCase().replace(/[_-]/g, ' ') === 'in progress') primaryActionLabel = "Continue";
        else primaryActionLabel = "Start Assignment";
    } else if (role === 'teacher') {
        if (status === 'completed') primaryActionLabel = "Review Results";
        else if (status === 'overdue' || status === 'due_soon') primaryActionLabel = "Remind Students";
        else primaryActionLabel = "View details";
    } else if (role === 'parent') {
        if (status === 'completed') primaryActionLabel = "View Results";
        else primaryActionLabel = "Message Teacher";
    }

    return (
        <>
        <article
            onClick={onClick}
            className={`group rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-800 dark:text-zinc-100 backdrop-blur-md p-5 lg:p-6 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-lg hover:bg-slate-50 dark:hover:bg-zinc-800 cursor-pointer ${config.hoverBorder} ${status === 'completed' ? 'opacity-80' : ''}`}
        >
            <div className="flex flex-col gap-5">
                {/* Header: Gamification Tags & Status */}
                <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                        {missionType ? (
                            <>
                                <span className={`rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wider border border-transparent ${config.bg} ${config.primary} shadow-sm`}>
                                    🚀 {missionType.replace('_', ' ')}
                                </span>
                                {difficulty && (
                                    <span className="rounded-full bg-white/80 text-amber-700 px-3 py-1 text-[11px] font-semibold border border-amber-200 shadow-sm flex items-center gap-1">
                                        <span className="text-amber-500">{'★'.repeat(stars)}</span>
                                        <span className="text-slate-300">{'☆'.repeat(Math.max(0, 3 - stars))}</span>
                                    </span>
                                )}
                                {rewardXp != null && (
                                    <span className={`rounded-full px-3 py-1 text-[11px] font-bold tracking-wider border border-transparent ${config.bg} ${config.primary} shadow-sm`}>
                                        +{rewardXp} XP
                                    </span>
                                )}
                            </>
                        ) : (
                            <span className="rounded-full bg-white/80 text-slate-600 px-3 py-1 text-[11px] font-bold uppercase tracking-wider border border-slate-200 shadow-sm">
                                📚 Standard Task
                            </span>
                        )}
                    </div>
                    <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider border shadow-sm ${statusColors[status]}`}>
                        {statusIcons[status]}
                        <span>{statusLabel}</span>
                    </div>
                </div>

                {/* Main Content Area */}
                <div className="flex flex-col lg:flex-row gap-6 items-start lg:items-center justify-between">
                    
                    {/* Left: Core Info */}
                    <div className="flex items-start gap-4 flex-1 min-w-0">
                        <div className={`h-12 w-12 rounded-xl flex items-center justify-center shrink-0 shadow-sm ${status === 'overdue' ? 'bg-rose-50 border border-rose-100' : `${config.bg} border border-white/50`}`}>
                            {missionType ? (
                                <span className="text-2xl shrink-0 drop-shadow-sm">{rewardBadge || '🎯'}</span>
                            ) : (
                                <FileText size={22} className={status === 'overdue' ? 'text-rose-600' : config.primary} />
                            )}
                        </div>
                        <div className="min-w-0 pt-0.5">
                            <h3 className="text-lg lg:text-xl font-bold tracking-tight text-slate-800 truncate group-hover:text-slate-900 transition-colors">
                                {title}
                            </h3>
                            <div className="mt-1 flex items-center gap-2 flex-wrap text-xs lg:text-[13px] font-medium text-slate-500">
                                <span className="text-slate-700 font-semibold bg-white/50 dark:bg-zinc-800 px-2 py-0.5 rounded-md border border-slate-100 dark:border-zinc-700">{className}</span>
                                <span>•</span>
                                <span className="truncate max-w-[200px]">{topic}</span>
                                {dueDate && dueDate !== 'No date' && (
                                    <>
                                        <span>•</span>
                                        <span className={`flex items-center gap-1 bg-white/50 dark:bg-zinc-800 px-2 py-0.5 rounded-md border border-slate-100 dark:border-zinc-700 ${status === 'overdue' ? 'text-rose-600 font-bold border-rose-100' : status === 'due_soon' ? 'text-amber-600 font-bold border-amber-100' : ''}`}>
                                            <Clock size={12} /> {dueDate}
                                        </span>
                                    </>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Middle & Right: Metrics and Actions */}
                    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-6 w-full lg:w-auto shrink-0">
                        {/* Metrics container using flex to avoid squishing text */}
                        <div className="flex items-center gap-4 sm:gap-6 bg-white/50 dark:bg-zinc-800 px-4 py-2.5 rounded-xl border border-white dark:border-zinc-700">
                            <div className="flex flex-col">
                                <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-0.5 whitespace-nowrap">{metrics.label1}</span>
                                <span className="text-base font-bold text-slate-800 tabular-nums font-mono">{metrics.value1}</span>
                            </div>
                            <div className="w-px h-8 bg-slate-200"></div>
                            <div className="flex flex-col">
                                <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-0.5 whitespace-nowrap">{metrics.label2}</span>
                                <span className="text-base font-bold text-slate-800 tabular-nums font-mono">{metrics.value2}</span>
                            </div>
                            <div className="w-px h-8 bg-slate-200"></div>
                            <div className="flex flex-col">
                                <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-0.5 whitespace-nowrap">{metrics.label3}</span>
                                <span className="text-base font-bold text-slate-800 tabular-nums font-mono">{metrics.value3}</span>
                            </div>
                        </div>

                        {/* Actions Area */}
                        {role === 'teacher' ? (
                            <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                                {/* Secondary: View details */}
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onClick();
                                    }}
                                    title="View assignment details"
                                    aria-label="View assignment details"
                                    className="inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-750 shadow-xs transition-all active:scale-95 cursor-pointer whitespace-nowrap"
                                >
                                    <span>View details</span>
                                    <ChevronRight size={14} className="text-slate-400" />
                                </button>

                                {/* Primary: Pencil (Edit) */}
                                {onEdit && (
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onEdit();
                                        }}
                                        title="Edit assignment"
                                        aria-label="Edit assignment"
                                        className="p-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-slate-600 hover:text-teal-700 hover:border-teal-300 dark:text-slate-300 dark:hover:text-teal-300 transition-all shadow-xs active:scale-95 cursor-pointer"
                                    >
                                        <Pencil size={15} />
                                    </button>
                                )}

                                {/* Overflow: More (...) */}
                                {(onDelete || status === 'overdue' || status === 'due_soon') && (
                                    <div className="relative" ref={moreMenuRef}>
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setIsMoreMenuOpen(!isMoreMenuOpen);
                                            }}
                                            title="More assignment actions"
                                            aria-label="More assignment actions"
                                            className={`p-2.5 rounded-xl border transition-all shadow-xs cursor-pointer active:scale-95 ${
                                                isMoreMenuOpen
                                                    ? 'bg-slate-100 dark:bg-zinc-700 border-slate-300 dark:border-zinc-600 text-slate-800 dark:text-zinc-100'
                                                    : 'border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-slate-500 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-750'
                                            }`}
                                        >
                                            <MoreHorizontal size={15} />
                                        </button>

                                        {isMoreMenuOpen && (
                                            <div className="absolute right-0 bottom-full mb-2 w-44 bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-xl shadow-lg z-20 py-1 overflow-hidden animate-in fade-in zoom-in-95">
                                                {(status === 'overdue' || status === 'due_soon') && (
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            setIsMoreMenuOpen(false);
                                                            setShowRemindModal(true);
                                                        }}
                                                        className="w-full text-left px-3 py-2 text-sm text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-700/50 flex items-center gap-2 font-medium transition-colors cursor-pointer"
                                                    >
                                                        <Clock size={14} className="text-amber-500" />
                                                        <span>Remind students</span>
                                                    </button>
                                                )}
                                                {onDelete && (
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            setIsMoreMenuOpen(false);
                                                            onDelete();
                                                        }}
                                                        title="Delete assignment"
                                                        aria-label="Delete assignment"
                                                        className="w-full text-left px-3 py-2 text-sm text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center gap-2 font-medium transition-colors cursor-pointer"
                                                    >
                                                        <Trash2 size={14} />
                                                        <span>Delete</span>
                                                    </button>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        ) : (
                            /* Student and Parent action buttons */
                            <button
                                onClick={(e) => {
                                    onClick();
                                }}
                                className={`inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold shadow-md transition-all duration-300 active:scale-95 whitespace-nowrap ${
                                    remindSuccess 
                                    ? 'bg-emerald-50 border border-emerald-200 text-emerald-600' 
                                    : status === 'completed' 
                                    ? 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 hover:shadow-sm' 
                                    : config.btn
                                }`}
                            >
                                {remindSuccess ? 'Sent!' : primaryActionLabel}
                                {remindSuccess ? <CheckCircle2 size={16} className="text-emerald-500" /> : <ChevronRight size={16} className={status === 'completed' ? 'text-slate-400' : 'text-white/80'} />}
                            </button>
                        )}
                    </div>
                </div>

                {/* Footer: Progress */}
                {(status !== 'completed' && progressPercent > 0) && (
                    <div className="mt-1 pt-4 border-t border-slate-200/60 dark:border-zinc-700 flex items-center gap-4">
                        <div className="h-2 w-full rounded-full bg-slate-200/50 dark:bg-zinc-800 overflow-hidden shadow-inner">
                            <div
                                className={`h-full transition-all duration-500 ease-out shadow-sm ${config.progress}`}
                                style={{ width: `${progressPercent}%` }}
                            />
                        </div>
                        <span className="text-[12px] font-bold text-slate-600 dark:text-zinc-300 tabular-nums font-mono bg-white/60 dark:bg-zinc-800 px-2 py-0.5 rounded-md border border-slate-100 dark:border-zinc-700">
                            {progressPercent}%
                        </span>
                    </div>
                )}
            </div>
        </article>
            
            {showRemindModal && (
                <div 
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-sm"
                    onClick={(e) => { e.stopPropagation(); setShowRemindModal(false); }}
                >
                    <div 
                        className="bg-white rounded-2xl shadow-xl border border-slate-100 p-6 max-w-sm w-full mx-4"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <h3 className="text-lg font-bold text-slate-900 mb-2">Send Reminder</h3>
                        <p className="text-sm text-slate-600 mb-6 leading-relaxed">
                            Notify students that this assignment is due soon? They will receive an alert on their dashboard.
                        </p>
                        <div className="flex gap-3 justify-end">
                            <button
                                onClick={(e) => { e.stopPropagation(); setShowRemindModal(false); }}
                                className="px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 rounded-xl transition-colors"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setShowRemindModal(false);
                                    setRemindSuccess(true);
                                    setTimeout(() => setRemindSuccess(false), 3000);
                                }}
                                className="px-4 py-2 text-sm font-bold text-white bg-teal-600 rounded-xl shadow-sm hover:bg-teal-700 transition-colors"
                            >
                                Send Notification
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
