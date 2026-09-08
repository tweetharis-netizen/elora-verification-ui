import React, { useState, useRef, useEffect, useMemo } from 'react';
import { 
    Sparkles, 
    ArrowLeft, 
    Send, 
    Play, 
    Type, 
    Settings2, 
    GripVertical, 
    CheckCircle2, 
    ChevronRight, 
    Check, 
    Pencil, 
    ThumbsUp, 
    ThumbsDown, 
    X, 
    AlertTriangle, 
    RotateCcw,
    RefreshCw,
    HelpCircle
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import TextareaAutosize from 'react-textarea-autosize';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { GeneratedQuestion } from '../../services/assignmentGenerator';
import { normalizeGeneratedQuestions, mergeNormalizedQuestion } from '../../utils/questionNormalizer';
import { callEloraCopilot } from '../../lib/api/eloraCopilotClient';
import { parseStudioStreamChunk, extractArtifact } from '../../lib/llm/studioStreamParser';
import * as dataService from '../../services/dataService';
import { useAuth } from '../../auth/AuthContext';
import { LibraryMCQ } from '../ui/LibraryMCQ';
import { useArtifact } from '../Copilot/CopilotShared';
import { InteractiveCanvas } from '../Copilot/InteractiveCanvas';
import { API_BASE } from '../../config/api';
import { buildGamifiedAssignmentPrompt } from '../../lib/llm/gamifiedPrompt';
import { selectGameArchetype } from '../../lib/llm/gamifiedGameArchetypes';
import {
    classifyStudioCopilotIntent,
    buildStudioCopilotSystemPrompt,
    type StudioCopilotIntentDecision,
} from '../../lib/llm/studioCopilotIntent';
import { detectCopilotIntent } from '../../services/copilotIntentService';
import { buildAssignmentCopilotContext, buildAdaptiveAssignmentContext, serializeAssignmentCopilotContext } from '../../services/assignmentCopilotContext';
import { validateCopilotAssignmentResponse } from '../../services/copilotAssignmentResponseValidator';
import { createAssignmentEditProposal } from '../../services/copilotAssignmentProposalService';
import { generateAssignmentActions } from '../../services/copilotAssignmentActionGenerationService';
import { resolveNluIntent } from '../../services/copilotNluIntentResolver';
import { runAssignmentFeedback } from '../../services/copilotAssignmentFeedbackService';
import { getContextualSuggestions, getAdaptiveSuggestions } from '../../services/copilotContextualSuggestionService';
import { describeAssignmentActions } from '../../services/assignmentActionDescriptionService';
import { getActionPreviewTags, computeActionPreviewMetrics } from '../../services/copilotActionPreviewService';
import { createHistoryEntry, pushHistory, popHistory, canUndo, getLatestHistoryEntry } from '../../services/copilotHistoryService';
import type { AssignmentEditProposal, AssignmentEditHistoryEntry } from '../../services/copilotAssignmentTypes';
import {
    createInitialConversationMemory,
    updateMemoryOnApply,
    updateMemoryOnReject,
    updateMemoryOnPendingProposal,
    updateMemoryOnResponseMode,
    updateMemoryOnReview,
    type CopilotConversationMemory,
} from '../../services/copilotConversationMemory';
import { reviewAssignment, reviewQuestion } from '../../services/copilotAssignmentReviewEngine';
import { assignmentDraftService } from '../../services/assignmentDraftService';
import { EloraBuilderAnimation } from './EloraBuilderAnimation';

export interface CopilotChatMessage {
    role: 'user' | 'assistant';
    content: string;
    options?: string[];
    gameUpdated?: boolean;
    isError?: boolean;
}

interface AssignmentCanvasProps {
    intent: string;
    className: string;
    initialQuestions: GeneratedQuestion[];
    initialTitle?: string;
    initialDescription?: string;
    onBack: (currentData?: { questions: GeneratedQuestion[], title: string, description: string }) => void;
    onPublish: (questions: GeneratedQuestion[], title: string, description: string) => void;
    isPublishing?: boolean;
    isGenerating?: boolean;
    // Assignment wizard context — used to inject mode-specific directives
    assignmentMode?: 'hybrid' | 'gamified' | 'questions' | 'standard';
    assignmentTargetClass?: string;
    assignmentObjective?: string;
    assignmentRewardXp?: number;
    assignmentRewardBadge?: string;
    onArtifactError?: (errorPayload: { msg: string, line: any, stack: string, errorCategory?: string, isRecoverable?: boolean }) => void;
    pendingCopilotProposal?: AssignmentEditProposal | null;
    onPendingProposalChange?: (proposal: AssignmentEditProposal | null) => void;
    games?: GameInstance[];
    onGameClose?: (gameId: string) => void;
    onGameMinimize?: (gameId: string) => void;
    onGameRestore?: (gameId: string) => void;
}

export interface GameInstance {
    id: string;
    title?: string;
    code: string;
    isBuilding?: boolean;
}

export const AssignmentCanvas: React.FC<AssignmentCanvasProps> = ({
    intent,
    className,
    initialQuestions,
    initialTitle,
    initialDescription,
    onBack,
    onPublish,
    isPublishing = false,
    isGenerating = false,
    assignmentMode,
    assignmentTargetClass,
    assignmentObjective,
    assignmentRewardXp,
    assignmentRewardBadge,
    onArtifactError,
    pendingCopilotProposal,
    onPendingProposalChange,
    games: customGames,
    onGameClose,
    onGameMinimize,
    onGameRestore,
}) => {
    const [title, setTitle] = useState(initialTitle || intent || 'Untitled Assignment');
    const [description, setDescription] = useState(initialDescription || '');
    const [questions, setQuestions] = useState<GeneratedQuestion[]>(initialQuestions);

    useEffect(() => {
        if (initialTitle) {
            setTitle(initialTitle);
        }
    }, [initialTitle]);

    useEffect(() => {
        if (initialDescription !== undefined) {
            setDescription(initialDescription);
        }
    }, [initialDescription]);

    const [localProposal, setLocalProposal] = useState<AssignmentEditProposal | null>(null);
    const [undoHistory, setUndoHistory] = useState<AssignmentEditHistoryEntry[]>([]);
    const activeProposal = pendingCopilotProposal !== undefined ? pendingCopilotProposal : localProposal;
    const conversationMemoryRef = useRef<CopilotConversationMemory>(createInitialConversationMemory());
    const assignmentRevisionRef = useRef<number>(0);

    const setProposal = (p: AssignmentEditProposal | null) => {
        setLocalProposal(p);
        conversationMemoryRef.current = updateMemoryOnPendingProposal(
            conversationMemoryRef.current,
            p ? p.summary : null
        );
        if (onPendingProposalChange) {
            onPendingProposalChange(p);
        }
    };

    const handleApplyProposal = (proposalToApply: AssignmentEditProposal) => {
        if (!proposalToApply || !proposalToApply.after) return;

        // Staleness guard: check if assignment was mutated since proposal creation
        if (
            typeof proposalToApply.assignmentRevisionAtCreation === 'number' &&
            proposalToApply.assignmentRevisionAtCreation !== assignmentRevisionRef.current
        ) {
            setProposal(null);
            conversationMemoryRef.current = updateMemoryOnReject(
                conversationMemoryRef.current,
                'Proposal expired due to assignment modification'
            );
            setMessages(prev => [...prev, {
                role: 'assistant',
                content: 'This proposed change is no longer valid because the assignment was modified since it was created. Please make your request again.',
                isError: true,
            }]);
            return;
        }

        // Capture previous snapshot for local undo history
        const beforeSnapshot = {
            id: proposalToApply.before?.id || null,
            title,
            description,
            questions: JSON.parse(JSON.stringify(questions)),
            subject: className,
            subjectName: className,
            assignmentMode: (assignmentMode as any) || 'standard',
            revision: (proposalToApply.before as any)?.revision || 1,
            createdAt: (proposalToApply.before as any)?.createdAt || new Date().toISOString(),
            dueDate: (proposalToApply.before as any)?.dueDate || null,
            status: 'draft',
        };

        const historyEntry = createHistoryEntry({
            summary: proposalToApply.summary,
            actions: proposalToApply.actions,
            before: beforeSnapshot as any,
            after: proposalToApply.after,
        });
        setUndoHistory(prev => pushHistory(prev, historyEntry));
        conversationMemoryRef.current = updateMemoryOnApply(conversationMemoryRef.current, historyEntry);
        assignmentRevisionRef.current += 1;

        const applied = proposalToApply.after;
        if (Array.isArray(applied.questions)) {
            setQuestions(applied.questions);
        }
        if (applied.title) {
            setTitle(applied.title);
        }
        if (applied.description !== undefined) {
            setDescription(applied.description);
        }

        try {
            assignmentDraftService.saveDraft({
                draftId: `draft-${className}-${intent}`,
                assignmentId: applied.id || null,
                baseRevision: applied.revision || 1,
                userId: currentUser?.id || null,
                targetClassId: null,
                className: className,
                subjectName: applied.subjectName || (applied as any).subject || 'General',
                topic: intent,
                title: applied.title || title,
                description: applied.description || description,
                questions: applied.questions,
                artifactHtml: artifactCtx?.activeArtifact || null,
                assignmentMode: (assignmentMode as any) || 'standard',
            });
        } catch (e) {
            console.warn('Draft save notice:', e);
        }

        setProposal(null);
        const actionDescriptions = describeAssignmentActions(proposalToApply.actions, applied.questions as any);
        const actionListText = actionDescriptions.length > 0 ? `\n• ${actionDescriptions.join('\n• ')}` : '';
        setMessages(prev => [...prev, {
            role: 'assistant',
            content: `✓ Applied proposed modifications: ${proposalToApply.summary}${actionListText}`,
            options: ['Undo changes', 'Make it more challenging', 'Add another question', 'Tweak the wording'],
        }]);
    };

    const handleUndoCopilotAction = () => {
        if (!canUndo(undoHistory)) {
            setMessages(prev => [...prev, {
                role: 'assistant',
                content: 'There are no recent Copilot changes to undo.',
            }]);
            return;
        }

        const { updatedHistory, entryToUndo } = popHistory(undoHistory);
        if (!entryToUndo) return;

        const prev = entryToUndo.beforeSnapshot;
        if (Array.isArray(prev.questions)) {
            setQuestions(prev.questions);
        }
        if (prev.title) {
            setTitle(prev.title);
        }
        if (prev.description !== undefined) {
            setDescription(prev.description);
        }

        assignmentRevisionRef.current += 1;
        conversationMemoryRef.current = updateMemoryOnResponseMode(conversationMemoryRef.current, 'UNDO');

        try {
            assignmentDraftService.saveDraft({
                draftId: `draft-${className}-${intent}`,
                assignmentId: prev.id || null,
                baseRevision: prev.revision || 1,
                userId: currentUser?.id || null,
                targetClassId: null,
                className: className,
                subjectName: (prev as any).subjectName || (prev as any).subject || 'General',
                topic: intent,
                title: prev.title || title,
                description: prev.description || description,
                questions: prev.questions,
                artifactHtml: artifactCtx?.activeArtifact || null,
                assignmentMode: (assignmentMode as any) || 'standard',
            });
        } catch (e) {
            console.warn('Draft save notice during undo:', e);
        }

        setUndoHistory(updatedHistory);
        setMessages(prev => [...prev, {
            role: 'assistant',
            content: `↩ Reverted previous modifications: "${entryToUndo.summary}"`,
            options: ['Make question 1 easier', 'Add a multiple choice question', 'Change the title'],
        }]);
    };

    const handleRejectProposal = () => {
        conversationMemoryRef.current = updateMemoryOnReject(
            conversationMemoryRef.current,
            activeProposal?.summary
        );
        setProposal(null);
        setMessages(prev => [...prev, {
            role: 'assistant',
            content: 'Proposal discarded. Your assignment canvas remains untouched.',
        }]);
    };

    useEffect(() => {
        if (Array.isArray(initialQuestions)) {
            setQuestions(initialQuestions);
        }
    }, [initialQuestions]);

    const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
    const [activeQuestionId, setActiveQuestionId] = useState<string | null>(null);
    const activeQuestionIndex = activeQuestionId ? questions.findIndex(q => q.id === activeQuestionId) : -1;
    const [isMutatingQuestionId, setIsMutatingQuestionId] = useState<string | null | 'all'>(null);
    const [messages, setMessages] = useState<CopilotChatMessage[]>([]);
    const [input, setInput] = useState('');
    const [isTyping, setIsTyping] = useState(false);
    const [isCopilotOpen, setIsCopilotOpen] = useState(true);
    const artifactCtx = useArtifact();
    const [isCanvasMinimized, setIsCanvasMinimized] = useState(false);
    // Track if any game is currently in fullscreen expansion mode so outer card constraints are released
    const [maximizedGameId, setMaximizedGameId] = useState<string | null>(null);
    // Per-instance game state: map of gameId -> { isMinimized: boolean, isClosed?: boolean }
    // Critical architecture: Each game instance has its own independent state. We NEVER use a single shared boolean to manage multiple game instances.
    const [gameStates, setGameStates] = useState<Record<string, { isMinimized: boolean; isClosed?: boolean }>>({});

    const effectiveGames = useMemo<GameInstance[]>(() => {
        let list: GameInstance[] = [];
        if (customGames && customGames.length > 0) {
            list = customGames;
        } else if (artifactCtx?.activeArtifact && artifactCtx.activeArtifact.trim().length > 0) {
            list = [{
                id: 'primary-game',
                title: '🎮 Play Test Game',
                code: artifactCtx.activeArtifact,
                isBuilding: artifactCtx.isBuilding
            }];
        }

        // Strict deduplication: ensure no duplicate game IDs or duplicate code bodies are ever rendered
        const seenIds = new Set<string>();
        const seenCodes = new Set<string>();
        return list.filter(game => {
            if (!game || !game.code || !game.code.trim()) return false;
            const codeNorm = game.code.trim();
            const idNorm = (game.id || '').trim();
            if ((idNorm && seenIds.has(idNorm)) || seenCodes.has(codeNorm)) {
                return false;
            }
            if (idNorm) seenIds.add(idNorm);
            seenCodes.add(codeNorm);
            return true;
        });
    }, [customGames, artifactCtx?.activeArtifact, artifactCtx?.isBuilding]);

    const isGameMinimized = (gameId: string): boolean => {
        if (gameStates[gameId]?.isMinimized !== undefined) {
            return Boolean(gameStates[gameId]?.isMinimized);
        }
        if (effectiveGames.length <= 1) {
            return isCanvasMinimized;
        }
        return false;
    };

    const isGameClosed = (gameId: string): boolean => {
        return Boolean(gameStates[gameId]?.isClosed);
    };

    const handleMinimizeGame = (gameId: string) => {
        if (maximizedGameId === gameId) {
            setMaximizedGameId(null);
        }
        setGameStates(prev => ({
            ...prev,
            [gameId]: { ...(prev[gameId] || {}), isMinimized: true }
        }));
        if (effectiveGames.length <= 1) {
            setIsCanvasMinimized(true);
        }
        if (onGameMinimize) onGameMinimize(gameId);
    };

    const handleRestoreGame = (gameId: string) => {
        setGameStates(prev => ({
            ...prev,
            [gameId]: { ...(prev[gameId] || {}), isMinimized: false, isClosed: false }
        }));
        if (effectiveGames.length <= 1) {
            setIsCanvasMinimized(false);
        }
        if (onGameRestore) onGameRestore(gameId);
    };

    const handleCloseGame = (gameId: string) => {
        if (maximizedGameId === gameId) {
            setMaximizedGameId(null);
        }
        setGameStates(prev => ({
            ...prev,
            [gameId]: { ...(prev[gameId] || {}), isMinimized: true, isClosed: true }
        }));
        if (effectiveGames.length <= 1) {
            setIsCanvasMinimized(true);
        }
        if (onGameClose) onGameClose(gameId);
    };

    // Auto-restore canvas when Copilot generates or updates artifact code
    useEffect(() => {
        if (artifactCtx?.activeArtifact) {
            setIsCanvasMinimized(false);
            setGameStates(prev => {
                const next = { ...prev };
                for (const k of Object.keys(next)) {
                    next[k] = { ...next[k], isMinimized: false, isClosed: false };
                }
                return next;
            });
        }
    }, [artifactCtx?.activeArtifact]);

    const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
    const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
    const messagesEndRef = useRef<HTMLDivElement>(null);

    // Concurrency & cancellation refs
    const isPublishingClickRef = useRef(false);
    const isSubmittingCopilotRef = useRef(false);
    const copilotAbortControllerRef = useRef<AbortController | null>(null);
    const copilotSessionIdRef = useRef(0);

    // Unmount cleanup
    useEffect(() => {
        return () => {
            if (copilotAbortControllerRef.current) {
                copilotAbortControllerRef.current.abort();
                copilotAbortControllerRef.current = null;
            }
        };
    }, []);

    const { currentUser } = useAuth();
    const role = currentUser?.role || 'teacher';

    const [feedbackGiven, setFeedbackGiven] = useState<number | null>(null);
    const [telemetryBadge, setTelemetryBadge] = useState<string | null>(null);

    const handleTelemetrySync = (data: { score: number; maxScore: number; isComplete: boolean; customEventName?: string }) => {
        console.log('[Assignment Telemetry Synced]:', data);
        const label = data.customEventName ? `🎯 Assessment Data Synced: ${data.customEventName}` : '🎯 Assessment Data Synced';
        setTelemetryBadge(`${label} (${data.score}/${data.maxScore})`);
        setTimeout(() => setTelemetryBadge(null), 4000);
    };

    const submitFeedback = async (score: number) => {
        setFeedbackGiven(score);
        try {
            await fetch(`${API_BASE}/ml/feedback`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    teacherId: currentUser?.id,
                    contextPayload: JSON.stringify({ intent, className }),
                    generatedOutput: JSON.stringify(questions),
                    score
                })
            });
        } catch (e) {
            console.error("Silent fail for ML feedback", e); // Never disrupt the user
        }
    };

    const getThemeClasses = () => {
        // The Assignment Studio is strictly a Teacher tool. We enforce the original Teal theme
        // regardless of any leaked user role state from the global app context.
        return {
            userBubble: 'bg-teal-600 text-white',
            aiBubble: 'bg-slate-50 border-slate-200/60 text-slate-700',
            icons: 'text-teal-600',
            aiBubbleIconBg: 'bg-teal-50 border-teal-100',
            accent: 'bg-teal-600 hover:bg-teal-700 disabled:bg-slate-300',
            option: 'bg-teal-50 text-teal-700 border-teal-100 hover:bg-teal-100',
            inputFocus: 'focus-within:ring-teal-500/20 focus-within:border-teal-400',
            dot: 'bg-teal-400',
            bgGradient: 'from-teal-500/5',
            headerText: 'text-teal-600',
            targetBg: 'bg-teal-50 border-teal-100 text-teal-800'
        };
    };
    const theme = getThemeClasses();

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages, isTyping]);

    const submitPromptText = (promptText: string) => {
        setInput(promptText);
        // Dispatch in next tick so state binds properly
        setTimeout(() => {
            const fakeEvent = { preventDefault: () => {} } as React.FormEvent;
            executeCopilotSubmit(promptText, fakeEvent);
        }, 10);
    };

    const quickReview = useMemo(() => {
        if (!questions || questions.length === 0) return null;
        try {
            const ctx = buildAssignmentCopilotContext({
                title,
                description,
                questions,
                subject: className,
                level: assignmentTargetClass,
                assignmentMode: assignmentMode as any,
            });
            return reviewAssignment(ctx);
        } catch (e) {
            console.warn('Quick review calculation notice:', e);
            return null;
        }
    }, [questions, title, description, className, assignmentTargetClass, assignmentMode]);

    const adaptiveSuggestionsResult = useMemo(() => {
        const isStale = Boolean(
            activeProposal?.assignmentRevisionAtCreation != null &&
            activeProposal.assignmentRevisionAtCreation !== assignmentRevisionRef.current
        );
        return getAdaptiveSuggestions({
            context: buildAssignmentCopilotContext({
                title,
                description,
                questions,
                subject: className,
                level: assignmentTargetClass,
                assignmentMode: assignmentMode as any,
            }),
            activeQuestionPosition: activeQuestionIndex >= 0 ? activeQuestionIndex + 1 : null,
            assignmentMode,
            hasPendingProposal: Boolean(activeProposal),
            isProposalStale: isStale,
            hasActiveReview: messages.some(m => m.content.includes('Assignment review')),
            recommendedTargetLabel: quickReview?.highestPriorityIssue?.affectedQuestionLabels?.[0] || undefined,
            reviewResult: quickReview,
            conversationMemory: conversationMemoryRef.current,
            maxChips: 4,
        });
    }, [questions, title, description, className, assignmentTargetClass, assignmentMode, activeQuestionIndex, activeProposal, messages, quickReview]);

    const handleStopCopilot = () => {
        if (copilotAbortControllerRef.current) {
            copilotAbortControllerRef.current.abort();
            copilotAbortControllerRef.current = null;
        }
        setIsTyping(false);
        setIsMutatingQuestionId(null);
    };

    const handleTriggerReview = () => {
        if (isTyping) return;
        const assignmentContext = buildAssignmentCopilotContext({
            title,
            description,
            questions,
            subject: className,
            level: assignmentTargetClass,
            assignmentMode: assignmentMode as any,
        });
        const reviewResult = reviewAssignment(assignmentContext);

        const strongItems = (reviewResult.strengths && reviewResult.strengths.length > 0)
            ? reviewResult.strengths.slice(0, 2).map(s => `• ${s}`).join('\n')
            : '• Objective alignment\n• Question coverage';

        const issuesToReport = (reviewResult.issues && reviewResult.issues.length > 0)
            ? reviewResult.issues.slice(0, 3)
            : [];

        const worthImproving = issuesToReport.length > 0
            ? issuesToReport.map((iss, idx) => `${idx + 1}. ${iss.title}`).join('\n')
            : 'Assignment looks solid.';

        const topIssue = reviewResult.highestPriorityIssue || issuesToReport[0];
        const topLabel = topIssue?.affectedQuestionLabels?.[0] || (topIssue?.affectedQuestionIds?.[0] ? `Q${questions.findIndex(q => q.id === topIssue.affectedQuestionIds[0]) + 1}` : null);
        const recommendedText = topIssue
            ? `\n\n**Recommended:**\nFix ${topLabel || 'the biggest problem'} first.`
            : '';

        const reviewContent = `**Assignment review**\n\n**Strong:**\n${strongItems}\n\n**Worth improving:**\n${worthImproving}${recommendedText}`;

        setMessages(prev => [...prev, {
            role: 'assistant',
            content: reviewContent,
            options: topIssue
                ? [`Fix ${topLabel || 'biggest issue'}`, 'Review assignment', 'Balance difficulty']
                : ['Review assignment', 'Improve questions'],
        }]);
    };

    const handleCopilotSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        executeCopilotSubmit(input, e);
    };

    const executeCopilotSubmit = async (textToSubmit: string, e?: React.FormEvent) => {
        if (e) e.preventDefault();
        const userMsg = textToSubmit.trim();
        if (!userMsg || isSubmittingCopilotRef.current) return;
        isSubmittingCopilotRef.current = true;

        if (copilotAbortControllerRef.current) {
            copilotAbortControllerRef.current.abort();
        }
        const controller = new AbortController();
        copilotAbortControllerRef.current = controller;
        const sessionId = ++copilotSessionIdRef.current;

        setInput('');
        setLastFailedPrompt(null);
        setMessages(prev => [...prev, { role: 'user', content: userMsg }]);

        // Handle conversational undo request
        const trimmedMsg = userMsg.toLowerCase();
        if (trimmedMsg === 'undo' || trimmedMsg === 'undo changes' || trimmedMsg === 'undo last change' || trimmedMsg === 'revert' || trimmedMsg === 'revert changes') {
            isSubmittingCopilotRef.current = false;
            handleUndoCopilotAction();
            return;
        }

        setIsTyping(true);

        // Classify intent deterministically
        const archetypeDecision = selectGameArchetype({
            learningObjective: assignmentObjective || intent,
            targetClass: assignmentTargetClass || className,
        });

        const intentDecision = classifyStudioCopilotIntent(userMsg, {
            assignmentMode,
            hasActiveArtifact: Boolean(artifactCtx?.activeArtifact),
            currentArchetype: archetypeDecision.archetype,
            learningObjective: assignmentObjective || intent,
            targetClass: assignmentTargetClass || className,
        });

        // Build mode-specific directive prefix for the system prompt
        const modeContext = [
            assignmentTargetClass ? `Target Class: "${assignmentTargetClass}"` : (className ? `Target Class: "${className}"` : ''),
            (assignmentObjective || intent) ? `Learning Objective: "${assignmentObjective || intent}"` : '',
            assignmentRewardXp ? `XP Reward: ${assignmentRewardXp} XP` : '',
            assignmentRewardBadge ? `Completion Badge: ${assignmentRewardBadge}` : '',
        ].filter(Boolean).join('\n');

        let modeDirective = '';
        if (assignmentMode === 'gamified') {
            modeDirective = buildGamifiedAssignmentPrompt({
                targetClass: assignmentTargetClass || className,
                learningObjective: assignmentObjective || intent,
                topic: assignmentObjective || intent,
                rewardXp: assignmentRewardXp,
                rewardBadge: assignmentRewardBadge,
                isModification: true,
                archetypeDecision: intentDecision.intent === 'mechanic_change' && intentDecision.requestedArchetype
                    ? selectGameArchetype({ learningObjective: userMsg })
                    : archetypeDecision,
            });
        } else if (assignmentMode === 'hybrid') {
            modeDirective = `\n<Hybrid_Assignment_Directive>\nHYBRID MODE: ${modeContext}\nGenerate BOTH: (1) an interactive HTML5 simulation in a \`\`\`artifact block, then (2) 3-4 reflection questions referencing what the student experienced in the simulation. Clearly label section "## 📝 Reflection Questions".\n</Hybrid_Assignment_Directive>\n`;
        } else if (assignmentMode === 'questions' || assignmentMode === 'standard') {
            modeDirective = `\n<Standard_Assignment_Directive>\nSTANDARD QUESTIONS MODE: ${modeContext}\nGenerate a structured Markdown assessment ONLY. Output: Part A (Multiple Choice), Part B (Short Answer), Part C (Conceptual Analysis), Grading Rubric, Step-by-Step Answer Key. FORBIDDEN: Do NOT generate a \`\`\`artifact block or any HTML/JS code.\n</Standard_Assignment_Directive>\n`;
        }

        try {
            let systemPrompt = '';
            if (activeQuestionId) {
                const targetQ = questions.find(q => q.id === activeQuestionId);
                systemPrompt = modeDirective + '\n' + buildStudioCopilotSystemPrompt({
                    intentDecision,
                    assignmentMode,
                    targetClass: className,
                    learningObjective: intent,
                    activeArtifact: artifactCtx?.activeArtifact || null,
                    currentQuestions: questions,
                    activeQuestionId,
                    archetypeDecision,
                    userMessage: userMsg,
                }) + `\nTarget Question (ID: ${activeQuestionId}):\n${JSON.stringify(targetQ, null, 2)}`;
                setIsMutatingQuestionId(activeQuestionId);
            } else if (assignmentMode === 'gamified') {
                systemPrompt = modeDirective + `\nYou are ELORA Copilot in Assignment Studio for Gamified Arcade Mode.
The teacher is refining this educational game. You can modify both learning content and interactive gameplay:
- NORMAL CONTENT REFINEMENT: Preserve the dominant game archetype and mechanic; update text, content, or questions.
- GAMEPLAY TUNING (e.g. difficulty, scoring, rewards, lives, timer, penalties, feedback, pacing): Preserve the dominant mechanic, but update gameplay parameters, rules, scoring, and feedback logic in the artifact.
- EXPLICIT MECHANIC / ARCHETYPE CHANGE (e.g. change to sorting, matching, timeline, simulation, building, drag-and-drop): Adopt the requested archetype and mechanic, generating the complete updated game.

CRITICAL INSTRUCTIONS:
1. Whenever the teacher requests changes to the game, rules, scoring, difficulty, timers, mechanics, or archetype, you MUST generate and return the complete, updated HTML5 Canvas game inside a single \`\`\`artifact code block.
2. In addition to or enclosing the artifact, provide a clear, helpful confirmation explaining what was adjusted, along with 2-3 suggested follow-up options.

Target Class: "${className}"
Original Objective: "${assignmentObjective || intent}"
Current Artifact Loaded: ${Boolean(artifactCtx?.activeArtifact)}

${buildStudioCopilotSystemPrompt({
    intentDecision,
    assignmentMode,
    targetClass: className,
    learningObjective: assignmentObjective || intent,
    activeArtifact: artifactCtx?.activeArtifact || null,
    currentQuestions: questions,
    activeQuestionId: null,
    archetypeDecision,
    userMessage: userMsg,
})}`;
                setIsMutatingQuestionId(intentDecision.requiresArtifactUpdate ? 'all' : null);
            } else {
                systemPrompt = modeDirective + '\n' + buildStudioCopilotSystemPrompt({
                    intentDecision,
                    assignmentMode,
                    targetClass: className,
                    learningObjective: intent,
                    activeArtifact: null,
                    currentQuestions: questions,
                    activeQuestionId: null,
                    archetypeDecision,
                    userMessage: userMsg,
                });
                setIsMutatingQuestionId('all');
            }

            // ── Phase C: NLU-Driven Routing ─────────────────────────────────────
            // Gamified mode still uses the legacy archetype-driven pipeline for artifact generation.
            // Standard / questions / hybrid modes go through the new NLU router.
            if (assignmentMode !== 'gamified') {
                const activeQuestion = activeQuestionId
                    ? questions.find(q => q.id === activeQuestionId)
                    : (activeQuestionIndex >= 0 && activeQuestionIndex < questions.length ? questions[activeQuestionIndex] : undefined);
                const activeQuestionPosition = activeQuestion
                    ? questions.findIndex(q => q.id === activeQuestion.id) + 1
                    : null;

                const selectedQuestionOpt = activeQuestion ? {
                    id: activeQuestion.id,
                    position: activeQuestionPosition || 1,
                    text: activeQuestion.question || (activeQuestion as any).questionText || '',
                    type: activeQuestion.type,
                    concept: (activeQuestion as any).concept || (activeQuestion as any).targetConcept,
                } : undefined;

                const recentRepairsOpt = undoHistory.slice(-2).map(h => h.summary);

                const assignmentContext = buildAssignmentCopilotContext({
                    title,
                    description,
                    questions,
                    subject: className,
                    level: assignmentTargetClass,
                    assignmentMode: assignmentMode as any,
                }, {
                    selectedQuestion: selectedQuestionOpt,
                    reviewResult: quickReview || undefined,
                    recentRepairs: recentRepairsOpt,
                });

                // Step 1: NLU intent resolution (fast LLM call)
                const nluResolution = await resolveNluIntent({
                    message: userMsg,
                    context: assignmentContext,
                    activeQuestionPosition: activeQuestionPosition || null,
                    conversationMemory: conversationMemoryRef.current,
                    signal: controller.signal,
                });

                if (copilotSessionIdRef.current !== sessionId) return;
                if (controller.signal.aborted) return;

                // Step 2: Route on resolution
                if (nluResolution.status === 'clarification_needed') {
                    conversationMemoryRef.current = updateMemoryOnResponseMode(conversationMemoryRef.current, 'CLARIFICATION');
                    // Show clarification UI — do NOT mutate state
                    setMessages(prev => [...prev, {
                        role: 'assistant',
                        content: nluResolution.question,
                        options: nluResolution.chips,
                    }]);
                    return;
                }

                if (nluResolution.status === 'undo') {
                    handleUndoCopilotAction();
                    return;
                }

                if (nluResolution.status === 'explain') {
                    conversationMemoryRef.current = updateMemoryOnResponseMode(conversationMemoryRef.current, 'EXPLANATION');

                    // Check if question-targeted explanation (e.g. "Why is Q4 weak?")
                    if (nluResolution.targetQuestionIds && nluResolution.targetQuestionIds.length > 0) {
                        const targetQId = nluResolution.targetQuestionIds[0];
                        const qReview = reviewQuestion(targetQId, assignmentContext);
                        if (qReview) {
                            let content = '';
                            if (qReview.issues.length === 0) {
                                content = `Question ${qReview.questionNumber} looks well-structured with clear wording and validated answers. No quality issues were detected.`;
                            } else {
                                const issueList = qReview.issues.map((iss, i) => `${i + 1}. ${iss.title} — ${iss.description}`).join('\n');
                                const rec = qReview.recommendedAction ? `\n\n**Recommended improvement:** ${qReview.recommendedAction}` : '';
                                content = `Here is why Question ${qReview.questionNumber} was flagged:\n\n${issueList}${rec}`;
                            }
                            setMessages(prev => [...prev, {
                                role: 'assistant',
                                content,
                                options: [`Fix Question ${qReview.questionNumber}`, `Make Question ${qReview.questionNumber} easier`, 'Review my assignment'],
                            }]);
                            return;
                        }
                    }

                    const latestEntry = getLatestHistoryEntry(undoHistory);
                    if (!latestEntry) {
                        setMessages(prev => [...prev, {
                            role: 'assistant',
                            content: 'No modifications have been made to this assignment yet in this session.',
                            options: ['Make question 1 easier', 'Review my assignment', 'Add another question'],
                        }]);
                    } else {
                        const descriptions = describeAssignmentActions(latestEntry.actions, (latestEntry.afterSnapshot?.questions || questions) as any);
                        const explanationLines = descriptions.map(d => `• ${d}`).join('\n');
                        setMessages(prev => [...prev, {
                            role: 'assistant',
                            content: `In the last change ("${latestEntry.summary}"), I made the following modifications:\n\n${explanationLines}`,
                            options: ['Undo that', 'Make question 1 easier', 'Add another question'],
                        }]);
                    }
                    return;
                }

                if (nluResolution.status === 'unsupported') {
                    setMessages(prev => [...prev, {
                        role: 'assistant',
                        content: nluResolution.explanation,
                        options: ['Make questions harder', 'Add explanations', 'Review my assignment'],
                    }]);
                    return;
                }

                if (nluResolution.status === 'analysis') {
                    conversationMemoryRef.current = updateMemoryOnResponseMode(conversationMemoryRef.current, 'ANALYSIS');
                    // Route to the feedback service
                    const currentSnapshot = {
                        id: null,
                        title,
                        description,
                        questions,
                        subject: className,
                        subjectName: className,
                        assignmentMode: (assignmentMode as any) || 'standard',
                        revision: 1,
                        createdAt: new Date().toISOString(),
                        dueDate: null,
                        status: 'draft',
                    };

                    const feedbackResult = await runAssignmentFeedback({
                        message: userMsg,
                        context: assignmentContext,
                        analysisType: nluResolution.analysisType,
                        concept: (nluResolution as any).concept,
                        targetQuestionIds: nluResolution.targetQuestionIds,
                        conversationMemory: conversationMemoryRef.current,
                        currentSnapshot: currentSnapshot as any,
                        signal: controller.signal,
                    });

                    if (copilotSessionIdRef.current !== sessionId) return;
                    if (controller.signal.aborted) return;

                    if (feedbackResult.reviewResult) {
                        conversationMemoryRef.current = updateMemoryOnReview(
                            conversationMemoryRef.current,
                            feedbackResult.reviewResult as any
                        );
                    }

                    if (feedbackResult.proposal) {
                        setProposal(feedbackResult.proposal);
                    }

                    setMessages(prev => [...prev, {
                        role: 'assistant',
                        content: feedbackResult.narrativeMessage,
                        options: feedbackResult.suggestedChips || ['Make specific changes', 'Add explanations', 'Balance the difficulty'],
                    }]);
                    return;
                }

                if (nluResolution.status === 'chat') {
                    conversationMemoryRef.current = updateMemoryOnResponseMode(conversationMemoryRef.current, 'CHAT');
                    // Fall through to generic LLM conversation (handled below)
                } else {
                    conversationMemoryRef.current = updateMemoryOnResponseMode(
                        conversationMemoryRef.current,
                        nluResolution.status === 'correction' ? 'CORRECTION' : 'ACTION'
                    );

                    // status === 'edit' or 'correction' — route to structured action generator
                    const nluInterpretation = nluResolution.status === 'edit' && nluResolution.confidence !== 'high'
                        ? nluResolution.interpretation
                        : undefined;

                    const resolvedGoal = nluResolution.status === 'edit'
                        ? nluResolution.goal
                        : (nluResolution.status === 'correction'
                            ? {
                                requestType: 'CHANGE' as const,
                                scope: 'QUESTION' as const,
                                targetQuestionIds: nluResolution.targetQuestionIds || [],
                                referenceType: 'EXPLICIT' as const,
                              }
                            : null);

                    const adaptiveContext = buildAdaptiveAssignmentContext({
                        title,
                        description,
                        questions,
                        subject: className,
                        level: assignmentTargetClass,
                        assignmentMode: assignmentMode as any,
                    } as any, nluResolution, {
                        selectedQuestion: selectedQuestionOpt,
                        reviewResult: quickReview || undefined,
                        recentRepairs: recentRepairsOpt,
                    });

                    const genResult = await generateAssignmentActions({
                        message: userMsg,
                        context: adaptiveContext,
                        signal: controller.signal,
                        nluInterpretation,
                        activeQuestionPosition: activeQuestionPosition || null,
                        conversationMemory: conversationMemoryRef.current,
                        resolvedGoal,
                        nluConfidence: nluResolution.status === 'edit' ? nluResolution.confidence : undefined,
                    });

                    if (copilotSessionIdRef.current !== sessionId) return;

                    if (genResult.success && genResult.response) {
                        if (genResult.response.actions && genResult.response.actions.length > 0) {
                            const currentSnapshot = {
                                id: null,
                                title,
                                description,
                                questions,
                                subject: className,
                                subjectName: className,
                                assignmentMode: (assignmentMode as any) || 'standard',
                                revision: 1,
                                createdAt: new Date().toISOString(),
                                dueDate: null,
                                status: 'draft',
                            };
                            const proposalResult = createAssignmentEditProposal(
                                currentSnapshot as any,
                                genResult.response,
                                { assignmentRevision: assignmentRevisionRef.current }
                            );
                            if (proposalResult.success === true) {
                                setProposal(proposalResult.proposal);
                                setMessages(prev => [...prev, {
                                    role: 'assistant',
                                    content: genResult.response?.summary || "I've drafted the requested modifications for your review below! ✨",
                                    options: ['Make it more challenging', 'Add another question', 'Tweak the wording', 'Simplify choices'],
                                }]);
                                return; // Proposal staged for teacher approval; do not directly mutate state
                            } else {
                                setLastFailedPrompt(userMsg);
                                const errDetail = proposalResult.error.code === 'QUESTION_NOT_FOUND'
                                    ? 'That question does not exist in this assignment.'
                                    : proposalResult.error.message;
                                setMessages(prev => [...prev, {
                                    role: 'assistant',
                                    content: `I couldn't safely apply those modifications: ${errDetail}`,
                                    isError: true,
                                }]);
                                return;
                            }
                        } else {
                            // Clarification or conversational answer from action generator
                            setMessages(prev => [...prev, {
                                role: 'assistant',
                                content: genResult.clarificationMessage || genResult.response?.message || genResult.response?.summary || "Which part of the assignment would you like to modify?",
                                options: ['Make question 1 easier', 'Make question 2 easier', 'Add another question', 'Review my assignment'],
                            }]);
                            return;
                        }
                    } else if (!genResult.success) {
                        if (controller.signal.aborted) return;
                        setLastFailedPrompt(userMsg);
                        const errText = genResult.error?.code === 'QUESTION_NOT_FOUND' || genResult.error?.code === 'UNKNOWN_QUESTION_REFERENCE'
                            ? 'A referenced question could not be found in this assignment. Your assignment was not modified.'
                            : (genResult.error?.message || "Couldn't complete that change. Your assignment hasn't been modified.");
                        setMessages(prev => [...prev, {
                            role: 'assistant',
                            content: errText,
                            isError: true,
                        }]);
                        return;
                    }
                }
            }

            const conversationHistory = messages.map(m => ({ role: m.role, content: m.content }));
            const res = await callEloraCopilot({
                role: 'teacher',
                useCase: 'teacher_chat',
                messages: [
                    { role: 'system', content: systemPrompt },
                    ...conversationHistory,
                    { role: 'user', content: userMsg }
                ],
                signal: controller.signal
            });

            if (copilotSessionIdRef.current !== sessionId) return;

            // Parse response
            try {
                const extractFromLLM = (rawText: string) => {
                    try {
                        const match = rawText.match(/```(?:json|assignment)?\s*([\s\S]*?)```/i);
                        if (match) {
                            const parsed = JSON.parse(match[1]);
                            return Array.isArray(parsed) ? { updatedQuestions: parsed } : parsed;
                        }
                        
                        // 1. Strip markdown
                        const cleaned = rawText.replace(/```(?:json|assignment)?/gi, '').replace(/```/g, '').trim();
                        
                        // 2. Find the FIRST opening bracket/brace and LAST closing bracket/brace
                        const firstBrace = cleaned.indexOf('{');
                        const firstBracket = cleaned.indexOf('[');
                        
                        // Determine if it's an Object or Array based on which comes first
                        const isObject = firstBrace !== -1 && (firstBracket === -1 || firstBrace < firstBracket);
                        const firstChar = isObject ? '{' : '[';
                        
                        // Find the last corresponding closing character
                        let endIndex = -1;
                        if (isObject) {
                           endIndex = cleaned.lastIndexOf('}');
                        } else {
                           // Search backwards from the end for the array closing bracket, avoiding trailing markdown lists like [Action 1]
                           endIndex = cleaned.lastIndexOf(']');
                           while (endIndex > 0 && cleaned.substring(endIndex - 15, endIndex + 1).includes('Action')) {
                               endIndex = cleaned.lastIndexOf(']', endIndex - 1);
                           }
                        }
                        
                        const startIndex = cleaned.indexOf(firstChar);
                        
                        if (startIndex === -1 || endIndex === -1) throw new Error("No JSON boundaries found");
                        
                        const parsed = JSON.parse(cleaned.substring(startIndex, endIndex + 1));
                        return Array.isArray(parsed) ? { updatedQuestions: parsed } : parsed;
                    } catch (e) {
                        return {
                            reply: rawText || "I couldn't quite parse that update into structured questions, but I'm ready to help! Could you try rephrasing what you'd like changed?",
                            updatedQuestions: []
                        };
                    }
                };
                
                const parsed = extractFromLLM(res);

                // Check for structured ASSIGNMENT_EDIT proposal
                if (parsed && (parsed.mode === 'ASSIGNMENT_EDIT' || (Array.isArray(parsed.actions) && parsed.actions.length > 0))) {
                    const validation = validateCopilotAssignmentResponse(parsed);
                    if (validation.success) {
                        const currentSnapshot = {
                            id: null,
                            title,
                            description,
                            questions,
                            subject: className,
                            subjectName: className,
                            assignmentMode: (assignmentMode as any) || 'standard',
                            revision: 1,
                            createdAt: new Date().toISOString(),
                            dueDate: null,
                            status: 'draft',
                        };
                        const proposalResult = createAssignmentEditProposal(currentSnapshot as any, validation.data);
                        if (proposalResult.success) {
                            setProposal(proposalResult.proposal);
                            setMessages(prev => [...prev, {
                                role: 'assistant',
                                content: validation.data.summary || "I've drafted the requested modifications for your review below! ✨",
                                options: ['Make it more challenging', 'Add another question', 'Tweak the wording', 'Simplify choices'],
                            }]);
                            return; // Proposal staged for teacher approval; do not directly mutate state
                        }
                    }
                }

                // Extract artifact if Copilot returned or modified game code
                const { artifactCode } = parseStudioStreamChunk(res);
                const extractedArtifact = (artifactCode && artifactCode.trim().length > 0)
                    ? artifactCode
                    : extractArtifact(res);

                // Phase 10 Gate: Only apply artifact update when the intent requires it AND valid artifact code is present
                let gameUpdated = false;
                if (intentDecision.requiresArtifactUpdate && artifactCode && artifactCode.trim().length > 0 && artifactCtx) {
                    artifactCtx.setActiveArtifact(artifactCode);
                    artifactCtx.setIsBuilding(false);
                    setIsCanvasMinimized(false);
                    gameUpdated = true;
                } else if (intentDecision.requiresArtifactUpdate && extractedArtifact && extractedArtifact.trim().length > 0 && artifactCtx) {
                    artifactCtx.setActiveArtifact(extractedArtifact);
                    artifactCtx.setIsBuilding(false);
                    setIsCanvasMinimized(false);
                    gameUpdated = true;
                }

                let replyContent = parsed.reply || '';
                if (replyContent.includes('```artifact')) {
                    replyContent = replyContent.replace(/```artifact[\s\S]*?```/gi, '').trim();
                }

                if (replyContent.length > 0) {
                    setMessages(prev => [...prev, {
                        role: 'assistant',
                        content: replyContent,
                        options: parsed.suggestedOptions || (assignmentMode === 'gamified'
                            ? ['Make the game harder', 'Add lives', 'Change scoring', 'Change the game mechanic']
                            : ['Make this easier', 'Add more challenge', 'Improve the explanation', 'Add hints']),
                        gameUpdated,
                    }]);
                } else if (gameUpdated) {
                    setMessages(prev => [...prev, {
                        role: 'assistant',
                        content: "I've updated the interactive game with your requested adjustments! 🎮",
                        options: (assignmentMode === 'gamified'
                            ? ['Make the game harder', 'Add lives', 'Change scoring', 'Change the game mechanic']
                            : ['Make this easier', 'Add more challenge', 'Improve the explanation', 'Add hints']),
                        gameUpdated: true,
                    }]);
                } else {
                    setMessages(prev => [...prev, {
                        role: 'assistant',
                        content: "I've updated the canvas for you! ✨ What else should we tweak?",
                        options: parsed.suggestedOptions || []
                    }]);
                }
                
                if (parsed.updatedQuestions && Array.isArray(parsed.updatedQuestions) && parsed.updatedQuestions.length > 0) {
                    if (activeQuestionId) {
                        const targetUpdate = parsed.updatedQuestions[0];
                        if (targetUpdate) {
                            setQuestions(prev => prev.map(q => q.id === activeQuestionId ? mergeNormalizedQuestion(q, targetUpdate) : q));
                        }
                    } else {
                        setQuestions(prev => normalizeGeneratedQuestions(parsed.updatedQuestions, prev));
                    }
                }
            } catch (err) {
                if (controller.signal.aborted) return;
                console.error("LLM Raw Response Failed to Parse:", res);
                console.error("Parse Error Details:", err);
                setLastFailedPrompt(userMsg);
                setMessages(prev => [...prev, { 
                    role: 'assistant', 
                    content: "Couldn't complete that change. Your assignment hasn't been modified.",
                    isError: true,
                }]);
            }
        } catch (e: any) {
            if (e?.name === 'AbortError') return;
            setLastFailedPrompt(userMsg);
            setMessages(prev => [...prev, { 
                role: 'assistant', 
                content: "Couldn't complete that change. Your assignment hasn't been modified.",
                isError: true,
            }]);
        } finally {
            isSubmittingCopilotRef.current = false;
            setIsTyping(false);
            setIsMutatingQuestionId(null);
        }
    };

    const handleQuestionChange = (id: string, field: keyof GeneratedQuestion, value: any) => {
        setQuestions(prev => prev.map(q => q.id === id ? { ...q, [field]: value } : q));
    };

    return (
        <div className="flex flex-1 min-h-0 h-full max-h-full bg-slate-50 overflow-hidden font-sans">
            {/* Left: Canvas Area */}
            <div className="flex-1 flex flex-col relative min-w-0">
                {/* Hero Header */}
                <div className="h-16 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 flex items-center justify-between sticky top-0 z-10 shrink-0 shadow-xs">
                    <div className="flex items-center gap-4">
                        <button 
                            type="button"
                            onClick={() => onBack({ questions, title, description })} 
                            className="p-2 -ml-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                            aria-label="Back"
                        >
                            <ArrowLeft size={18} />
                        </button>
                        <div className="flex flex-col">
                            <input 
                                value={title}
                                onChange={(e) => setTitle(e.target.value)}
                                className="text-lg font-bold text-slate-800 dark:text-slate-100 bg-transparent border-none focus:outline-none focus:ring-0 p-0 hover:bg-slate-50 dark:hover:bg-slate-800 rounded transition-colors"
                            />
                            <div className="flex items-center gap-3 mt-0.5">
                                <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                                    <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                                        {assignmentMode === 'gamified' ? '🎮 Gamified Arcade' : assignmentMode === 'hybrid' ? '🔀 Visual Hybrid' : '📝 Standard Quiz'}
                                    </span>
                                </div>
                                <span className="bg-teal-50 dark:bg-teal-900/30 text-teal-700 dark:text-teal-400 px-2 py-0.5 rounded uppercase tracking-wider text-[9px] font-bold border border-teal-100 dark:border-teal-800">{className}</span>
                                {assignmentRewardXp && (
                                    <span className="text-[10px] font-bold text-amber-600 dark:text-amber-500 tracking-wider">
                                        +{assignmentRewardXp} XP
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>
                    <div className="flex items-center gap-3">
                        {/* Minimized Game Header Launcher */}
                        {Boolean(artifactCtx?.activeArtifact && artifactCtx.activeArtifact.trim().length > 0) && isCanvasMinimized && (
                            <button
                                type="button"
                                onClick={() => {
                                    setIsCanvasMinimized(false);
                                    setMaximizedGameId(null);
                                    setGameStates(prev => {
                                        const next = { ...prev };
                                        for (const k of Object.keys(next)) {
                                            next[k] = { ...next[k], isMinimized: false, isClosed: false };
                                        }
                                        return next;
                                    });
                                }}
                                aria-label="Resume game"
                                title="Resume game"
                                className="flex items-center gap-2 text-xs font-semibold px-3 py-1.5 rounded-xl border border-teal-200/80 dark:border-teal-800/80 bg-teal-50/90 hover:bg-teal-100 dark:bg-teal-950/70 dark:hover:bg-teal-900/70 text-teal-800 dark:text-teal-200 transition-all shadow-2xs hover:shadow-xs active:scale-95 cursor-pointer focus:outline-none focus:ring-2 focus:ring-teal-500"
                            >
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                <span className="text-xs">🎮</span>
                                <span>Resume Game</span>
                            </button>
                        )}
                        {/* Compact, refined Elora Header Control */}
                        {!isCopilotOpen && (
                            <button
                                type="button"
                                onClick={() => setIsCopilotOpen(true)}
                                aria-label="Open Copilot"
                                title="Open Copilot"
                                className="flex items-center gap-2 text-xs font-medium px-3.5 py-2 rounded-xl border border-slate-200 hover:border-teal-300 dark:border-slate-700 dark:hover:border-teal-700 bg-white hover:bg-teal-50/50 dark:bg-slate-800 dark:hover:bg-slate-800/80 text-slate-700 hover:text-teal-800 dark:text-slate-200 dark:hover:text-teal-200 transition-colors shadow-2xs hover:shadow-xs cursor-pointer active:scale-95"
                            >
                                <Sparkles size={14} className="text-teal-600 dark:text-teal-400" />
                                <span>Ask Elora</span>
                                {activeProposal && (
                                    <span className="w-1.5 h-1.5 rounded-full bg-teal-500" title="1 proposal ready for review" />
                                )}
                            </button>
                        )}
                        <button 
                            onClick={() => {
                                if (isPublishingClickRef.current || isPublishing || isGenerating) return;
                                isPublishingClickRef.current = true;
                                try {
                                    onPublish(questions, title, description);
                                } finally {
                                    setTimeout(() => { isPublishingClickRef.current = false; }, 500);
                                }
                            }}
                            disabled={isPublishing || isGenerating}
                            className={`${(isPublishing || isGenerating) ? 'bg-slate-300 cursor-not-allowed opacity-75' : 'bg-teal-600 hover:bg-teal-700 active:scale-95'} text-white text-sm font-semibold px-5 py-2 rounded-xl shadow-xs transition-all flex items-center gap-2`}
                        >
                            <Sparkles size={16} />
                            {isPublishing ? 'Publishing...' : isGenerating ? 'Generating...' : 'Publish ✨'}
                        </button>
                    </div>
                </div>

                {/* Canvas Body */}
                <div className="flex-1 overflow-y-auto p-8 relative bg-slate-50 dark:bg-slate-950">
                    <div className="max-w-3xl mx-auto space-y-6 pb-20">
                        {/* Line-Art Builder Animation on Generation Loading — stays locked on screen until generation is 100% complete */}
                        {isGenerating ? (
                            <div className="py-8 animate-in fade-in duration-300">
                                <EloraBuilderAnimation assignmentMode={assignmentMode} />
                            </div>
                        ) : (
                            <>
                                {/* Render each game instance independently with its own state */}
                                {effectiveGames.map((game) => {
                                    const isMinimized = isGameMinimized(game.id);
                                    const isClosed = isGameClosed(game.id);

                                    // If multi-game and closed, show a clean reopen bar
                                    if (isClosed && effectiveGames.length > 1) {
                                        return (
                                            <div 
                                                key={game.id} 
                                                data-testid={`game-closed-${game.id}`}
                                                className="flex items-center justify-between p-3.5 px-4 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-2xs transition-all duration-200"
                                            >
                                                <div className="flex items-center gap-3">
                                                    <div className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-950/60 flex items-center justify-center text-teal-600 dark:text-teal-400 text-sm shrink-0 border border-teal-100 dark:border-teal-900/60">
                                                        🎮
                                                    </div>
                                                    <div>
                                                        <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                                                            <span>{game.title || 'Interactive Game'} Closed</span>
                                                        </div>
                                                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                                            This game instance was dismissed. Click reopen to restore.
                                                        </div>
                                                    </div>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => handleRestoreGame(game.id)}
                                                    aria-label={`Reopen ${game.title || 'game'}`}
                                                    className="flex items-center gap-1.5 px-3.5 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-semibold transition-all shadow-2xs hover:shadow-xs active:scale-95 cursor-pointer"
                                                >
                                                    <span>🎮</span>
                                                    <span>Reopen</span>
                                                </button>
                                            </div>
                                        );
                                    }

                                    return (
                                        <React.Fragment key={game.id}>
                                            {/* Minimized Game Resume Banner */}
                                            {isMinimized && (
                                                <div 
                                                    data-testid={`game-minimized-${game.id}`}
                                                    className="group flex items-center justify-between p-2.5 px-4 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-teal-200/80 dark:border-teal-800/60 hover:border-teal-400 dark:hover:border-teal-600 rounded-2xl shadow-2xs hover:shadow-xs transition-all duration-300 animate-in fade-in zoom-in-95 motion-reduce:animate-none"
                                                >
                                                    <div className="flex items-center gap-3 min-w-0">
                                                        <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-teal-500/15 to-emerald-500/15 dark:from-teal-500/25 dark:to-emerald-500/25 flex items-center justify-center text-teal-600 dark:text-teal-300 text-sm shrink-0 border border-teal-200/60 dark:border-teal-700/60 shadow-2xs group-hover:scale-105 transition-transform">
                                                            🎮
                                                        </div>
                                                        <div className="flex items-center gap-2.5 min-w-0">
                                                            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate tracking-tight">
                                                                {effectiveGames.length > 1 ? `${game.title || 'Game'} Minimized` : (game.title ? `${game.title}` : 'Interactive Game Minimized')}
                                                            </span>
                                                            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-200/80 dark:border-emerald-800/70 px-2 py-0.5 rounded-full shrink-0">
                                                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                                                <span>Ready to play</span>
                                                            </span>
                                                        </div>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            handleRestoreGame(game.id);
                                                            setIsCanvasMinimized(false);
                                                        }}
                                                        aria-label="Resume game"
                                                        title="Resume game"
                                                        className="flex items-center gap-1.5 px-3.5 py-1.5 bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 text-white rounded-xl text-xs font-semibold transition-all shadow-2xs hover:shadow-xs active:scale-95 cursor-pointer focus:outline-none focus:ring-2 focus:ring-teal-400 focus:ring-offset-2 shrink-0 ml-3"
                                                    >
                                                        <Play className="w-3.5 h-3.5 fill-current" />
                                                        <span>Resume Game</span>
                                                    </button>
                                                </div>
                                            )}

                                            {/* Interactive Game Card */}
                                            <div 
                                                data-testid={`game-card-${game.id}`}
                                                className={`w-full max-w-full rounded-2xl border border-slate-800 bg-slate-950 flex flex-col relative transition-all duration-200 ease-out motion-reduce:transition-none ${
                                                    isMinimized
                                                        ? 'h-0 max-h-0 min-h-0 opacity-0 scale-95 overflow-hidden border-transparent pointer-events-none -my-3'
                                                        : maximizedGameId === game.id
                                                        ? 'aspect-video min-h-[380px] max-h-[600px] opacity-100 shadow-md'
                                                        : 'aspect-video min-h-[380px] max-h-[600px] opacity-100 overflow-hidden shadow-md'
                                                }`}
                                                aria-hidden={isMinimized}
                                            >
                                                {telemetryBadge && !isMinimized && (
                                                    <div className="absolute top-4 left-4 flex items-center gap-2 bg-indigo-600/90 text-white text-xs font-semibold px-3.5 py-1.5 rounded-full border border-indigo-400/30 shadow-lg backdrop-blur-md z-20 animate-bounce">
                                                        {telemetryBadge}
                                                    </div>
                                                )}
                                                <div className="flex-1 relative w-full h-full min-h-0">
                                                    <InteractiveCanvas
                                                        code={artifactCtx.activeArtifact}
                                                        {...(effectiveGames.length > 1 ? { code: game.code } : {})}
                                                        isOpen={true}
                                                        isBuilding={game.isBuilding ?? artifactCtx.isBuilding}
                                                        onClose={() => {
                                                            setIsCanvasMinimized(true);
                                                            handleMinimizeGame(game.id);
                                                        }}
                                                        {...(effectiveGames.length > 1 ? { onClose: () => handleCloseGame(game.id) } : {})}
                                                        closeLabel="Minimize game"
                                                        title={game.title || "🎮 Play Test Game"}
                                                        onArtifactError={onArtifactError}
                                                        isTracked={true}
                                                        onTelemetrySync={handleTelemetrySync}
                                                        onMaximizeToggle={(isMax) => setMaximizedGameId(isMax ? game.id : null)}
                                                    />
                                                </div>
                                            </div>
                                        </React.Fragment>
                                    );
                                })}
                                
                                {/* Clean Canvas Stage Fallback */}
                                {questions.length === 0 && (!artifactCtx?.activeArtifact || artifactCtx.activeArtifact.trim().length === 0) && (
                                    <div className="flex flex-col items-center justify-center p-12 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl text-center shadow-xs">
                                        <div className="w-12 h-12 rounded-2xl bg-teal-50 dark:bg-teal-950/50 flex items-center justify-center mb-3">
                                            <Sparkles className="w-6 h-6 text-teal-600 dark:text-teal-400" />
                                        </div>
                                        <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100 mb-1.5">
                                            {assignmentMode === 'gamified' ? 'No Simulation Rendered Yet' : 'No Questions Rendered Yet'}
                                        </h3>
                                        <p className="text-xs text-slate-500 dark:text-slate-400 mb-6 max-w-md mx-auto leading-relaxed">
                                            {assignmentMode === 'gamified' 
                                                ? 'Copilot generated an initial response. Click below to retry generating the interactive game.'
                                                : 'Copilot generated a conversational note. Click below to add your first question or prompt Copilot to generate structured questions.'}
                                        </p>
                                        <div className="flex justify-center gap-3">
                                            {assignmentMode !== 'gamified' && (
                                                <button 
                                                    onClick={() => {
                                                        const newId = (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : Math.random().toString(36).substr(2, 9);
                                                        setQuestions([{
                                                            id: newId,
                                                            type: 'multiple_choice',
                                                            questionText: '',
                                                            rubricCriteria: '',
                                                            options: ['', '', '', ''],
                                                            correctOptionIndex: 0
                                                        } as any]);
                                                        setCurrentQuestionIndex(0);
                                                        setEditingQuestionId(newId);
                                                    }}
                                                    className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                                >
                                                    + Add Question Manually
                                                </button>
                                            )}
                                            <button 
                                                onClick={() => window.location.reload()}
                                                className="px-4 py-2 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 text-xs font-semibold hover:bg-teal-100 dark:hover:bg-teal-900/50 border border-teal-200/60 dark:border-teal-800/60 transition-colors cursor-pointer"
                                            >
                                                ⚡ Retry Auto-Generation
                                            </button>
                                        </div>
                                    </div>
                                )}
                        
                        {(() => {
                            if (assignmentMode === 'gamified' && questions.length === 0) return null;
                            const activeIndex = Math.min(currentQuestionIndex, questions.length - 1);
                            const q = questions[activeIndex];
                            if (!q) return null;
                            const i = activeIndex;

                             return (
                              <div 
                                key={q.id} 
                                onClick={() => setActiveQuestionId(q.id)}
                                className={`group bg-white dark:bg-slate-900 border ${activeQuestionId === q.id ? 'border-teal-500 ring-4 ring-teal-500/10' : 'border-slate-200 dark:border-slate-800'} rounded-2xl shadow-xs p-6 sm:p-8 transition-all hover:shadow-sm relative overflow-hidden`}
                              >
                                 {(isMutatingQuestionId === q.id || isMutatingQuestionId === 'all') && (
                                     <div className="absolute inset-0 bg-teal-50/60 dark:bg-teal-950/70 backdrop-blur-[1px] animate-pulse border-2 border-teal-400 z-10 flex items-center justify-center transition-all rounded-2xl">
                                         <div className="flex flex-col items-center gap-2.5">
                                             <div className="w-9 h-9 rounded-full bg-teal-100 dark:bg-teal-900 flex items-center justify-center shadow-xs border border-teal-200 dark:border-teal-700">
                                                 <Sparkles className="w-4 h-4 text-teal-600 dark:text-teal-300" />
                                             </div>
                                             <span className="text-xs font-bold text-teal-800 dark:text-teal-200 tracking-wider uppercase">Refining Question...</span>
                                         </div>
                                     </div>
                                 )}
                                 <div className="flex items-start gap-4">
                                     <div className="flex-1 space-y-5">
                                         <div className="flex flex-col gap-2 mb-2">
                                             <div className="flex items-center justify-between">
                                                 <div className="flex items-center gap-3">
                                                     <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">Question {i + 1} of {questions.length}</span>
                                                     <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-500 tracking-wider">Level 1</span>
                                                     <span className="px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-800 text-[10px] font-bold text-amber-600 tracking-wider">+10 XP</span>
                                                 </div>
                                                 <div className="flex items-center gap-4">
                                                     <span className="text-xs font-bold text-slate-400">{Math.round(((i + 1) / questions.length) * 100)}%</span>
                                                     <button 
                                                         onClick={(e) => {
                                                             e.stopPropagation();
                                                             setEditingQuestionId(prev => prev === q.id ? null : q.id);
                                                         }}
                                                         className={`p-1.5 rounded-lg transition-colors ${editingQuestionId === q.id ? 'bg-teal-50 text-teal-600' : 'text-slate-300 hover:text-teal-600 hover:bg-slate-50'}`}
                                                         title={editingQuestionId === q.id ? "Done Editing" : "Edit Question"}
                                                     >
                                                         <Pencil size={14} />
                                                     </button>
                                                 </div>
                                             </div>
                                             <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                                 <div 
                                                     className="h-full bg-teal-500 rounded-full transition-all duration-500"
                                                     style={{ width: `${((i + 1) / questions.length) * 100}%` }}
                                                 />
                                             </div>
                                         </div>

                                         {editingQuestionId === q.id ? (
                                           <div className="space-y-5 animate-in fade-in duration-200">
                                             <TextareaAutosize
                                             value={q.questionText}
                                             onChange={(e) => handleQuestionChange(q.id, 'questionText', e.target.value)}
                                             onFocus={() => setActiveQuestionId(q.id)}
                                             className="w-full text-2xl font-bold text-slate-800 dark:text-slate-100 bg-transparent border-none focus:outline-none focus:ring-0 p-0 resize-none"
                                             minRows={q.type === 'multiple_choice' ? 2 : 4}
                                             placeholder="Enter your question here..."
                                         />
                                         
                                         {q.type === 'multiple_choice' ? (
                                             <div className="mt-5 space-y-4">
                                                 {/* Editable option rows */}
                                                 <div role="radiogroup" aria-label="Answer choices edit mode">
                                                     {(q.options || ['', '', '', '']).map((opt, optIdx) => {
                                                         const isCorrect = q.correctOptionIndex === optIdx;
                                                         const optString = typeof opt === 'string' ? opt : (opt && typeof opt === 'object' ? ((opt as any).text || (opt as any).label || (opt as any).value || '') : String(opt || ''));
                                                         return (
                                                             <div 
                                                                 key={optIdx} 
                                                                 className={`group flex items-center gap-3 mb-3 border border-slate-200 dark:border-slate-800 rounded-xl p-4 transition-colors ${
                                                                     isCorrect
                                                                         ? 'border-teal-500 bg-teal-50/50 dark:bg-teal-950/20'
                                                                         : 'bg-white dark:bg-zinc-900 hover:border-teal-500'
                                                                 }`}
                                                             >
                                                                 <button
                                                                     type="button"
                                                                     onClick={() => handleQuestionChange(q.id, 'correctOptionIndex', optIdx)}
                                                                     className={`w-5 h-5 rounded-full shrink-0 flex items-center justify-center transition-colors ${
                                                                         isCorrect
                                                                             ? 'bg-teal-500 border-2 border-teal-500'
                                                                             : 'border-2 border-slate-300 dark:border-zinc-700 group-hover:border-teal-500'
                                                                     }`}
                                                                 >
                                                                     {isCorrect && <div className="w-2 h-2 rounded-full bg-white" />}
                                                                 </button>
                                                                 <div className="flex-1 flex items-center gap-3">
                                                                     <input
                                                                         type="text"
                                                                         value={optString}
                                                                         onChange={(e) => {
                                                                             const newOptions = [...(q.options || ['', '', '', ''])];
                                                                             newOptions[optIdx] = e.target.value;
                                                                             handleQuestionChange(q.id, 'options', newOptions);
                                                                         }}
                                                                         onFocus={() => setActiveQuestionId(q.id)}
                                                                         placeholder={`Option ${String.fromCharCode(65 + optIdx)}`}
                                                                         className="w-full bg-transparent border-none focus:outline-none focus:ring-0 p-0 text-slate-800 dark:text-zinc-150 font-medium placeholder:text-slate-300 text-sm leading-relaxed"
                                                                     />
                                                                 </div>
                                                             </div>
                                                         );
                                                     })}
                                                 </div>

                                                 {/* LibraryMCQ — hint authoring */}
                                                 <LibraryMCQ
                                                     question=""
                                                     options={[]}
                                                     onSelect={() => {}}
                                                     selectedIndex={null}
                                                     role="teacher"
                                                     isAuthoring={true}
                                                     hint={q.hint || ''}
                                                     onHintChange={(val) => handleQuestionChange(q.id, 'hint', val)}
                                                     onGenerateHint={() => {
                                                         setInput(`Generate a concise Socratic hint for: "${q.questionText}"`);
                                                         setActiveQuestionId(q.id);
                                                     }}
                                                     borderless={true}
                                                     className=""
                                                 />

                                                 {/* Correct Answer badge */}
                                                 <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-800 rounded-xl p-4 mt-4 flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-medium text-sm">
                                                     <CheckCircle2 className="text-emerald-600" size={16}/>
                                                     <span>
                                                         Correct Answer: {
                                                             q.options && q.options[q.correctOptionIndex ?? 0] !== undefined
                                                                 ? (typeof q.options[q.correctOptionIndex ?? 0] === 'string'
                                                                     ? q.options[q.correctOptionIndex ?? 0]
                                                                     : ((q.options[q.correctOptionIndex ?? 0] as any)?.text || (q.options[q.correctOptionIndex ?? 0] as any)?.label || (q.options[q.correctOptionIndex ?? 0] as any)?.value || ''))
                                                                 : (q.correctAnswer || '')
                                                         }
                                                     </span>
                                                 </div>
                                             </div>
                                        ) : (
                                            <div 
                                                className="mt-4 p-4 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-100 dark:border-slate-700 cursor-pointer"
                                                onClick={() => setActiveQuestionId(q.id)}
                                            >
                                                <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Model Response / Key</h4>
                                                <div className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                                                    {(q.rubric || q.rubricCriteria || '').replace(/\*\*/g, '').trim()}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                 ) : (
                                   <div className="animate-in fade-in duration-200 mt-2">
                                       {q.type === 'multiple_choice' ? (
                                           <div>
                                               <LibraryMCQ
                                                   question={q.questionText}
                                                   options={q.options || []}
                                                   onSelect={() => {}}
                                                   selectedIndex={q.correctOptionIndex}
                                                   role="teacher"
                                                   status="idle"
                                                   isAuthoring={false}
                                                   hint={q.hint || ''}
                                                   borderless={true}
                                                   className=""
                                               />
                                               <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-800 rounded-xl p-4 mt-4 flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-medium text-sm">
                                                   <CheckCircle2 className="text-emerald-600" size={16}/>
                                                   <span>
                                                       Correct Answer: {
                                                           q.options && q.options[q.correctOptionIndex ?? 0] !== undefined
                                                               ? (typeof q.options[q.correctOptionIndex ?? 0] === 'string'
                                                                   ? q.options[q.correctOptionIndex ?? 0]
                                                                   : ((q.options[q.correctOptionIndex ?? 0] as any)?.text || (q.options[q.correctOptionIndex ?? 0] as any)?.label || (q.options[q.correctOptionIndex ?? 0] as any)?.value || ''))
                                                               : (q.correctAnswer || '')
                                                       }
                                                   </span>
                                               </div>
                                           </div>
                                       ) : (
                                           <div>
                                               <p className="text-2xl font-bold text-slate-800 dark:text-slate-100 leading-relaxed mb-6">
                                                   {q.questionText}
                                               </p>
                                               <div className="mt-4 p-4 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-100 dark:border-slate-700">
                                                   <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Model Response / Key</h4>
                                                   <div className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                                                       {(q.rubric || q.rubricCriteria || '').replace(/\*\*/g, '').trim()}
                                                   </div>
                                               </div>
                                           </div>
                                       )}
                                   </div>
                                 )}
                                    </div>
                                </div>
                            </div>
                            );
                        })()}
                        
                        {assignmentMode !== 'gamified' && questions.length > 0 && (
                            <>
                                <div className="flex items-center justify-between mt-6">
                                    <button
                                        onClick={() => {
                                            const prevIdx = Math.max(0, currentQuestionIndex - 1);
                                            setCurrentQuestionIndex(prevIdx);
                                            if (questions[prevIdx]) setActiveQuestionId(questions[prevIdx].id);
                                        }}
                                        disabled={currentQuestionIndex === 0}
                                        className="px-4 py-2 rounded-xl border border-slate-200 dark:border-zinc-800 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                                    >
                                        Previous Question
                                    </button>
                                    <button
                                        onClick={() => {
                                            const nextIdx = Math.min(questions.length - 1, currentQuestionIndex + 1);
                                            setCurrentQuestionIndex(nextIdx);
                                            if (questions[nextIdx]) setActiveQuestionId(questions[nextIdx].id);
                                        }}
                                        disabled={currentQuestionIndex >= questions.length - 1}
                                        className="px-4 py-2 rounded-xl border border-slate-200 dark:border-zinc-800 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                                    >
                                        Next Question
                                    </button>
                                </div>
                                
                                <button 
                                    onClick={() => {
                                        const newId = (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : Math.random().toString(36).substr(2, 9);
                                        setQuestions(prev => [
                                            ...prev, 
                                            {
                                                id: newId,
                                                type: 'multiple_choice',
                                                questionText: '',
                                                rubricCriteria: '',
                                                options: ['', '', '', ''],
                                                correctOptionIndex: 0
                                            }
                                        ]);
                                        setCurrentQuestionIndex(questions.length);
                                        setEditingQuestionId(newId);
                                        setActiveQuestionId(newId);
                                    }}
                                    className="w-full py-4 border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-2xl text-xs font-semibold text-slate-400 hover:text-teal-600 hover:border-teal-200 hover:bg-teal-50/40 transition-colors flex items-center justify-center gap-2 cursor-pointer">
                                    <Type size={16} />
                                    Add another question
                                </button>
                            </>
                        )}

                        {/* ML Feedback Widget */}
                        <div className="flex items-center gap-4 mt-6 p-4 bg-gray-50 dark:bg-slate-900 rounded-2xl border border-gray-100 dark:border-slate-800">
                          <span className="text-xs text-gray-500 font-medium">How did Elora do?</span>
                          <button 
                            onClick={() => submitFeedback(1)}
                            disabled={feedbackGiven !== null}
                            className={`p-2 rounded-lg transition-colors cursor-pointer ${feedbackGiven === 1 ? 'bg-teal-100 text-teal-700' : 'hover:bg-gray-200 dark:hover:bg-slate-800 text-gray-400'}`}
                          >
                            <ThumbsUp className="w-4 h-4"/>
                          </button>
                          <button 
                            onClick={() => submitFeedback(-1)}
                            disabled={feedbackGiven !== null}
                            className={`p-2 rounded-lg transition-colors cursor-pointer ${feedbackGiven === -1 ? 'bg-red-100 text-red-700' : 'hover:bg-gray-200 dark:hover:bg-slate-800 text-gray-400'}`}
                          >
                            <ThumbsDown className="w-4 h-4"/>
                          </button>
                        </div>
                            </>
                        )}
                    </div>
                </div>
            </div>

            {/* Backdrop overlay on smaller screens (<lg) */}
            {isCopilotOpen && (
                <div 
                    className="fixed inset-0 bg-slate-900/30 backdrop-blur-xs z-30 lg:hidden animate-fade-in"
                    onClick={() => setIsCopilotOpen(false)}
                    aria-hidden="true"
                />
            )}

            {/* Right: Copilot Panel / Drawer */}
            {isCopilotOpen && (
                <div className="w-[400px] border-l border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl flex flex-col shrink-0 fixed inset-y-0 right-0 z-40 max-w-full lg:relative lg:inset-auto lg:z-20 min-h-0">
                    {/* Header */}
                    <div className="h-14 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between px-4 shrink-0 bg-white dark:bg-slate-900">
                        <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-7 h-7 rounded-lg flex items-center justify-center bg-teal-50 dark:bg-teal-950/50 text-teal-600 dark:text-teal-400 shrink-0 border border-teal-100/80 dark:border-teal-900/40">
                                <Sparkles className="w-3.5 h-3.5" />
                            </div>
                            <div className="min-w-0">
                                <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100 leading-tight truncate">
                                    ELORA Copilot
                                </h3>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight truncate">
                                    Assignment & Game Editor
                                </p>
                            </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                            {canUndo(undoHistory) && (
                                <button
                                    type="button"
                                    onClick={handleUndoCopilotAction}
                                    title="Undo last Copilot changes"
                                    className="flex items-center gap-1 px-2 py-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium rounded-lg transition-colors cursor-pointer mr-1"
                                >
                                    <RotateCcw size={12} />
                                    <span>Undo</span>
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => setIsCopilotOpen(false)}
                                aria-label="Close Copilot"
                                title="Close Copilot"
                                className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                            >
                                <X size={15} />
                            </button>
                        </div>
                    </div>

                    {/* Contextual Question Bar */}
                    {activeQuestionIndex >= 0 && !isGenerating && (
                        <div className="px-4 py-2 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200/70 dark:border-slate-800 flex items-center justify-between text-xs text-slate-700 dark:text-slate-200 animate-in fade-in duration-150">
                            <span className="font-medium text-slate-800 dark:text-slate-200">
                                Working with Q{activeQuestionIndex + 1}
                            </span>
                            <button
                                type="button"
                                onClick={() => setActiveQuestionId(null)}
                                className="text-[11px] text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 hover:underline cursor-pointer"
                            >
                                Clear
                            </button>
                        </div>
                    )}

                    {/* Chat & Suggestions Content */}
                    <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5">
                        {/* Generation Active Status */}
                        {isGenerating && (
                            <div className="flex gap-2.5 items-start animate-in fade-in duration-200">
                                <div className="w-7 h-7 rounded-lg flex items-center justify-center bg-teal-50 dark:bg-teal-950/50 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5 border border-teal-100 dark:border-teal-900/40">
                                    <Sparkles className="w-3.5 h-3.5" />
                                </div>
                                <div className="flex flex-col gap-1 max-w-[88%]">
                                    <div className="rounded-xl p-3 bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-700/60 text-xs">
                                        <p className="font-semibold text-slate-800 dark:text-slate-100">
                                            {assignmentMode === 'gamified'
                                                ? 'Designing your learning game...'
                                                : 'Generating custom assignment & simulation...'}
                                        </p>
                                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                                            {assignmentMode === 'gamified'
                                                ? 'Synthesizing educational mechanics and interactive canvas...'
                                                : 'Creating assessment questions, rubrics, and interactive preview...'}
                                        </p>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Assignment Insight */}
                        {questions.length > 0 && !activeQuestionId && !isGenerating && (
                            <div className="p-3 bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 rounded-xl text-xs space-y-1.5 animate-in fade-in duration-200">
                                <div className="flex items-center justify-between">
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                        {assignmentMode === 'gamified' ? 'Game insight' : 'Assignment insight'}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={handleTriggerReview}
                                        className="text-[11px] font-medium text-teal-600 dark:text-teal-400 hover:underline cursor-pointer"
                                    >
                                        Review
                                    </button>
                                </div>
                                {(() => {
                                    if (assignmentMode === 'gamified') {
                                        const hasDesignFinding = quickReview?.issues.some(i => i.category === 'gamified_design');
                                        return (
                                            <p className="text-slate-700 dark:text-slate-300 text-xs leading-relaxed">
                                                {hasDesignFinding 
                                                    ? 'Gameplay is focused, but the reward system could be clearer.'
                                                    : 'Question/game alignment looks strong.'}
                                            </p>
                                        );
                                    }
                                    const meaningfulIssues = quickReview?.issues ? quickReview.issues.filter(i => i.severity === 'warning' || i.severity === 'suggestion') : [];
                                    if (meaningfulIssues.length === 0) {
                                        return (
                                            <p className="text-slate-600 dark:text-slate-300 text-xs">
                                                Assignment looks solid.
                                            </p>
                                        );
                                    }
                                    const topIssue = quickReview?.highestPriorityIssue || meaningfulIssues[0];
                                    const targetLabel = topIssue?.affectedQuestionLabels?.[0] || ('Q' + ((questions.findIndex(q => q.id === topIssue?.affectedQuestionIds?.[0]) ?? -1) + 1 || 1));
                                    return (
                                        <div className="space-y-1">
                                            <p className="font-semibold text-slate-800 dark:text-slate-200 text-xs">
                                                {meaningfulIssues.length} thing{meaningfulIssues.length !== 1 ? 's' : ''} worth improving
                                            </p>
                                            {topIssue && (
                                                <p className="text-slate-600 dark:text-slate-400 text-[11px] leading-relaxed">
                                                    <span className="font-medium text-slate-700 dark:text-slate-300">{targetLabel} · Needs attention</span>: {topIssue.title}
                                                </p>
                                            )}
                                        </div>
                                    );
                                })()}
                            </div>
                        )}

                        {/* Idle / Entry State */}
                        {messages.length === 0 && !isGenerating && !activeProposal && (
                            <div className="p-3.5 bg-slate-50/60 dark:bg-slate-800/30 border border-slate-200/60 dark:border-slate-800 rounded-xl animate-in fade-in duration-200 space-y-2.5">
                                <div className="flex items-center justify-between">
                                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                                        ELORA Copilot
                                    </div>
                                    <span className="text-[10px] text-slate-400">
                                        {assignmentMode === 'gamified' ? 'Game Arcade' : `${questions.length} question${questions.length !== 1 ? 's' : ''}`}
                                    </span>
                                </div>

                                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                    Suggested
                                </div>
                                <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                                    <li>
                                        <button
                                            type="button"
                                            onClick={handleTriggerReview}
                                            className="hover:text-teal-600 dark:hover:text-teal-400 transition-colors text-left cursor-pointer flex items-center gap-1.5"
                                        >
                                            <span className="text-teal-500">•</span>
                                            <span>Review this assignment</span>
                                        </button>
                                    </li>
                                    <li>
                                        <button
                                            type="button"
                                            onClick={() => submitPromptText('Improve the weakest question')}
                                            className="hover:text-teal-600 dark:hover:text-teal-400 transition-colors text-left cursor-pointer flex items-center gap-1.5"
                                        >
                                            <span className="text-teal-500">•</span>
                                            <span>Improve the weakest question</span>
                                        </button>
                                    </li>
                                </ul>

                                <div className="pt-2 border-t border-slate-200/50 dark:border-slate-800/60 text-[11px] text-slate-400">
                                    Ask Elora to make a change below.
                                </div>
                            </div>
                        )}


                        {/* Conversational Message Stream */}
                        {messages.map((m, i) => {
                            if (m.role === 'assistant' && (!m.content || m.content.trim() === '')) return null;
                            return (
                                <div key={i} className={`flex gap-2.5 ${m.role === 'user' ? 'flex-row-reverse justify-start' : 'flex-row justify-start'}`}>
                                    {m.role === 'assistant' && (
                                        <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 shadow-2xs ${m.isError ? 'bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900' : theme.aiBubbleIconBg}`}>
                                            {m.isError ? (
                                                <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                                            ) : (
                                                <Sparkles className={`w-3.5 h-3.5 ${theme.icons}`} />
                                            )}
                                        </div>
                                    )}
                                    <div className={`flex flex-col gap-1.5 max-w-[88%] ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                                        <div className={`rounded-2xl p-3.5 shadow-2xs w-full border ${
                                            m.role === 'user' 
                                                ? `${theme.userBubble} rounded-br-xs` 
                                                : m.isError
                                                ? 'bg-rose-50/90 dark:bg-rose-950/30 border-rose-200/80 dark:border-rose-900/60 text-rose-900 dark:text-rose-200 rounded-bl-xs'
                                                : `${theme.aiBubble} rounded-bl-xs`
                                        }`}>
                                            <div className="prose prose-sm max-w-none text-slate-800 dark:text-slate-100 text-xs">
                                                <ReactMarkdown 
                                                    remarkPlugins={[remarkGfm]}
                                                    components={{
                                                        strong: ({ children }) => <strong className="font-bold text-slate-900 dark:text-white">{children}</strong>,
                                                        ul: ({ children }) => <ul className="list-disc pl-4 space-y-1">{children}</ul>,
                                                        code: ({ children }) => <code className="bg-slate-200/70 dark:bg-slate-800 px-1 py-0.5 rounded text-[11px] font-mono">{children}</code>
                                                    }}
                                                >
                                                    {m.content}
                                                </ReactMarkdown>
                                            </div>
                                            
                                            {/* Game Update Notification Badge */}
                                            {m.gameUpdated && (
                                                <div className="mt-2.5 pt-2.5 border-t border-teal-200/40 dark:border-teal-800/40 flex items-center gap-2 text-teal-700 dark:text-teal-300">
                                                    <CheckCircle2 size={14} />
                                                    <span className="text-[11px] font-semibold">Interactive game updated on the canvas!</span>
                                                </div>
                                            )}

                                            {/* Error Retry CTA */}
                                            {m.isError && lastFailedPrompt && (
                                                <div className="mt-2.5 pt-2 border-t border-rose-200/60 dark:border-rose-900/60 flex justify-end">
                                                    <button
                                                        type="button"
                                                        onClick={() => submitPromptText(lastFailedPrompt)}
                                                        className="flex items-center gap-1.5 px-3 py-1 bg-white hover:bg-rose-50 dark:bg-slate-800 dark:hover:bg-slate-700 text-rose-800 dark:text-rose-300 border border-rose-300 dark:border-rose-800 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer shadow-2xs"
                                                    >
                                                        <RefreshCw size={11} />
                                                        <span>Try Again</span>
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                        
                                        {/* Suggested Quick Action Chips */}
                                        {m.options && m.options.length > 0 && i === messages.length - 1 && !m.isError && (
                                            <div className="flex flex-wrap gap-1.5 mt-0.5">
                                                {m.options.map((opt, optIdx) => (
                                                    <button
                                                        key={optIdx}
                                                        onClick={() => submitPromptText(opt)}
                                                        className="text-[10px] font-medium bg-slate-100/90 hover:bg-slate-200/90 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 text-slate-700 dark:text-slate-200 px-2.5 py-1 rounded-full transition-all border border-slate-200/60 dark:border-slate-700/60 shadow-2xs hover:shadow-xs active:scale-95 cursor-pointer"
                                                    >
                                                        {opt}
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            );
                        })}

                        {/* Thinking / Processing State */}
                        {isTyping && (
                            <div className="flex items-center gap-2.5 animate-in fade-in duration-200">
                                <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 shadow-2xs ${theme.aiBubbleIconBg}`}>
                                    <Sparkles className={`w-3.5 h-3.5 ${theme.icons}`} />
                                </div>
                                <div className={`border rounded-2xl rounded-bl-xs px-3.5 py-2 flex gap-2 items-center text-xs text-slate-600 dark:text-slate-300 ${theme.aiBubble}`}>
                                    <span>Thinking about your assignment</span>
                                    <div className="flex gap-1 items-center ml-0.5">
                                        <div className={`w-1 h-1 rounded-full animate-bounce ${theme.dot}`}></div>
                                        <div className={`w-1 h-1 rounded-full animate-bounce ${theme.dot}`} style={{ animationDelay: '0.15s' }}></div>
                                        <div className={`w-1 h-1 rounded-full animate-bounce ${theme.dot}`} style={{ animationDelay: '0.3s' }}></div>
                                    </div>
                                </div>
                            </div>
                        )}
                        <div ref={messagesEndRef} />
                    </div>

                    {/* Bottom Action / Input Area */}
                    <div className="p-3.5 sm:p-4 bg-white dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 shrink-0">
                        {/* Proposal Review Banner */}
                        {activeProposal && (
                            <div className="mb-3 p-3.5 bg-slate-50/90 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 rounded-xl text-xs space-y-2.5 animate-in fade-in duration-200">
                                <div className="flex items-center justify-between">
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                        Recommended change
                                    </span>
                                    <span className="text-[10px] bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200/60 dark:border-teal-800/60 px-2 py-0.5 rounded-md font-medium">
                                        Requires Approval
                                    </span>
                                </div>

                                {/* Title / Target summary: e.g. Q4 · Rewrite */}
                                <div>
                                    <h4 className="font-semibold text-slate-800 dark:text-slate-100 text-xs">
                                        {(() => {
                                            const firstAction = activeProposal.actions[0];
                                            if (!firstAction) return activeProposal.summary;
                                            let targetLabel = '';
                                            if ('questionId' in firstAction && (firstAction as any).questionId) {
                                                const qIndex = questions.findIndex(q => q.id === (firstAction as any).questionId);
                                                if (qIndex >= 0) targetLabel = `Q${qIndex + 1} · `;
                                            }
                                            const aType = String(firstAction.type).toUpperCase();
                                            const actionTypeName = aType === 'REPLACE_QUESTION' ? 'Rewrite'
                                                : aType === 'UPDATE_QUESTION' || aType === 'MODIFY_QUESTION_CONTENT' ? 'Improve question'
                                                : aType === 'ADD_QUESTION' ? 'Add question'
                                                : aType === 'DELETE_QUESTION' || aType === 'REMOVE_QUESTION' ? 'Remove question'
                                                : aType === 'REORDER_QUESTIONS' ? 'Reorder'
                                                : aType === 'UPDATE_RUBRIC' ? 'Update rubric'
                                                : aType === 'UPDATE_LEARNING_OBJECTIVE' ? 'Update objective'
                                                : aType === 'UPDATE_ASSIGNMENT_METADATA' ? 'Update metadata'
                                                : 'Update';
                                            return `${targetLabel}${actionTypeName}`;
                                        })()}
                                    </h4>
                                </div>

                                {/* Why section */}
                                <div>
                                    <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-0.5">Why</div>
                                    <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                                        {activeProposal.interpretation || activeProposal.summary}
                                    </p>
                                </div>

                                {/* Changes bullet points */}
                                <div>
                                    <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">Changes</div>
                                    <ul className="space-y-1 text-[11px] text-slate-700 dark:text-slate-300">
                                        {describeAssignmentActions(activeProposal.actions, questions).map((desc, idx) => (
                                            <li key={idx} className="flex items-start gap-1.5 leading-snug">
                                                <span className="text-teal-500 font-bold">•</span>
                                                <span>{desc}</span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>

                                {activeProposal.requiresHighImpactConfirmation && (
                                    <div className="flex items-start gap-2 p-2 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 rounded-lg text-[11px] text-rose-800 dark:text-rose-300">
                                        <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                                        <span><strong>High Impact Deletion:</strong> This proposal removes multiple questions.</span>
                                    </div>
                                )}

                                <div className="flex items-center gap-2 justify-end pt-1 border-t border-slate-200/50 dark:border-slate-700/50">
                                    <button
                                        type="button"
                                        onClick={handleRejectProposal}
                                        className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-lg text-xs font-medium transition-colors cursor-pointer"
                                    >
                                        Reject
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleApplyProposal(activeProposal)}
                                        className="px-3.5 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-semibold transition-colors shadow-2xs flex items-center gap-1.5 cursor-pointer"
                                    >
                                        <Check size={13} />
                                        <span>Apply changes</span>
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* Input Form */}
                        <form onSubmit={handleCopilotSubmit} className="relative flex items-end gap-2 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-2 transition-all shadow-2xs focus-within:border-teal-500 focus-within:ring-1 focus-within:ring-teal-500 focus-within:bg-white dark:focus-within:bg-slate-900">
                            <textarea
                                value={input}
                                onChange={(e) => setInput(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' && !e.shiftKey) {
                                        e.preventDefault();
                                        handleCopilotSubmit(e);
                                    }
                                }}
                                placeholder={activeQuestionIndex >= 0 
                                    ? `Ask Elora to change Q${activeQuestionIndex + 1}...` 
                                    : "Ask Elora to make a change..."
                                }
                                className="w-full bg-transparent border-none focus:outline-none focus:ring-0 resize-none text-xs px-2.5 py-1.5 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 max-h-24 min-h-[36px]"
                                rows={1}
                            />
                            <button
                                type="submit"
                                disabled={!input.trim() || isTyping}
                                aria-label="Send to Copilot"
                                className={`shrink-0 w-8 h-8 rounded-xl flex items-center justify-center text-white transition-all shadow-2xs mb-0.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${theme.accent}`}
                            >
                                <Send size={13} className="ml-0.5" />
                            </button>
                        </form>

                        {/* Contextual Quick Suggestion Chips (Elora Copilot V2.8 Adaptive Suggestions) */}
                        <div className="mt-2.5 flex flex-col gap-1">
                            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Suggested quick actions">
                                {adaptiveSuggestionsResult.suggestions.map(suggestion => {
                                    const isPrimary = suggestion.kind === 'primary';
                                    return (
                                        <button
                                            key={suggestion.id || suggestion.label}
                                            type="button"
                                            aria-label={suggestion.label}
                                            onClick={(e) => {
                                                e.preventDefault();
                                                submitPromptText(suggestion.actionText || suggestion.label);
                                            }}
                                            className={`text-[10px] font-medium px-2.5 py-1 rounded-full transition-colors border cursor-pointer shadow-2xs active:scale-95 ${
                                                isPrimary
                                                    ? 'text-indigo-700 dark:text-indigo-300 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 border-indigo-200/80 dark:border-indigo-800/80'
                                                    : 'text-slate-600 dark:text-slate-300 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border-slate-200/60 dark:border-slate-700/60'
                                            }`}
                                        >
                                            {suggestion.label}
                                        </button>
                                    );
                                })}
                            </div>
                            {adaptiveSuggestionsResult.primaryExplanation && (
                                <p className="text-[10px] text-slate-400 dark:text-slate-500 pl-1 leading-tight tracking-tight">
                                    {adaptiveSuggestionsResult.primaryExplanation}
                                </p>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
