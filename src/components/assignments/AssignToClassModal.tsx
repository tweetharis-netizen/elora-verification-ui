import React, { useState, useEffect, useCallback } from 'react';
import { School, X, Check, AlertCircle, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { getAuthHeaders } from '@/services/dataService';

interface Class {
    id: string;
    name: string;
    subject?: string;
    studentsCount?: number;
}

interface AssignToClassModalProps {
    libraryItemId: string;      // The catalog key (e.g. "lib-assign-mcq-1")
    itemTitle: string;
    onClose: () => void;
    onSuccess: (classId: string, className: string) => void;
}

type Status = 'loading' | 'idle' | 'assigning' | 'success' | 'error';

/**
 * AssignToClassModal
 * Fetches the authenticated teacher's real class list from GET /api/classes
 * and calls POST /api/assignments/:id/assign-to-class when the teacher
 * selects a class. Fully server-authorised — no client-side identity tricks.
 */
export default function AssignToClassModal({
    libraryItemId,
    itemTitle,
    onClose,
    onSuccess,
}: AssignToClassModalProps) {
    const [classes, setClasses] = useState<Class[]>([]);
    const [status, setStatus] = useState<Status>('loading');
    const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
    const [errorMsg, setErrorMsg] = useState<string>('');
    const [alreadyAssignedClassId, setAlreadyAssignedClassId] = useState<string | null>(null);

    // ── Fetch teacher's classes from the real API ─────────────────────────────
    useEffect(() => {
        let cancelled = false;
        setStatus('loading');
        fetch('/api/classes', { headers: getAuthHeaders() })
            .then(async (r) => {
                if (!r.ok) throw new Error(`HTTP ${r.status}`);
                return r.json();
            })
            .then((data: Class[]) => {
                if (cancelled) return;
                setClasses(data ?? []);
                setStatus('idle');
            })
            .catch((err) => {
                if (cancelled) return;
                console.error('[AssignToClassModal] Failed to load classes:', err);
                setErrorMsg('Unable to load your classes. Please try again.');
                setStatus('error');
            });
        return () => { cancelled = true; };
    }, []);

    // ── Assign to selected class ──────────────────────────────────────────────
    const handleAssign = useCallback(async () => {
        if (!selectedClassId || status === 'assigning') return;
        setStatus('assigning');
        setErrorMsg('');
        try {
            const res = await fetch(`/api/assignments/${encodeURIComponent(libraryItemId)}/assign-to-class`, {
                method: 'POST',
                headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
                body: JSON.stringify({ classId: selectedClassId }),
            });
            const json = await res.json();

            if (!res.ok) {
                throw new Error(json?.message || `Server error ${res.status}`);
            }

            if (json.alreadyAssigned) {
                setAlreadyAssignedClassId(selectedClassId);
            }

            const assignedClass = classes.find(c => c.id === selectedClassId);
            setStatus('success');
            onSuccess(selectedClassId, json.className || assignedClass?.name || 'your class');
        } catch (err: any) {
            console.error('[AssignToClassModal] Assign failed:', err);
            setErrorMsg(err?.message || 'Failed to assign. Please try again.');
            setStatus('error');
        }
    }, [selectedClassId, status, libraryItemId, classes, onSuccess]);

    // ── Keyboard trap ─────────────────────────────────────────────────────────
    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Escape') onClose();
    };

    return (
        <div
            className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-4"
            onClick={onClose}
            onKeyDown={handleKeyDown}
            role="dialog"
            aria-modal="true"
            aria-label="Assign to Class"
        >
            <div
                className="bg-white w-full max-w-md rounded-[24px] shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-200"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="px-6 pt-6 pb-4 border-b border-slate-100 flex items-start justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-teal-50 border border-teal-100 flex items-center justify-center shrink-0">
                            <School className="w-5 h-5 text-teal-600" />
                        </div>
                        <div className="min-w-0">
                            <h2 className="text-base font-bold text-slate-900">Assign to Class</h2>
                            <p className="text-xs text-slate-500 mt-0.5 line-clamp-1" title={itemTitle}>
                                {itemTitle}
                            </p>
                        </div>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-colors shrink-0"
                        aria-label="Close"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                {/* Body */}
                <div className="p-6">
                    {status === 'loading' && (
                        <div className="flex flex-col items-center py-8 gap-3">
                            <div className="w-8 h-8 rounded-full border-2 border-slate-200 border-t-teal-600 animate-spin" />
                            <p className="text-sm text-slate-500">Loading your classes…</p>
                        </div>
                    )}

                    {(status === 'idle' || status === 'assigning') && classes.length === 0 && (
                        <div className="text-center py-8">
                            <p className="text-sm font-semibold text-slate-700 mb-1">No classes found</p>
                            <p className="text-xs text-slate-500">Create a class first from your Teacher Dashboard.</p>
                        </div>
                    )}

                    {(status === 'idle' || status === 'assigning') && classes.length > 0 && (
                        <>
                            <p className="text-xs font-semibold text-slate-500 uppercase tracking-widest mb-3">
                                Select a class
                            </p>
                            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                                {classes.map((cls) => {
                                    const isSelected = selectedClassId === cls.id;
                                    return (
                                        <button
                                            key={cls.id}
                                            onClick={() => setSelectedClassId(cls.id)}
                                            className={cn(
                                                'w-full flex items-center gap-3 px-4 py-3 rounded-xl border text-left transition-all duration-150',
                                                isSelected
                                                    ? 'border-teal-500 bg-teal-50 ring-1 ring-teal-400/50'
                                                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                                            )}
                                            aria-pressed={isSelected}
                                        >
                                            <div className={cn(
                                                'w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-all',
                                                isSelected ? 'border-teal-500 bg-teal-500' : 'border-slate-300'
                                            )}>
                                                {isSelected && <Check className="w-3 h-3 text-white" strokeWidth={3} />}
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <p className="text-sm font-semibold text-slate-800 truncate">{cls.name}</p>
                                                {cls.subject && (
                                                    <p className="text-xs text-slate-500">{cls.subject}</p>
                                                )}
                                            </div>
                                            {cls.studentsCount !== undefined && (
                                                <span className="text-xs text-slate-400 shrink-0">
                                                    {cls.studentsCount} student{cls.studentsCount !== 1 ? 's' : ''}
                                                </span>
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        </>
                    )}

                    {status === 'error' && (
                        <div className="flex items-start gap-3 p-4 bg-red-50 border border-red-100 rounded-xl">
                            <AlertCircle className="w-4 h-4 text-red-500 mt-0.5 shrink-0" />
                            <p className="text-sm text-red-700">{errorMsg}</p>
                        </div>
                    )}
                </div>

                {/* Footer */}
                {(status === 'idle' || status === 'assigning' || status === 'error') && classes.length > 0 && (
                    <div className="px-6 pb-6 flex items-center justify-between gap-3">
                        <button
                            onClick={onClose}
                            className="px-4 py-2 text-sm font-semibold text-slate-500 hover:text-slate-700 transition-colors"
                        >
                            Cancel
                        </button>
                        <button
                            onClick={handleAssign}
                            disabled={!selectedClassId || status === 'assigning'}
                            className={cn(
                                'flex items-center gap-2 px-5 py-2.5 text-sm font-bold rounded-xl text-white transition-all',
                                'bg-teal-600 hover:bg-teal-700 disabled:opacity-40 disabled:cursor-not-allowed',
                                'shadow-sm hover:shadow-md hover:-translate-y-0.5 disabled:translate-y-0'
                            )}
                        >
                            {status === 'assigning' ? (
                                <>
                                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                    Assigning…
                                </>
                            ) : (
                                <>
                                    <ChevronRight className="w-4 h-4" />
                                    Assign to Class
                                </>
                            )}
                        </button>
                    </div>
                )}

                {status === 'error' && classes.length === 0 && (
                    <div className="px-6 pb-6 flex justify-end">
                        <button
                            onClick={onClose}
                            className="px-5 py-2.5 text-sm font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
                        >
                            Close
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}
