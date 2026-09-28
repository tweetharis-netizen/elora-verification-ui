import React, { useState, useRef, useEffect, useId } from 'react';
import { generateAssignmentQuestions, GeneratedQuestion } from '../../services/assignmentGenerator';
import { createAssignment } from '../../services/dataService';
import { 
    Loader2, 
    CheckCircle2, 
    ArrowRight, 
    ChevronDown, 
    ChevronUp, 
    RefreshCw, 
    AlertCircle, 
    BookOpen, 
    Sparkles,
    Play
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';

export type GenerationState =
    | 'idle'
    | 'clarifying'
    | 'ready'
    | 'pre_flight'
    | 'generating'
    | 'validating'
    | 'repairing'
    | 'saving'
    | 'success'
    | 'error'
    | 'cancelled';

export interface AssignmentGenerationMetadata {
    action: 'GENERATE_ASSIGNMENT';
    topic: string;
    level: string;
    subject: string;
    type?: 'standard' | 'hybrid' | 'gamified' | 'open_ended' | 'objective' | 'interactive' | string;
    questionCount?: number;
    classId?: string | null;
    className?: string | null;
    difficulty?: string | null;
    duration?: number | null;
    generationId?: string;
    persistedAssignmentId?: string | null;
    persistedTitle?: string;
    persistedQuestions?: GeneratedQuestion[];
    title?: string;
    instructions?: string;
}

// ── IDEMPOTENCY EXECUTION REGISTRY ──────────────────────────────────────────
// Guarantees exactly-once client execution across React StrictMode, remounts,
// rerenders, rapid double-clicks, and conversation rehydration.
export const inFlightGenerations = new Map<string, Promise<any>>();
export const completedGenerations = new Map<string, {
    assignmentId: string;
    title: string;
    questions: GeneratedQuestion[];
    assignment: any;
}>();

export const clearGenerationRegistryForTests = () => {
    inFlightGenerations.clear();
    completedGenerations.clear();
};

export interface AssignmentGenerationCardProps {
    metadata: AssignmentGenerationMetadata;
    themeColor?: string;
    onAssignmentPersisted?: (assignment: any) => void;
    autoStart?: boolean;
}

export const AssignmentGenerationCard: React.FC<AssignmentGenerationCardProps> = ({
    metadata,
    themeColor = '#14b8a6',
    onAssignmentPersisted,
    autoStart = false,
}) => {
    const navigate = useNavigate();

    // Stable generation request ID
    const generationId = metadata.generationId ||
        `gen_${metadata.topic}_${metadata.subject}_${metadata.level}_${metadata.type || 'std'}`.replace(/\s+/g, '_');

    // Check if assignment was already generated or completed
    const existingCompleted = metadata.persistedAssignmentId
        ? {
            assignmentId: metadata.persistedAssignmentId,
            title: metadata.persistedTitle || `${metadata.topic} Assignment`,
            questions: metadata.persistedQuestions || [],
            assignment: null,
        }
        : completedGenerations.get(generationId) || null;

    // Initial state calculation without render-time side effects
    const [state, setState] = useState<GenerationState>(() => {
        if (existingCompleted) return 'success';
        return 'ready';
    });

    const [assignmentId, setAssignmentId] = useState<string | null>(() => {
        return existingCompleted?.assignmentId || null;
    });

    const [generatedQuestions, setGeneratedQuestions] = useState<GeneratedQuestion[]>(() => {
        return existingCompleted?.questions || [];
    });

    const [persistedTitle, setPersistedTitle] = useState<string>(() => {
        return existingCompleted?.title || metadata.title || `${metadata.topic} Assignment`;
    });

    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [previewOpen, setPreviewOpen] = useState(false);

    // Abort controller ref for explicit cancellation
    const abortControllerRef = useRef<AbortController | null>(null);
    const isMountedRef = useRef(true);

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
        };
    }, []);

    // If autoStart is requested, safely invoke through the idempotency-guarded runner
    const hasTriggeredAutoStartRef = useRef(false);
    useEffect(() => {
        if (autoStart && state === 'ready' && !hasTriggeredAutoStartRef.current && !existingCompleted) {
            hasTriggeredAutoStartRef.current = true;
            void handleStartGeneration();
        }
    }, [autoStart, state, existingCompleted]);

    // ── CONTROLLED GENERATION HANDLER ───────────────────────────────────────
    // Execution happens strictly in response to this handler, never raw render/mount
    const handleStartGeneration = async () => {
        // Idempotency check 1: Already completed
        const alreadyDone = completedGenerations.get(generationId);
        if (alreadyDone) {
            setState('success');
            setAssignmentId(alreadyDone.assignmentId);
            setPersistedTitle(alreadyDone.title);
            setGeneratedQuestions(alreadyDone.questions);
            return;
        }

        // Idempotency check 2: Already in-flight (e.g. StrictMode remount or rapid double-click)
        if (inFlightGenerations.has(generationId)) {
            setState('generating');
            try {
                const res = await inFlightGenerations.get(generationId);
                if (!isMountedRef.current) return;
                setState('success');
                setAssignmentId(res.assignmentId);
                setPersistedTitle(res.title);
                setGeneratedQuestions(res.questions);
            } catch (err: any) {
                if (!isMountedRef.current) return;
                setState('error');
                setErrorMsg(err.message || 'Generation failed.');
            }
            return;
        }

        // Initialize new controlled execution
        const controller = new AbortController();
        abortControllerRef.current = controller;

        setState('pre_flight');
        setErrorMsg(null);

        const execPromise = (async () => {
            // Step 1: Pre-flight validation
            if (!metadata.questionCount) {
                throw new Error('Question count is explicitly required before generation can begin.');
            }
            if (!metadata.type) {
                throw new Error('Assignment type is explicitly required before generation can begin.');
            }
            if (!metadata.difficulty) {
                throw new Error('Difficulty is explicitly required before generation can begin.');
            }
            
            // UX delay to show analyzing
            await new Promise(resolve => setTimeout(resolve, 500));
            if (controller.signal.aborted) throw new Error('GENERATION_CANCELLED');

            // Step 2: Generating
            setState('generating');
            const reqCount = metadata.questionCount;
            const context = `Level: ${metadata.level || 'General'}, Subject: ${metadata.subject || 'General'}`;
            const topicPrompt = `${metadata.topic} (generate exactly ${reqCount} questions, type: ${metadata.type}, difficulty: ${metadata.difficulty})`;
            
            let rawQuestions = await generateAssignmentQuestions(topicPrompt, context, null, reqCount, controller.signal);

            if (controller.signal.aborted) {
                throw new Error('GENERATION_CANCELLED');
            }

            // Step 3: Validating
            setState('validating');
            await new Promise(resolve => setTimeout(resolve, 600)); // UX delay

            let isValid = true;
            if (!rawQuestions || rawQuestions.length === 0) isValid = false;
            if (rawQuestions.some(q => !q.questionText || q.questionText.trim() === '')) isValid = false;

            // Step 4: Repairing (Bounded attempt)
            if (!isValid) {
                setState('repairing');
                // One retry
                rawQuestions = await generateAssignmentQuestions(topicPrompt + " (Ensure valid JSON array of questions)", context, null, reqCount, controller.signal);
                if (controller.signal.aborted) throw new Error('GENERATION_CANCELLED');
                
                if (!rawQuestions || rawQuestions.length === 0 || rawQuestions.some(q => !q.questionText || q.questionText.trim() === '')) {
                     throw new Error('Failed to generate valid questions after repair attempt.');
                }
            }

            if (!isMountedRef.current) {
                controller.abort();
                throw new Error('GENERATION_CANCELLED');
            }

            // Step 5: Persisting (Saving)
            setState('saving');

            // Step 2: Determine canonical mode
            let canonicalMode: 'standard' | 'hybrid' | 'gamified' = 'standard';
            if (metadata.type === 'hybrid') {
                canonicalMode = 'hybrid';
            } else if (metadata.type === 'gamified' || metadata.type === 'interactive') {
                canonicalMode = 'gamified';
            }

            // Step 3: Persist draft assignment with canonical DB schema
            const titleToSave = metadata.title || `${metadata.topic} Assignment`;
            const descriptionToSave = metadata.instructions || 
                `Generated draft assignment for ${metadata.level || 'Sec 1'} ${metadata.subject || 'English'} focusing on ${metadata.topic}.`;

            const created = await createAssignment({
                title: titleToSave,
                description: descriptionToSave,
                questions: rawQuestions,
                class_id: metadata.classId || null,
                classId: metadata.classId || null,
                assignment_mode: canonicalMode,
                assignmentMode: canonicalMode,
                publish: false,
                status: 'draft',
                subject: metadata.subject || 'General',
                level: metadata.level || 'General',
            });

            const createdAssignment = created?.data || created;
            const finalId = createdAssignment?.id;

            if (!finalId) {
                throw new Error('Failed to obtain canonical assignment ID from server.');
            }

            const record = {
                assignmentId: finalId,
                title: titleToSave,
                questions: rawQuestions,
                assignment: createdAssignment,
            };

            // Record completed in global registry
            completedGenerations.set(generationId, record);

            return record;
        })();

        inFlightGenerations.set(generationId, execPromise);

        try {
            const result = await execPromise;
            if (!isMountedRef.current) return;

            setAssignmentId(result.assignmentId);
            setPersistedTitle(result.title);
            setGeneratedQuestions(result.questions);
            setState('success');

            toast.success('Assignment draft saved!');
            if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('elora-assignment-generated', { detail: result.assignment }));
            }
            if (onAssignmentPersisted) {
                onAssignmentPersisted(result.assignment);
            }
        } catch (err: any) {
            console.error('Assignment Generation Error:', err);
            if (!isMountedRef.current) return;

            if (err?.message === 'GENERATION_CANCELLED' || controller.signal.aborted) {
                setState('cancelled');
                toast('Generation cancelled.');
            } else {
                setState('error');
                let displayError = err?.message || 'Failed to generate assignment.';
                if (displayError.includes('not authorized to create assignments in this class') || displayError.includes('Forbidden')) {
                    displayError = "I couldn't assign this to that class because it isn't one of your authorized classes.";
                }
                setErrorMsg(displayError);
                toast.error('Generation failed');
            }
        } finally {
            inFlightGenerations.delete(generationId);
            abortControllerRef.current = null;
        }
    };

    const handleCancel = () => {
        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
        }
        setState('cancelled');
    };

    const handleOpenStudio = () => {
        if (assignmentId) {
            // Strictly passes canonical DB ID without polluting URL or localStorage
            navigate(`/teacher/assignments/studio?assignmentId=${encodeURIComponent(assignmentId)}`);
        }
    };

    const rawType = (metadata.type || 'standard').toLowerCase();
    const displayType = rawType === 'objective' ? 'Multiple Choice'
        : rawType === 'standard' ? 'Multiple Choice'
        : rawType === 'open_ended' ? 'Open Ended'
        : rawType === 'interactive' || rawType === 'gamified' ? 'Interactive'
        : rawType === 'hybrid' ? 'Hybrid'
        : metadata.type ? metadata.type.replace(/_/g, ' ') : 'Standard';

    return (
        <div 
            data-testid="assignment-generation-card"
            className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden flex flex-col w-full max-w-full sm:max-w-xl transition-all"
        >
            {/* Header */}
            <div 
                className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between" 
                style={{ backgroundColor: `${themeColor}12` }}
            >
                <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4" style={{ color: themeColor }} />
                    <h3 className="font-semibold text-sm text-slate-800 dark:text-slate-100">
                        {state === 'success' ? 'Assignment Draft Ready' : 'Assignment Generator'}
                    </h3>
                </div>
                {state === 'success' && (
                    <span className="flex items-center gap-1.5 text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        DRAFT SAVED
                    </span>
                )}
                {(state === 'pre_flight' || state === 'generating' || state === 'validating' || state === 'repairing' || state === 'saving') && (
                    <span className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        {state === 'pre_flight' ? 'Analyzing...' : state === 'generating' ? 'Drafting...' : state === 'validating' ? 'Validating...' : state === 'repairing' ? 'Refining...' : 'Saving...'}
                    </span>
                )}
                {state === 'ready' && (
                    <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                        Proposal Ready
                    </span>
                )}
                {state === 'cancelled' && (
                    <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                        Cancelled
                    </span>
                )}
                {state === 'error' && (
                    <span className="flex items-center gap-1 text-xs font-semibold text-rose-600 dark:text-rose-400">
                        <AlertCircle className="w-3.5 h-3.5" />
                        Error
                    </span>
                )}
            </div>

            {/* Content Body */}
            <div className="p-4 flex flex-col gap-3">
                {/* Proposal Metadata Summary */}
                <div className="flex flex-col gap-1">
                    <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                        {state === 'success' ? 'Title' : 'Topic'}
                    </span>
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {state === 'success' ? persistedTitle : metadata.topic}
                    </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-slate-50 dark:bg-slate-800/50 p-2.5 rounded-lg border border-slate-100 dark:border-slate-800 text-xs">
                    <div>
                        <span className="text-slate-400 block font-medium">Class</span>
                        <span className="text-slate-700 dark:text-slate-200 font-semibold truncate block">
                            {metadata.className || (metadata.classId ? 'Target Class' : 'Unassigned Draft')}
                        </span>
                    </div>
                    <div>
                        <span className="text-slate-400 block font-medium">Type</span>
                        <span className="text-slate-700 dark:text-slate-200 font-semibold capitalize">{displayType}</span>
                    </div>
                    <div>
                        <span className="text-slate-400 block font-medium">Difficulty</span>
                        <span className="text-slate-700 dark:text-slate-200 font-semibold capitalize">{metadata.difficulty}</span>
                    </div>
                    <div>
                        <span className="text-slate-400 block font-medium">Questions</span>
                        <span className="text-slate-700 dark:text-slate-200 font-semibold">
                            {state === 'success' && generatedQuestions.length > 0 ? generatedQuestions.length : metadata.questionCount}
                        </span>
                    </div>
                </div>

                {/* State-specific dynamic feedback */}
                {state === 'ready' && (
                    <div className="text-xs text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/40 p-3 rounded-lg border border-slate-100 dark:border-slate-800">
                        Click below to generate the questions and persist the draft assignment.
                    </div>
                )}

                {state === 'pre_flight' && (
                    <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 rounded-lg p-3 text-xs text-slate-700 dark:text-slate-300 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <Loader2 className="w-4 h-4 animate-spin text-slate-500" />
                            <span>🔍 Analyzing assignment requirements...</span>
                        </div>
                    </div>
                )}

                {state === 'generating' && (
                    <div className="bg-teal-50/50 dark:bg-teal-950/20 border border-teal-100 dark:border-teal-900/40 rounded-lg p-3 text-xs text-teal-800 dark:text-teal-300 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <Loader2 className="w-4 h-4 animate-spin text-teal-600 dark:text-teal-400" />
                            <span>✨ Drafting curriculum-aligned questions...</span>
                        </div>
                        <button
                            onClick={handleCancel}
                            className="px-2.5 py-1 text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200 text-xs rounded hover:bg-slate-200/50 transition-colors"
                        >
                            Cancel
                        </button>
                    </div>
                )}

                {state === 'validating' && (
                    <div className="bg-blue-50/50 dark:bg-blue-950/20 border border-blue-100 dark:border-blue-900/40 rounded-lg p-3 text-xs text-blue-800 dark:text-blue-300 flex items-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400" />
                        <span>🛡️ Validating question quality and structure...</span>
                    </div>
                )}

                {state === 'repairing' && (
                    <div className="bg-amber-50/50 dark:bg-amber-950/20 border border-amber-100 dark:border-amber-900/40 rounded-lg p-3 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin text-amber-600 dark:text-amber-400" />
                        <span>🔧 Refining generated questions...</span>
                    </div>
                )}

                {state === 'saving' && (
                    <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 rounded-lg p-3 text-xs text-slate-700 dark:text-slate-300 flex items-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin text-slate-500" />
                        <span>💾 Persisting draft to your classroom database...</span>
                    </div>
                )}

                {state === 'cancelled' && (
                    <div className="text-xs text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/40 p-3 rounded-lg border border-slate-100 dark:border-slate-800 flex items-center justify-between">
                        <span>Generation was cancelled. No assignment draft was persisted.</span>
                        <button
                            onClick={handleStartGeneration}
                            className="text-xs font-medium text-teal-600 hover:underline flex items-center gap-1"
                        >
                            <RefreshCw className="w-3 h-3" />
                            Restart
                        </button>
                    </div>
                )}

                {state === 'error' && (
                    <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-100 dark:border-rose-900/40 rounded-lg p-3 text-xs text-rose-700 dark:text-rose-300 flex flex-col gap-2">
                        <div className="flex items-center gap-1.5 font-medium">
                            <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
                            <span>{errorMsg || 'Failed to complete assignment generation.'}</span>
                        </div>
                        <div className="flex justify-end">
                            <button
                                onClick={handleStartGeneration}
                                className="px-3 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded text-xs font-medium transition-colors flex items-center gap-1"
                            >
                                <RefreshCw className="w-3 h-3" />
                                Retry Generation
                            </button>
                        </div>
                    </div>
                )}

                {/* Success View: Question count */}
                {state === 'success' && (
                    <div className="flex items-center justify-between py-1 text-xs text-slate-600 dark:text-slate-400">
                        <div className="flex items-center gap-1.5 font-medium">
                            <BookOpen className="w-4 h-4 text-teal-600" />
                            <span>{generatedQuestions.length} Questions Drafted</span>
                        </div>
                        {generatedQuestions.length > 0 && (
                            <button
                                onClick={() => setPreviewOpen(!previewOpen)}
                                className="flex items-center gap-1 text-xs font-medium text-teal-600 hover:text-teal-700 dark:text-teal-400"
                            >
                                {previewOpen ? 'Hide Preview' : 'Expand Preview'}
                                {previewOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                            </button>
                        )}
                    </div>
                )}

                {/* Read-Only Expandable Preview */}
                {state === 'success' && previewOpen && generatedQuestions.length > 0 && (
                    <div 
                        data-testid="assignment-preview-container"
                        className="mt-1 border border-slate-200 dark:border-slate-800 rounded-lg p-3 bg-slate-50/60 dark:bg-slate-800/30 max-h-64 overflow-y-auto space-y-3"
                    >
                        <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-200 dark:border-slate-700 pb-1">
                            Read-Only Question Preview
                        </div>
                        {generatedQuestions.map((q, idx) => (
                            <div key={q.id || idx} className="text-xs space-y-1 bg-white dark:bg-slate-900 p-2.5 rounded border border-slate-200/80 dark:border-slate-800">
                                <div className="flex items-center justify-between">
                                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                                        Q{idx + 1}. {q.questionText || q.question}
                                    </span>
                                    <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                                        {q.type || 'unknown'}
                                    </span>
                                </div>
                                {q.options && q.options.length > 0 && (
                                    <ul className="pl-4 list-disc text-slate-600 dark:text-slate-400 space-y-0.5 text-[11px]">
                                        {q.options.map((opt, optIdx) => (
                                            <li key={optIdx} className={optIdx === q.correctOptionIndex ? 'text-emerald-600 dark:text-emerald-400 font-medium' : ''}>
                                                {opt} {optIdx === q.correctOptionIndex && '✓ (Answer Key)'}
                                            </li>
                                        ))}
                                    </ul>
                                )}
                                {(q.rubricCriteria || q.rubric) && (
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400 italic">
                                        Rubric: {q.rubricCriteria || q.rubric}
                                    </p>
                                )}
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* Footer Actions */}
            <div className="p-3 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                {state === 'ready' && (
                    <button
                        onClick={handleStartGeneration}
                        className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-white text-sm font-medium rounded-lg shadow-sm hover:opacity-95 transition-opacity min-h-[44px]"
                        style={{ backgroundColor: themeColor }}
                    >
                        <Play className="w-4 h-4 fill-current" />
                        Generate Assignment
                    </button>
                )}

                {state === 'success' && (
                    <div className="w-full flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 sm:gap-2">
                        <span className="text-xs text-slate-500 dark:text-slate-400 text-center sm:text-left">
                            Saved as draft
                        </span>
                        <button
                            onClick={handleOpenStudio}
                            className="w-full sm:w-auto flex items-center justify-center gap-2 px-4 py-2 hover:opacity-90 text-white text-sm font-medium rounded-lg shadow-sm transition-opacity min-h-[40px]"
                            style={{ backgroundColor: themeColor }}
                        >
                            Open in Assignment Studio
                            <ArrowRight size={16} />
                        </button>
                    </div>
                )}

                {(state === 'pre_flight' || state === 'generating' || state === 'validating' || state === 'repairing' || state === 'saving') && (
                    <div className="w-full flex justify-between items-center">
                        <span className="text-xs text-slate-500">Processing request...</span>
                        <button
                            onClick={handleCancel}
                            className="text-xs text-slate-600 hover:text-slate-900 font-medium px-2 py-1"
                        >
                            Cancel
                        </button>
                    </div>
                )}

                {state === 'cancelled' && (
                    <button
                        onClick={handleStartGeneration}
                        className="w-full flex items-center justify-center gap-1.5 px-4 py-2 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-200 text-sm font-medium rounded-lg transition-colors"
                    >
                        <RefreshCw className="w-4 h-4" />
                        Retry Generation
                    </button>
                )}

                {state === 'error' && (
                    <button
                        onClick={handleStartGeneration}
                        className="w-full flex items-center justify-center gap-1.5 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-sm font-medium rounded-lg transition-colors"
                    >
                        <RefreshCw className="w-4 h-4" />
                        Retry Generation
                    </button>
                )}
            </div>
        </div>
    );
};
