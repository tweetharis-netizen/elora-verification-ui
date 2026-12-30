import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
    ChevronDown,
    Send,
} from 'lucide-react';
import { ArtifactStudio, CopilotContextBar } from '../components/Copilot/CopilotShared';
import { useAssignmentContext } from '../contexts/AssignmentContext';
import type { MentionedAssignment } from '../lib/llm/types';
import { useAuth } from '../auth/AuthContext';
import { useSidebarState } from '../hooks/useSidebarState';
import { useDemoMode } from '../hooks/useDemoMode';
import { shouldGateCopilotAccess } from '../hooks/useAuthGate';
import { DemoBanner } from '../components/DemoBanner';

import {
    CopilotLayout,
    CopilotLayoutShell,
    CopilotMessageBubble,
    CopilotEmptyState,
    CopilotMobileHeader,
    CopilotAuthGate,
    CopilotThinkingBubble,
    parseSuggestionsFromResponse,
    Message,
    Step,
    getParentGreeting,
    getPronoun,
    shouldShowFeedback,
    ArtifactContext,
    useArtifactState,
} from '../components/Copilot/CopilotShared';
import { InteractiveCanvas } from '../components/Copilot/InteractiveCanvas';
import { CopilotInputBar } from '../components/Copilot/CopilotInputBar';
import CopilotThreadSidebar from '../components/Copilot/CopilotThreadSidebar';
import { useCopilotThreads } from '../hooks/useCopilotThreads';
import { askElora } from '../services/askElora';
import { getAuthoritativeTimeContext } from '../lib/timeContext';
import * as dataService from '../services/dataService';
import { demoChildren as scenarioChildren, demoChildSummary, demoParentName } from '../demo/demoParentScenarioA';
import { PARENT_PREVIEW_STARTERS, PARENT_PREVIEW_RESPONSES } from '../demo/previewResponses';
import { useParentChildren } from '../hooks/useParentChildren';
import { loadSettings } from '../services/settingsService';
import { getUserGreetingName } from '../utils/userGreeting';
import type { UseCase, CopilotFileAttachment } from '../lib/llm/types';
import { uploadCopilotFile } from '../services/fileUploadService';
import { isParentSkillsEnabled } from '../lib/config/featureFlags';
import { getActiveSkillsForContext } from '../lib/llm/skills';

// Mock child data for demo
const DEMO_CHILDREN = scenarioChildren.map(c => ({
    id: c.id,
    name: c.name,
    gender: 'male' as const // Jordan is male in the scenario
}));

const PARENT_PROGRESS_CHIP = 'Summarise my child\'s progress this week';
const PARENT_PROGRESS_PROMPT =
    'Summarise my child\'s progress this week in plain language, then suggest the top next action at home.';
const PARENT_HOME_SUPPORT_CHIP = 'Suggest how I can help at home with this topic';
const PARENT_HOME_SUPPORT_PROMPT =
    'Suggest how I can help with this topic at home in a calm, practical way.';
const PARENT_SUPPORT_SIGNAL_PATTERN =
    /\b(parent-teacher|meeting|support plan|worried|confidence|encouragement|message to teacher|support at home)\b/i;

const resolveParentPromptConfig = (rawText: string): { message: string; useCase: UseCase } => {
    const trimmed = rawText.trim();

    if (trimmed === PARENT_PROGRESS_CHIP) {
        return {
            message: PARENT_PROGRESS_PROMPT,
            useCase: 'parent_chat',
        };
    }

    if (trimmed === PARENT_HOME_SUPPORT_CHIP) {
        return {
            message: PARENT_HOME_SUPPORT_PROMPT,
            useCase: 'parent_support_mode',
        };
    }

    if (PARENT_SUPPORT_SIGNAL_PATTERN.test(trimmed)) {
        return {
            message: trimmed,
            useCase: 'parent_support_mode',
        };
    }

    return {
        message: trimmed,
        useCase: 'parent_chat',
    };
};


const ParentCopilotPage: React.FC<{ embeddedInShell?: boolean }> = ({ embeddedInShell = false }) => {
    const { logout, currentUser, login, isGuest, isVerified, isAuthLoading } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const isDemo = useDemoMode();
    const [isSidebarOpen, setIsSidebarOpen] = useSidebarState(true);
    const [isMobileThreadDrawerOpen, setIsMobileThreadDrawerOpen] = useState(false);

    const currentRole: 'parent' = 'parent';
    const fallbackName = isDemo ? demoParentName : (currentUser?.preferredName ?? currentUser?.name ?? 'Parent');
    const [parentDisplayName, setParentDisplayName] = useState<string>(() => {
        if (isDemo) return demoParentName;
        return getUserGreetingName(currentUser, currentRole, fallbackName);
    });

    useEffect(() => {
        if (isDemo) {
            setParentDisplayName(demoParentName);
            return;
        }
        setParentDisplayName(getUserGreetingName(currentUser, currentRole, fallbackName));
    }, [currentRole, fallbackName, isDemo, currentUser]);

    useEffect(() => {
        const onSettings = (event: Event) => {
            const detail = (event as CustomEvent).detail as { role?: string; displayName?: string } | undefined;
            if (!detail || detail.role !== currentRole) return;
            setParentDisplayName(detail.displayName || fallbackName);
        };
        window.addEventListener('elora-settings-updated', onSettings as EventListener);
        return () => window.removeEventListener('elora-settings-updated', onSettings as EventListener);
    }, [currentRole, fallbackName]);

    type ParentCopilotNavState = {
        source?: string;
        preferredChildId?: string | null;
        childName?: string | null;
        mentionedAssignment?: MentionedAssignment | null;
    };

    const navState = (location.state as ParentCopilotNavState | null) ?? null;

    const [messages, setMessages] = useState<Message[]>([]);
    const [hasShownGreeting, setHasShownGreeting] = useState(false);
    const [scaffoldingPrompt, setScaffoldingPrompt] = useState('');
    const [isThinking, setIsThinking] = useState(false);
    const [tier, setTier] = useState<'pulse' | 'prism'>('pulse');
    const [serviceNotice, setServiceNotice] = useState<string | null>(null);
    const [attachedFiles, setAttachedFiles] = useState<CopilotFileAttachment[]>([]);
    const [isUploading, setIsUploading] = useState(false);
    const [artifacts, setArtifacts] = useState<Array<{ id: string; title: string; summary: string; content: string; kind?: string }>>([]);

    // Thread management (frontend-only — parent conversations not yet persisted to backend)
    const [isThreadsLoading] = useState(false);

    const {
        threads,
        setThreads,
        activeThreadId: activeConversationId,
        setActiveThreadId: setActiveConversationId,
        activeConversationTitle,
        setActiveConversationTitle,
        handleDeleteThread,
        handleRenameThread,
        handlePinThread,
        canStartNewChat,
    } = useCopilotThreads<any>({
        role: 'parent',
        emptyTitle: 'Active Thread',
        // No backend callbacks — Parent is local-only for now
        apiDeleteThread: undefined,
        apiRenameThread: undefined,
        apiPinThread: undefined,
        onActiveThreadChange: (nextId, nextTitle) => {
            if (!nextId) {
                setMessages([]);
                return;
            }
            // For Parent, messages are stored in the thread object itself
            const nextThread = threads.find((t) => t.id === nextId);
            setMessages(nextThread?.messages ?? []);
            setActiveConversationTitle(nextTitle);
            setHasShownGreeting(false);
        },
    });


    // Parent Context
    const {
        data: rosterChildren,
        error: parentChildrenError,
    } = useParentChildren();
    const [children, setChildren] = useState<any[]>(isDemo ? DEMO_CHILDREN : []);
    const [selectedChildId, setSelectedChildId] = useState<string | null>(isDemo ? DEMO_CHILDREN[0].id : null);
    const [performanceData, setPerformanceData] = useState<any | null>(isDemo ? demoChildSummary : null);
    const [selectedSubject, setSelectedSubject] = useState<string>('All subjects');
    const artifactState = useArtifactState();
    const { activeArtifact, setActiveArtifact, isBuilding, setIsBuilding, activeVersionId } = artifactState;

    useEffect(() => {
        // Ensure demo user is logically "logged in" (but don't persist to localStorage)
        if (isDemo && currentUser?.id !== 'parent_1' && typeof login === 'function') {
            login('parent', undefined, false);
        }
    }, [isDemo, currentUser, login]);



    useEffect(() => {
        if (isDemo) {
            setChildren(DEMO_CHILDREN);
            return;
        }

        const childrenToSet = rosterChildren.length > 0 ? rosterChildren : [];
        setChildren(childrenToSet as any[]);

        if (parentChildrenError) {
            setServiceNotice(parentChildrenError);
        } else {
            setServiceNotice(null);
        }

        if (rosterChildren.length > 0 && navState?.preferredChildId) {
            const hasMatch = rosterChildren.some((child) => child.id === navState.preferredChildId);
            setSelectedChildId(hasMatch ? navState.preferredChildId : rosterChildren[0].id);
            return;
        }

        if (childrenToSet.length > 0 && !selectedChildId) {
            setSelectedChildId(childrenToSet[0].id);
        } else if (childrenToSet.length === 0) {
            setSelectedChildId(null);
            setPerformanceData(null);
        }
    }, [
        isDemo,
        rosterChildren,
        parentChildrenError,
        navState?.preferredChildId,
        selectedChildId,
    ]);

    useEffect(() => {
        if (isDemo || !selectedChildId) {
            return;
        }

        const childStillExists = children.some((child) => child.id === selectedChildId);
        if (!childStillExists) {
            setSelectedChildId(children[0]?.id ?? null);
        }
    }, [isDemo, children, selectedChildId]);

    useEffect(() => {
        if (isDemo) return;
        if (isAuthLoading || !currentUser) return;
        if (!selectedChildId) {
            setPerformanceData(null);
            return;
        }

        let cancelled = false;
        const ctrl = new AbortController();

        dataService.getParentChildSummary(selectedChildId).then(summary => {
            if (cancelled) return;
            setServiceNotice(null);
            setPerformanceData(summary);
        }).catch((err: unknown) => {
            if (cancelled) return;
            if (err instanceof dataService.RedirectError) {
                navigate(err.to);
                return;
            }
            const normalized = dataService.toEloraServiceError(err);
            setServiceNotice(dataService.getFriendlyServiceErrorMessage(normalized));
            setPerformanceData(null);
        });

        return () => {
            cancelled = true;
            ctrl.abort();
            setMessages([]);
            setActiveConversationId(null);
            setThreads([]);
        };
    }, [selectedChildId, isDemo, navigate, isAuthLoading, currentUser]);

    const messagesEndRef = useRef<HTMLDivElement>(null);
    const messagesAreaRef = useRef<HTMLDivElement>(null);
    const isNearBottomRef = useRef(true);
    const threadCreationLock = useRef<Promise<string> | null>(null);
    const abortControllerRef = useRef<AbortController | null>(null);
    const rafRef = useRef<number | null>(null);
    const lastChunkTimeRef = useRef<number>(0);
    const isMountedRef = useRef(true);
    const [showScrollButton, setShowScrollButton] = useState(false);

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
            if (rafRef.current !== null) {
                cancelAnimationFrame(rafRef.current);
                rafRef.current = null;
            }
        };
    }, []);

    const currentChild = children.find(c => c.id === selectedChildId) || null;
    const childName = currentChild?.name || 'your child';
    const alertConcepts = performanceData?.alerts || [];
    const hasParentContextData = children.length > 0 || Boolean(performanceData);

    const buildPrompts = (): string[] => {
        return [
            PARENT_PROGRESS_CHIP,
            PARENT_HOME_SUPPORT_CHIP,
            'Draft a respectful message to my child\'s teacher.',
            'Help me encourage my child about school this week.',
            'Suggest two questions for my next parent-teacher meeting.',
            'Explain the importance of algebra to my middle-schooler.',
        ];
    };

    const handleSend = async (
        text: string, 
        taggedAssignment?: any,
        referenceMentions?: import('../lib/llm/types').ReferenceMention[]
    ) => {
        const { message: normalizedMessage, useCase: resolvedUseCase } = resolveParentPromptConfig(text);
        const query = normalizedMessage.trim();
        if (!query || showAuthGate) return;
        const nowIso = new Date().toISOString();
        let threadId = activeConversationId;
        const isLocalThread = threadId?.startsWith('local-');
        
        if (!threadId || isLocalThread) {
            if (threadCreationLock.current) {
                threadId = await threadCreationLock.current;
            } else {
                threadCreationLock.current = (async () => {
                    try {
                        const newMockId = `parent-${Date.now()}`;
                        await Promise.resolve(newMockId);
                        
                        const customTitle = (activeConversationTitle && activeConversationTitle !== 'Active Thread' && activeConversationTitle !== 'New Chat') ? activeConversationTitle : null;
                        const titleFromQuery = customTitle || query.slice(0, 42) || 'New Chat';
                        const seededThread = {
                            id: newMockId,
                            title: titleFromQuery,
                            createdAt: nowIso,
                            updatedAt: nowIso,
                            isPinned: false,
                            messages: [],
                        };
                        
                        setActiveConversationId(newMockId);
                        setActiveConversationTitle(seededThread.title);
                        
                        if (isLocalThread) {
                            setThreads((prev) => [seededThread, ...prev.filter((t) => t.id !== activeConversationId && t.id !== newMockId)]);
                        } else {
                            setThreads((prev) => [seededThread, ...prev.filter((t) => t.id !== newMockId)]);
                        }
                        
                        return newMockId;
                    } finally {
                        threadCreationLock.current = null;
                    }
                })();
                threadId = await threadCreationLock.current;
            }
        }
        const isFirstMessage = messages.filter((msg) => msg.role === 'user').length === 0;
        const recentUserPrompts = messages
            .filter((msg) => msg.role === 'user')
            .map((msg) => msg.content.trim())
            .filter(Boolean)
            .slice(-3);

        const newUserMsg: Message = {
            id: Date.now().toString(),
            role: 'user',
            content: query,
            useCase: resolvedUseCase,
            fileAttachments: [...attachedFiles],
        };

        setMessages(prev => [...prev, newUserMsg]);
        setScaffoldingPrompt('');
        setIsThinking(true);
        setServiceNotice(null);

        if (isDemo) {
            const matchedStarter = PARENT_PREVIEW_STARTERS.find(
                (s) => s.prompt === text.trim() || s.prompt === query
            );
            if (matchedStarter && PARENT_PREVIEW_RESPONSES[matchedStarter.id]) {
                const replyId = 'msg-parent-preview-' + Date.now();
                const previewMsg: Message = {
                    id: replyId,
                    role: 'assistant',
                    content: PARENT_PREVIEW_RESPONSES[matchedStarter.id],
                    useCase: resolvedUseCase,
                    metadata: { isStreaming: false, isPreview: true },
                    isComplete: true,
                    showFeedback: false,
                };
                setTimeout(() => {
                    if (!isMountedRef.current) return;
                    setMessages(prev => [...prev, previewMsg]);
                    setIsThinking(false);
                }, 180);
                return;
            }
        }

        if (threadId && !isDemo) {
            try {
                await dataService.appendParentConversationMessage(threadId, {
                    role: 'user',
                    content: query,
                    source: 'parent_copilot_page',
                });
            } catch (persistError) {
                console.error('Failed to persist parent user message:', persistError);
            }
        }

        const streamingMessageId = 'msg-stream-' + Date.now();
        try {
            // Context enrichment for parent
            const contextStep: Step = {
                id: `ctx-${Date.now()}`,
                text: `Checking ${childName}'s recent data…`
            };

            const data = isDemo ? demoChildSummary : performanceData;
            const weakTopic = data?.weakTopics?.[0] ?? "none";
            const upcomingCount = data?.upcoming?.length ?? 0;
            const avgScore = data?.child?.score ? `${data.child.score}%` : "not available";

            const contextStr = [
                `You are helping the parent of ${childName}.`,
                `${childName} is currently in ${currentChild?.grade || "their current class"}.`,
                `Average accuracy: ${avgScore}.`,
                weakTopic !== "none" ? `Struggling area: ${weakTopic}.` : "No major struggling areas detected.",
                upcomingCount > 0 ? `There are ${upcomingCount} upcoming assignments.` : "No major assignments coming up.",
                selectedSubject !== 'All subjects' ? `Specifically asking about ${selectedSubject}.` : ""
            ].filter(Boolean).join(' ');

            let telemetrySteps: any[] = [];
 
            if (abortControllerRef.current) {
                abortControllerRef.current.abort();
            }
            abortControllerRef.current = new AbortController();

            const initialAssistantMsg: Message = {
                id: streamingMessageId,
                role: 'assistant',
                content: '',
                steps: [contextStep],
                useCase: resolvedUseCase,
                conversationId: null,
                source: 'ask-elora',
                threadContext: {
                    studentId: selectedChildId ?? undefined,
                    studentName: selectedChildId ? childName : undefined,
                    label: query.slice(0, 42) || 'New Chat',
                },
                isNew: true,
            };
            setMessages(prev => [...prev, initialAssistantMsg]);

            let isFirstChunk = true;
            let pendingChunkText = '';

            let finalContextStr = contextStr;
            if (activeArtifact) {
                finalContextStr += `\n<Active_Artifact_Context_v${activeVersionId}>\n${activeArtifact}\n</Active_Artifact_Context>`;
            }

            const response = await askElora({
                message: query,
                role: 'parent',
                tier,
                useCase: resolvedUseCase,
                context: finalContextStr,
                currentView: {
                    pathname: window.location.pathname,
                    activeClassId: selectedChildId || currentChild?.grade || null,
                    role: 'parent',
                },
                signal: abortControllerRef.current?.signal,
                contextMeta: !isDemo ? {
                    role: 'parent',
                    isDemo,
                    dashboardSource: navState?.source ?? 'parent_copilot_page',
                    roleContextId: selectedChildId ?? undefined,
                    roleContextLabel: selectedChildId ? childName : undefined,
                    selectedClassId: currentChild?.grade ?? null,
                    selectedClassName: currentChild?.grade ?? null,
                    selectedStudentId: selectedChildId,
                    selectedStudentName: childName,
                    selectedChildId,
                    selectedChildName: childName,
                    selectedSubject,
                    mentionedAssignment: taggedAssignment ?? navState?.mentionedAssignment ?? null,
                    referenceMentions: referenceMentions ?? [],
                } : { 
                    isDemo, 
                    mentionedAssignment: taggedAssignment ?? navState?.mentionedAssignment ?? null,
                    referenceMentions: referenceMentions ?? [],
                },
                isFirstMessage,
                recentUserPrompts,
                lastSelectedClassId: null,
                lastSelectedStudentId: selectedChildId,
                conversationId: null,
                fileAttachments: attachedFiles,
                history: messages,
                onChunk: (chunkText: string) => {
                    if (!isMountedRef.current) return;
                    if (isFirstChunk) {
                        isFirstChunk = false;
                        setIsThinking(false);
                    }
                    pendingChunkText = chunkText;
                    if (rafRef.current === null) {
                        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
                        const updateFn = () => {
                            rafRef.current = null;
                            if (!isMountedRef.current) return;
                            setMessages((prev) =>
                                prev.map((m) =>
                                    m.id === streamingMessageId
                                        ? { ...m, content: pendingChunkText }
                                        : m
                                )
                            );
                        };
                        if (lastChunkTimeRef.current && now - lastChunkTimeRef.current > 35) {
                            setTimeout(updateFn, 16);
                        } else {
                            rafRef.current = requestAnimationFrame(updateFn);
                        }
                        lastChunkTimeRef.current = now;
                    }
                },
                onTelemetry: (telemetry: any) => {
                    if (telemetry.tools_used && telemetry.tools_used.length > 0) {
                        telemetrySteps.push({ id: 'tool', text: `Tools used: ${telemetry.tools_used.join(', ')}` });
                    } else {
                        telemetrySteps.push({ id: 'tool', text: 'Thinking: Standard conversational flow, no tools invoked.' });
                    }
                    if (telemetry.memory_injected) {
                        telemetrySteps.push({ id: 'mem', text: 'Context: Retrieving past interaction relevant to [Subject].' });
                    }
                    if (telemetry.detected_state && telemetry.detected_state !== 'NEUTRAL') {
                        telemetrySteps.push({ id: 'emotion', text: `Emotion Matrix: Adjusted response for ${telemetry.detected_state} state.` });
                    }
                }
            });

            if (rafRef.current !== null) {
                cancelAnimationFrame(rafRef.current);
                rafRef.current = null;
            }
            if (!isMountedRef.current) return;

            let { cleanContent, suggestions, metadata } = parseSuggestionsFromResponse(response, query);

            const isAborted = abortControllerRef.current?.signal.aborted;
            if (isAborted) {
                const baseText = (cleanContent || pendingChunkText).trim();
                if (!baseText.endsWith('*🛑 Generation stopped.*')) {
                    cleanContent = baseText ? `${baseText}\n\n*🛑 Generation stopped.*` : '*🛑 Generation stopped.*';
                }
            }

            const assistantMsg: Message = {
                id: streamingMessageId,
                role: 'assistant',
                steps: [contextStep, ...telemetrySteps],
                content: cleanContent,
                suggestions: isAborted ? [] : suggestions,
                useCase: resolvedUseCase,
                showFeedback: isAborted ? false : shouldShowFeedback(messages),
                metadata,
                isNew: true
            };

            setMessages(prev =>
                prev.map(m => (m.id === streamingMessageId ? assistantMsg : m))
            );
            setAttachedFiles([]);

            if (threadId && !isDemo) {
                try {
                    await dataService.appendParentConversationMessage(threadId, {
                        role: 'assistant',
                        content: cleanContent,
                        source: 'parent_copilot_page',
                    });
                } catch (persistError) {
                    console.error('Failed to persist parent assistant message:', persistError);
                }
            }

            // Parse artifact payload if present (---ARTIFACT---)
            const marker = '---ARTIFACT---';
            const idx = response.indexOf(marker);
            if (idx >= 0) {
                const tail = response.slice(idx + marker.length).trim();
                try {
                    const obj = JSON.parse(tail);
                    if (obj && obj.title && obj.content) {
                        setArtifacts((prev) => [{ id: String(Date.now()), title: obj.title, summary: obj.summary || '', content: obj.content, kind: obj.kind || 'parent_report' }, ...prev]);
                    }
                } catch (err) {
                    // not JSON — ignore
                }
            }

            // Keep thread history synced for parent role.
            const finalThreadId = threadId;
            const titleFromQuery = query.slice(0, 42) || 'New Chat';
            setThreads(prev => {
                const next = prev.map(t => {
                    if (t.id !== finalThreadId) return t;
                    const existingMessages = Array.isArray(t.messages) ? t.messages : [];
                    return {
                        ...t,
                        title: t.title === 'New Chat' ? titleFromQuery : t.title,
                        updatedAt: new Date().toISOString(),
                        messages: [...existingMessages, newUserMsg, assistantMsg],
                    };
                });
                return next.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
            });
        } catch (error: unknown) {
            if ((error as any)?.name === 'AbortError' || (error as any)?.name === 'CanceledError' || (error as any)?.message === 'Aborted' || (error as any)?.message?.includes('AbortError') || abortControllerRef.current?.signal.aborted) {
                setMessages((prev) =>
                    prev.map((m) => {
                        if (m.id === streamingMessageId) {
                            const baseText = m.content.trim();
                            const finalContent = baseText.endsWith('*🛑 Generation stopped.*')
                                ? baseText
                                : baseText ? `${baseText}\n\n*🛑 Generation stopped.*` : '*🛑 Generation stopped.*';
                            return { ...m, content: finalContent };
                        }
                        return m;
                    })
                );
                return;
            }
            console.error('API call failed:', error);
            if (!isMountedRef.current) return;
            if (error instanceof dataService.RedirectError) {
                navigate(error.to);
                // Do NOT return — allow finally to clear loading states
            } else {
                const normalized = dataService.toEloraServiceError(error);
                setServiceNotice(dataService.getFriendlyServiceErrorMessage(normalized));
                const errorContent = "I'm sorry, I'm having trouble connecting right now. Please try again.";
                setMessages(prev =>
                    prev.map(m =>
                        m.id === streamingMessageId
                            ? {
                                  id: Date.now().toString() + '-err',
                                  role: 'assistant',
                                  content: errorContent,
                              }
                            : m
                    )
                );
            }
        } finally {
            if (rafRef.current !== null) {
                cancelAnimationFrame(rafRef.current);
                rafRef.current = null;
            }
            if (isMountedRef.current) {
                setIsThinking(false);
                setAttachedFiles([]);
                setIsUploading(false);
            }
        }
    };

    const handleFileAttach = async (file: File) => {
        if (attachedFiles.length >= 5) return;
        setIsUploading(true);
        const res = await uploadCopilotFile(file);
        setIsUploading(false);
        if (res.success && res.file) {
            setAttachedFiles(prev => [...prev, res.file!]);
        } else {
            console.error('Upload failed:', res.error);
        }
    };

    const handleFileRemove = (fileId: string) => {
        setAttachedFiles(prev => prev.filter(f => f.id !== fileId));
    };

    const handleChildChange = (id: string | null) => {
        setSelectedChildId(id);
    };

    // ── Auto-scroll & ResizeObserver tracking ─────────────────────────────────
    const handleMessagesScroll = () => {
        if (!messagesAreaRef.current) return;
        const { scrollTop, scrollHeight, clientHeight } = messagesAreaRef.current;
        const distFromBottom = scrollHeight - scrollTop - clientHeight;
        isNearBottomRef.current = distFromBottom <= 150;
        setShowScrollButton(distFromBottom > 150);
    };

    useEffect(() => {
        const container = messagesAreaRef.current;
        if (!container) return;

        const observer = new ResizeObserver(() => {
            const { scrollTop, scrollHeight, clientHeight } = container;
            const distFromBottom = scrollHeight - scrollTop - clientHeight;
            if (distFromBottom <= 150) {
                messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
            }
        });

        observer.observe(container);
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        if (!isNearBottomRef.current) return;
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
        isNearBottomRef.current = true;
        setShowScrollButton(false);
    }, [messages, isThinking, scaffoldingPrompt]);

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
        isNearBottomRef.current = true;
        setShowScrollButton(false);
    };

    // Thread management handlers
    const handleSelectThread = useCallback((id: string) => {
        if (id === activeConversationId) return;
        const thread = threads.find((t) => t.id === id);
        if (!thread) return;

        setActiveConversationId(id);
        const title = thread.title?.trim() || 'Active Thread';
        setActiveConversationTitle(title);
        setMessages(thread.messages || []);
        setHasShownGreeting(false);
    }, [activeConversationId, threads]);

    const handleNewThread = useCallback(() => {
        if (!canStartNewChat(messages.some(m => m.role === 'user' || m.role === 'assistant'))) {
            return; // Prevent phantom thread accumulation (VULN-008 fix)
        }
        const localId = `local-${Date.now()}`;
        const newThread = {
            id: localId,
            title: 'New Chat',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            isPinned: false,
            messages: [],
        };
        setThreads(prev => [newThread as any, ...prev]);
        setActiveConversationId(localId);
        setActiveConversationTitle('New Chat');
        setMessages([]);
        setHasShownGreeting(false);
    }, [messages, canStartNewChat]);

    // handleDeleteThread, handleRenameThread, handlePinThread — provided by useCopilotThreads hook

    const currentPrompts = buildPrompts();
    const showAuthGate = !isDemo && shouldGateCopilotAccess({ isVerified, isGuest });

    // ── Skill indicator ───────────────────────────────────────────────────────
    const activeParentSkills = getActiveSkillsForContext('parent', 'parent_chat');
    const showParentSkillIndicator =
        isParentSkillsEnabled() &&
        activeParentSkills.some((skill) => skill.id === 'elora-parent-plain-language');

    const canCreateNewChat =
        !activeConversationId || messages.some((msg) => msg.role === 'user' || msg.role === 'assistant');

    const sidebarContent = showAuthGate ? <></> : (
        <div className="h-full">
            <CopilotThreadSidebar
                role="parent"
                themeColor="#D97706"
                threads={threads}
                activeId={activeConversationId}
                onSelect={handleSelectThread}
                onNew={handleNewThread}
                onDelete={handleDeleteThread}
                onRename={handleRenameThread}
                onPin={handlePinThread}
                isLoading={isThreadsLoading}
                canCreateNewChat={canCreateNewChat}
                classes={children.map((child) => ({ id: child.id, name: child.name }))}
                selectedClassId={selectedChildId}
                onClassSelect={handleChildChange}
            />
        </div>
    );

    const hasRenderableAssistantReply = messages.some(
        (m) => m.role === 'assistant' && m.content.trim().length > 0
    );

    return (
        <CopilotLayout
            isSidebarOpen={isSidebarOpen}
            setIsSidebarOpen={setIsSidebarOpen}
            isDemo={isDemo}
            role="Parent"
            themeColor="#D97706" // Brand Orange
            logout={logout}
            navigate={navigate}
            demoBanner={!embeddedInShell && isDemo && <DemoBanner />}
            hidePrimarySidebar={embeddedInShell || showAuthGate || isDemo}
            hideContextSidebar={true}
            sidebar={<></>}
            lockToViewportHeight={!embeddedInShell && !showAuthGate}
            useViewportHeight={!embeddedInShell && isDemo}
            contentMaxWidth="max-w-none"
            chatAreaClassName={
                isDemo
                    ? 'flex-1 h-full flex flex-col min-w-0 bg-[#FDFBF5] relative overflow-hidden'
                    : 'flex-1 h-full flex flex-col min-w-0 bg-slate-50 relative overflow-hidden'
            }
        >
            {!isDemo && (
                <CopilotMobileHeader themeColor="#D97706" onOpenSidebar={() => setIsMobileThreadDrawerOpen(true)} />
            )}


            {showAuthGate ? (
                <CopilotAuthGate role="Parent" themeColor="#D97706" />
            ) : (
                <CopilotLayoutShell 
                    role="parent" 
                    leftRail={isDemo ? <></> : sidebarContent}
                    isMobileSidebarOpen={isMobileThreadDrawerOpen}
                    onCloseMobileSidebar={() => setIsMobileThreadDrawerOpen(false)}
                    isDesktopSidebarOpen={isDemo ? false : true}
                    canvasBgClassName={isDemo ? 'bg-[#FDFBF5]' : undefined}
                >
                    <ArtifactContext.Provider value={artifactState}>
                        <div className={`flex flex-col lg:flex-row w-full min-h-0 overflow-hidden relative transition-colors duration-500 ${
                            isDemo
                                ? 'flex-1 bg-[#FDFBF5]'
                                : 'h-[calc(100vh-4rem)] h-[calc(100dvh-4rem)] bg-gray-50/50 dark:bg-[var(--elora-chat-canvas)]'
                        } ${activeArtifact ? 'p-3 md:p-5 gap-4' : ''}`}>
                            <div className={`flex flex-col min-h-0 min-w-0 transition-all duration-300 ${activeArtifact ? 'flex-1 lg:w-1/2 xl:w-7/12 border border-slate-200/80 rounded-2xl overflow-hidden shadow-sm bg-white' : 'flex-1 w-full'}`}>
                                <div
                                    ref={messagesAreaRef}
                                    onScroll={handleMessagesScroll}
                                    className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden w-full scroll-smooth ${
                                        isDemo ? 'px-4 sm:px-6 py-4 space-y-6' : 'p-4 md:p-6 space-y-6 pb-6 md:pb-8'
                                    }`}
                                >
                                    <div className={`${isDemo ? 'max-w-3xl w-full' : 'max-w-[720px]'} mx-auto flex flex-col min-h-full`}>
                                {serviceNotice && (
                                    <div className="rounded-xl border border-orange-200 dark:border-orange-900/50 bg-orange-50 dark:bg-orange-950/30 px-4 py-2 text-xs font-medium text-orange-800 dark:text-orange-400 mb-6 transition-colors duration-500">
                                        {serviceNotice}
                                    </div>
                                )}
                                {!isDemo && (
                                    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/20 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 mb-4 transition-colors duration-500">
                                        Parent Copilot conversations are session-only for now and do not persist after refresh.
                                    </div>
                                )}
                                {!isDemo && !hasParentContextData && (
                                    <div className="rounded-xl border border-sky-200 dark:border-sky-900/50 bg-sky-50 dark:bg-sky-950/30 px-4 py-2 text-xs font-medium text-sky-800 dark:text-sky-400 mb-6 transition-colors duration-500">
                                        We do not see child progress data yet, so Copilot will provide general support guidance.
                                    </div>
                                )}
                                {messages.length === 0 ? (
                                    isDemo ? (
                                        <div className="flex-1 flex flex-col justify-center py-4 sm:py-8">
                                            <div className="w-full">
                                                <p className="text-xs font-semibold uppercase tracking-wider text-[#007d7b] mb-2">
                                                    Sample student · Jordan Lee
                                                </p>
                                                <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#28193D] font-sans">
                                                    Welcome! Previewing a parent workspace.
                                                </h1>
                                                <p className="mt-2 text-sm sm:text-base text-[#46315C] leading-relaxed">
                                                    Get calm, plain-English weekly progress summaries and practical ways to help at home before WA1.
                                                </p>

                                                <div className="mt-6 space-y-2.5">
                                                    {PARENT_PREVIEW_STARTERS.map((starter) => (
                                                        <button
                                                            key={starter.id}
                                                            type="button"
                                                            onClick={() => handleSend(starter.prompt)}
                                                            className="group w-full text-left px-4 sm:px-5 py-3.5 sm:py-4 rounded-lg border border-[#28193D]/15 bg-[#FDFBF5] hover:border-[#28193D]/35 hover:bg-[#28193D]/[0.03] transition-colors flex items-center justify-between gap-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007d7b]"
                                                        >
                                                            <div className="min-w-0 space-y-1">
                                                                <div className="text-sm font-semibold text-[#28193D]">
                                                                    {starter.title}
                                                                </div>
                                                                <p className="text-xs sm:text-[13px] text-[#46315C] leading-relaxed break-words">
                                                                    {starter.subtitle}
                                                                </p>
                                                            </div>
                                                            <span
                                                                aria-hidden="true"
                                                                className="text-sm font-medium text-[#46315C] group-hover:text-[#007d7b] transition-colors shrink-0"
                                                            >
                                                                →
                                                            </span>
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="flex-1 flex items-center justify-center">
                                            <CopilotEmptyState
                                                themeColor="#D97706"
                                                userName={parentDisplayName}
                                                description={`I'm your partner in supporting ${childName}'s learning. Understand progress reports, get specific home actions, plan conversations with teachers, or ask me what I can do.`}
                                                prompts={currentPrompts}
                                                handleSend={handleSend}
                                            />
                                        </div>
                                    )
                                ) : (
                                    <div className="space-y-4">

                                        {messages.map((msg) => {
                                             if (msg.role === 'assistant' && (!msg.content || msg.content.trim() === '')) {
                                                 return null;
                                             }
                                            const lastAsstIdx = messages.map(m => m.role).lastIndexOf('assistant');
                                            const isLastAsst = msg.role === 'assistant' && messages.indexOf(msg) === lastAsstIdx;
                                            return (
                                                <CopilotMessageBubble
                                                    key={msg.id}
                                                    message={msg}
                                                    themeColor="#D97706"
                                                    thinkingStripHeader="How I found this"
                                                    shouldAutoExpandSteps={messages.filter(m => m.role === 'assistant' && m.steps && m.steps.length > 0).findIndex(m => m.id === msg.id) < 3}
                                                    copilotRole="parent"
                                                    showFeedback={msg.showFeedback}
                                                    isLastAssistantMessage={isLastAsst}
                                                    onSuggestionClick={(text) => {
                                                        setScaffoldingPrompt(text);
                                                        setTimeout(() => {
                                                            const el = document.querySelector('textarea');
                                                            el?.focus();
                                                            el?.setSelectionRange(text.length, text.length);
                                                        }, 50);
                                                    }}
                                                    feedbackSource="parent_copilot_page"
                                                />
                                            );
                                        })}
                                        {isThinking && (
                                            <CopilotThinkingBubble
                                                themeColor="#D97706"
                                                assistantName="Elora"
                                            />
                                        )}
                                        {isDemo && messages.length >= 2 && hasRenderableAssistantReply && (
                                            <p className="pt-2 text-xs text-[#46315C] leading-relaxed">
                                                Preview mode · Changes aren&apos;t saved.{' '}
                                                <Link
                                                    to="/signup"
                                                    className="font-medium text-[#007d7b] hover:text-[#28193D] underline underline-offset-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007d7b] rounded"
                                                >
                                                    Create a free account to save progress →
                                                </Link>
                                            </p>
                                        )}
                                        <div ref={messagesEndRef} className="h-4" />
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className={
                            isDemo
                                ? 'shrink-0 bg-[#FDFBF5] px-4 sm:px-6 pt-2 pb-5 sm:pb-6 z-10'
                                : 'shrink-0 border-t border-slate-200/80 dark:border-[var(--elora-border-subtle)] bg-white dark:bg-[var(--elora-surface-main)] px-3 sm:px-6 py-3 sm:py-4 z-10 transition-colors duration-500'
                        }>
                            <div className="max-w-3xl mx-auto space-y-4">

                                {attachedFiles.length > 0 && (
                                    <div className="mb-3">
                                        <div className="flex items-center justify-between mb-2">
                                            <div>
                                                <span className="text-[12px] text-slate-400 dark:text-[var(--elora-text-muted)]">Context:</span>
                                            </div>
                                            <div className="text-[12px] text-slate-400 dark:text-[var(--elora-text-muted)]">
                                                {isThinking ? (attachedFiles.length > 0 ? 'Reading your materials…' : 'Got it — thinking…') : ''}
                                            </div>
                                        </div>
                                        <div>
                                            <CopilotContextBar sources={attachedFiles.map(f => ({ id: f.id, label: f.name, type: 'File' }))} />
                                        </div>
                                    </div>
                                )}

                                {isDemo && messages.filter(m => m.role === 'user').length >= 3 ? (
                                    <div className="bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl p-6 text-center shadow-xl">
                                        <div className="text-2xl mb-2">✨</div>
                                        <p className="text-sm font-semibold text-slate-800 mb-1">You've reached the end of the demo!</p>
                                        <p className="text-xs text-slate-500 mb-5">Create a free account to unlock Elora's full memory and infinite conversations.</p>
                                        <div className="flex items-center justify-center gap-3">
                                            <button
                                                onClick={() => navigate('/login')}
                                                className="px-5 py-2.5 text-sm font-medium rounded-xl border border-slate-200 text-slate-600 hover:border-orange-300 hover:text-orange-700 transition-all"
                                            >
                                                Log In
                                            </button>
                                            <button
                                                onClick={() => navigate('/signup')}
                                                className="px-5 py-2.5 text-sm font-semibold rounded-xl bg-[#D97706] text-white hover:bg-[#b45309] shadow-sm shadow-orange-200 transition-all"
                                            >
                                                Create Free Account
                                            </button>
                                        </div>
                                    </div>
                                ) : (
                                    <CopilotInputBar
                                        initialValue={scaffoldingPrompt}
                                        onSend={handleSend}
                                        isThinking={isThinking}
                                        themeColor="#D97706"
                                        placeholder={`Ask about ${childName}'s progress or what to do at home...`}
                                        microcopy={isDemo ? undefined : 'Elora will anchor help to this item'}
                                        files={attachedFiles}
                                        onFileAttach={handleFileAttach}
                                        onFileRemove={handleFileRemove}
                                        isUploading={isUploading}
                                        role="parent"
                                        tier={tier}
                                        onTierChange={setTier}
                                        showPrivacyNote={false}
                                        editorial={isDemo}
                                        containerClassName={isDemo ? undefined : 'rounded-[32px]'}
                                        onStop={() => {
                                            abortControllerRef.current?.abort();
                                            setIsThinking(false);
                                        }}
                                        mentionContexts={[
                                            ...children.map((c: any) => ({
                                                id: c.id,
                                                displayLabel: c.name,
                                                entityType: 'student' as const,
                                                entityId: c.id,
                                                subtitle: 'Child Context',
                                            })),
                                            ...(performanceData?.upcoming || []).map((a: any) => ({
                                                id: a.id,
                                                displayLabel: a.title,
                                                entityType: 'assignment' as const,
                                                entityId: a.id,
                                                subtitle: 'Upcoming Task',
                                            })),
                                        ]}
                                    />
                                )}
                            </div>
                        </div>

                        {showScrollButton && (
                            <button
                                onClick={scrollToBottom}
                                className="fixed bottom-32 right-8 p-3 bg-white border border-slate-200 rounded-full shadow-lg text-slate-400 hover:text-[#D97706] hover:border-orange-200 transition-all animate-in fade-in slide-in-from-bottom-4 duration-300 z-50"
                                title="Scroll to bottom"
                            >
                                <ChevronDown size={20} />
                            </button>
                        )}
                            </div>

                            {activeArtifact && (
                                <div className="fixed inset-0 z-50 p-2 sm:p-4 bg-black/40 backdrop-blur-sm lg:relative lg:inset-auto lg:z-auto lg:p-0 lg:bg-transparent lg:w-1/2 xl:w-5/12 h-full min-h-0 animate-in slide-in-from-right-5 duration-300">
                                    <InteractiveCanvas 
                                        code={activeArtifact} 
                                        isOpen={!!activeArtifact} 
                                        isBuilding={isBuilding}
                                        onClose={() => {
                                            setActiveArtifact(null);
                                            setIsBuilding(false);
                                        }}
                                    />
                                </div>
                            )}
                        </div>
                    </ArtifactContext.Provider>
                </CopilotLayoutShell>
            )}
            <ArtifactStudio artifacts={artifacts} onClose={() => setArtifacts([])} />
        </CopilotLayout>
    );
};

export default ParentCopilotPage;
