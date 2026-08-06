import React, { useState, useEffect, useCallback } from 'react';
import {
    Pin,
    Pencil,
    Copy,
    Check,
    Trash2,
    Plus,
    X,
    Sparkles,
    BookOpen
} from 'lucide-react';

export interface NotebookNote {
    id: string;
    content: string;
    timestamp: string;
    sourceType: 'ai_pin' | 'manual';
}

const STORAGE_KEY = 'elora_student_notebook';
const CUSTOM_EVENT_NAME = 'elora_student_notebook_updated';

/**
 * Auto-saving state helpers for local notebook storage
 */
export const getNotebookNotes = (): NotebookNote[] => {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) return JSON.parse(raw);
        // Migration fallback: check legacy key
        const legacy = localStorage.getItem('elora_student_quick_notes');
        return legacy ? JSON.parse(legacy) : [];
    } catch (e) {
        console.error('Failed to parse student notebook notes:', e);
        return [];
    }
};

export const saveNotebookNotes = (notes: NotebookNote[]): void => {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(notes));
        window.dispatchEvent(new CustomEvent(CUSTOM_EVENT_NAME));
    } catch (e) {
        console.error('Failed to save student notebook notes:', e);
    }
};

export const addNotebookNote = (content: string, sourceType: 'ai_pin' | 'manual' = 'manual'): NotebookNote | null => {
    const trimmed = content.trim();
    if (!trimmed) return null;

    const notes = getNotebookNotes();
    const newNote: NotebookNote = {
        id: `note_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        content: trimmed,
        timestamp: new Date().toISOString(),
        sourceType,
    };

    saveNotebookNotes([newNote, ...notes]);
    return newNote;
};

export const deleteNotebookNote = (id: string): void => {
    const notes = getNotebookNotes();
    saveNotebookNotes(notes.filter(n => n.id !== id));
};

export const clearNotebookNotes = (): void => {
    saveNotebookNotes([]);
};

export interface MinimalistNotebookProps {
    isOpen?: boolean;
    onClose?: () => void;
    className?: string;
    compact?: boolean;
}

export const MinimalistNotebook: React.FC<MinimalistNotebookProps> = ({
    isOpen = true,
    onClose,
    className = '',
    compact = false,
}) => {
    const [notes, setNotes] = useState<NotebookNote[]>([]);
    const [inputContent, setInputContent] = useState('');
    const [copiedNoteId, setCopiedNoteId] = useState<string | null>(null);
    const [isCopiedAll, setIsCopiedAll] = useState(false);
    const [confirmClear, setConfirmClear] = useState(false);

    const reloadNotes = useCallback(() => {
        setNotes(getNotebookNotes());
    }, []);

    useEffect(() => {
        reloadNotes();

        const handleUpdate = () => reloadNotes();
        window.addEventListener('storage', handleUpdate);
        window.addEventListener(CUSTOM_EVENT_NAME, handleUpdate);

        return () => {
            window.removeEventListener('storage', handleUpdate);
            window.removeEventListener(CUSTOM_EVENT_NAME, handleUpdate);
        };
    }, [reloadNotes]);

    if (!isOpen) return null;

    const handleAddNote = (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        if (!inputContent.trim()) return;

        addNotebookNote(inputContent, 'manual');
        setInputContent('');
    };

    const handleDeleteNote = (id: string) => {
        deleteNotebookNote(id);
    };

    const handleClearAll = () => {
        if (!confirmClear) {
            setConfirmClear(true);
            setTimeout(() => setConfirmClear(false), 3000);
            return;
        }
        clearNotebookNotes();
        setConfirmClear(false);
    };

    const handleCopyNote = (text: string, id: string) => {
        navigator.clipboard.writeText(text);
        setCopiedNoteId(id);
        setTimeout(() => setCopiedNoteId(null), 2000);
    };

    const handleCopyAll = () => {
        if (notes.length === 0) return;
        const formatted = notes
            .map(
                (n, idx) =>
                    `[${n.sourceType === 'ai_pin' ? 'AI Pin' : 'Note'} ${idx + 1}] (${new Date(n.timestamp).toLocaleString()})\n${n.content}`
            )
            .join('\n\n---\n\n');
        navigator.clipboard.writeText(formatted);
        setIsCopiedAll(true);
        setTimeout(() => setIsCopiedAll(false), 2000);
    };

    const formatDate = (isoStr: string) => {
        try {
            const date = new Date(isoStr);
            const now = new Date();
            if (date.toDateString() === now.toDateString()) {
                return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            }
            return date.toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
        } catch {
            return isoStr;
        }
    };

    return (
        <div
            className={`bg-[#0F172A] border border-white/10 rounded-2xl flex flex-col min-h-0 text-slate-100 overflow-hidden shadow-2xl transition-all duration-300 ${className}`}
        >
            {/* Header */}
            <div className="px-4 py-3 border-b border-white/10 bg-[#0F172A]/90 backdrop-blur-md flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2.5">
                    <span className="w-2 h-2 rounded-full bg-indigo-400 animate-pulse" />
                    <h3 className="text-xs font-bold uppercase tracking-widest text-slate-200">
                        Study Notes
                    </h3>
                    {notes.length > 0 && (
                        <span className="text-[10px] font-mono text-slate-400 bg-white/5 px-2 py-0.5 rounded-full border border-white/10">
                            {notes.length}
                        </span>
                    )}
                </div>

                <div className="flex items-center gap-1.5">
                    {notes.length > 0 && (
                        <>
                            <button
                                onClick={handleCopyAll}
                                className="px-2 py-1 text-[11px] font-medium text-slate-400 hover:text-slate-200 hover:bg-white/5 rounded-md transition-colors flex items-center gap-1"
                                title="Copy all notes"
                            >
                                {isCopiedAll ? (
                                    <Check className="w-3 h-3 text-emerald-400" />
                                ) : (
                                    <Copy className="w-3 h-3" />
                                )}
                                <span className="hidden sm:inline">{isCopiedAll ? 'Copied' : 'Copy'}</span>
                            </button>
                            <button
                                onClick={handleClearAll}
                                className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors flex items-center gap-1 ${
                                    confirmClear
                                        ? 'text-rose-400 bg-rose-950/40 border border-rose-800/50'
                                        : 'text-slate-400 hover:text-rose-300 hover:bg-white/5'
                                }`}
                                title="Clear all notes"
                            >
                                <Trash2 className="w-3 h-3" />
                                <span className="hidden sm:inline">{confirmClear ? 'Clear?' : 'Clear'}</span>
                            </button>
                        </>
                    )}
                    {onClose && (
                        <button
                            onClick={onClose}
                            className="p-1 text-slate-400 hover:text-slate-200 hover:bg-white/5 rounded-md transition-colors ml-1"
                            title="Close notebook"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    )}
                </div>
            </div>

            {/* Quick Add Form */}
            <div className="p-3 border-b border-white/10 bg-slate-900/40 shrink-0">
                <form onSubmit={handleAddNote} className="space-y-2">
                    <textarea
                        value={inputContent}
                        onChange={(e) => setInputContent(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                                handleAddNote();
                            }
                        }}
                        placeholder="Add a quick note or takeaway... (Ctrl+Enter)"
                        rows={2}
                        className="w-full bg-[#0B1120] border border-white/10 focus:border-indigo-500/50 focus:ring-1 focus:ring-indigo-500/30 rounded-xl p-2.5 text-xs text-slate-200 placeholder-slate-500 resize-none outline-none transition-all font-sans"
                    />
                    <div className="flex items-center justify-between pt-0.5">
                        <span className="text-[10px] text-slate-500 flex items-center gap-1 font-mono">
                            <Pin className="w-2.5 h-2.5 text-indigo-400" />
                            Pin AI chat answers anytime
                        </span>
                        <button
                            type="submit"
                            disabled={!inputContent.trim()}
                            className="px-2.5 py-1 rounded-lg bg-indigo-600/80 hover:bg-indigo-500 disabled:opacity-30 disabled:cursor-not-allowed text-white text-[11px] font-medium flex items-center gap-1 transition-all active:scale-95 shadow-sm"
                        >
                            <Plus className="w-3 h-3" />
                            Add
                        </button>
                    </div>
                </form>
            </div>

            {/* Continuous Borderless Notes Stream */}
            <div className="flex-1 overflow-y-auto p-3 space-y-1 min-h-0 divide-y divide-white/5">
                {notes.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center p-6 text-slate-500 space-y-2 my-auto">
                        <BookOpen className="w-6 h-6 text-slate-600 opacity-60" />
                        <p className="text-xs font-medium text-slate-400">Notebook Empty</p>
                        <p className="text-[11px] text-slate-500 max-w-xs leading-normal">
                            Click <span className="text-indigo-300">"Pin to Notebook"</span> on any AI chat response to save key takeaways here.
                        </p>
                    </div>
                ) : (
                    notes.map((note) => {
                        const isCopied = copiedNoteId === note.id;
                        const isAiPin = note.sourceType === 'ai_pin';

                        return (
                            <div
                                key={note.id}
                                className="group relative pt-2.5 pb-3 px-2 hover:bg-white/[0.02] rounded-lg transition-colors space-y-1.5 animate-in fade-in slide-in-from-top-1 duration-200"
                            >
                                <div className="flex items-center justify-between">
                                    {isAiPin ? (
                                        <span className="inline-flex items-center gap-1 text-[10px] font-mono text-indigo-400 uppercase tracking-wider">
                                            <Pin className="w-2.5 h-2.5 text-indigo-400" />
                                            AI Takeaway
                                        </span>
                                    ) : (
                                        <span className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-400 uppercase tracking-wider">
                                            <Pencil className="w-2.5 h-2.5 text-emerald-400" />
                                            Personal Note
                                        </span>
                                    )}
                                    <span className="text-[10px] font-mono text-slate-500">
                                        {formatDate(note.timestamp)}
                                    </span>
                                </div>

                                <div className="text-xs sm:text-sm text-slate-300 leading-relaxed whitespace-pre-wrap select-text font-sans break-words pl-0.5">
                                    {note.content}
                                </div>

                                {/* Hover Quick Actions */}
                                <div className="flex items-center justify-end gap-2 opacity-80 sm:opacity-0 group-hover:opacity-100 transition-opacity pt-1">
                                    <button
                                        onClick={() => handleCopyNote(note.content, note.id)}
                                        className="p-1 text-slate-400 hover:text-slate-200 transition-colors rounded"
                                        title="Copy text"
                                    >
                                        {isCopied ? (
                                            <Check className="w-3 h-3 text-emerald-400" />
                                        ) : (
                                            <Copy className="w-3 h-3" />
                                        )}
                                    </button>
                                    <button
                                        onClick={() => handleDeleteNote(note.id)}
                                        className="p-1 text-slate-400 hover:text-rose-400 transition-colors rounded"
                                        title="Delete note"
                                    >
                                        <Trash2 className="w-3 h-3" />
                                    </button>
                                </div>
                            </div>
                        );
                    })
                )}
            </div>
        </div>
    );
};
