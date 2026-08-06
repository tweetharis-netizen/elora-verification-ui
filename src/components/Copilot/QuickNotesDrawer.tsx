import React, { useState, useEffect, useCallback } from 'react';
import {
    BookMarked,
    Plus,
    Trash2,
    Copy,
    Check,
    X,
    Pin,
    Pencil,
    Sparkles,
    FileText,
    AlertCircle
} from 'lucide-react';

export interface QuickNote {
    id: string;
    content: string;
    timestamp: string;
    sourceType: 'ai_pin' | 'manual';
}

const STORAGE_KEY = 'elora_student_quick_notes';
const CUSTOM_EVENT_NAME = 'elora_quick_notes_updated';

/**
 * Utility functions for managing local quick notes state in localStorage
 */
export const getQuickNotes = (): QuickNote[] => {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        return raw ? JSON.parse(raw) : [];
    } catch (e) {
        console.error('Failed to parse quick notes from localStorage:', e);
        return [];
    }
};

export const saveQuickNotes = (notes: QuickNote[]): void => {
    try {
        localStorage.getItem(STORAGE_KEY);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(notes));
        window.dispatchEvent(new CustomEvent(CUSTOM_EVENT_NAME));
    } catch (e) {
        console.error('Failed to save quick notes to localStorage:', e);
    }
};

export const addQuickNote = (content: string, sourceType: 'ai_pin' | 'manual' = 'manual'): QuickNote | null => {
    const trimmed = content.trim();
    if (!trimmed) return null;

    const notes = getQuickNotes();
    const newNote: QuickNote = {
        id: `note_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        content: trimmed,
        timestamp: new Date().toISOString(),
        sourceType,
    };

    saveQuickNotes([newNote, ...notes]);
    return newNote;
};

export const deleteQuickNote = (id: string): void => {
    const notes = getQuickNotes();
    saveQuickNotes(notes.filter(n => n.id !== id));
};

export const clearAllQuickNotes = (): void => {
    saveQuickNotes([]);
};

export interface QuickNotesDrawerProps {
    isOpen: boolean;
    onClose: () => void;
}

export const QuickNotesDrawer: React.FC<QuickNotesDrawerProps> = ({ isOpen, onClose }) => {
    const [notes, setNotes] = useState<QuickNote[]>([]);
    const [newNoteContent, setNewNoteContent] = useState('');
    const [copiedNoteId, setCopiedNoteId] = useState<string | null>(null);
    const [isCopiedAll, setIsCopiedAll] = useState(false);
    const [confirmClearAll, setConfirmClearAll] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');

    const reloadNotes = useCallback(() => {
        setNotes(getQuickNotes());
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

    useEffect(() => {
        if (!isOpen) {
            setConfirmClearAll(false);
        }
    }, [isOpen]);

    if (!isOpen) return null;

    const handleAddManualNote = (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        if (!newNoteContent.trim()) return;

        addQuickNote(newNoteContent, 'manual');
        setNewNoteContent('');
    };

    const handleDeleteNote = (id: string) => {
        deleteQuickNote(id);
    };

    const handleClearAll = () => {
        if (!confirmClearAll) {
            setConfirmClearAll(true);
            return;
        }
        clearAllQuickNotes();
        setConfirmClearAll(false);
    };

    const handleCopyNote = (text: string, id: string) => {
        navigator.clipboard.writeText(text);
        setCopiedNoteId(id);
        setTimeout(() => setCopiedNoteId(null), 2000);
    };

    const handleCopyAll = () => {
        if (notes.length === 0) return;
        const formattedNotes = notes
            .map(
                (n, idx) =>
                    `[Note ${idx + 1} - ${n.sourceType === 'ai_pin' ? 'AI Takeaway' : 'Personal Note'}] (${new Date(n.timestamp).toLocaleString()})\n${n.content}`
            )
            .join('\n\n---\n\n');

        navigator.clipboard.writeText(formattedNotes);
        setIsCopiedAll(true);
        setTimeout(() => setIsCopiedAll(false), 2000);
    };

    const filteredNotes = notes.filter(n =>
        n.content.toLowerCase().includes(searchQuery.toLowerCase())
    );

    const formatDate = (isoStr: string) => {
        try {
            const date = new Date(isoStr);
            const now = new Date();
            const isToday = date.toDateString() === now.toDateString();

            if (isToday) {
                return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            }
            return date.toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
        } catch {
            return isoStr;
        }
    };

    return (
        <div className="fixed inset-0 z-50 overflow-hidden animate-in fade-in duration-300">
            {/* Backdrop */}
            <div
                className="absolute inset-0 bg-black/65 backdrop-blur-sm transition-opacity"
                onClick={onClose}
            />

            {/* Slide-over Drawer Panel */}
            <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
                <div className="w-screen max-w-md bg-[#0F172A] border-l border-indigo-500/20 text-slate-100 shadow-2xl flex flex-col h-full transform transition-transform duration-300 ease-in-out">
                    
                    {/* Drawer Header */}
                    <div className="p-5 border-b border-indigo-500/20 bg-slate-900/60 flex items-center justify-between shrink-0">
                        <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-xl bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-center text-indigo-400 shadow-inner">
                                <BookMarked className="w-5 h-5" />
                            </div>
                            <div>
                                <h3 className="font-semibold text-slate-100 text-base flex items-center gap-2">
                                    Quick Notes
                                    <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                                        {notes.length}
                                    </span>
                                </h3>
                                <p className="text-xs text-slate-400">Save AI study takeaways & personal notes</p>
                            </div>
                        </div>
                        <button
                            onClick={onClose}
                            className="p-2 text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded-lg transition-colors"
                            title="Close drawer"
                        >
                            <X className="w-5 h-5" />
                        </button>
                    </div>

                    {/* Quick Add Note Form */}
                    <div className="p-4 border-b border-indigo-500/20 bg-slate-900/40 shrink-0">
                        <form onSubmit={handleAddManualNote} className="space-y-3">
                            <div className="relative">
                                <textarea
                                    value={newNoteContent}
                                    onChange={(e) => setNewNoteContent(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                                            handleAddManualNote();
                                        }
                                    }}
                                    placeholder="Write a quick study note... (Ctrl+Enter to save)"
                                    rows={2}
                                    className="w-full bg-slate-950/80 border border-indigo-500/25 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 rounded-xl p-3 text-sm text-slate-100 placeholder-slate-500 resize-none outline-none transition-all"
                                />
                            </div>
                            <div className="flex items-center justify-between">
                                <span className="text-[11px] text-slate-500 flex items-center gap-1">
                                    <Sparkles className="w-3 h-3 text-indigo-400" />
                                    Bookmark AI chat messages anytime
                                </span>
                                <button
                                    type="submit"
                                    disabled={!newNoteContent.trim()}
                                    className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold shadow-md shadow-indigo-600/20 flex items-center gap-1.5 transition-all active:scale-95"
                                >
                                    <Plus className="w-3.5 h-3.5" />
                                    Add Note
                                </button>
                            </div>
                        </form>
                    </div>

                    {/* Toolbar / Actions & Search */}
                    {notes.length > 0 && (
                        <div className="px-4 py-2.5 bg-slate-900/30 border-b border-indigo-500/10 flex items-center justify-between gap-2 shrink-0">
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Filter notes..."
                                className="bg-slate-950/50 border border-slate-800 focus:border-indigo-500/50 text-xs text-slate-200 placeholder-slate-500 px-3 py-1 rounded-lg outline-none w-36 sm:w-44 transition-all"
                            />
                            <div className="flex items-center gap-1.5">
                                <button
                                    onClick={handleCopyAll}
                                    className="px-2.5 py-1 text-xs rounded-lg border border-slate-700 bg-slate-800/80 hover:bg-slate-700 text-slate-300 flex items-center gap-1 transition-all"
                                    title="Copy all notes to clipboard"
                                >
                                    {isCopiedAll ? (
                                        <>
                                            <Check className="w-3 h-3 text-emerald-400" />
                                            <span className="text-emerald-400 font-medium">Copied All</span>
                                        </>
                                    ) : (
                                        <>
                                            <Copy className="w-3 h-3 text-slate-400" />
                                            <span>Copy All</span>
                                        </>
                                    )}
                                </button>

                                <button
                                    onClick={handleClearAll}
                                    className={`px-2.5 py-1 text-xs rounded-lg border transition-all flex items-center gap-1 ${
                                        confirmClearAll
                                            ? 'bg-rose-950/80 border-rose-600 text-rose-300 animate-pulse'
                                            : 'border-slate-700 bg-slate-800/80 hover:bg-rose-950/50 hover:border-rose-900 text-slate-400 hover:text-rose-300'
                                    }`}
                                    title="Clear all notes"
                                >
                                    {confirmClearAll ? (
                                        <>
                                            <AlertCircle className="w-3 h-3 text-rose-400" />
                                            <span>Confirm Clear?</span>
                                        </>
                                    ) : (
                                        <>
                                            <Trash2 className="w-3 h-3" />
                                            <span>Clear All</span>
                                        </>
                                    )}
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Notes List Container */}
                    <div className="flex-1 overflow-y-auto p-4 space-y-3 min-h-0">
                        {notes.length === 0 ? (
                            <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-3 my-auto">
                                <div className="w-14 h-14 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 shadow-inner">
                                    <FileText className="w-7 h-7" />
                                </div>
                                <div>
                                    <h4 className="font-semibold text-slate-200 text-sm mb-1">No Study Notes Yet</h4>
                                    <p className="text-xs text-slate-400 max-w-xs leading-relaxed">
                                        Click <span className="text-indigo-300 font-medium font-sans">"Save to Notes"</span> on any AI chat explanation, or type personal takeaways above to keep them handy.
                                    </p>
                                </div>
                            </div>
                        ) : filteredNotes.length === 0 ? (
                            <div className="text-center py-8 text-xs text-slate-400">
                                No notes matching "{searchQuery}"
                            </div>
                        ) : (
                            filteredNotes.map((note) => {
                                const isCopied = copiedNoteId === note.id;
                                const isAiPin = note.sourceType === 'ai_pin';

                                return (
                                    <div
                                        key={note.id}
                                        className="group relative bg-slate-900/80 border border-slate-800 hover:border-indigo-500/40 rounded-xl p-3.5 space-y-2.5 transition-all shadow-sm hover:shadow-indigo-500/5"
                                    >
                                        <div className="flex items-center justify-between text-xs">
                                            {isAiPin ? (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                                                    <Pin className="w-3 h-3 text-indigo-400" />
                                                    AI Takeaway
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                                    <Pencil className="w-3 h-3 text-emerald-400" />
                                                    Personal Note
                                                </span>
                                            )}
                                            <span className="text-[11px] text-slate-400">
                                                {formatDate(note.timestamp)}
                                            </span>
                                        </div>

                                        <div className="text-sm text-slate-200 whitespace-pre-wrap leading-relaxed select-text font-sans break-words">
                                            {note.content}
                                        </div>

                                        <div className="pt-2 border-t border-slate-800/80 flex items-center justify-end gap-1.5 opacity-90 sm:opacity-75 group-hover:opacity-100 transition-opacity">
                                            <button
                                                onClick={() => handleCopyNote(note.content, note.id)}
                                                className="p-1.5 rounded-md hover:bg-slate-800 text-slate-400 hover:text-slate-200 transition-colors flex items-center gap-1 text-[11px]"
                                                title="Copy note text"
                                            >
                                                {isCopied ? (
                                                    <>
                                                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                                                        <span className="text-emerald-400 font-medium">Copied</span>
                                                    </>
                                                ) : (
                                                    <>
                                                        <Copy className="w-3.5 h-3.5" />
                                                        <span>Copy</span>
                                                    </>
                                                )}
                                            </button>

                                            <button
                                                onClick={() => handleDeleteNote(note.id)}
                                                className="p-1.5 rounded-md hover:bg-rose-950/60 text-slate-400 hover:text-rose-400 transition-colors flex items-center gap-1 text-[11px]"
                                                title="Delete note"
                                            >
                                                <Trash2 className="w-3.5 h-3.5" />
                                                <span>Delete</span>
                                            </button>
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};
