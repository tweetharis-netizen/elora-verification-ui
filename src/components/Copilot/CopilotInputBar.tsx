import React, { useRef, useState, useEffect } from 'react';
import { ArrowRight, Sparkles, Paperclip, Plus, X, FileText, Image as ImageIcon, AlertCircle, Mic } from 'lucide-react';
import type { CopilotFileAttachment } from '../../lib/llm/types';
import { CopilotPrivacyNote } from './CopilotShared';
import { Link } from 'react-router-dom';
import { useDemoTelemetry } from '../../contexts/DemoTelemetryContext';
import { useDemoState } from '../../contexts/DemoContext';
import { AuthGateModal } from '../auth/AuthGateModal';
import { API_BASE } from '../../config/api';
import { getAuthHeaders } from '../../services/dataService';

import type { ReferenceMention } from '../../lib/llm/types';
import { buildMentionsFromSelection } from '../../lib/mentions/referenceMentions';

const availableContexts: any[] = [];

/** Shape for passing authorized mention context items from parent pages. */
export interface MentionContextItem {
    id: string;
    displayLabel: string;
    entityType: 'class' | 'student' | 'assignment' | 'lesson' | 'document';
    entityId: string;
    subtitle?: string;
}

export const CopilotInputBar: React.FC<{
    initialValue?: string;
    onSend: (val: string, taggedAssignment?: any, referenceMentions?: ReferenceMention[]) => void;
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
    /** Called when the user clicks Stop while the AI is streaming. */
    onStop?: () => void;
    /**
     * Authorized mention context items from the parent page.
     * When provided, these replace the legacy localStorage-based buildDynamicContexts().
     * Each item has a trusted entityId from the app data layer.
     */
    mentionContexts?: MentionContextItem[];
    /** Quiet editorial styling with hairline borders and zero shadows (used on /practise). */
    editorial?: boolean;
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
    onStop,
    mentionContexts,
    editorial = false,
}) => {
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const mentionMenuRef = useRef<HTMLDivElement>(null);
    const [value, setValue] = useState(() => {
        if (typeof window !== 'undefined') {
            return localStorage.getItem('elora_draft_prompt') || initialValue || '';
        }
        return initialValue || '';
    });
    const [localError, setLocalError] = useState<string | null>(null);
    const [mockToast, setMockToast] = useState<string | null>(null);
    const [isListening, setIsListening] = useState(false);
    const [isFocused, setIsFocused] = useState(false);
    const [mentionQuery, setMentionQuery] = useState<string | null>(null);
    const [isMentionMenuOpen, setIsMentionMenuOpen] = useState(false);
    const [mentionHighlightIndex, setMentionHighlightIndex] = useState(0);
    const [attachedDoc, setAttachedDoc] = useState<string | null>(null);
    const [isAttachMenuOpen, setIsAttachMenuOpen] = useState(false);
    const [showAuthGate, setShowAuthGate] = useState(false);
    const [taggedAssignment, setTaggedAssignment] = useState<any | null>(null);
    /** Structured @mention selections built from mentionContexts (with entityId). */
    const [taggedMentions, setTaggedMentions] = useState<ReferenceMention[]>([]);
    const [attachedFile, setAttachedFile] = useState<{name: string, content: string} | null>(null);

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
            setTaggedMentions([]);
        }
    }, [hasMentions]);

    // ── Role-aware context data hydration ────────────────────────────────────
    const buildDynamicContexts = (activeRole: string) => {
        if (activeRole === 'teacher') {
            const classes: any[] = JSON.parse(localStorage.getItem('elora_classes') || '[]');
            const lessons: any[] = JSON.parse(localStorage.getItem('elora_lessons') || '[]');
            const students: any[] = JSON.parse(localStorage.getItem('elora_students') || '[]');
            return [
                ...classes.map((c: any) => ({
                    id: c.id || `cls-${Math.random()}`,
                    label: c.name ? c.name.replace(/\s+/g, '') : 'Class',
                    displayLabel: c.name || 'Class',
                    subtitle: 'Class Context - Insights Engine',
                    type: 'class',
                    assignment: { ...c, type: 'class' },
                })),
                ...lessons.map((l: any) => ({
                    id: l.id || `les-${Math.random()}`,
                    label: l.title ? l.title.replace(/\s+/g, '') : 'Lesson',
                    displayLabel: l.title || 'Lesson',
                    subtitle: 'Lesson Plan',
                    type: 'lesson',
                    assignment: { ...l, type: 'lesson' },
                })),
                ...students.map((s: any) => ({
                    id: s.id || `stu-${Math.random()}`,
                    label: s.name ? s.name.replace(/\s+/g, '') : 'Student',
                    displayLabel: s.name || 'Student',
                    subtitle: 'Student Profile - Data Triage',
                    type: 'student',
                    assignment: { ...s, type: 'student' },
                })),
            ];
        }

        if (activeRole === 'parent') {
            const students: any[] = JSON.parse(localStorage.getItem('elora_students') || '[]');
            return [
                ...students.map((s: any) => ({
                    id: s.id || `stu-${Math.random()}`,
                    label: s.name ? s.name.replace(/\s+/g, '') : 'Student',
                    displayLabel: s.name || 'Child',
                    subtitle: 'Student Tracking - Growth Advisory',
                    type: 'student',
                    assignment: { ...s, type: 'student' },
                })),
            ];
        }

        // Default: student role — reads classes, active/completed assignments, and library items
        const studentClasses: any[] = JSON.parse(localStorage.getItem('elora_classes') || '[]');
        const assignments: any[] = JSON.parse(localStorage.getItem('elora_assignments') || '[]');
        const completedAssignments: any[] = JSON.parse(localStorage.getItem('elora_completed_assignments') || '[]');
        const libraryItems: any[] = JSON.parse(localStorage.getItem('elora_library') || '[]');
        return [
            // Classes always surfaced first so the student can tag their classroom context
            ...studentClasses.map((c: any) => ({
                id: c.id || `cls-${Math.random()}`,
                label: c.name ? c.name.replace(/\s+/g, '') : 'Class',
                displayLabel: c.name || 'Class',
                subtitle: 'Classroom Context - Socratic Learning Hub',
                type: 'class',
                assignment: { ...c, type: 'class' },
            })),
            ...assignments.map((a: any) => ({
                id: a.id,
                label: a.title ? a.title.replace(/\s+/g, '') : 'Assignment',
                displayLabel: a.title || 'Assignment',
                subtitle: 'Active Task - Socratic Mode',
                type: 'assignment',
                assignment: { ...a, status: 'active' },
            })),
            ...completedAssignments.map((a: any) => ({
                id: a.id || `comp-${Math.random()}`,
                label: a.title ? `Completed${a.title.replace(/\s+/g, '')}` : 'CompletedAssignment',
                displayLabel: a.title || 'Assignment',
                subtitle: 'Completed History - Evaluator Mode',
                type: 'assignment',
                assignment: { ...a, status: 'completed' },
            })),
            ...libraryItems.map((a: any) => ({
                id: a.id || `lib-${Math.random()}`,
                label: a.title ? `Library${a.title.replace(/\s+/g, '')}` : 'LibraryContent',
                displayLabel: a.title || 'Content',
                subtitle: 'Unassigned Resource - Explorer Mode',
                type: 'library',
                assignment: { ...a, type: 'library' },
            })),
        ];
    };

    // Build the mention suggestion list.
    // Priority: use mentionContexts prop (authorized data from parent page) if provided.
    // When mentionContexts is passed (even if empty []), strictly honor it so honest empty states are preserved.
    const buildMentionSuggestions = () => {
        if (mentionContexts !== undefined) {
            return mentionContexts.map(ctx => ({
                id: ctx.entityId || ctx.id,
                label: ctx.displayLabel.replace(/\s+/g, ''),
                displayLabel: ctx.displayLabel,
                subtitle: ctx.subtitle || `${ctx.entityType.charAt(0).toUpperCase()}${ctx.entityType.slice(1)} Context`,
                type: ctx.entityType,
                entityId: ctx.entityId,
                // Legacy compatibility: build a minimal assignment payload
                assignment: { id: ctx.entityId, title: ctx.displayLabel, type: ctx.entityType },
            }));
        }
        return buildDynamicContexts(role);
    };

    const rawContexts = buildMentionSuggestions();

    const EMPTY_PLACEHOLDER = {
        id: 'empty',
        label: 'empty',
        displayLabel: '✨ No matching context modules found.',
        subtitle: 'Add records to your dashboard to tag them.',
        type: 'disabled' as const,
        assignment: null,
        disabled: true,
    };

    const dynamicContexts = rawContexts.length > 0 ? rawContexts : [EMPTY_PLACEHOLDER];

    /**
     * selectMentionItem — the core mention selection handler.
     * 
     * Fixes the critical bug where selecting from the @mention dropdown removed
     * the mention token from the textarea and left only the chip.
     *
     * Now: 
     *   1. Replaces the trailing @<query> in the textarea with @DisplayLabel
     *   2. Sets the legacy taggedAssignment chip (for backwards compat)
     *   3. Builds a structured ReferenceMention with entityId (for the LLM)
     *   4. Closes the menu and resets keyboard navigation index
     */
    const selectMentionItem = (ctx: any) => {
        if ((ctx as any).disabled) return;

        const displayLabel = ctx.displayLabel || ctx.label || '';
        // Inject @DisplayLabel back into the textarea text so the user sees it
        const mentionToken = `@${displayLabel}`;
        const newText = value.replace(/(?:^|\s)@\S*$/, (match) => {
            // Preserve leading space/newline if present
            const leadingSpace = match.startsWith(' ') ? ' ' : match.startsWith('\n') ? '\n' : '';
            return `${leadingSpace}${mentionToken} `;
        });
        setValue(newText);
        if (typeof window !== 'undefined') {
            localStorage.setItem('elora_draft_prompt', newText);
        }

        // Set legacy taggedAssignment (backwards compatibility)
        const assignmentPayload = ctx.assignment;
        if (assignmentPayload !== null && assignmentPayload !== undefined) {
            setTaggedAssignment(assignmentPayload);
        }

        // Build structured mention with entityId for the LLM (SECURITY: entityId comes
        // from the authorized app data layer, never from free-text user input)
        const entityId = ctx.entityId || ctx.id || '';
        if (entityId) {
            const newMention = buildMentionsFromSelection([{
                displayLabel,
                entityType: ctx.type || 'unknown',
                entityId,
                raw: mentionToken,
            }]);
            setTaggedMentions(prev => {
                const existing = prev.filter(m => m.entityId !== entityId);
                return [...existing, ...newMention].slice(0, 8);
            });
        }

        setIsMentionMenuOpen(false);
        setMentionQuery(null);
        setMentionHighlightIndex(0);
        // Small delay to avoid focus fighting with blur handlers
        setTimeout(() => textareaRef.current?.focus(), 10);
    };

    const handleInput = (e: React.FormEvent<HTMLTextAreaElement>) => {
        const el = e.currentTarget;
        el.style.height = 'auto';
        el.style.height = Math.min(el.scrollHeight, 128) + 'px';
    };

    const [isDragging, setIsDragging] = useState(false);

    const uploadDocument = async (file: File) => {
        try {
            setMockToast('Indexing document...');
            setLocalError(null);

            // Resolve class from URL param or tagged class assignment.
            // Never fall back to a synthetic "general" value — a missing classId
            // would cause the backend to reject the upload or associate the document
            // with a non-existent class that no teacher manages.
            const urlParams = new URLSearchParams(window.location.search);
            const urlClassId = urlParams.get('class') || urlParams.get('classId');
            let classId: string | null = urlClassId || null;
            if (taggedAssignment && taggedAssignment.type === 'class') {
                classId = taggedAssignment.id;
            } else if (taggedAssignment && taggedAssignment.classId) {
                classId = taggedAssignment.classId;
            }

            if (!classId) {
                setMockToast(null);
                setLocalError('Please select a class before uploading a document. Use the @mention menu or navigate to a class page.');
                setTimeout(() => setLocalError(null), 5000);
                return;
            }

            const formData = new FormData();
            formData.append('file', file);
            formData.append('classId', classId);

            const headers = getAuthHeaders();
            delete headers['Content-Type'];
            const res = await fetch(`${API_BASE}/documents/upload`, {
                method: 'POST',
                headers,
                body: formData
            });

            if (!res.ok) {
                throw new Error('Upload failed');
            }

            const data = await res.json();
            const docIdStr = `\n[Document ID: ${data.documentId}]`;
            setValue(prev => (prev || '') + docIdStr);
            setMockToast('Document indexed and attached');
            setTimeout(() => setMockToast(null), 3000);
        } catch (err) {
            setLocalError('Failed to index document');
            setTimeout(() => setLocalError(null), 3500);
        }
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (fileInputRef.current) fileInputRef.current.value = '';
        if (e.target) e.target.value = '';

        if (onFileAttach) {
            onFileAttach(file);
            return;
        }

        if (file.name.toLowerCase().endsWith('.pdf') || file.name.toLowerCase().endsWith('.txt')) {
            uploadDocument(file);
        } else {
            setLocalError("Only PDF and TXT files are supported for indexing");
            setTimeout(() => setLocalError(null), 3500);
        }
    };

    useEffect(() => {
        let dragCounter = 0;

        const handleDragOver = (e: DragEvent) => {
            e.preventDefault();
            e.stopPropagation();
        };

        const handleDragEnter = (e: DragEvent) => {
            e.preventDefault();
            e.stopPropagation();
            dragCounter++;
            if (dragCounter === 1) {
                setIsDragging(true);
            }
        };

        const handleDragLeave = (e: DragEvent) => {
            e.preventDefault();
            e.stopPropagation();
            dragCounter--;
            if (dragCounter === 0) {
                setIsDragging(false);
            }
        };

        const handleDrop = (e: DragEvent) => {
            e.preventDefault();
            e.stopPropagation();
            dragCounter = 0;
            setIsDragging(false);

            const file = e.dataTransfer?.files?.[0];
            if (file) {
                if (onFileAttach) {
                    onFileAttach(file);
                } else if (file.name.toLowerCase().endsWith('.pdf') || file.name.toLowerCase().endsWith('.txt')) {
                    uploadDocument(file);
                } else {
                    setLocalError("Only PDF and TXT files are supported for indexing");
                    setTimeout(() => setLocalError(null), 3000);
                }
            }
        };

        window.addEventListener('dragover', handleDragOver);
        window.addEventListener('dragenter', handleDragEnter);
        window.addEventListener('dragleave', handleDragLeave);
        window.addEventListener('drop', handleDrop);

        return () => {
            window.removeEventListener('dragover', handleDragOver);
            window.removeEventListener('dragenter', handleDragEnter);
            window.removeEventListener('dragleave', handleDragLeave);
            window.removeEventListener('drop', handleDrop);
        };
    }, [taggedAssignment]);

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
            itemHoverBg: 'hover:bg-teal-50/80',
            itemHoverText: 'hover:text-teal-700',
            itemAnchorText: 'text-teal-950',
            itemIconGlobal: 'text-teal-600',
            menuHeaderText: 'text-teal-500/90',
        };
        if (roleType === 'parent') return {
            pillText: 'text-amber-700',
            pillBg: 'bg-amber-50',
            pillHover: 'hover:text-amber-600',
            pillBorder: 'border-amber-100',
            menuBg: 'bg-white/95',
            menuBorder: 'border-amber-100',
            menuShadow: 'shadow-[0_4px_20px_rgba(245,158,11,0.1)]',
            itemHoverBg: 'hover:bg-amber-50/80',
            itemHoverText: 'hover:text-amber-700',
            itemAnchorText: 'text-amber-950',
            itemIconGlobal: 'text-amber-600',
            menuHeaderText: 'text-amber-500/90',
        };
        return { // student / default
            pillText: 'text-violet-700',
            pillBg: 'bg-violet-50',
            pillHover: 'hover:text-violet-600',
            pillBorder: 'border-violet-100',
            menuBg: 'bg-white/95',
            menuBorder: 'border-violet-100',
            menuShadow: 'shadow-[0_4px_20px_rgba(139,92,246,0.1)]',
            itemHoverBg: 'hover:bg-violet-50/80',
            itemHoverText: 'hover:text-violet-700',
            itemAnchorText: 'text-violet-950',
            itemIconGlobal: 'text-violet-600',
            menuHeaderText: 'text-violet-500/90',
        };
    };
    const rTheme = getRoleThemeClasses(role);

    return (
        <div className="flex flex-col gap-2 pb-1 relative">
            {isDragging && (
                <div className="fixed inset-0 z-[100] backdrop-blur-xs bg-[#F5EEFF]/80 border-2 border-dashed border-[#68507B]/40 flex flex-col items-center justify-center transition-all duration-200 m-4 rounded-2xl pointer-events-none">
                    <Paperclip size={48} className="text-[#68507B]/60 mb-4" />
                    <p className="text-xl font-semibold text-[#68507B] tracking-tight">Drop PDF syllabus, rubric, or document to index for Copilot</p>
                </div>
            )}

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
                className={
                    editorial
                        ? `relative group rounded-xl bg-white border border-[#28193D]/20 transition-colors duration-200 ${isFocused ? 'border-[#28193D]/45' : ''} ${containerClassName ?? ''}`
                        : `relative group shadow-2xl shadow-slate-200/50 dark:shadow-sm dark:shadow-black/30 rounded-2xl bg-white dark:bg-[var(--elora-surface-main)] border transition-all duration-300 ${containerClassName ?? ''}`
                }
                style={
                    editorial
                        ? undefined
                        : {
                              borderColor: isFocused ? themeColor : 'var(--elora-border-subtle, #e2e8f0)',
                              boxShadow: isFocused ? `0 0 0 4px ${themeColor}15` : undefined
                          }
                }
            >
                {/* File Attachments Area */}
                {taggedAssignment && (
                  <div className={`flex items-center gap-2 mt-3 mx-4 px-3 py-1.5 ${rTheme.pillBg} ${rTheme.pillText} text-xs sm:text-sm font-medium rounded-lg max-w-[calc(100%-2rem)] w-fit border ${rTheme.pillBorder} shadow-sm animate-in fade-in slide-in-from-bottom-2`}>
                    <span className="font-bold shrink-0">@</span>
                    <span className="truncate">{taggedAssignment.title || taggedAssignment.name || 'Context Tagged'}</span>
                    <button onClick={() => { setTaggedAssignment(null); setTaggedMentions(prev => prev.filter(m => m.entityId !== (taggedAssignment.id || ''))); }} className={`ml-1 text-slate-400 shrink-0 ${rTheme.pillHover}`}>
                      <X className="w-3.5 h-3.5"/>
                    </button>
                  </div>
                )}
                {attachedDoc && (
                  <div className="flex items-center gap-2 mt-3 mx-4 px-3 py-1.5 bg-slate-100 text-slate-700 text-xs sm:text-sm font-medium rounded-lg max-w-[calc(100%-2rem)] w-fit border border-slate-200 shadow-sm animate-in fade-in slide-in-from-bottom-2">
                    <FileText className="w-3.5 h-3.5 text-slate-500 shrink-0"/>
                    <span className="truncate">{attachedDoc}</span>
                    <button onClick={() => { setAttachedDoc(null); setAttachedFile(null); }} className="ml-1 text-slate-400 hover:text-slate-600 shrink-0">
                      <X className="w-3.5 h-3.5"/>
                    </button>
                  </div>
                )}
                {files.length > 0 && (
                    <div className="flex flex-wrap gap-2 px-4 pt-3 animate-in fade-in slide-in-from-top-1 duration-300">
                        {files.map((file) => (
                            <div 
                                key={file.id}
                                className="group/file flex items-center gap-2 pl-2 pr-1 py-1 rounded-lg bg-slate-50 dark:bg-[var(--elora-surface-alt)] border border-slate-100 dark:border-[var(--elora-border-subtle)] hover:border-slate-200 dark:hover:border-[#14b8a6] transition-all shadow-sm max-w-full min-w-0"
                            >
                                {file.type === 'image' ? (
                                    <ImageIcon size={14} className="text-slate-400 dark:text-[var(--elora-text-muted)] shrink-0" />
                                ) : (
                                    <FileText size={14} className="text-slate-400 dark:text-[var(--elora-text-muted)] shrink-0" />
                                )}
                                <span className="text-[11px] font-bold text-slate-600 dark:text-[var(--elora-text-secondary)] max-w-[180px] min-w-0 truncate" title={file.name}>
                                    {file.name}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => onFileRemove?.(file.id)}
                                    className="p-1 rounded-md text-slate-300 dark:text-[var(--elora-text-muted)] hover:text-slate-600 dark:hover:text-[var(--elora-text-strong)] hover:bg-slate-200/50 dark:hover:bg-[var(--elora-border-subtle)] transition-all shrink-0"
                                >
                                    <X size={12} strokeWidth={3} />
                                </button>
                            </div>
                        ))}
                    </div>
                )}

                <div className="relative min-h-[56px] w-full flex">
                    <div className="absolute left-1.5 sm:left-2 top-1.5 sm:top-2 z-20">
                        <button 
                            type="button"
                            onClick={() => {
                                setMockToast('Attachment manager ready');
                                setTimeout(() => setMockToast(null), 3000);
                                setIsAttachMenuOpen(false);
                            }}
                            className="p-1.5 sm:p-2 text-slate-400 hover:text-slate-600 transition-colors"
                        >
                            <Plus className="w-5 h-5 sm:w-6 sm:h-6"/>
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
                        className="absolute inset-0 pl-10 sm:pl-12 py-3 sm:py-4 text-sm sm:text-base font-medium whitespace-pre-wrap break-words w-full pr-24 sm:pr-36 pointer-events-none"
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
                            if (typeof window !== 'undefined') {
                                localStorage.setItem('elora_draft_prompt', val);
                            }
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
                            // Handle @mention keyboard navigation first
                            if (isMentionMenuOpen) {
                                const visibleItems = dynamicContexts.filter(ctx => {
                                    if ((ctx as any).disabled) return true;
                                    const q = mentionQuery || '';
                                    return (ctx.displayLabel || ctx.label).toLowerCase().includes(q) || ctx.label.toLowerCase().includes(q);
                                }).filter(ctx => !(ctx as any).disabled);

                                if (e.key === 'ArrowDown') {
                                    e.preventDefault();
                                    setMentionHighlightIndex(i => Math.min(i + 1, visibleItems.length - 1));
                                    return;
                                }
                                if (e.key === 'ArrowUp') {
                                    e.preventDefault();
                                    setMentionHighlightIndex(i => Math.max(i - 1, 0));
                                    return;
                                }
                                if (e.key === 'Escape') {
                                    e.preventDefault();
                                    setIsMentionMenuOpen(false);
                                    setMentionQuery(null);
                                    setMentionHighlightIndex(0);
                                    return;
                                }
                                if ((e.key === 'Enter' || e.key === 'Tab') && visibleItems.length > 0) {
                                    e.preventDefault();
                                    const selected = visibleItems[mentionHighlightIndex] || visibleItems[0];
                                    selectMentionItem(selected);
                                    return;
                                }
                            }

                            if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                if (isDemoLocked) {
                                    setShowAuthGate(true);
                                    return;
                                }
                                if ((value.trim() || files.length > 0 || attachedDoc) && !isThinking && !isUploading) {
                                    demoTelemetry?.incrementDemoMessageCount();
                                    onSend(value, taggedAssignment, taggedMentions.length > 0 ? taggedMentions : undefined);
                                    setValue('');
                                    setTaggedAssignment(null);
                                    setTaggedMentions([]);
                                    setAttachedDoc(null);
                                    setLocalError(null);
                                    if (textareaRef.current) textareaRef.current.style.height = '56px';
                                }
                            }
                        }}
                        placeholder={dynamicPlaceholder}
                        className={`w-full bg-transparent pl-10 sm:pl-12 py-3 sm:py-4 text-sm sm:text-base font-medium outline-none pr-24 sm:pr-36 resize-none min-h-[48px] sm:min-h-[56px] max-h-32 z-10 ${editorial ? 'placeholder:text-[#46315C]/55' : 'placeholder:text-slate-500 dark:placeholder:text-[var(--elora-text-secondary)]'}`}
                        rows={1}
                        style={{ 
                            color: hasMentions ? 'transparent' : (editorial ? '#28193D' : 'var(--elora-text-strong, #1e293b)'), 
                            caretColor: editorial ? '#28193D' : 'var(--elora-text-strong, #1e293b)'
                        }}
                    />
                </div>
                
                {/* Inline @mention Menu */}
                {isMentionMenuOpen && (
                  <div className={`absolute bottom-full left-0 mb-2 w-[calc(100vw-2rem)] max-w-xs sm:w-72 max-h-60 overflow-y-auto z-50 ${rTheme.menuBg} backdrop-blur-md border ${rTheme.menuBorder} rounded-xl ${rTheme.menuShadow} animate-in fade-in slide-in-from-bottom-2`}>
                    {/* Role-keyed header */}
                    <div className={`text-[10px] font-bold tracking-wider uppercase ${rTheme.menuHeaderText} px-3 pt-2 pb-1.5 border-b border-slate-100/80`}>
                      Select Context
                    </div>
                    <div className="p-1">
                      {dynamicContexts
                        .filter(ctx => {
                            if ((ctx as any).disabled) return true; // always show placeholder
                            const q = mentionQuery || '';
                            return (ctx.displayLabel || ctx.label).toLowerCase().includes(q) || ctx.label.toLowerCase().includes(q);
                        })
                        .map(ctx => {
                          const isDisabled = (ctx as any).disabled === true;
                          const ctxSubtitle = (ctx as any).subtitle || '';
                          return (
                            <button
                              key={ctx.id}
                              type="button"
                              title={ctxSubtitle || ctx.displayLabel || ctx.label}
                              disabled={isDisabled}
                                onClick={() => {
                                if (isDisabled) return;
                                selectMentionItem(ctx);
                              }}
                              className={`w-full cursor-pointer p-2.5 sm:p-3 transition-colors flex items-center gap-2 sm:gap-2.5 rounded-lg text-left ${
                                isDisabled
                                  ? 'opacity-60 cursor-default'
                                  : `${rTheme.itemHoverBg} ${rTheme.itemHoverText} ${
                                    dynamicContexts.filter(c => !(c as any).disabled).indexOf(ctx) === mentionHighlightIndex
                                      ? 'bg-slate-100/80'
                                      : ''
                                  }`
                              }`}
                            >
                              <span className={isDisabled ? 'text-slate-300' : `${rTheme.itemIconGlobal}`}>
                                {isDisabled ? '✨' : (ctx.type === 'class' ? '🏫' : ctx.type === 'lesson' ? '📋' : ctx.type === 'student' ? '👤' : '📄')}
                              </span>
                              <div className="flex flex-col min-w-0">
                                <span className={`font-bold text-xs sm:text-sm leading-tight truncate ${
                                  isDisabled ? 'text-gray-400' : 'text-gray-900'
                                }`}>
                                  {ctx.displayLabel || ctx.label}
                                </span>
                                {ctxSubtitle && (
                                  <span
                                    className="text-gray-400 text-[10px] sm:text-[11px] font-normal leading-tight mt-0.5 truncate"
                                    title={ctxSubtitle}
                                  >
                                    {ctxSubtitle}
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })}
                    </div>
                  </div>
                )}
                
                <div className="absolute right-1.5 sm:right-2 top-1.5 sm:top-2 flex items-center gap-1 sm:gap-1.5 z-20">
                    {isSpeechSupported && (
                        <button
                            onClick={() => {
                                setMockToast('Voice input initializing...');
                                setTimeout(() => setMockToast(null), 3000);
                            }}
                            disabled={isThinking || isUploading || files.length >= 5}
                            className={`w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center rounded-lg sm:rounded-xl transition-all duration-300 relative ${
                                isListening 
                                    ? 'bg-gradient-to-tr from-teal-500/20 to-fuchsia-500/20 shadow-[0_0_15px_rgba(20,184,166,0.3)] border border-teal-500/30' 
                                    : 'text-slate-400 hover:text-slate-600 hover:bg-slate-50'
                            } active:scale-90 disabled:opacity-50`}
                            title="Voice Input"
                        >
                            {isListening && (
                                <span className="absolute inset-0 rounded-lg sm:rounded-xl bg-gradient-to-tr from-teal-500 to-fuchsia-500 opacity-20 animate-pulse" />
                            )}
                            <Mic size={16} strokeWidth={2} className={`sm:w-5 sm:h-5 ${isListening ? 'text-teal-600 dark:text-teal-400 drop-shadow-md z-10' : ''}`} />
                        </button>
                    )}
                    <button
                        onClick={() => {
                            setLocalError(null);
                            fileInputRef.current?.click();
                        }}
                        disabled={isThinking || isUploading || files.length >= 5}
                        aria-label={files.length >= 5 ? "File attachment limit reached" : "Attach a file"}
                        className="w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center rounded-lg sm:rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-50 transition-all duration-300 active:scale-90 disabled:opacity-50"
                        title={files.length >= 5 ? "Max 5 files per message" : "Attach a file (max 5)"}
                    >
                        <Paperclip size={16} strokeWidth={2} className="sm:w-5 sm:h-5" />
                    </button>

                    {isThinking ? (
                        <button
                            type="button"
                            onClick={() => onStop?.()}
                            className="w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center rounded-lg sm:rounded-xl bg-slate-900 hover:bg-slate-700 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 transition-all duration-200 shadow-sm active:scale-90 shrink-0"
                            title="Stop generating"
                            aria-label="Stop generating"
                        >
                            {/* Square stop icon */}
                            <div className="w-3 h-3 sm:w-3.5 sm:h-3.5 bg-current rounded-[2px] sm:rounded-[3px]" />
                        </button>
                    ) : (
                        <button
                            onClick={() => {
                                if (isDemoLocked) {
                                    setShowAuthGate(true);
                                    return;
                                }
                                if ((value.trim() || files.length > 0 || attachedDoc) && !isThinking && !isUploading) {
                                    demoTelemetry?.incrementDemoMessageCount();
                                    const finalPayload = attachedFile ? `[Attached File: ${attachedFile.name}]\n${attachedFile.content}\n\n${value}` : value;
                                    onSend(finalPayload, taggedAssignment, taggedMentions.length > 0 ? taggedMentions : undefined);
                                    setValue('');
                                    setTaggedAssignment(null);
                                    setTaggedMentions([]);
                                    setAttachedDoc(null);
                                    setAttachedFile(null);
                                    setLocalError(null);
                                    if (textareaRef.current) textareaRef.current.style.height = window.innerWidth < 640 ? '48px' : '56px';
                                }
                            }}
                            disabled={(!value.trim() && files.length === 0 && !attachedDoc) || isThinking || isUploading}
                            aria-label="Send message"
                            className={`w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center rounded-lg sm:rounded-xl transition-all duration-300 ${
                                editorial ? '' : 'shadow-sm'
                            } ${
                                (value.trim() || files.length > 0 || attachedDoc) && !isThinking && !isUploading
                                    ? `text-white ${editorial ? '' : 'shadow-lg'} active:scale-90`
                                    : editorial
                                        ? 'bg-[#28193D]/[0.06] text-[#46315C]/40'
                                        : 'bg-slate-50 text-slate-300'
                            }`}
                            style={(value.trim() || files.length > 0 || attachedDoc) && !isThinking && !isUploading ? { backgroundColor: editorial ? '#28193D' : themeColor } : {}}
                        >
                            <ArrowRight size={16} strokeWidth={2.5} className="sm:w-5 sm:h-5" />
                        </button>
                    )}
                </div>

                <input 
                    type="file" 
                    ref={fileInputRef} 
                    onChange={handleFileChange} 
                    className="hidden" 
                    accept=".pdf,.txt,.docx,.png,.jpg,.jpeg,.webp"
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
