import React, { useRef, useState, useEffect } from 'react';
import { ArrowRight, Sparkles, Paperclip, Plus, X, FileText, Image as ImageIcon, AlertCircle, Mic } from 'lucide-react';
import type { CopilotFileAttachment } from '../../lib/llm/types';
import { CopilotPrivacyNote } from './CopilotShared';
import { Link } from 'react-router-dom';
import { useDemoTelemetry } from '../../contexts/DemoTelemetryContext';
import { useDemoState } from '../../contexts/DemoContext';
import { AuthGateModal } from '../auth/AuthGateModal';

const availableContexts: any[] = [];

export const CopilotInputBar: React.FC<{
    initialValue?: string;
    onSend: (val: string, taggedAssignment?: any) => void;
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
    const [mockToast, setMockToast] = useState<string | null>(null);
    const [isListening, setIsListening] = useState(false);
    const [isFocused, setIsFocused] = useState(false);
    const [mentionQuery, setMentionQuery] = useState<string | null>(null);
    const [isMentionMenuOpen, setIsMentionMenuOpen] = useState(false);
    const [attachedDoc, setAttachedDoc] = useState<string | null>(null);
    const [isAttachMenuOpen, setIsAttachMenuOpen] = useState(false);
    const [showAuthGate, setShowAuthGate] = useState(false);
    const [taggedAssignment, setTaggedAssignment] = useState<any | null>(null);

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
                            padding: '0 2px',
                            whiteSpace: 'pre-wrap',
                            display: 'inline-block'
                        }}
                    >
                        {part}
                    </span>
                );
            }
            return <span key={i} style={{ color: hasMentions ? 'var(--elora-text-strong, #1e293b)' : 'transparent' }}>{part}</span>;
        });
    };

    const hasMentions = /@[\w:-]+/.test(value);
    
    useEffect(() => {
        if (!hasMentions) {
            setTaggedAssignment(null);
        }
    }, [hasMentions]);

    const assignments = JSON.parse(localStorage.getItem('elora_assignments') || '[]');
    const completedAssignments = JSON.parse(localStorage.getItem('elora_completed_assignments') || '[]');
    const libraryItems = JSON.parse(localStorage.getItem('elora_library') || '[]');
    
    const dynamicContexts = [
        ...assignments.map((a: any) => ({
            id: a.id,
            label: a.title ? a.title.replace(/\s+/g, '') : 'Assignment',
            displayLabel: a.title || 'Assignment',
            tooltip: 'Active Assignment - Socratic Mode',
            type: 'assignment',
            icon: 'FileText',
            assignment: { ...a, status: 'active' }
        })),
        ...completedAssignments.map((a: any) => ({
            id: a.id || `comp-${Math.random()}`,
            label: a.title ? `Completed${a.title.replace(/\s+/g, '')}` : 'CompletedAssignment',
            displayLabel: a.title || 'Assignment',
            tooltip: 'Completed History - Evaluator Mode',
            type: 'assignment',
            icon: 'CheckCircle',
            assignment: { ...a, status: 'completed' }
        })),
        ...libraryItems.map((a: any) => ({
            id: a.id || `lib-${Math.random()}`,
            label: a.title ? `Library${a.title.replace(/\s+/g, '')}` : 'LibraryContent',
            displayLabel: a.title || 'Content',
            tooltip: 'Unassigned Resource - Explorer Mode',
            type: 'library',
            icon: 'BookOpen',
            assignment: { ...a, type: 'library' }
        }))
    ];

    const handleInput = (e: React.FormEvent<HTMLTextAreaElement>) => {
        const el = e.currentTarget;
        el.style.height = 'auto';
        el.style.height = Math.min(el.scrollHeight, 128) + 'px';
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

    const getRoleThemeClasses = (roleType: string) => {
        if (roleType === 'teacher') return {
            pillText: 'text-teal-700',
            pillBg: 'bg-teal-50',
            pillHover: 'hover:text-teal-600',
            pillBorder: 'border-teal-100',
            menuBg: 'bg-white/95',
            menuBorder: 'border-teal-100',
            menuShadow: 'shadow-[0_4px_20px_rgba(20,184,166,0.1)]',
            itemHoverBg: 'hover:bg-teal-50',
            itemHoverText: 'hover:text-teal-700',
            itemIconGlobal: 'text-teal-600',
        };
        if (roleType === 'parent') return {
            pillText: 'text-amber-700',
            pillBg: 'bg-amber-50',
            pillHover: 'hover:text-amber-600',
            pillBorder: 'border-amber-100',
            menuBg: 'bg-white/95',
            menuBorder: 'border-amber-100',
            menuShadow: 'shadow-[0_4px_20px_rgba(245,158,11,0.1)]',
            itemHoverBg: 'hover:bg-amber-50',
            itemHoverText: 'hover:text-amber-700',
            itemIconGlobal: 'text-amber-600',
        };
        return { // student
            pillText: 'text-violet-700',
            pillBg: 'bg-violet-50',
            pillHover: 'hover:text-violet-600',
            pillBorder: 'border-violet-100',
            menuBg: 'bg-white/95',
            menuBorder: 'border-violet-100',
            menuShadow: 'shadow-[0_4px_20px_rgba(139,92,246,0.1)]',
            itemHoverBg: 'hover:bg-violet-50',
            itemHoverText: 'hover:text-violet-700',
            itemIconGlobal: 'text-violet-600',
        };
    };
    const rTheme = getRoleThemeClasses(role);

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

            {mockToast && (
                <div className="flex flex-col gap-1.5 px-1 mb-1 animate-in fade-in slide-in-from-bottom-1 duration-300">
                    <div className={`flex items-center gap-1.5 text-[11px] font-bold px-3 py-1.5 rounded-lg border shadow-sm ${rTheme.pillBg} ${rTheme.pillText} ${rTheme.pillBorder}`}>
                        <Sparkles size={12} />
                        {mockToast}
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
                {taggedAssignment && (
                  <div className={`flex items-center gap-2 mt-3 mx-4 px-3 py-1.5 ${rTheme.pillBg} ${rTheme.pillText} text-sm font-medium rounded-lg w-fit border ${rTheme.pillBorder} shadow-sm animate-in fade-in slide-in-from-bottom-2`}>
                    <span className="font-bold">@</span>
                    <span>{taggedAssignment.title || 'Context Tagged'}</span>
                    <button onClick={() => setTaggedAssignment(null)} className={`ml-2 text-slate-400 ${rTheme.pillHover}`}>
                      <X className="w-4 h-4"/>
                    </button>
                  </div>
                )}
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
                            onClick={() => {
                                setMockToast('Attachment manager ready');
                                setTimeout(() => setMockToast(null), 3000);
                                setIsAttachMenuOpen(false);
                            }}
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
                                    {/* Removed mock documents */}
                                </div>
                            </div>
                        )}
                    </div>
                    <div 
                        className="absolute inset-0 pl-12 py-4 text-base font-medium whitespace-pre-wrap break-words w-full pr-24 pointer-events-none"
                        style={{ fontFamily: 'inherit', lineHeight: 'inherit' }}
                    >
                        {renderHighlights()}
                    </div>
                    <textarea
                        ref={textareaRef}
                        value={value}
                        onChange={(e) => {
                            const val = e.target.value;
                            setValue(val);
                            const match = val.match(/(?:^|\s)@(\S*)$/);
                            if (match) {
                                setMentionQuery(match[1].toLowerCase());
                                setIsMentionMenuOpen(true);
                            } else {
                                setIsMentionMenuOpen(false);
                                setMentionQuery(null);
                            }
                        }}
                        onInput={handleInput}
                        onFocus={() => setIsFocused(true)}
                        onBlur={() => setIsFocused(false)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                if (isDemoLocked) {
                                    setShowAuthGate(true);
                                    return;
                                }
                                if ((value.trim() || files.length > 0 || attachedDoc) && !isThinking && !isUploading) {
                                    demoTelemetry?.incrementDemoMessageCount();
                                    onSend(value, taggedAssignment);
                                    setValue('');
                                    setTaggedAssignment(null);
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
                
                {/* Inline Menu */}
                {isMentionMenuOpen && (
                  <div className={`absolute bottom-full left-0 mb-2 w-72 max-h-60 overflow-y-auto z-50 ${rTheme.menuBg} backdrop-blur-md border ${rTheme.menuBorder} rounded-xl ${rTheme.menuShadow} animate-in fade-in slide-in-from-bottom-2`}>
                    <div className="px-3 py-2 bg-slate-50/50 text-xs font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-100">
                      Select Context
                    </div>
                    <div className="p-1">
                      {dynamicContexts
                        .filter(ctx => {
                            const q = mentionQuery || '';
                            return ((ctx as any).displayLabel || ctx.label).toLowerCase().includes(q) || ctx.label.toLowerCase().includes(q);
                        })
                        .map(ctx => (
                          <button
                            key={ctx.id}
                            type="button"
                            title={(ctx as any).tooltip || ctx.label}
                            onClick={() => {
                              // Regex anchored to end-of-string: matches the "@" and any
                              // trailing non-whitespace characters cleanly
                              const newText = value.replace(/(?:^|\s)@\S*$/, ' ');
                              setValue(newText);
                              if ((ctx as any).type === 'assignment' || (ctx as any).type === 'library') {
                                  setTaggedAssignment((ctx as any).assignment);
                              }
                              setIsMentionMenuOpen(false);
                              textareaRef.current?.focus();
                            }}
                            className={`w-full ${rTheme.itemHoverBg} ${rTheme.itemHoverText} cursor-pointer p-3 transition-colors flex items-center gap-2 text-sm text-slate-700 rounded-lg text-left`}
                          >
                            <span className={ctx.type === 'global' ? `${rTheme.itemIconGlobal} font-bold` : 'text-slate-400'}>
                              {ctx.type === 'global' ? '@' : '📄'}
                            </span>
                            <div className="flex flex-col">
                              <span className="font-medium text-gray-900">{(ctx as any).displayLabel || ctx.label}</span>
                              {(ctx as any).tooltip && <span className="text-xs text-gray-500">{(ctx as any).tooltip}</span>}
                            </div>
                          </button>
                        ))}
                    </div>
                  </div>
                )}
                
                <div className="absolute right-2 top-2 flex items-center gap-1.5 z-20">
                    {isSpeechSupported && (
                        <button
                            onClick={() => {
                                setMockToast('Voice input initializing...');
                                setTimeout(() => setMockToast(null), 3000);
                            }}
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
                            setMockToast('Attachment manager ready');
                            setTimeout(() => setMockToast(null), 3000);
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
                            if (isDemoLocked) {
                                setShowAuthGate(true);
                                return;
                            }
                            if ((value.trim() || files.length > 0 || attachedDoc) && !isThinking && !isUploading) {
                                demoTelemetry?.incrementDemoMessageCount();
                                onSend(value, taggedAssignment);
                                setValue('');
                                setTaggedAssignment(null);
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
            
            <AuthGateModal
                isOpen={showAuthGate}
                onClose={() => setShowAuthGate(false)}
                actionName="continue chatting"
            />
        </div>
    );
});
