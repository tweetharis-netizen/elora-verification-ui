import React, { useState, useEffect } from 'react';
import { Send, X, AlertCircle, Sparkles, RefreshCw } from 'lucide-react';
import * as dataService from '../../services/dataService';

interface InterventionModalProps {
    isOpen: boolean;
    onClose: () => void;
    studentId: string;
    studentName?: string;
    targetTopic: string;
    score?: number;
    onSuccess?: (message: string) => void;
}

export const InterventionModal: React.FC<InterventionModalProps> = ({
    isOpen,
    onClose,
    studentId,
    studentName = 'Student',
    targetTopic,
    score,
    onSuccess,
}) => {
    const [draftText, setDraftText] = useState('');
    const [loading, setLoading] = useState(false);
    const [sending, setSending] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!isOpen) return;

        const fetchDraft = async () => {
            setLoading(true);
            setError(null);
            try {
                // Fallback to score 43 if not provided
                const finalScore = score !== undefined ? score : 43;
                const res = await dataService.draftIntervention(studentId, targetTopic, finalScore);
                setDraftText(res.draftContent);
            } catch (err: any) {
                console.error('Failed to fetch intervention draft:', err);
                setError(err.message || 'Could not fetch draft intervention. Please try again.');
            } finally {
                setLoading(false);
            }
        };

        fetchDraft();
    }, [isOpen, studentId, targetTopic, score]);

    if (!isOpen) return null;

    const handleSend = async () => {
        if (!draftText.trim()) return;
        setSending(true);
        setError(null);
        try {
            await dataService.sendTeacherNudge(studentId, draftText);
            if (onSuccess) {
                onSuccess(draftText);
            }
            onClose();
        } catch (err: any) {
            console.error('Failed to send intervention nudge:', err);
            setError(err.message || 'Failed to send message. Please try again.');
        } finally {
            setSending(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            {/* Dark Overlay Backdrop */}
            <div 
                className="absolute inset-0 bg-zinc-950/80 backdrop-blur-sm transition-opacity" 
                onClick={onClose} 
            />

            {/* Geometric Dark Card Card */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl w-full max-w-lg relative z-10 overflow-hidden shadow-2xl animate-in fade-in zoom-in-95 duration-200">
                {/* Header */}
                <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                        <div 
                            className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                            style={{ backgroundColor: 'hsl(var(--elora-accent) / 0.15)', color: 'hsl(var(--elora-accent))' }}
                        >
                            <Sparkles size={15} />
                        </div>
                        <div>
                            <h3 className="text-sm font-semibold tracking-tight text-zinc-100">
                                AI Intervention Assistant
                            </h3>
                            <p className="text-[10px] text-zinc-400 font-medium uppercase tracking-wider mt-0.5">
                                Teacher Copilot · Message Draft
                            </p>
                        </div>
                    </div>
                    <button 
                        onClick={onClose} 
                        className="p-1.5 text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800 rounded-lg transition-all"
                        aria-label="Close modal"
                    >
                        <X size={16} />
                    </button>
                </div>

                {/* Body */}
                <div className="p-6">
                    {/* Meta info badge */}
                    <div className="mb-5 p-4 bg-zinc-950 border border-zinc-800 rounded-lg">
                        <div className="flex justify-between items-start gap-4">
                            <div>
                                <span className="text-[10px] text-zinc-500 uppercase tracking-widest font-semibold">Recipient</span>
                                <h4 className="font-semibold text-zinc-200 text-sm mt-0.5">{studentName}</h4>
                            </div>
                            <div className="text-right">
                                <span className="text-[10px] text-zinc-500 uppercase tracking-widest font-semibold">Struggling Area</span>
                                <p className="text-xs font-semibold text-zinc-300 mt-0.5">
                                    {targetTopic} {score !== undefined ? `(${score}%)` : ''}
                                </p>
                            </div>
                        </div>
                    </div>

                    {loading ? (
                        <div className="py-12 flex flex-col items-center justify-center gap-3">
                            <RefreshCw size={20} className="animate-spin text-zinc-400" style={{ color: 'hsl(var(--elora-accent))' }} />
                            <p className="text-xs text-zinc-400 font-medium">Drafting empathetic response...</p>
                        </div>
                    ) : error ? (
                        <div className="py-4 space-y-4">
                            <div className="flex gap-2.5 p-3 rounded-lg border border-red-900 bg-red-950/20 text-red-400 text-xs">
                                <AlertCircle size={16} className="shrink-0 mt-0.5" />
                                <p>{error}</p>
                            </div>
                            <button
                                onClick={() => {
                                    setError(null);
                                    setLoading(true);
                                }}
                                className="w-full py-2 px-4 rounded-lg text-xs font-semibold text-zinc-300 hover:text-zinc-100 bg-zinc-800 hover:bg-zinc-700 transition-all border border-zinc-700"
                            >
                                Retry Draft
                            </button>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            <div>
                                <label className="block text-[11px] font-semibold text-zinc-400 uppercase tracking-wider mb-1.5">
                                    Edit Message
                                </label>
                                <textarea
                                    value={draftText}
                                    onChange={(e) => setDraftText(e.target.value)}
                                    rows={4}
                                    placeholder="Enter your supportive message..."
                                    className="w-full px-4 py-3 rounded-lg border border-zinc-800 text-sm focus:outline-none resize-none bg-zinc-950 text-zinc-100 transition-all placeholder-zinc-600 focus:ring-1 focus:ring-[var(--elora-accent)] focus:border-[var(--elora-accent)]"
                                    style={{
                                        borderColor: 'border-zinc-800',
                                        outlineColor: 'var(--elora-accent)',
                                    }}
                                />
                                <p className="text-[10px] text-zinc-500 mt-2">
                                    Drafted by Elora AI. Review and edit as necessary. Student will see this on their dashboard.
                                </p>
                            </div>

                            <div className="flex justify-end gap-3 pt-2">
                                <button 
                                    type="button" 
                                    onClick={onClose} 
                                    className="px-4 py-2 text-xs font-semibold text-zinc-400 hover:text-zinc-200 bg-zinc-800 hover:bg-zinc-700/60 rounded-lg transition-all"
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={handleSend}
                                    disabled={sending || !draftText.trim()}
                                    className="px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 rounded-lg shadow-sm transition-all flex items-center gap-1.5 hover:animate-luminous-breath"
                                    style={{
                                        backgroundColor: 'hsl(var(--elora-accent))',
                                    }}
                                >
                                    {sending ? (
                                        <>
                                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                            Sending...
                                        </>
                                    ) : (
                                        <>
                                            <Send size={13} />
                                            Send Intervention
                                        </>
                                    )}
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};
