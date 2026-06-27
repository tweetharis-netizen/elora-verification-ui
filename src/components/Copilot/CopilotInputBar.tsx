import React, { useRef, useState, useEffect } from 'react';
import { ArrowRight, Sparkles, Paperclip, Plus, X, FileText, Image as ImageIcon, AlertCircle, Mic } from 'lucide-react';
import type { CopilotFileAttachment } from '../../lib/llm/types';
import { CopilotPrivacyNote } from './CopilotShared';
import { Link } from 'react-router-dom';
import { useDemoTelemetry } from '../../contexts/DemoTelemetryContext';
import { useDemoState } from '../../contexts/DemoContext';
export const CopilotInputBar: React.FC<{
    initialValue?: string;
    onSend: (val: string) => void;
    isThinking: boolean;
    themeColor: string;
    placeholder?: string;
    microcopy?: string;
    files?: CopilotFileAttachment[];
    onFileAttach?: (file: File) => void;
    onFileRemove?: (fileId: string) => void;
    isUploading?: boolean;
    role?: 'teacher' | 'student' | 'parent';
    showPrivacyNote?: boolean;
    containerClassName?: string;
    tier?: 'pulse' | 'prism';
    onTierChange?: (tier: 'pulse' | 'prism') => void;
}> = React.memo(({ 
    initialValue = '',
    onSend,
    isThinking, 
    themeColor, 
    placeholder, 
    microcopy,
    files = [],
    onFileAttach,
    onFileRemove,
    isUploading = false,
    role = 'student',
    showPrivacyNote = true,
    containerClassName,
    tier = 'pulse',
    onTierChange,
}) => {
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [value, setValue] = useState(initialValue);
    const [localError, setLocalError] = useState<string | null>(null);
    const [isListening, setIsListening] = useState(false);
    const [isFocused, setIsFocused] = useState(false);
    const [mentionSearch, setMentionSearch] = useState<string | null>(null);
    const [mentionIndex, setMentionIndex] = useState<number>(0);
    const [attachedDoc, setAttachedDoc] = useState<string | null>(null);
    const [isAttachMenuOpen, setIsAttachMenuOpen] = useState(false);

    const demoTelemetry = useDemoTelemetry();
    const demoState = useDemoState();

    const isDemoLocked = demoTelemetry ? demoTelemetry.demoMessageCount >= 5 : false;
    const mentionSuggestions = demoState ? demoState.mockClasses : [];

    useEffect(() => {
        if (initialValue !== undefined) {
            setValue(initialValue);
        }
    }, [initialValue]);

    const isSpeechSupported = !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);

    const handleVoiceInput = () => {
        const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
        if (!SpeechRecognition) return;

        const recognition = new SpeechRecognition();
        recognition.continuous = false;
        recognition.interimResults = false;

        recognition.onstart = () => {
            setIsListening(true);
        };

        recognition.onresult = (event: any) => {
            const transcript = event.results[0][0].transcript;
            setValue(value + (value ? ' ' : '') + transcript);
            setIsListening(false);
        };

        recognition.onerror = () => {
            setIsListening(false);
        };

        recognition.onend = () => {
            setIsListening(false);
        };

        recognition.start();
    };

    const renderHighlights = () => {
        const regex = /(@[\w:-]+)/g;
        const parts = value.split(regex);
        return parts.map((part, i) => {
            if (part.match(regex)) {
                return (
                    <span 
                        key={i} 
                        style={{ 
                            color: themeColor, 
                            fontWeight: 'bold', 
                            backgroundColor: `${themeColor}20`, 
                            borderRadius: '4px', 
                            padding: '0 2px' 
                        }}
                    >
                        {part}
                    </span>
                );
            }
            return <span key={i} className="text-transparent">{part}</span>;
        });
    };

    const hasMentions = /@[\w:-]+/.test(value);

    const handleInput = (e: React.FormEvent<HTMLTextAreaElement>) => {
        const el = e.currentTarget;
        el.style.height = 'auto';
        el.style.height = Math.min(el.scrollHeight, 128) + 'px';

        const val = el.value;
        const cursor = el.selectionStart;
        const textBeforeCursor = val.slice(0, cursor);
        const match = textBeforeCursor.match(/@([\w:-]*)$/);
        if (match) {
            setMentionSearch(match[1]);
            setMentionIndex(0);
        } else {
            setMentionSearch(null);
        }
    };

    const filteredMentions = mentionSearch !== null
        ? mentionSuggestions.filter(s => s.name.toLowerCase().includes(mentionSearch.toLowerCase()))
        : [];

    const insertMention = (name: string) => {
        if (mentionSearch === null || !textareaRef.current) return;
        const cursor = textareaRef.current.selectionStart;
        const textBeforeCursor = value.slice(0, cursor);
        const textAfterCursor = value.slice(cursor);
        
        const replaceStart = textBeforeCursor.lastIndexOf('@');
        const newTextBefore = textBeforeCursor.slice(0, replaceStart) + `@${name} `;
        
        setValue(newTextBefore + textAfterCursor);
        setMentionSearch(null);
        
        setTimeout(() => {
            if (textareaRef.current) {
                textareaRef.current.focus();
                textareaRef.current.selectionStart = newTextBefore.length;
                textareaRef.current.selectionEnd = newTextBefore.length;
            }
        }, 0);
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setLocalError(null);

        // Local validation
        const MAX_SIZE = 10 * 1024 * 1024; // 10MB
        if (file.size > MAX_SIZE) {
            setLocalError("That file is too large (max 10MB).");
            if (fileInputRef.current) fileInputRef.current.value = '';
            return;
        }

        if (onFileAttach) {
            onFileAttach(file);
        }
        if (fileInputRef.current) fileInputRef.current.value = '';
    };

    // Dynamic Greetings
    const isDemo = !!demoTelemetry;

    let defaultPlaceholder = "Ask Elora, find a lesson...";
    if (isDemo) {
        if (role === 'student') {
            defaultPlaceholder = "Ask a question, or try clicking a suggestion above...";
        } else if (role === 'teacher') {
            defaultPlaceholder = "Ask Elora to plan a lesson, analyze a student, or draft an email...";
        } else if (role === 'parent') {
            defaultPlaceholder = "Ask Elora about your child's progress, or how to support them...";
        }
    }

    const dynamicPlaceholder = placeholder || defaultPlaceholder;

    if (isDemoLocked) {
        return (
            <div className="flex flex-col gap-2 pb-1 relative">
                <div className={`relative group shadow-sm dark:shadow-sm dark:shadow-black/30 rounded-2xl bg-slate-50/80 dark:bg-[var(--elora-surface-main)] border border-slate-200 dark:border-[var(--elora-border-subtle)] transition-all duration-300 ${containerClassName ?? ''}`}>
                    <div className="relative min-h-[56px] w-full flex items-center justify-between px-5 py-3">
                        <div className="flex items-center gap-3">
                            <Sparkles className="text-purple-500 opacity-80 shrink-0" size={20} />
                            <div className="flex flex-col">
                                <span className="text-sm font-bold text-slate-700 dark:text-slate-300">Your trial conversation has concluded</span>
                                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">To keep accessing Elora's deep dialectic assistance, create a free account.</span>
                            </div>
                        </div>
                        <Link 
                            to="/signup" 
                            className="shrink-0 ml-4 flex items-center gap-2 bg-[#7c3aed] hover:bg-[#6d28d9] text-white px-4 py-2 rounded-xl font-bold text-sm transition-all shadow hover:shadow-md"
                        >
                            Create Free Account
                        </Link>
                    </div>
                </div>
                {showPrivacyNote && <CopilotPrivacyNote themeColor={themeColor} role={role} />}
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-2 pb-1 relative">

            {localError && (
                <div className="flex flex-col gap-1.5 px-1 animate-in fade-in slide-in-from-bottom-1 duration-300">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-red-500 bg-red-50 px-3 py-1.5 rounded-lg border border-red-100">
                        <AlertCircle size={12} />
                        {localError}
                    </div>
                </div>
            )}



            <div 
                className={`relative group shadow-2xl shadow-slate-200/50 dark:shadow-sm dark:shadow-black/30 rounded-2xl bg-white dark:bg-[var(--elora-surface-main)] border transition-all duration-300 ${containerClassName ?? ''}`}
                style={{
                    borderColor: isFocused ? themeColor : 'var(--elora-border-subtle, #e2e8f0)',
                    boxShadow: isFocused ? `0 0 0 4px ${themeColor}15` : undefined
                }}
            >
                {/* File Attachments Area */}
                {attachedDoc && (
                  <div className="flex items-center gap-2 mt-3 mx-4 px-3 py-1.5 bg-slate-100 text-slate-700 text-sm font-medium rounded-lg w-fit border border-slate-200 shadow-sm animate-in fade-in slide-in-from-bottom-2">
                    <FileText className="w-4 h-4 text-slate-500"/>
                    <span>{attachedDoc}</span>
                    <button onClick={() => setAttachedDoc(null)} className="ml-2 text-slate-400 hover:text-slate-600">
                      <X className="w-4 h-4"/>
                    </button>
                  </div>
                )}
                {files.length > 0 && (
                    <div className="flex flex-wrap gap-2 px-4 pt-3 animate-in fade-in slide-in-from-top-1 duration-300">
                        {files.map((file) => (
                            <div 
                                key={file.id}
                                className="group/file flex items-center gap-2 pl-2 pr-1 py-1 rounded-lg bg-slate-50 dark:bg-[var(--elora-surface-alt)] border border-slate-100 dark:border-[var(--elora-border-subtle)] hover:border-slate-200 dark:hover:border-[#14b8a6] transition-all shadow-sm"
                            >
                                {file.type === 'image' ? (
                                    <ImageIcon size={14} className="text-slate-400 dark:text-[var(--elora-text-muted)]" />
                                ) : (
                                    <FileText size={14} className="text-slate-400 dark:text-[var(--elora-text-muted)]" />
                                )}
                                <span className="text-[11px] font-bold text-slate-600 dark:text-[var(--elora-text-secondary)] max-w-[120px] truncate">
                                    {file.name}
                                </span>
                                <button
                                    onClick={() => onFileRemove?.(file.id)}
                                    className="p-1 rounded-md text-slate-300 dark:text-[var(--elora-text-muted)] hover:text-slate-600 dark:hover:text-[var(--elora-text-strong)] hover:bg-slate-200/50 dark:hover:bg-[var(--elora-border-subtle)] transition-all"
                                >
                                    <X size={12} strokeWidth={3} />
                                </button>
                            </div>
                        ))}
                    </div>
                )}

                <div className="relative min-h-[56px] w-full flex">
                    <div className="absolute left-2 top-2 z-20">
                        <button 
                            type="button"
                            onClick={() => setIsAttachMenuOpen(!isAttachMenuOpen)}
                            className="p-2 text-slate-400 hover:text-slate-600 transition-colors"
                        >
                            <Plus className="w-6 h-6"/>
                        </button>

                        {/* Popover Menu */}
                        {isAttachMenuOpen && (
                            <div className="absolute bottom-full left-0 mb-2 w-64 bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden z-50 animate-in fade-in zoom-in-95">
                                <div className="px-3 py-2 bg-slate-50 border-b border-slate-100 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                                    Attach from Work Studio
                                </div>
                                <div className="p-1 flex flex-col">
                                    {['Bio-Plastics Research Draft', 'Physics Lab Report', 'Project Brainstorming'].map(doc => (
                                        <button
                                            key={doc}
                                            onClick={() => { setAttachedDoc(doc); setIsAttachMenuOpen(false); }}
                                            className="flex items-center gap-2 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 rounded-lg text-left transition-colors"
                                        >
                                            <FileText className="w-4 h-4 text-slate-400"/>
                                            <span className="truncate">{doc}</span>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                    <div 
                        className="absolute inset-0 pl-12 py-4 text-[15px] font-medium whitespace-pre-wrap break-words w-full pr-24 pointer-events-none"
                        style={{ fontFamily: 'inherit', lineHeight: 'inherit' }}
                    >
                        {renderHighlights()}
                    </div>
                    <textarea
                        ref={textareaRef}
                        value={value}
                        onChange={(e) => setValue(e.target.value)}
                        onInput={handleInput}
                        onFocus={() => setIsFocused(true)}
                        onBlur={() => setIsFocused(false)}
                        onKeyDown={(e) => {
                            if (mentionSearch !== null && filteredMentions.length > 0) {
                                if (e.key === 'ArrowDown') {
                                    e.preventDefault();
                                    setMentionIndex((prev) => (prev + 1) % filteredMentions.length);
                                    return;
                                }
                                if (e.key === 'ArrowUp') {
                                    e.preventDefault();
                                    setMentionIndex((prev) => (prev - 1 + filteredMentions.length) % filteredMentions.length);
                                    return;
                                }
                                if (e.key === 'Enter' || e.key === 'Tab') {
                                    e.preventDefault();
                                    insertMention(filteredMentions[mentionIndex].name);
                                    return;
                                }
                                if (e.key === 'Escape') {
                                    e.preventDefault();
                                    setMentionSearch(null);
                                    return;
                                }
                            }
                            
                            if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                if ((value.trim() || files.length > 0 || attachedDoc) && !isThinking && !isUploading) {
                                    demoTelemetry?.incrementDemoMessageCount();
                                    onSend(value);
                                    setValue('');
                                    setAttachedDoc(null);
                                    setLocalError(null);
                                    if (textareaRef.current) textareaRef.current.style.height = '56px';
                                }
                            }
                        }}
                        placeholder={dynamicPlaceholder}
                        className="w-full bg-transparent pl-12 py-4 text-base font-medium outline-none pr-32 resize-none min-h-[56px] max-h-32 z-10 placeholder:text-slate-500 dark:placeholder:text-[var(--elora-text-secondary)]"
                        rows={1}
                        style={{ 
                            color: hasMentions ? 'transparent' : 'var(--elora-text-strong, #1e293b)', 
                            caretColor: 'var(--elora-text-strong, #1e293b)'
                        }}
                    />
                </div>
                
                {/* Mention Dropdown */}
                {mentionSearch !== null && filteredMentions.length > 0 && (
                    <div className="absolute bottom-full left-4 mb-2 w-64 bg-white dark:bg-gray-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg z-50 overflow-hidden animate-in fade-in slide-in-from-bottom-2 duration-200">
                        <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-700 text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                            Mention
                        </div>
                        <div className="max-h-48 overflow-y-auto p-1">
                            {filteredMentions.map((m, idx) => (
                                <button
                                    key={m.id}
                                    onClick={() => insertMention(m.name)}
                                    className={`w-full text-left px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                                        idx === mentionIndex 
                                            ? 'bg-teal-50 dark:bg-teal-900/30 text-teal-700 dark:text-teal-400' 
                                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/50'
                                    }`}
                                >
                                    {m.name}
                                </button>
                            ))}
                        </div>
                    </div>
                )}
                
                <div className="absolute right-2 top-2 flex items-center gap-1.5 z-20">
                    {isSpeechSupported && (
                        <button
                            onClick={handleVoiceInput}
                            disabled={isThinking || isUploading || files.length >= 5}
                            className={`w-10 h-10 flex items-center justify-center rounded-xl transition-all duration-300 relative ${
                                isListening 
                                    ? 'bg-gradient-to-tr from-teal-500/20 to-fuchsia-500/20 shadow-[0_0_15px_rgba(20,184,166,0.3)] border border-teal-500/30' 
                                    : 'text-slate-400 hover:text-slate-600 hover:bg-slate-50'
                            } active:scale-90 disabled:opacity-50`}
                            title="Voice Input"
                        >
                            {isListening && (
                                <span className="absolute inset-0 rounded-xl bg-gradient-to-tr from-teal-500 to-fuchsia-500 opacity-20 animate-pulse" />
                            )}
                            <Mic size={20} strokeWidth={2} className={isListening ? 'text-teal-600 dark:text-teal-400 drop-shadow-md z-10' : ''} />
                        </button>
                    )}
                    <button
                        onClick={() => {
                            setLocalError(null);
                            fileInputRef.current?.click();
                        }}
                        disabled={isThinking || isUploading || files.length >= 5}
                        aria-label={files.length >= 5 ? "File attachment limit reached" : "Attach a file"}
                        className="w-10 h-10 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-50 transition-all duration-300 active:scale-90 disabled:opacity-50"
                        title={files.length >= 5 ? "Max 5 files per message" : "Attach a file (max 5)"}
                    >
                        <Paperclip size={20} strokeWidth={2} />
                    </button>

                    <button
                        onClick={() => {
                            if ((value.trim() || files.length > 0 || attachedDoc) && !isThinking && !isUploading) {
                                demoTelemetry?.incrementDemoMessageCount();
                                onSend(value);
                                setValue('');
                                setAttachedDoc(null);
                                setLocalError(null);
                                if (textareaRef.current) textareaRef.current.style.height = '56px';
                            }
                        }}
                        disabled={(!value.trim() && files.length === 0 && !attachedDoc) || isThinking || isUploading}
                        aria-label="Send message"
                        className={`w-10 h-10 flex items-center justify-center rounded-xl transition-all duration-300 shadow-sm ${
                            (value.trim() || files.length > 0 || attachedDoc) && !isThinking && !isUploading
                                ? `text-white shadow-lg active:scale-90`
                                : 'bg-slate-50 text-slate-300'
                        }`}
                        style={(value.trim() || files.length > 0 || attachedDoc) && !isThinking && !isUploading ? { backgroundColor: themeColor } : {}}
                    >
                        <ArrowRight size={20} strokeWidth={2.5} />
                    </button>
                </div>

                <input 
                    type="file" 
                    ref={fileInputRef} 
                    onChange={handleFileChange} 
                    className="hidden" 
                    accept=".pdf,.doc,.docx,.txt,.png,.jpg,.jpeg"
                />

                {hasMentions && microcopy && (
                    <div className="absolute -top-8 left-4 px-3 py-1 rounded-md text-[11px] font-bold text-slate-600 dark:text-[var(--elora-text-secondary)] bg-white dark:bg-[var(--elora-surface-main)] border border-slate-200 dark:border-[var(--elora-border-subtle)] shadow-sm dark:shadow-md animate-in slide-in-from-bottom-2 fade-in flex items-center gap-1.5 z-30">
                        <Sparkles size={12} style={{ color: themeColor }} />
                        {microcopy}
                    </div>
                )}
            </div>
            
            {showPrivacyNote && <CopilotPrivacyNote themeColor={themeColor} role={role} />}
        </div>
    );
});
