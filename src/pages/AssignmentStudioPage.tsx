import React, { useEffect, useState, useRef } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { AssignmentCanvas } from '../components/assignments/AssignmentCanvas';
import { generateAssignmentQuestions, getTopicAwareFallbackQuestions, type GeneratedQuestion } from '../services/assignmentGenerator';
import { normalizeGeneratedQuestions } from '../utils/questionNormalizer';
import { createAssignment, updateAssignment, getAssignmentById, deleteAssignment, AssignmentConflictError, AssignmentNotFoundError } from '../services/dataService';
import { askElora } from '../services/askElora';
import { getAuthoritativeTimeContext } from '../lib/timeContext';
import { ArtifactContext, useArtifactState } from '../components/Copilot/CopilotShared';
import { parseStudioStreamChunk, isAssetRelatedError } from '../lib/llm/studioStreamParser';
import type { AssignmentMode } from '../types/assignmentTypes';
import type { AssignmentVersionConflict } from '../types/assignmentTypes';
import { useTeacherClasses } from '../hooks/useTeacherClasses';
import type { AssignmentEditProposal } from '../services/copilotAssignmentTypes';
import { assignmentDraftService } from '../services/assignmentDraftService';
import { assignmentSyncService } from '../services/assignmentSyncService';
import { safeStorage } from '../utils/safeStorage';
import { useAuth } from '../auth/AuthContext';

import { useDemoMode } from '../hooks/useDemoMode';
import { Sparkles, CheckCircle, Loader2, AlertTriangle, RefreshCw, GitFork, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { AssignmentSaveExitModal, AssignmentGenerationExitModal } from '../components/assignments/AssignmentSaveExitModal';


import { validateGamifiedArtifact, buildArtifactRepairPrompt, type GamifiedArtifactValidationContext } from '../lib/llm/gamifiedArtifactQuality';
import { extractArtifact } from '../lib/llm/studioStreamParser';

const parseQuestionsFromMarkdown = (text: string): GeneratedQuestion[] => {
    const questions: GeneratedQuestion[] = [];
    const qRegex = /(?:^|\n)(?:\d+\.|Q\d+:|Question \d+:)\s*([^\n]+)([\s\S]*?)(?=(?:\n(?:\d+\.|Q\d+:|Question \d+:))|$)/gi;
    let match;
    let index = 0;
    while ((match = qRegex.exec(text)) !== null) {
        const questionText = match[1].trim();
        const body = match[2];
        const options: string[] = [];
        
        const optRegex = /(?:^|\n)\s*(?:[A-D][\.\)]|[a-d][\.\)]|-)\s*([^\n]+)/g;
        let optMatch;
        while ((optMatch = optRegex.exec(body)) !== null) {
             const optText = optMatch[1].trim();
             if (optText) options.push(optText);
        }
        
        if (options.length > 0) {
            questions.push({
                id: `fallback-${Date.now()}-${index++}`,
                questionText,
                type: 'multiple_choice',
                options: options.slice(0, 4),
                correctOptionIndex: 0,
                points: 10
            } as any);
        }
    }
    return questions;
};

export default function AssignmentStudioPage({ embeddedInShell }: { embeddedInShell?: boolean }) {
    const location = useLocation();
    const navigate = useNavigate();
    const isDemo = useDemoMode();
    const { currentUser } = useAuth();

    const [searchParams] = useSearchParams();

    // Fallback order: URL searchParams FIRST, then location.state
    const requestedAssignmentId = searchParams.get('assignmentId') || searchParams.get('id') || location.state?.assignmentId || null;
    const topic = searchParams.get('topic') || location.state?.topic || location.state?.learningObjective || location.state?.intent || 'General Practice';
    const targetClass = searchParams.get('className') || searchParams.get('class') || location.state?.targetClass || location.state?.className || 'General Class';
    const activeAssignmentMode = searchParams.get('assignmentMode') || searchParams.get('mode') || location.state?.assignmentMode || location.state?.mode || 'hybrid';

    const generatedQuestions = location.state?.generatedQuestions || [];
    const urlClassId = searchParams.get('classId'); // Gets the true UUID
    const classIdParam = urlClassId || targetClass;
    const classDescParam = searchParams.get('classDesc');
    const studentIdParam = searchParams.get('studentId') || searchParams.get('student');
    const rewardXpParam = searchParams.get('reward_xp');
    const rewardBadgeParam = searchParams.get('reward_badge');
    
    const artifactState = useArtifactState();
    const artifactStateRef = React.useRef(artifactState);
    artifactStateRef.current = artifactState;

    useEffect(() => {
        artifactStateRef.current = artifactState;
    }, [artifactState]);

    const { data: teacherClasses } = useTeacherClasses();

    let resolvedClassName = targetClass;
    let resolvedSubjectName = 'General Subject';
    let resolvedClassId = urlClassId || classIdParam || 'general';

    if (Array.isArray(teacherClasses) && teacherClasses.length > 0) {
        const matchedClass = teacherClasses.find((c: any) => 
            (urlClassId && c.id === urlClassId) || 
            (targetClass && typeof c.name === 'string' && c.name.toLowerCase() === targetClass.toLowerCase()) ||
            (classIdParam && c.id === classIdParam) || 
            (classIdParam && typeof c.name === 'string' && c.name.toLowerCase() === classIdParam.toLowerCase())
        );
        if (matchedClass) {
            resolvedClassName = matchedClass.name;
            resolvedSubjectName = matchedClass.subject || 'General Subject';
            resolvedClassId = matchedClass.id;
        } else if (!targetClass && !urlClassId && !classIdParam) {
            resolvedClassName = teacherClasses[0].name;
            resolvedSubjectName = teacherClasses[0].subject || 'General Subject';
            resolvedClassId = teacherClasses[0].id;
        }
    }

    const safeIntent = topic;
    const safeClassName = resolvedClassName;
    const safeSubjectName = resolvedSubjectName;

    const [questions, setQuestions] = useState<GeneratedQuestion[]>(generatedQuestions || []);
    const [isGenerating, setIsGenerating] = useState(Boolean(topic) && (!generatedQuestions || generatedQuestions.length === 0) && !requestedAssignmentId);
    const [isPublishing, setIsPublishing] = useState(false);
    
    // OCC and multi-tab state
    const [activeAssignmentId, setActiveAssignmentId] = useState<string | null>(null);
    const [baseRevision, setBaseRevision] = useState<number>(1);
    const [conflictNotice, setConflictNotice] = useState<AssignmentVersionConflict | null>(null);
    const [staleTabWarning, setStaleTabWarning] = useState<{ revision: number } | null>(null);
    const [showOverwriteConfirm, setShowOverwriteConfirm] = useState(false);
    const [isFetchingServerState, setIsFetchingServerState] = useState(false);
    const [pendingCopilotProposal, setPendingCopilotProposal] = useState<AssignmentEditProposal | null>(null);

    const [showPublishModal, setShowPublishModal] = useState(false);
    const [showSaveExitModal, setShowSaveExitModal] = useState(false);
    const [showGenerationExitModal, setShowGenerationExitModal] = useState(false);
    const [isSavingExit, setIsSavingExit] = useState(false);
    const [loadedInitialTitle, setLoadedInitialTitle] = useState<string | null>(null);
    const [loadedInitialDescription, setLoadedInitialDescription] = useState<string | null>(null);
    const [existingClassId, setExistingClassId] = useState<string | null>(null);
    const [existingDueDate, setExistingDueDate] = useState<string | null>(null);
    const [existingRewardXp, setExistingRewardXp] = useState<number | null>(null);
    const [existingRewardBadge, setExistingRewardBadge] = useState<string | null>(null);
    const [existingAssignmentMode, setExistingAssignmentMode] = useState<AssignmentMode | null>(null);
    const [assignmentStatus, setAssignmentStatus] = useState<'draft' | 'published'>('draft');

    const savedBaselineRef = useRef<{
        title: string;
        description: string;
        questions: GeneratedQuestion[];
        artifactHtml: string | null;
    } | null>(null);
    const currentAssignmentStatusRef = useRef<'draft' | 'published'>('draft');
    const exitPendingDataRef = useRef<{ questions: GeneratedQuestion[]; title: string; description: string } | null>(null);
    const targetNavigatePathRef = useRef<string | null>(null);
    const assignmentLoadedRef = useRef(false);

    const [publishSuccess, setPublishSuccess] = useState(false);
    const [publishData, setPublishData] = useState<{questions: GeneratedQuestion[], title: string, description: string} | null>(null);

    const [autoRetryCount, setAutoRetryCount] = useState(0);
    const [isSelfHealing, setIsSelfHealing] = useState(false);

    // Concurrency locking & cancellation refs
    const isPublishingLockRef = useRef(false);
    const hasAutoGenerated = React.useRef(false);
    const isGenerationInProgressRef = useRef(false);
    const isSelfHealingRef = useRef(false);
    const autoRetryCountRef = useRef(0);
    const activeAbortControllerRef = useRef<AbortController | null>(null);
    const generationSessionIdRef = useRef(0);
    const initialDraftCheckedRef = useRef(false);
    const latestArtifactRef = useRef<string | null>(null);
    const isExitingRef = useRef(false);
    // Set to true when onComplete fires for a generation. Prevents the unmount
    // cleanup effect from aborting a controller whose generation already finished.
    // This is important because React may unmount/remount during normal rerenders
    // and we must NOT cancel a successfully completed generation.
    const generationCompleteRef = useRef(false);

    // Invariant: An assignment is an existing edit if requestedAssignmentId was provided.
    // If true, this is a fresh creation session that may generate a temporary server-side draft.
    const isNewCreationSessionRef = useRef<boolean>(!requestedAssignmentId);

    // Tracks the specific assignment ID generated by the backend during THIS new-creation session.
    // Only this ID can EVER be deleted on 'Exit without saving'.
    const sessionGeneratedAssignmentIdRef = useRef<string | null>(null);

    // Flag to indicate whether this assignment has been legitimately saved or published by the user.
    // Once saved or published, it is NO LONGER a temporary generated draft and MUST NOT be deleted.
    const isExplicitlySavedOrPublishedRef = useRef<boolean>(false);

    // Unmount cleanup: cancel any active generation ONLY if generation has NOT
    // already completed. If onComplete has fired, the fetch is finished and
    // aborting the controller achieves nothing useful — worse, it can cause the
    // server to see a spurious close event and misclassify the request.
    useEffect(() => {
        return () => {
            if (activeAbortControllerRef.current && !generationCompleteRef.current) {
                activeAbortControllerRef.current.abort();
                activeAbortControllerRef.current = null;
            }
        };
    }, []);

    // ── MULTI-TAB SYNCHRONIZATION ───────────────────────────────────────────
    useEffect(() => {
        const unsubscribe = assignmentSyncService.subscribe((event) => {
            if (activeAssignmentId && event.id === activeAssignmentId && event.revision > baseRevision) {
                setStaleTabWarning({ revision: event.revision });
            }
        });
        return unsubscribe;
    }, [activeAssignmentId, baseRevision]);

    // ── UNSAVED DRAFT RECOVERY ON MOUNT ─────────────────────────────────────
    useEffect(() => {
        if (initialDraftCheckedRef.current || requestedAssignmentId) return;
        initialDraftCheckedRef.current = true;

        if (!generatedQuestions || generatedQuestions.length === 0) {
            const savedDraft = assignmentDraftService.loadDraft({
                userId: currentUser?.id,
                classId: resolvedClassId,
                topic: safeIntent,
            });

            if (savedDraft) {
                // BUG 8 FIX: Verify the stored assignmentId still exists on the server
                // before resurrecting it. A deleted assignment's ID must not be re-set
                // as active — doing so causes a 404 on the next save attempt.
                const restoreDraftContent = () => {
                    if (typeof savedDraft.baseRevision === 'number') {
                        setBaseRevision(savedDraft.baseRevision);
                    }
                    if (Array.isArray(savedDraft.questions) && savedDraft.questions.length > 0) {
                        setQuestions(savedDraft.questions);
                        hasAutoGenerated.current = true;
                        setIsGenerating(false);
                    }
                    if (savedDraft.artifactHtml && savedDraft.artifactHtml.trim().length > 0) {
                        latestArtifactRef.current = savedDraft.artifactHtml;
                        artifactStateRef.current.setActiveArtifact(savedDraft.artifactHtml);
                        hasAutoGenerated.current = true;
                        setIsGenerating(false);
                    }
                    toast.success('Restored unsaved assignment draft ✨');
                };

                if (savedDraft.assignmentId) {
                    // Verify the stored ID is still live before restoring it
                    getAssignmentById(savedDraft.assignmentId)
                        .then((existing) => {
                            if (existing) {
                                setActiveAssignmentId(savedDraft.assignmentId!);
                            } else {
                                // getAssignmentById returned null/undefined (should not happen
                                // given it throws on non-2xx, but guard defensively)
                                console.warn('[AssignmentStudio] Draft references a deleted assignment; discarding stale ID', savedDraft.assignmentId);
                                assignmentDraftService.clearAssignmentId(savedDraft.assignmentId!);
                            }
                            restoreDraftContent();
                        })
                        .catch((err: unknown) => {
                            if (err instanceof AssignmentNotFoundError) {
                                // Server confirmed 404: assignment is gone — unlink the ID
                                // so the next save creates a fresh record.
                                console.warn('[AssignmentStudio] Draft references deleted assignment (404); unlinking ID', savedDraft.assignmentId);
                                assignmentDraftService.clearAssignmentId(savedDraft.assignmentId!);
                            } else {
                                // Transient fault (network/5xx): preserve the draft link so the
                                // next session can re-verify and reconnect. Never treat a network
                                // error as a confirmed deletion.
                                console.warn('[AssignmentStudio] Transient error verifying draft assignment ID; preserving link for next session', err);
                                setActiveAssignmentId(savedDraft.assignmentId!);
                            }
                            restoreDraftContent();
                        });
                } else {
                    restoreDraftContent();
                }
            }
        }
    }, [currentUser?.id, resolvedClassId, safeIntent, generatedQuestions, requestedAssignmentId]);

    // ── REOPEN EXISTING ASSIGNMENT ON MOUNT ─────────────────────────────────
    useEffect(() => {
        if (!requestedAssignmentId || assignmentLoadedRef.current) return;
        assignmentLoadedRef.current = true;

        async function loadExistingAssignment() {
            try {
                const assignment = await getAssignmentById(requestedAssignmentId!);
                if (!assignment) {
                    toast.error('Assignment not found — it may have been deleted.');
                    const fallbackPath = isDemo ? '/teacher/demo/assignments' : '/teacher/assignments';
                    navigate(fallbackPath, { replace: true });
                    return;
                }

                if (assignment.id) {
                    setActiveAssignmentId(assignment.id);
                }
                if (typeof assignment.revision === 'number') {
                    setBaseRevision(assignment.revision);
                }
                const loadedStatus = assignment.status === 'published' ? 'published' : 'draft';
                currentAssignmentStatusRef.current = loadedStatus;
                setAssignmentStatus(loadedStatus);

                if (assignment.classroomId || assignment.class_id) {
                    setExistingClassId(assignment.classroomId || assignment.class_id);
                }
                if (assignment.dueDate || assignment.due_date) {
                    setExistingDueDate(assignment.dueDate || assignment.due_date);
                }
                if (assignment.reward_xp !== undefined || assignment.rewardXp !== undefined || (assignment.reward && typeof assignment.reward.xp === 'number')) {
                    setExistingRewardXp(assignment.reward_xp ?? assignment.rewardXp ?? assignment.reward?.xp);
                }
                if (assignment.reward_badge || assignment.rewardBadge || (assignment.reward && typeof assignment.reward.badge === 'string')) {
                    setExistingRewardBadge(assignment.reward_badge || assignment.rewardBadge || assignment.reward?.badge);
                }
                if (assignment.assignmentMode || assignment.assignment_mode) {
                    setExistingAssignmentMode(assignment.assignmentMode || assignment.assignment_mode);
                }

                let parsedQuestions: GeneratedQuestion[] = [];
                if (assignment.questions) {
                    parsedQuestions = typeof assignment.questions === 'string'
                        ? JSON.parse(assignment.questions)
                        : assignment.questions;
                    if (Array.isArray(parsedQuestions)) {
                        setQuestions(parsedQuestions);
                    }
                }

                const artifactHtml = assignment.artifactHtml || assignment.artifact_html || null;
                if (typeof artifactHtml === 'string' && artifactHtml.trim().length > 0) {
                    latestArtifactRef.current = artifactHtml;
                    artifactStateRef.current.setActiveArtifact(artifactHtml);
                }

                if (assignment.title) {
                    setLoadedInitialTitle(assignment.title);
                }
                if (assignment.description) {
                    setLoadedInitialDescription(assignment.description);
                }

                savedBaselineRef.current = {
                    title: assignment.title || '',
                    description: assignment.description || '',
                    questions: Array.isArray(parsedQuestions) ? parsedQuestions : [],
                    artifactHtml: artifactHtml || null,
                };

                hasAutoGenerated.current = true;
                setIsGenerating(false);
            } catch (err: any) {
                console.error('Failed to load existing assignment:', err);
                toast.error('Could not load assignment — it may have been deleted.');
                // Redirect away so Studio does not stay in a blank/corrupted state
                const fallbackPath = isDemo ? '/teacher/demo/assignments' : '/teacher/assignments';
                navigate(fallbackPath, { replace: true });
            }
        }

        loadExistingAssignment();
    }, [requestedAssignmentId]);

    // ── DEBOUNCED LOCAL DRAFT PERSISTENCE ───────────────────────────────────
    useEffect(() => {
        if (isGenerating || isSelfHealing || isExitingRef.current) return;
        const currentArtifact = artifactState.activeArtifact || null;
        if (questions.length === 0 && !currentArtifact) return;

        const timer = setTimeout(() => {
            if (isExitingRef.current) return;
            assignmentDraftService.saveDraft({
                draftId: `draft-${resolvedClassId}-${safeIntent}`,
                assignmentId: activeAssignmentId,
                baseRevision: baseRevision,
                userId: currentUser?.id || null,
                targetClassId: resolvedClassId,
                className: safeClassName,
                subjectName: safeSubjectName,
                topic: safeIntent,
                title: publishData?.title || safeIntent || 'Untitled Assignment',
                description: publishData?.description || '',
                questions: questions,
                artifactHtml: currentArtifact,
                assignmentMode: (activeAssignmentMode as AssignmentMode) || 'standard',
                rewardXp: rewardXpParam ? parseInt(rewardXpParam, 10) : undefined,
                rewardBadge: rewardBadgeParam || undefined,
            });
        }, 800);

        return () => clearTimeout(timer);
    }, [questions, artifactState.activeArtifact, isGenerating, isSelfHealing, currentUser?.id, resolvedClassId, safeClassName, safeSubjectName, safeIntent, publishData, activeAssignmentMode, rewardXpParam, rewardBadgeParam, activeAssignmentId, baseRevision]);

    // ── AUTO GENERATION PIPELINE ───────────────────────────────────────────
    useEffect(() => {
        if (!topic || hasAutoGenerated.current || isGenerationInProgressRef.current || requestedAssignmentId) return;

        if (generatedQuestions && generatedQuestions.length > 0) return;
        
        hasAutoGenerated.current = true;
        isGenerationInProgressRef.current = true;
        setIsGenerating(true);

        // Abort previous in-flight generation if any, and initialize new controller + session
        if (activeAbortControllerRef.current) {
            activeAbortControllerRef.current.abort();
        }
        const controller = new AbortController();
        activeAbortControllerRef.current = controller;
        // Reset the completion flag so this new session can be properly cancelled on unmount
        // if needed (e.g. Leave & Discard). It will be set back to true when onComplete fires.
        generationCompleteRef.current = false;
        const sessionId = ++generationSessionIdRef.current;

        let modePrefix = '';
        if (activeAssignmentMode === 'gamified') {
            modePrefix = 'CRITICAL REQUIREMENT: Execute silent internal game design, then generate a polished, self-contained educational game inside a ```artifact code block where the learning objective is the core gameplay mechanic. ';
        } else if (activeAssignmentMode === 'hybrid') {
            modePrefix = 'CRITICAL REQUIREMENT: You MUST start your response with an executable HTML5 Canvas visual simulation game inside a ```artifact code block, followed by 3-4 reflection questions below it. ';
        }

        const userPrompt = `${modePrefix}Generate an assignment for class "${safeClassName || 'General'}" targeting objective: "${safeIntent || 'General Practice'}".`;

        let currentText = '';

        const handleStreamUpdate = (fullText: string) => {
            if (generationSessionIdRef.current !== sessionId || isExitingRef.current) return;
            currentText = fullText;
            const { artifactCode, questions: parsedQuestions } = parseStudioStreamChunk(fullText);

            if (artifactCode !== undefined && artifactCode !== null && artifactCode.trim().length > 0) {
                latestArtifactRef.current = artifactCode;
                artifactStateRef.current.setActiveArtifact(artifactCode);
                if (!artifactStateRef.current.isBuilding) artifactStateRef.current.setIsBuilding(true);
            }

            if (parsedQuestions && parsedQuestions.length > 0) {
                setQuestions(prev => normalizeGeneratedQuestions(parsedQuestions, prev));
            }
        };

        const targetClassIdForGen = urlClassId || existingClassId || resolvedClassId || undefined;

        askElora({
            message: userPrompt,
            role: 'teacher',
            useCase: 'assignment_studio',
            contextMeta: {
                assignmentId: activeAssignmentId || undefined,
                assignmentMode: activeAssignmentMode,
                selectedClassId: targetClassIdForGen,
                selectedClassName: safeClassName,
                selectedSubject: safeSubjectName,
                assignmentTargetClass: safeClassName,
                assignmentLearningObjective: safeIntent,
                assignmentRewardXp: rewardXpParam ? parseInt(rewardXpParam, 10) : undefined,
                assignmentRewardBadge: rewardBadgeParam || undefined,
                timeContext: getAuthoritativeTimeContext(),
            },
            signal: controller.signal,
            onChunk: (accumulated) => handleStreamUpdate(accumulated),
            onAssignmentGenerated: (assignment: any) => {
                if (generationSessionIdRef.current !== sessionId || isExitingRef.current || !assignment) return;

                if (assignment.id) {
                    setActiveAssignmentId(assignment.id);
                    if (isNewCreationSessionRef.current && !isExplicitlySavedOrPublishedRef.current) {
                        sessionGeneratedAssignmentIdRef.current = assignment.id;
                    }
                }

                const artifactHtml = assignment.artifact_html || assignment.artifactHtml;
                if (typeof artifactHtml === 'string' && artifactHtml.trim().length > 0) {
                    latestArtifactRef.current = artifactHtml;
                    artifactStateRef.current.setActiveArtifact(artifactHtml);
                    artifactStateRef.current.setIsBuilding(false);
                }

                if (assignment.questions) {
                    try {
                        const parsedQuestions = typeof assignment.questions === 'string'
                            ? JSON.parse(assignment.questions)
                            : assignment.questions;
                        if (Array.isArray(parsedQuestions)) {
                            setQuestions(prev => normalizeGeneratedQuestions(parsedQuestions, prev));
                        }
                    } catch {
                        // Do not crash generation because questions are malformed.
                        // Preserve artifact rendering.
                    }
                }
            },
            onComplete: async (finalText) => {
                if (generationSessionIdRef.current !== sessionId || isExitingRef.current) return;
                let currentArtifact = latestArtifactRef.current || artifactStateRef.current.activeArtifact;

                if (!currentArtifact || !currentArtifact.trim()) {
                    const { artifactCode } = parseStudioStreamChunk(finalText);
                    const extracted = artifactCode || extractArtifact(finalText);
                    if (extracted && extracted.trim().length > 0) {
                        currentArtifact = extracted;
                        latestArtifactRef.current = extracted;
                        artifactStateRef.current.setActiveArtifact(extracted);
                    }
                } else {
                    artifactStateRef.current.setActiveArtifact(currentArtifact);
                }

                // ── GAMIFIED ARTIFACT QUALITY PIPELINE ───────────────────────
                if (activeAssignmentMode === 'gamified' && currentArtifact && currentArtifact.trim().length > 0) {
                    const validationStartTime = Date.now();
                    const validationContext: GamifiedArtifactValidationContext = {
                        learningObjective: safeIntent,
                        subject: safeSubjectName,
                        targetClass: safeClassName,
                        topic: safeIntent,
                        assignmentMode: 'gamified'
                    };

                    const report = validateGamifiedArtifact(currentArtifact, validationContext);
                    console.log(`[Gamified Quality Validation] Initial Score: ${report.score}/100, Valid: ${report.valid}, Blocking: ${report.blockingIssues.length}, Warnings: ${report.warnings.length}`);

                    if (report.valid) {
                        latestArtifactRef.current = currentArtifact;
                        artifactStateRef.current.setActiveArtifact(currentArtifact);
                        artifactStateRef.current.setIsBuilding(false);
                        setIsSelfHealing(false);
                        setAutoRetryCount(0);
                        generationCompleteRef.current = true;
                        isGenerationInProgressRef.current = false;
                        setIsGenerating(false);

                        console.info('[telemetry:gamified_artifact_quality]', {
                            type: 'gamified_artifact_quality',
                            initialScore: report.score,
                            finalScore: report.score,
                            repairUsed: false,
                            blockingIssueCount: report.blockingIssues.length,
                            warningCount: report.warnings.length,
                            durationMs: Date.now() - validationStartTime,
                            attempt: 1,
                            issues: report.warnings.map(w => w.id)
                        });
                        return;
                    }

                    // Artifact failed quality checks: trigger single structured repair generation pass
                    console.warn('[Gamified Quality Gate] Artifact failed contract. Triggering 1-pass repair...');
                    const repairPrompt = report.repairPrompt || buildArtifactRepairPrompt(currentArtifact, report, validationContext);

                    try {
                        await askElora({
                            message: repairPrompt,
                            role: 'teacher',
                            useCase: 'assignment_studio',
                            contextMeta: {
                                assignmentId: activeAssignmentId || undefined,
                                assignmentMode: activeAssignmentMode,
                                selectedClassName: safeClassName,
                                selectedSubject: safeSubjectName,
                                assignmentTargetClass: safeClassName,
                                assignmentLearningObjective: safeIntent,
                                assignmentRewardXp: rewardXpParam ? parseInt(rewardXpParam, 10) : undefined,
                                assignmentRewardBadge: rewardBadgeParam || undefined,
                                timeContext: getAuthoritativeTimeContext(),
                            },
                            signal: controller.signal,
                            onChunk: (accumulated) => handleStreamUpdate(accumulated),
                            onAssignmentGenerated: (repairedAssignment: any) => {
                                if (generationSessionIdRef.current !== sessionId || isExitingRef.current || !repairedAssignment) return;
                                if (repairedAssignment.id) {
                                    setActiveAssignmentId(repairedAssignment.id);
                                    if (isNewCreationSessionRef.current && !isExplicitlySavedOrPublishedRef.current) {
                                        sessionGeneratedAssignmentIdRef.current = repairedAssignment.id;
                                    }
                                }
                                const repairedHtml = repairedAssignment.artifact_html || repairedAssignment.artifactHtml;
                                if (typeof repairedHtml === 'string' && repairedHtml.trim().length > 0) {
                                    latestArtifactRef.current = repairedHtml;
                                    artifactStateRef.current.setActiveArtifact(repairedHtml);
                                }
                            },
                            onComplete: (repairFinalText) => {
                                if (generationSessionIdRef.current !== sessionId || isExitingRef.current) return;
                                const repairedArtifact = extractArtifact(repairFinalText) || parseStudioStreamChunk(repairFinalText).artifactCode || latestArtifactRef.current;
                                let chosenArtifact = currentArtifact || latestArtifactRef.current;
                                let finalReport = report;

                                if (repairedArtifact && repairedArtifact.trim().length > 0) {
                                    const repairReport = validateGamifiedArtifact(repairedArtifact, validationContext);
                                    console.log(`[Gamified Quality Validation] Repair Attempt 2 Score: ${repairReport.score}/100, GD Score: ${repairReport.gameDesignReport?.score ?? 'N/A'}/100, Valid: ${repairReport.valid}`);

                                    const originalBlockers =
                                        report.blockingIssues.length + (report.gameDesignReport?.blockers.length ?? 0);
                                    const repairedBlockers =
                                        repairReport.blockingIssues.length + (repairReport.gameDesignReport?.blockers.length ?? 0);
                                    const combinedOriginal =
                                        report.score + (report.gameDesignReport?.score ?? 50);
                                    const combinedRepaired =
                                        repairReport.score + (repairReport.gameDesignReport?.score ?? 50);

                                    const repairedIsBetter =
                                        repairedBlockers < originalBlockers ||
                                        (repairedBlockers === originalBlockers && combinedRepaired > combinedOriginal + 5);

                                    if (repairedIsBetter) {
                                        chosenArtifact = repairedArtifact;
                                        finalReport = repairReport;
                                        console.log('[Gamified Quality Validation] Repaired artifact selected.');
                                    } else {
                                        console.log('[Gamified Quality Validation] Original artifact retained.');
                                    }
                                }

                                if (chosenArtifact) {
                                    latestArtifactRef.current = chosenArtifact;
                                    artifactStateRef.current.setActiveArtifact(chosenArtifact);
                                }
                                artifactStateRef.current.setIsBuilding(false);
                                setIsSelfHealing(false);
                                setAutoRetryCount(0);
                                generationCompleteRef.current = true;
                                isGenerationInProgressRef.current = false;
                                setIsGenerating(false);

                                console.info('[telemetry:gamified_artifact_quality]', {
                                    type: 'gamified_artifact_quality',
                                    initialScore: report.score,
                                    finalScore: finalReport.score,
                                    repairUsed: true,
                                    blockingIssueCount: finalReport.blockingIssues.length,
                                    warningCount: finalReport.warnings.length,
                                    durationMs: Date.now() - validationStartTime,
                                    attempt: 2,
                                    issues: [...report.blockingIssues, ...report.warnings, ...finalReport.blockingIssues, ...finalReport.warnings].map(i => i.id)
                                });
                            }
                        });
                    } catch (repairErr) {
                        if (generationSessionIdRef.current !== sessionId || isExitingRef.current) return;
                        console.error('[Studio] Quality repair error:', repairErr);
                        const fallbackArtifact = currentArtifact || latestArtifactRef.current;
                        if (fallbackArtifact) {
                            latestArtifactRef.current = fallbackArtifact;
                            artifactStateRef.current.setActiveArtifact(fallbackArtifact);
                        }
                        artifactStateRef.current.setIsBuilding(false);
                        setIsSelfHealing(false);
                        setAutoRetryCount(0);
                        isGenerationInProgressRef.current = false;
                        setIsGenerating(false);
                    }
                    return;
                }

                artifactStateRef.current.setIsBuilding(false);
                setIsSelfHealing(false);
                setAutoRetryCount(0);

                if (activeAssignmentMode !== 'gamified') {
                    setQuestions((prev) => {
                        if (prev.length === 0) {
                            const fallback = parseQuestionsFromMarkdown(finalText);
                            if (fallback.length > 0) return fallback;
                            return getTopicAwareFallbackQuestions(safeIntent, 4);
                        }
                        return prev;
                    });
                }
                // Mark generation as complete BEFORE setting isGenerating=false
                // so the unmount cleanup effect won't abort the controller.
                generationCompleteRef.current = true;
                isGenerationInProgressRef.current = false;
                setIsGenerating(false);
            }
        }).catch((err) => {
            if (generationSessionIdRef.current !== sessionId || isExitingRef.current) return;
            isGenerationInProgressRef.current = false;
            if (err?.name === 'AbortError' || controller.signal.aborted) {
                console.log('[Studio] Generation aborted cleanly.');
                return;
            }
            console.error('[Studio] Initial generation error:', err);
            artifactStateRef.current.setIsBuilding(false);
            setIsSelfHealing(false);
            if (activeAssignmentMode !== 'gamified') {
                setQuestions(getTopicAwareFallbackQuestions(safeIntent, 4));
            }
            setIsGenerating(false);
        });
    }, [topic, targetClass, activeAssignmentMode]);

    const handleArtifactError = (errorPayload: { msg: string, line: any, stack: string, errorCategory?: string, isRecoverable?: boolean }) => {
        if (
            errorPayload?.isRecoverable ||
            errorPayload?.errorCategory === 'recoverable_asset_error' ||
            isAssetRelatedError(errorPayload?.msg, errorPayload?.stack)
        ) {
            console.warn('[AssignmentStudio] Recoverable asset error suppressed from AI self-healing retry:', errorPayload?.msg);
            return;
        }
        if (autoRetryCountRef.current >= 1 || isSelfHealingRef.current) return;
        autoRetryCountRef.current += 1;
        isSelfHealingRef.current = true;
        setIsSelfHealing(true);
        setAutoRetryCount(prev => prev + 1);

        if (activeAbortControllerRef.current) {
            activeAbortControllerRef.current.abort();
        }
        const controller = new AbortController();
        activeAbortControllerRef.current = controller;
        const sessionId = ++generationSessionIdRef.current;

        let currentText = '';
        const handleStreamUpdate = (fullText: string) => {
            if (generationSessionIdRef.current !== sessionId || isExitingRef.current) return;
            currentText = fullText;
            const { artifactCode, questions: parsedQuestions } = parseStudioStreamChunk(fullText);
            if (artifactCode !== undefined && artifactCode !== null && artifactCode.trim().length > 0) {
                latestArtifactRef.current = artifactCode;
                artifactStateRef.current.setActiveArtifact(artifactCode);
                if (!artifactStateRef.current.isBuilding) artifactStateRef.current.setIsBuilding(true);
            }
            if (parsedQuestions && parsedQuestions.length > 0) {
                setQuestions(prev => normalizeGeneratedQuestions(parsedQuestions, prev));
            }
        };

        const userPrompt = `The previous generated simulation threw this JavaScript error: ${errorPayload.msg} on line ${errorPayload.line}. Stack: ${errorPayload.stack}. Fix the code and output the corrected artifact and JSON.`;

        const targetClassIdForHealing = urlClassId || existingClassId || resolvedClassId || undefined;

        askElora({
            message: userPrompt,
            role: 'teacher',
            useCase: 'assignment_studio',
            contextMeta: {
                assignmentId: activeAssignmentId || undefined,
                assignmentMode: activeAssignmentMode,
                selectedClassId: targetClassIdForHealing,
                selectedClassName: safeClassName,
                selectedSubject: safeSubjectName,
                assignmentTargetClass: safeClassName,
                assignmentLearningObjective: safeIntent,
                assignmentRewardXp: rewardXpParam ? parseInt(rewardXpParam, 10) : undefined,
                assignmentRewardBadge: rewardBadgeParam || undefined,
                timeContext: getAuthoritativeTimeContext(),
            },
            signal: controller.signal,
            onChunk: (accumulated) => handleStreamUpdate(accumulated),
            onAssignmentGenerated: (assignment: any) => {
                if (generationSessionIdRef.current !== sessionId || isExitingRef.current || !assignment) return;

                if (assignment.id) {
                    setActiveAssignmentId(assignment.id);
                    if (isNewCreationSessionRef.current && !isExplicitlySavedOrPublishedRef.current) {
                        sessionGeneratedAssignmentIdRef.current = assignment.id;
                    }
                }

                const artifactHtml = assignment.artifact_html || assignment.artifactHtml;
                if (typeof artifactHtml === 'string' && artifactHtml.trim().length > 0) {
                    latestArtifactRef.current = artifactHtml;
                    artifactStateRef.current.setActiveArtifact(artifactHtml);
                    artifactStateRef.current.setIsBuilding(false);
                }

                if (assignment.questions) {
                    try {
                        const parsedQuestions = typeof assignment.questions === 'string'
                            ? JSON.parse(assignment.questions)
                            : assignment.questions;
                        if (Array.isArray(parsedQuestions)) {
                            setQuestions(prev => normalizeGeneratedQuestions(parsedQuestions, prev));
                        }
                    } catch {
                        // Do not crash generation because questions are malformed.
                    }
                }
            },
            onComplete: (finalText) => {
                if (generationSessionIdRef.current !== sessionId || isExitingRef.current) return;
                let currentArtifact = latestArtifactRef.current || artifactStateRef.current.activeArtifact;

                if (!currentArtifact || !currentArtifact.trim()) {
                    const { artifactCode } = parseStudioStreamChunk(finalText);
                    const extracted = artifactCode || extractArtifact(finalText);
                    if (extracted && extracted.trim().length > 0) {
                        currentArtifact = extracted;
                        latestArtifactRef.current = extracted;
                        artifactStateRef.current.setActiveArtifact(extracted);
                    }
                } else {
                    artifactStateRef.current.setActiveArtifact(currentArtifact);
                }

                artifactStateRef.current.setIsBuilding(false);
                isSelfHealingRef.current = false;
                setIsSelfHealing(false);
                setAutoRetryCount(0);

                if (activeAssignmentMode !== 'gamified') {
                    setQuestions((prev) => {
                        if (prev.length === 0) {
                            const fallback = parseQuestionsFromMarkdown(finalText);
                            if (fallback.length > 0) return normalizeGeneratedQuestions(fallback);
                            return getTopicAwareFallbackQuestions(safeIntent, 4);
                        }
                        return prev;
                    });
                }
            }
        }).catch((err) => {
            if (generationSessionIdRef.current !== sessionId || isExitingRef.current) return;
            isSelfHealingRef.current = false;
            if (err?.name === 'AbortError' || controller.signal.aborted) return;
            console.error('[Studio] Self-healing generation error:', err);
            artifactStateRef.current.setIsBuilding(false);
            setIsSelfHealing(false);
        });
    };

    const checkIsDirty = (current?: { questions: GeneratedQuestion[]; title: string; description: string }) => {
        const curData = current || exitPendingDataRef.current;
        const curQuestions = curData?.questions ?? questions;
        const curTitle = curData?.title ?? (loadedInitialTitle || safeIntent || '');
        const curDescription = curData?.description ?? (loadedInitialDescription || '');
        const curArtifact = latestArtifactRef.current || artifactStateRef.current.activeArtifact || artifactState.activeArtifact || null;

        // If never saved to server yet (new assignment creation)
        if (!savedBaselineRef.current) {
            const initialDefaultTitle = (loadedInitialTitle || safeIntent || 'Untitled Assignment').trim();
            const isTitleModified = curTitle.trim() !== '' && curTitle.trim() !== initialDefaultTitle;
            const isDescModified = curDescription.trim().length > 0 && curDescription.trim() !== (loadedInitialDescription || '').trim();
            const hasContent = curQuestions.length > 0 || Boolean(curArtifact && curArtifact.trim().length > 0) || isTitleModified || isDescModified;
            return hasContent;
        }

        const base = savedBaselineRef.current;
        if (base.title.trim() !== curTitle.trim()) return true;
        if (base.description.trim() !== curDescription.trim()) return true;
        if ((base.artifactHtml || '').trim() !== (curArtifact || '').trim()) return true;

        if (base.questions.length !== curQuestions.length) return true;
        if (JSON.stringify(base.questions) !== JSON.stringify(curQuestions)) return true;

        return false;
    };

    const isMidGenerationGuardActive = (): boolean => {
        const isGenActive = Boolean(
            isGenerating ||
            isSelfHealing ||
            isGenerationInProgressRef.current ||
            isSelfHealingRef.current
        );
        return Boolean(
            isNewCreationSessionRef.current &&
            isGenActive &&
            !isExplicitlySavedOrPublishedRef.current
        );
    };

    const promptExit = (targetPath?: string, currentData?: { questions: GeneratedQuestion[]; title: string; description: string }): boolean => {
        // Prevent re-entrancy / duplicate rapid clicks
        if (showGenerationExitModal || showSaveExitModal || isSavingExit || isExitingRef.current) return true;

        if (currentData) {
            exitPendingDataRef.current = currentData;
        }

        if (isMidGenerationGuardActive()) {
            targetNavigatePathRef.current = targetPath || null;
            setShowGenerationExitModal(true);
            return true;
        }

        const dirty = checkIsDirty(currentData);
        if (dirty) {
            targetNavigatePathRef.current = targetPath || null;
            setShowSaveExitModal(true);
            return true;
        }
        return false;
    };

    // Beforeunload browser listener
    useEffect(() => {
        const handleBeforeUnload = (e: BeforeUnloadEvent) => {
            if (isMidGenerationGuardActive() || checkIsDirty()) {
                e.preventDefault();
                e.returnValue = '';
            }
        };
        window.addEventListener('beforeunload', handleBeforeUnload);
        return () => window.removeEventListener('beforeunload', handleBeforeUnload);
    }, [questions, artifactState.activeArtifact, loadedInitialTitle, loadedInitialDescription, isGenerating, isSelfHealing]);

    // Navigation and link click interception for Studio dirty state
    useEffect(() => {
        const handleGlobalClick = (e: MouseEvent) => {
            if (showGenerationExitModal || showSaveExitModal || isSavingExit || isExitingRef.current) return;

            const anchor = (e.target as HTMLElement).closest('a');
            if (!anchor) return;

            const href = anchor.getAttribute('href');
            if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;

            try {
                const targetUrl = new URL(anchor.href, window.location.origin);
                // If destination is the same Studio page, allow it
                if (targetUrl.pathname === window.location.pathname && targetUrl.search === window.location.search) {
                    return;
                }

                const targetPath = targetUrl.pathname + targetUrl.search + targetUrl.hash;
                if (isMidGenerationGuardActive()) {
                    e.preventDefault();
                    e.stopPropagation();
                    promptExit(targetPath);
                    return;
                }

                if (checkIsDirty()) {
                    e.preventDefault();
                    e.stopPropagation();
                    promptExit(targetPath);
                }
            } catch {
                // Ignore URL parsing errors
            }
        };

        const handleCustomExit = (e: Event) => {
            const ce = e as CustomEvent<{ to: string; onAllow?: () => void }>;
            const targetPath = ce.detail?.to;
            if (isMidGenerationGuardActive()) {
                ce.preventDefault();
                promptExit(targetPath);
            } else if (checkIsDirty()) {
                ce.preventDefault();
                promptExit(targetPath);
            } else {
                ce.detail?.onAllow?.();
            }
        };

        const handlePopState = () => {
            const defaultExitPath = isDemo ? '/teacher/demo/assignments' : '/teacher/assignments';
            if (isMidGenerationGuardActive()) {
                window.history.pushState(null, '', window.location.href);
                promptExit(defaultExitPath);
                return;
            }

            if (checkIsDirty()) {
                window.history.pushState(null, '', window.location.href);
                promptExit(defaultExitPath);
            }
        };

        document.addEventListener('click', handleGlobalClick, true);
        window.addEventListener('elora-intercept-studio-exit', handleCustomExit);
        window.addEventListener('popstate', handlePopState);

        return () => {
            document.removeEventListener('click', handleGlobalClick, true);
            window.removeEventListener('elora-intercept-studio-exit', handleCustomExit);
            window.removeEventListener('popstate', handlePopState);
        };
    }, [questions, artifactState.activeArtifact, loadedInitialTitle, loadedInitialDescription, showGenerationExitModal, showSaveExitModal, isSavingExit, isGenerating, isSelfHealing]);

    const handleBack = (currentData?: { questions: GeneratedQuestion[]; title: string; description: string }) => {
        const defaultExitPath = isDemo ? '/teacher/demo/assignments' : '/teacher/assignments';
        const isBlocked = promptExit(defaultExitPath, currentData);
        if (!isBlocked) {
            navigate(defaultExitPath);
        }
    };

    const handleSaveAndExit = async () => {
        if (isSavingExit || isPublishingLockRef.current) return;

        if (isGenerating || isSelfHealing) {
            toast.error('Please wait for generation to finish before saving.');
            return;
        }

        setIsSavingExit(true);

        try {
            const dataToSave = exitPendingDataRef.current || {
                questions,
                title: loadedInitialTitle || safeIntent || 'Untitled Assignment',
                description: loadedInitialDescription || '',
            };
            const currentArtifactHtml = latestArtifactRef.current || artifactStateRef.current.activeArtifact || artifactState.activeArtifact || null;
            const targetClassId = urlClassId || existingClassId || resolvedClassId || null;
            const effectiveDueDate = existingDueDate || new Date(Date.now() + 86400000).toISOString();
            const effectiveRewardXp = rewardXpParam ? parseInt(rewardXpParam, 10) : (existingRewardXp ?? 100);
            const effectiveRewardBadge = rewardBadgeParam || existingRewardBadge || 'Scholar';
            const baseMode = existingAssignmentMode || activeAssignmentMode;

            const safeMode: AssignmentMode =
                (baseMode === 'gamified' ||
                 baseMode === 'hybrid' ||
                 baseMode === 'standard' ||
                 baseMode === 'questions')
                    ? (baseMode === 'questions' ? 'standard' : baseMode as AssignmentMode)
                    : 'standard';

            const payload = {
                title: dataToSave.title || 'Untitled Assignment',
                assignmentMode: safeMode,
                class_id: targetClassId,
                classId: targetClassId,
                targetClassId: targetClassId,
                subjectName: safeSubjectName,
                studentId: studentIdParam || null,
                dueDate: effectiveDueDate,
                status: (currentAssignmentStatusRef.current || 'draft') as 'draft' | 'published',
                type: 'ASSIGNMENT',
                description: dataToSave.description || '',
                questions: dataToSave.questions || [],
                artifactHtml: (safeMode === 'hybrid' || safeMode === 'gamified') ? currentArtifactHtml : null,
                reward_xp: effectiveRewardXp,
                reward_badge: effectiveRewardBadge,
                createdAt: new Date().toISOString(),
            };

            if (activeAssignmentId) {
                const updateRes = await updateAssignment(activeAssignmentId, {
                    ...payload,
                    expectedRevision: baseRevision,
                });
                if (updateRes.revision) {
                    setBaseRevision(updateRes.revision);
                }
            } else {
                const newId = `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
                const createRes = await createAssignment({
                    ...payload,
                    id: newId,
                });
                const createdData = createRes?.data || createRes;
                if (createdData?.id) {
                    setActiveAssignmentId(createdData.id);
                    setBaseRevision(Number(createdData.revision ?? 1));
                }
            }

            savedBaselineRef.current = {
                title: payload.title,
                description: payload.description,
                questions: payload.questions,
                artifactHtml: payload.artifactHtml,
            };

            // Mark explicitly saved so exit cleanup can NEVER delete this assignment
            isExplicitlySavedOrPublishedRef.current = true;
            sessionGeneratedAssignmentIdRef.current = null;

            // Clear local draft upon confirmed successful backend save
            try {
                assignmentDraftService.clearDraft({
                    userId: currentUser?.id,
                    classId: resolvedClassId,
                    topic: safeIntent,
                });
                if (activeAssignmentId) {
                    assignmentDraftService.clearDraftsForAssignment(activeAssignmentId);
                }
            } catch (clearErr) {
                console.warn('[AssignmentStudioPage] Error clearing draft after save:', clearErr);
            }

            const destination = targetNavigatePathRef.current || (isDemo ? '/teacher/demo/assignments' : '/teacher/assignments');
            targetNavigatePathRef.current = null;
            toast.success('Assignment saved ✨');
            setShowSaveExitModal(false);
            navigate(destination);
        } catch (error: any) {
            console.error("Save & Exit failed:", error);
            if (error instanceof AssignmentConflictError) {
                setShowSaveExitModal(false);
                setConflictNotice(error.conflict);
                toast.error("Version conflict detected. Another session modified this assignment.");
            } else {
                toast.error("Failed to save assignment: " + (error?.message || "Please check your connection and retry."));
            }
        } finally {
            setIsSavingExit(false);
        }
    };

    const handleExitWithoutSaving = async () => {
        if (isExitingRef.current) return;
        isExitingRef.current = true;

        // Invalidate all in-flight and future generation callbacks
        generationSessionIdRef.current++;
        isGenerationInProgressRef.current = false;

        // Safely abort in-flight generation if running
        if (activeAbortControllerRef.current) {
            activeAbortControllerRef.current.abort();
            activeAbortControllerRef.current = null;
        }

        // Determine which ID to delete: ONLY a session-generated draft in a new creation session
        // that has not been explicitly saved or published.
        const idToDelete = (!isExplicitlySavedOrPublishedRef.current && isNewCreationSessionRef.current)
            ? sessionGeneratedAssignmentIdRef.current
            : null;

        // Reset ref immediately to prevent any double-deletion
        sessionGeneratedAssignmentIdRef.current = null;

        // Discard only the current unsaved Studio changes/draft for this editing session
        try {
            assignmentDraftService.clearDraft({
                userId: currentUser?.id,
                classId: resolvedClassId,
                topic: safeIntent,
            });
            if (activeAssignmentId) {
                assignmentDraftService.clearDraftsForAssignment(activeAssignmentId);
            }

            if (idToDelete) {
                console.log('[AssignmentStudioPage] Safely deleting session-generated draft:', idToDelete);
                await deleteAssignment(idToDelete);
            }
        } catch (e) {
            console.warn('[AssignmentStudioPage] Error clearing local draft on exit without saving:', e);
        }

        const destination = targetNavigatePathRef.current || (isDemo ? '/teacher/demo/assignments' : '/teacher/assignments');
        targetNavigatePathRef.current = null;
        setShowSaveExitModal(false);
        setShowGenerationExitModal(false);
        navigate(destination);
    };

    const handleStayGeneration = () => {
        targetNavigatePathRef.current = null;
        setShowGenerationExitModal(false);
    };

    const handleCancelExit = () => {
        targetNavigatePathRef.current = null;
        setShowSaveExitModal(false);
        setShowGenerationExitModal(false);
    };

    const handleSaveDraft = async (customData?: { questions: GeneratedQuestion[]; title: string; description: string }) => {
        if (isSavingExit || isPublishingLockRef.current) return;

        if (isGenerating || isSelfHealing) {
            toast.error('Please wait for generation to finish before saving.');
            return;
        }

        try {
            const dataToSave = customData || exitPendingDataRef.current || {
                questions,
                title: loadedInitialTitle || safeIntent || 'Untitled Assignment',
                description: loadedInitialDescription || '',
            };
            const currentArtifactHtml = latestArtifactRef.current || artifactStateRef.current.activeArtifact || artifactState.activeArtifact || null;
            const targetClassId = urlClassId || existingClassId || resolvedClassId || null;
            const effectiveDueDate = existingDueDate || new Date(Date.now() + 86400000).toISOString();
            const effectiveRewardXp = rewardXpParam ? parseInt(rewardXpParam, 10) : (existingRewardXp ?? 100);
            const effectiveRewardBadge = rewardBadgeParam || existingRewardBadge || 'Scholar';
            const baseMode = existingAssignmentMode || activeAssignmentMode;

            const safeMode: AssignmentMode =
                (baseMode === 'gamified' ||
                 baseMode === 'hybrid' ||
                 baseMode === 'standard' ||
                 baseMode === 'questions')
                    ? (baseMode === 'questions' ? 'standard' : baseMode as AssignmentMode)
                    : 'standard';

            const payload = {
                title: dataToSave.title || 'Untitled Assignment',
                assignmentMode: safeMode,
                class_id: targetClassId,
                classId: targetClassId,
                targetClassId: targetClassId,
                subjectName: safeSubjectName,
                studentId: studentIdParam || null,
                dueDate: effectiveDueDate,
                status: (currentAssignmentStatusRef.current || 'draft') as 'draft' | 'published',
                type: 'ASSIGNMENT',
                description: dataToSave.description || '',
                questions: dataToSave.questions || [],
                artifactHtml: (safeMode === 'hybrid' || safeMode === 'gamified') ? currentArtifactHtml : null,
                reward_xp: effectiveRewardXp,
                reward_badge: effectiveRewardBadge,
                createdAt: new Date().toISOString(),
            };

            if (activeAssignmentId) {
                const updateRes = await updateAssignment(activeAssignmentId, {
                    ...payload,
                    expectedRevision: baseRevision,
                });
                if (updateRes.revision) {
                    setBaseRevision(updateRes.revision);
                }
            } else {
                const newId = `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
                const createRes = await createAssignment({
                    ...payload,
                    id: newId,
                });
                const createdData = createRes?.data || createRes;
                if (createdData?.id) {
                    setActiveAssignmentId(createdData.id);
                    setBaseRevision(Number(createdData.revision ?? 1));
                }
            }

            savedBaselineRef.current = {
                title: payload.title,
                description: payload.description,
                questions: payload.questions,
                artifactHtml: payload.artifactHtml,
            };

            isExplicitlySavedOrPublishedRef.current = true;
            sessionGeneratedAssignmentIdRef.current = null;
            toast.success('Assignment draft saved ✨');
        } catch (error: any) {
            console.error('Save Draft failed:', error);
            toast.error('Failed to save draft: ' + (error?.message || 'Please try again.'));
        }
    };

    const handlePublish = (finalQuestions: GeneratedQuestion[], finalTitle: string, finalDescription: string) => {
        if (isPublishingLockRef.current || isPublishing || isGenerating || isSelfHealing) {
            toast.error('Please wait for generation or current publish to finish.');
            return;
        }
        setPublishData({ questions: finalQuestions, title: finalTitle, description: finalDescription });
        setShowPublishModal(true);
    };

    const executePublish = async (overrideExpectedRevision?: number, forceNewRecord = false) => {
        // 1. Synchronous mutex check
        if (isPublishingLockRef.current || isPublishing || isGenerating || isSelfHealing || !publishData) {
            return;
        }
        isPublishingLockRef.current = true;
        setIsPublishing(true);

        try {
            const targetClassId = urlClassId || existingClassId || resolvedClassId || null;
            const currentArtifactHtml = artifactStateRef.current.activeArtifact || artifactState.activeArtifact || null;
            const effectiveDueDate = existingDueDate || new Date(Date.now() + 86400000).toISOString();
            const effectiveRewardXp = rewardXpParam ? parseInt(rewardXpParam, 10) : (existingRewardXp ?? 100);
            const effectiveRewardBadge = rewardBadgeParam || existingRewardBadge || 'Scholar';
            const baseMode = existingAssignmentMode || activeAssignmentMode;

            const safeMode: AssignmentMode =
                (baseMode === 'gamified' ||
                 baseMode === 'hybrid' ||
                 baseMode === 'standard' ||
                 baseMode === 'questions')
                    ? (baseMode === 'questions' ? 'standard' : baseMode as AssignmentMode)
                    : 'standard';

            const payload = {
                title: publishData.title || 'Untitled Assignment',
                assignmentMode: safeMode,
                class_id: targetClassId,
                classId: targetClassId,
                targetClassId: targetClassId,
                subjectName: safeSubjectName,
                studentId: studentIdParam || null,
                dueDate: effectiveDueDate,
                status: 'published' as const,
                type: 'ASSIGNMENT',
                description: publishData.description || '',
                questions: publishData?.questions || [],
                artifactHtml: (safeMode === 'hybrid' || safeMode === 'gamified') ? currentArtifactHtml : null,
                reward_xp: effectiveRewardXp,
                reward_badge: effectiveRewardBadge,
                createdAt: new Date().toISOString(),
            };
            
            console.log("🚨 REAL FRONTEND SENDING:", payload);

            if (activeAssignmentId && !forceNewRecord) {
                const expectedRev = overrideExpectedRevision !== undefined ? overrideExpectedRevision : baseRevision;
                const updateRes = await updateAssignment(activeAssignmentId, {
                    ...payload,
                    expectedRevision: expectedRev,
                });
                if (updateRes.revision) {
                    setBaseRevision(updateRes.revision);
                }
            } else {
                const newId = `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
                const createRes = await createAssignment({
                    ...payload,
                    id: newId,
                });
                const createdData = createRes?.data || createRes;
                if (createdData?.id) {
                    setActiveAssignmentId(createdData.id);
                    setBaseRevision(Number(createdData.revision ?? 1));
                }
            }

            // Mark explicitly published so exit cleanup can NEVER delete this assignment
            isExplicitlySavedOrPublishedRef.current = true;
            sessionGeneratedAssignmentIdRef.current = null;

            // Clear draft ONLY upon confirmed successful backend save
            assignmentDraftService.clearDraft({
                userId: currentUser?.id,
                classId: resolvedClassId,
                topic: safeIntent,
            });

            // UI polish delay
            await new Promise(resolve => setTimeout(resolve, 800));

            setPublishSuccess(true);

            setTimeout(() => {
                navigate(isDemo ? '/teacher/demo/assignments' : '/teacher/assignments');
            }, 600);
        } catch (error: any) {
            console.error("🚨 PUBLISH FAILED:", error);
            if (error instanceof AssignmentConflictError) {
                setShowPublishModal(false);
                setConflictNotice(error.conflict);
                toast.error("Version conflict detected. Another session modified this assignment.");
            } else {
                toast.error("Failed to publish assignment: " + (error?.message || "Please check your connection and retry."));
            }
        } finally {
            isPublishingLockRef.current = false;
            setIsPublishing(false);
        }
    };

    const handleReloadLatest = async () => {
        const targetId = activeAssignmentId || conflictNotice?.id;
        if (!targetId) return;
        try {
            const latest = await getAssignmentById(targetId);
            if (latest) {
                if (Array.isArray(latest.questions)) {
                    setQuestions(latest.questions);
                }
                if (latest.artifactHtml) {
                    artifactStateRef.current.setActiveArtifact(latest.artifactHtml);
                }
                const newRev = Number(latest.revision ?? (conflictNotice?.currentServerRevision ?? (baseRevision + 1)));
                setBaseRevision(newRev);
                setConflictNotice(null);
                setStaleTabWarning(null);
                toast.success(`Loaded latest version from server (Rev ${newRev}) ✨`);
            }
        } catch (e: any) {
            toast.error('Failed to load latest assignment: ' + e?.message);
        }
    };

    const handlePromptOverwriteServer = async () => {
        const targetId = activeAssignmentId || conflictNotice?.id;
        if (!targetId) return;
        setIsFetchingServerState(true);
        try {
            const latest = await getAssignmentById(targetId);
            const freshRev = Number(latest?.revision ?? (conflictNotice?.currentServerRevision ?? 1));
            setConflictNotice(prev => prev ? { ...prev, currentServerRevision: freshRev } : null);
            setShowOverwriteConfirm(true);
        } catch (e: any) {
            toast.error('Failed to query current server state: ' + e?.message);
        } finally {
            setIsFetchingServerState(false);
        }
    };

    const handleConfirmOverwriteServer = () => {
        if (!conflictNotice) return;
        const targetRev = conflictNotice.currentServerRevision;
        setBaseRevision(targetRev);
        setShowOverwriteConfirm(false);
        setConflictNotice(null);
        setStaleTabWarning(null);
        setShowPublishModal(false);
        setTimeout(() => {
            executePublish(targetRev);
        }, 50);
    };

    const handleSaveAsFork = () => {
        setActiveAssignmentId(null);
        setBaseRevision(1);
        setConflictNotice(null);
        setStaleTabWarning(null);
        setShowPublishModal(false);
        setTimeout(() => {
            executePublish(undefined, true);
        }, 50);
    };

    return (
        <ArtifactContext.Provider value={artifactState}>
            <div className={`h-full flex flex-col min-h-0 bg-slate-50 ${embeddedInShell ? 'pt-0' : ''}`}>
                {staleTabWarning && (
                    <div className="bg-amber-50 border-b border-amber-200 px-4 py-2.5 flex items-center justify-between text-xs text-amber-800 animate-fadeIn">
                        <div className="flex items-center gap-2">
                            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                            <span>
                                <strong>Warning:</strong> This assignment was updated in another tab (Revision {staleTabWarning.revision}). Your local edits are preserved.
                            </span>
                        </div>
                        <div className="flex items-center gap-2">
                            <button
                                onClick={handleReloadLatest}
                                className="px-2.5 py-1 bg-amber-100 hover:bg-amber-200 text-amber-900 rounded font-medium transition-colors"
                            >
                                Reload Latest
                            </button>
                            <button
                                onClick={() => setStaleTabWarning(null)}
                                className="p-1 text-amber-600 hover:text-amber-800 rounded"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        </div>
                    </div>
                )}

                <AssignmentCanvas
                    intent={safeIntent}
                    className={safeClassName}
                    initialQuestions={questions}
                    initialTitle={loadedInitialTitle || undefined}
                    initialDescription={loadedInitialDescription || undefined}
                    onBack={handleBack}
                    onPublish={handlePublish}
                    isPublishing={isPublishing}
                    isGenerating={isGenerating || isSelfHealing}
                    assignmentMode={(existingAssignmentMode || activeAssignmentMode) as 'hybrid' | 'gamified' | 'questions' | 'standard'}
                    assignmentTargetClass={resolvedClassName}
                    assignmentObjective={topic}
                    assignmentRewardXp={rewardXpParam ? parseInt(rewardXpParam, 10) : undefined}
                    assignmentRewardBadge={rewardBadgeParam || undefined}
                    onArtifactError={handleArtifactError}
                    pendingCopilotProposal={pendingCopilotProposal}
                    onPendingProposalChange={setPendingCopilotProposal}
                    assignmentStatus={assignmentStatus}
                    isEditingPublished={assignmentStatus === 'published'}
                    onDataChange={(data) => {
                        exitPendingDataRef.current = data;
                    }}
                />

                <AssignmentSaveExitModal
                    isOpen={showSaveExitModal}
                    isSaving={isSavingExit}
                    role="teacher"
                    onClose={handleCancelExit}
                    onSaveAndExit={handleSaveAndExit}
                    onExitWithoutSaving={handleExitWithoutSaving}
                    onDontSave={handleExitWithoutSaving}
                    onCancel={handleCancelExit}
                />

                <AssignmentGenerationExitModal
                    isOpen={showGenerationExitModal}
                    role="teacher"
                    onStay={handleStayGeneration}
                    onLeaveAndDiscard={handleExitWithoutSaving}
                />
                
                {showPublishModal && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm">
                        <div className="bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl p-8 w-full max-w-sm border border-slate-200/60 transform transition-all">
                            {publishSuccess ? (
                                <div className="flex flex-col items-center py-6">
                                    <CheckCircle className="w-16 h-16 text-teal-500 mb-4 animate-[bounce_0.5s_ease-out]" />
                                    <h3 className="text-xl font-bold text-slate-800">
                                        {assignmentStatus === 'published' ? 'Changes Saved Successfully!' : 'Successfully Published!'}
                                    </h3>
                                    <p className="text-slate-500 mt-2 text-center text-sm">
                                        {assignmentStatus === 'published' ? 'Your published assignment has been updated.' : 'Your students have been notified.'}
                                    </p>
                                </div>
                            ) : (
                                <div className="flex flex-col">
                                    <h3 className="text-xl font-bold text-slate-800 mb-2">
                                        {assignmentStatus === 'published' ? 'Save Changes to Published Assignment' : 'Publish to Classroom'}
                                    </h3>
                                    <p className="text-slate-600 mb-6 text-sm">
                                        {assignmentStatus === 'published' ? (
                                            <>You are about to save changes to this published assignment for <span className="font-semibold text-teal-700">{safeClassName}</span>. Students will immediately see the updated content.</>
                                        ) : activeAssignmentMode === 'gamified' ? (
                                            <>You are about to publish an <span className="font-semibold text-teal-700">interactive gamified arcade assignment</span> to <span className="font-semibold text-teal-700">{safeClassName}</span>.</>
                                        ) : (
                                            <>You are about to publish <span className="font-semibold">{publishData?.questions.length}</span> question{publishData?.questions.length !== 1 ? 's' : ''} to <span className="font-semibold text-teal-700">{safeClassName}</span>.</>
                                        )}
                                    </p>
                                    
                                    <div className="flex gap-3 justify-end mt-2">
                                        <button 
                                            onClick={() => setShowPublishModal(false)}
                                            disabled={isPublishing}
                                            className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-medium transition-colors disabled:opacity-50"
                                        >
                                            Cancel
                                        </button>
                                        <button 
                                            onClick={() => executePublish()}
                                            disabled={isPublishing}
                                            className="px-5 py-2 rounded-xl bg-teal-500 hover:bg-teal-600 text-white font-medium shadow-md shadow-teal-500/20 transition-all flex items-center gap-2 disabled:opacity-80"
                                        >
                                            {isPublishing ? (
                                                <>
                                                    <Loader2 className="w-4 h-4 animate-spin" />
                                                    {assignmentStatus === 'published' ? 'Saving...' : 'Publishing...'}
                                                </>
                                            ) : (
                                                assignmentStatus === 'published' ? 'Confirm & Save Changes' : 'Confirm & Publish'
                                            )}
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* ── CONFLICT RESOLUTION MODAL ── */}
                {conflictNotice && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 animate-fadeIn">
                        <div className="bg-white rounded-2xl shadow-2xl p-6 w-full max-w-lg border border-amber-200 flex flex-col gap-4">
                            {showOverwriteConfirm ? (
                                <div className="flex flex-col gap-4 animate-fadeIn">
                                    <div className="flex items-start gap-3">
                                        <div className="p-3 bg-rose-100 text-rose-700 rounded-xl shrink-0">
                                            <AlertTriangle className="w-6 h-6" />
                                        </div>
                                        <div className="flex-1">
                                            <h3 className="text-lg font-bold text-slate-900">Confirm Overwrite (Destructive)</h3>
                                            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                                                This action will permanently replace all questions, instructions, and interactive artifacts on the remote server with your local copy. Any edits made by another session will be overwritten.
                                            </p>
                                            <div className="bg-rose-50 border border-rose-200 rounded-lg p-2.5 mt-3 text-xs text-rose-900 space-y-1">
                                                <div className="flex justify-between">
                                                    <span>Target remote revision to overwrite:</span>
                                                    <span className="font-mono font-bold">Rev {conflictNotice.currentServerRevision}</span>
                                                </div>
                                                <div className="flex justify-between">
                                                    <span>New resulting server revision:</span>
                                                    <span className="font-mono font-bold text-rose-700">Rev {conflictNotice.currentServerRevision + 1}</span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="flex gap-3 justify-end pt-2">
                                        <button
                                            onClick={() => setShowOverwriteConfirm(false)}
                                            className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 text-xs font-medium transition-colors"
                                        >
                                            Back to Options
                                        </button>
                                        <button
                                            onClick={handleConfirmOverwriteServer}
                                            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-md shadow-rose-500/20 transition-all flex items-center gap-1.5"
                                        >
                                            <AlertTriangle className="w-3.5 h-3.5" />
                                            Confirm & Overwrite Server
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <>
                                    <div className="flex items-start gap-3">
                                        <div className="p-3 bg-amber-100 text-amber-700 rounded-xl shrink-0">
                                            <AlertTriangle className="w-6 h-6" />
                                        </div>
                                        <div className="flex-1">
                                            <h3 className="text-lg font-bold text-slate-900">Version Conflict (HTTP 409)</h3>
                                            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                                                This assignment has been modified by another browser tab or teacher session. Your local edits are safely preserved in memory and draft storage.
                                            </p>
                                            <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 mt-3 text-xs text-slate-700 space-y-1">
                                                <div className="flex justify-between">
                                                    <span className="text-slate-500">Your local base revision:</span>
                                                    <span className="font-mono font-bold text-slate-800">Rev {conflictNotice.clientRevision}</span>
                                                </div>
                                                <div className="flex justify-between">
                                                    <span className="text-slate-500">Current server revision:</span>
                                                    <span className="font-mono font-bold text-teal-700">Rev {conflictNotice.currentServerRevision}</span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="text-xs font-medium text-slate-700">Choose how to proceed:</div>

                                    <div className="grid grid-cols-1 gap-2.5">
                                        <button
                                            onClick={handleReloadLatest}
                                            className="flex items-center justify-between p-3 rounded-xl border border-teal-200 bg-teal-50/60 hover:bg-teal-100/70 text-teal-900 transition-colors text-left group"
                                        >
                                            <div className="flex items-center gap-2.5">
                                                <RefreshCw className="w-4 h-4 text-teal-600 group-hover:rotate-180 transition-transform duration-300 shrink-0" />
                                                <div>
                                                    <div className="text-xs font-semibold text-teal-900">Reload Latest Server Version</div>
                                                    <div className="text-[11px] text-teal-700">Discard local draft and load newest server edits (Rev {conflictNotice.currentServerRevision})</div>
                                                </div>
                                            </div>
                                        </button>

                                        <button
                                            onClick={handlePromptOverwriteServer}
                                            disabled={isFetchingServerState}
                                            className="flex items-center justify-between p-3 rounded-xl border border-amber-200 bg-amber-50/60 hover:bg-amber-100/70 text-amber-900 transition-colors text-left disabled:opacity-50"
                                        >
                                            <div className="flex items-center gap-2.5">
                                                {isFetchingServerState ? (
                                                    <Loader2 className="w-4 h-4 text-amber-600 animate-spin shrink-0" />
                                                ) : (
                                                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                                                )}
                                                <div>
                                                    <div className="text-xs font-semibold text-amber-900">Overwrite Server with My Local Changes</div>
                                                    <div className="text-[11px] text-amber-700">Verify latest server revision and explicitly confirm replacement</div>
                                                </div>
                                            </div>
                                        </button>

                                        <button
                                            onClick={handleSaveAsFork}
                                            className="flex items-center justify-between p-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 transition-colors text-left"
                                        >
                                            <div className="flex items-center gap-2.5">
                                                <GitFork className="w-4 h-4 text-indigo-600 shrink-0" />
                                                <div>
                                                    <div className="text-xs font-semibold text-slate-900">Save as New Assignment (Fork)</div>
                                                    <div className="text-[11px] text-slate-600">Preserve both versions by creating a separate new assignment copy</div>
                                                </div>
                                            </div>
                                        </button>
                                    </div>

                                    <div className="flex justify-end pt-2">
                                        <button
                                            onClick={() => setConflictNotice(null)}
                                            className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 text-xs font-medium transition-colors"
                                        >
                                            Keep Local Draft & Close
                                        </button>
                                    </div>
                                </>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </ArtifactContext.Provider>
    );
}



