import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
    ChevronDown,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { useSidebarState } from '../hooks/useSidebarState';
import { useDemoMode } from '../hooks/useDemoMode';
import { shouldGateCopilotAccess } from '../hooks/useAuthGate';
import { DemoBanner } from '../components/DemoBanner';
import { demoTeacherName, demoInsights } from '../demo/demoTeacherScenarioA';
import { TEACHER_PREVIEW_STARTERS, TEACHER_PREVIEW_RESPONSES } from '../demo/previewResponses';
import { getUserGreetingName } from '../utils/userGreeting';
import * as dataService from '../services/dataService';
import { assignmentSyncService } from '../services/assignmentSyncService';
import { _deletedAssignmentIds } from '../services/dataService';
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
import { useAutoTitle } from '../hooks/useAutoTitle';
import { useTeacherClasses } from '../hooks/useTeacherClasses';
import type { UseCase } from '../lib/llm/types';
import { getActiveSkillsForContext } from '../lib/llm/skills';
import { useAssignmentContext } from '../contexts/AssignmentContext';
import type { MentionedAssignment } from '../lib/llm/types';
import { resolveDisplayName } from '../utils/userGreeting';
import {
    createInitialConversationMemory,
    type CopilotConversationMemory,
    updateMemoryOnAssignmentGenerated,
} from '../services/copilotConversationMemory';
import { isTeacherSkillsEnabled } from '../lib/config/featureFlags';

// ── Utilities ─────────────────────────────────────────────────────────────────

const getWeekStartLocal = (value: Date) => {
    const start = new Date(value);
    const day = start.getDay();
    const offset = (day + 6) % 7;
    start.setDate(start.getDate() - offset);
    start.setHours(0, 0, 0, 0);
    return start;
};

const getWeekKey = (value: string | Date) =>
    getWeekStartLocal(new Date(value)).toISOString().slice(0, 10);

const formatWeekStart = (value: string | Date) =>
    new Intl.DateTimeFormat(undefined, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
    }).format(getWeekStartLocal(new Date(value)));

const buildCurrentWeekTitle = (className: string) => className;

const buildWeekOfTitle = (createdAt: string, className: string) =>
    `Week of ${formatWeekStart(createdAt)} – ${className}`;

const TEACHER_ASSIGNMENT_DRAFT_CHIP = 'Draft an assignment on this topic for this level';
const TEACHER_ASSIGNMENT_DRAFT_PROMPT =
    'Plan my next assignment on [topic] for [level]. Include objective, task flow, and one formative check.';
const TEACHER_SUMMARY_CHIP = 'Summarise my upcoming assignments';
const TEACHER_SUMMARY_PROMPT =
    'Summarise my upcoming assignments for this week, then list priority next actions.';
const TEACHER_DIFFERENTIATION_CHIP = 'Differentiate this task for struggling learners';
const TEACHER_DIFFERENTIATION_PROMPT =
    'Differentiate tasks for struggling learners while keeping standards clear and achievable.';

const TEACHER_DATA_TRIAGE_PATTERN =
    /\b(behind|struggling|weak|low score|underperform|intervention|triage)\b/i;

const resolveTeacherPromptConfig = (rawText: string): { message: string; useCase: UseCase } => {
    const trimmed = rawText.trim();

    if (trimmed === TEACHER_ASSIGNMENT_DRAFT_CHIP) {
        return {
            message: TEACHER_ASSIGNMENT_DRAFT_PROMPT,
            useCase: 'teacher_chat',
        };
    }

    if (trimmed === TEACHER_SUMMARY_CHIP) {
        return {
            message: TEACHER_SUMMARY_PROMPT,
            useCase: 'teacher_chat',
        };
    }

    if (trimmed === TEACHER_DIFFERENTIATION_CHIP) {
        return {
            message: TEACHER_DIFFERENTIATION_PROMPT,
            useCase: 'teacher_data_triage',
        };
    }

    if (TEACHER_DATA_TRIAGE_PATTERN.test(trimmed)) {
        return {
            message: trimmed,
            useCase: 'teacher_data_triage',
        };
    }

    return {
        message: trimmed,
        useCase: 'teacher_chat',
    };
};

// ── HorizontalChips ───────────────────────────────────────────────────────────

const HorizontalChips: React.FC<{
    prompts: string[];
    onSend: (p: string) => void;
    themeColor: string;
}> = ({ prompts, onSend, themeColor }) => {
    const scrollRef = useRef<HTMLDivElement>(null);
    const [showOverlay, setShowOverlay] = useState(false);

    const checkScroll = () => {
        if (scrollRef.current) {
            const { scrollWidth, clientWidth } = scrollRef.current;
            setShowOverlay(scrollWidth > clientWidth);
        }
    };

    useEffect(() => {
        checkScroll();
        window.addEventListener('resize', checkScroll);
        return () => window.removeEventListener('resize', checkScroll);
    }, [prompts]);

    return (
        <div className="relative flex-1 min-w-0 mb-2">
            <div
                ref={scrollRef}
                onScroll={checkScroll}
                className="flex items-center gap-2 overflow-x-auto pb-2 no-scrollbar pr-10"
            >
                {prompts.map((prompt, idx) => (
                    <button
                        key={idx}
                        onClick={() => onSend(prompt)}
                        className="shrink-0 px-4 py-2 rounded-full text-[12px] font-semibold border whitespace-nowrap transition-all hover:scale-105 active:scale-95 shadow-sm"
                        style={{
                            backgroundColor: 'var(--elora-surface-alt)',
                            borderColor: 'var(--elora-border-subtle)',
                            color: 'var(--elora-text-strong)',
                        }}
                        onMouseEnter={(e) => {
                            e.currentTarget.style.borderColor = themeColor;
                            e.currentTarget.style.color = themeColor;
                        }}
                        onMouseLeave={(e) => {
                            e.currentTarget.style.borderColor = 'var(--elora-border-subtle)';
                            e.currentTarget.style.color = 'var(--elora-text-strong)';
                        }}
                    >
                        {prompt}
                    </button>
                ))}
            </div>
            {showOverlay && (
                <div
                    className="absolute right-0 top-0 h-[calc(100%-8px)] w-12 pointer-events-none rounded-r-full"
                    style={{ background: 'linear-gradient(to right, transparent, var(--elora-surface-main))' }}
                />
            )}
        </div>
    );
};

// ── Page component ────────────────────────────────────────────────────────────

const TeacherCopilotPage: React.FC<{ embeddedInShell?: boolean }> = ({ embeddedInShell = false }) => {
    const { isVerified, isGuest, logout, currentUser, login, isAuthLoading } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const isDemo = useDemoMode();
    const [isSidebarOpen, setIsSidebarOpen] = useSidebarState(true);
    const [isMobileThreadDrawerOpen, setIsMobileThreadDrawerOpen] = useState(false);
    const { reScopeRequested, setReScopeRequested } = useAssignmentContext();

    type TeacherCopilotNavState = {
        source?: string;
        preferredClassId?: string | null;
        contextMode?: 'class' | 'all-classes';
        mentionedAssignment?: MentionedAssignment | null;
    };

    const navState = (location.state as TeacherCopilotNavState | null) ?? null;
    const initialPreferredClassId = !isDemo && navState?.contextMode === 'class'
        ? (navState.preferredClassId ?? null)
        : null;

    const [teacherDisplayName, setTeacherDisplayName] = useState<string>(() => {
        if (isDemo) return demoTeacherName;
        return getUserGreetingName(currentUser, 'teacher', 'Teacher');
    });

    useEffect(() => {
        if (isDemo) {
            setTeacherDisplayName(demoTeacherName);
            return;
        }
        setTeacherDisplayName(getUserGreetingName(currentUser, 'teacher', 'Teacher'));
    }, [currentUser, isDemo]);

    useEffect(() => {
        const onSettings = (event: Event) => {
            const detail = (event as CustomEvent).detail as { role?: string; displayName?: string } | undefined;
            if (!detail || detail.role !== 'teacher') return;
            setTeacherDisplayName(detail.displayName || (isDemo ? demoTeacherName : 'Teacher'));
        };
        window.addEventListener('elora-settings-updated', onSettings as EventListener);
        return () => window.removeEventListener('elora-settings-updated', onSettings as EventListener);
    }, [isDemo]);
    const displayName = teacherDisplayName;
    const showAuthGate = !isDemo && shouldGateCopilotAccess({ isVerified, isGuest });

    // ── Core chat state ──
    type CopilotState = 'IDLE' | 'SUBMITTING' | 'STREAMING' | 'COMPLETED' | 'ERROR' | 'CANCELLED';
    const [messages, setMessages] = useState<Message[]>([]);
    const [scaffoldingPrompt, setScaffoldingPrompt] = useState('');
    const [copilotState, setCopilotState] = useState<CopilotState>('IDLE');
    const currentRequestIdRef = useRef<string | null>(null);
    const [tier, setTier] = useState<'pulse' | 'prism'>('pulse');
    const [activeCopilotUseCase, setActiveCopilotUseCase] = useState<UseCase>('teacher_chat');
    const [selectedClassId, setSelectedClassId] = useState<string | null>(isDemo ? 'demo-class-1' : initialPreferredClassId);
    const { data: teacherClasses } = useTeacherClasses();
    const classList = teacherClasses;
    const [serviceNotice, setServiceNotice] = useState<string | null>(null);
    const [insights, setInsights] = useState<any[]>(isDemo ? demoInsights : []);
    const [teacherStats, setTeacherStats] = useState<any[]>([]);
    const [lastGeneratedAssignment, setLastGeneratedAssignment] = useState<any | null>(null);
    const conversationMemoryRef = useRef<CopilotConversationMemory>(createInitialConversationMemory());

    useEffect(() => {
        const handleGenerated = (e: Event) => {
            const detail = (e as CustomEvent).detail;
            if (detail && detail.id) {
                setLastGeneratedAssignment(detail);
                conversationMemoryRef.current = updateMemoryOnAssignmentGenerated(
                    conversationMemoryRef.current,
                    detail.id,
                    detail.title || 'Assignment'
                );
            }
        };
        window.addEventListener('elora-assignment-generated', handleGenerated);
        return () => window.removeEventListener('elora-assignment-generated', handleGenerated);
    }, []);

    // BUG-7 FIX: Invalidate lastGeneratedAssignment when the assignment is deleted
    // from any surface (Dashboard, Studio exit, DocsPage bulk-delete, etc.).
    // Without this the copilot would show a stale "Open assignment" chip that
    // navigates to a 404 page.
    useEffect(() => {
        const unsubSync = assignmentSyncService.subscribe((event) => {
            if (event?.type !== 'ASSIGNMENT_DELETED') return;
            const ids = event.ids ?? (event.id ? [event.id] : []);
            setLastGeneratedAssignment((prev: any) => {
                if (prev && ids.includes(prev.id)) return null;
                return prev;
            });
        });

        // Belt-and-suspenders: also react to the global window event so
        // cross-tab deletions (storage fallback path) are caught.
        const handleUpdated = () => {
            setLastGeneratedAssignment((prev: any) => {
                if (prev && _deletedAssignmentIds.has(prev.id)) return null;
                return prev;
            });
        };
        window.addEventListener('elora_assignments_updated', handleUpdated);

        return () => {
            unsubSync();
            window.removeEventListener('elora_assignments_updated', handleUpdated);
        };
    }, []);

    const artifactState = useArtifactState();
    const { activeArtifact, setActiveArtifact, isBuilding, setIsBuilding, activeVersionId } = artifactState;

    // ── Thread management (unified hook) ──────────────────────────────────────
    const [
        isThreadsLoading,
        setIsThreadsLoading,
    ] = useState(false);

    const {
        threads,
        setThreads,
        activeThreadId,
        setActiveThreadId,
        activeConversationTitle,
        setActiveConversationTitle,
        handleDeleteThread,
        handleRenameThread,
        handlePinThread,
        swapLocalThread,
        canStartNewChat,
    } = useCopilotThreads<dataService.TeacherCopilotConversation>({
        role: 'teacher',
        emptyTitle: 'Active Thread',
        apiDeleteThread: async (id) => { await dataService.deleteTeacherConversation(id); },
        apiRenameThread: async (id, title) => { await dataService.updateTeacherConversationTitle(id, title); },
        onActiveThreadChange: async (nextId, nextTitle) => {
            lastSelectedThreadIdRef.current = nextId;
            setLastGeneratedAssignment(null);
            conversationMemoryRef.current = createInitialConversationMemory();
            if (!nextId || nextId.startsWith('local-') || nextId.startsWith('temp-')) {
                setMessages([]);
                return;
            }
            try {
                const msgs = await dataService.getTeacherConversationMessages(nextId);
                if (lastSelectedThreadIdRef.current === nextId) {
                    setMessages(msgs.map((p) => mapPersistedToUiMessage(p, nextId, nextTitle, null)));
                }
            } catch {
                if (lastSelectedThreadIdRef.current === nextId) {
                    setMessages([]);
                }
            }
        },
    });

    const previousActiveThreadIdRef = useRef<string | null>(null);

    useEffect(() => {
        const prevId = previousActiveThreadIdRef.current;
        if (prevId === activeThreadId) {
            return;
        }

        previousActiveThreadIdRef.current = activeThreadId;

        // If this is a local-to-server swap for the same ongoing thread, preserve conversation memory!
        const isLocalToServerUpgrade = 
            (!prevId || prevId.startsWith('local-') || prevId.startsWith('temp-')) &&
            Boolean(activeThreadId && !activeThreadId.startsWith('local-') && !activeThreadId.startsWith('temp-'));

        if (isLocalToServerUpgrade) {
            return;
        }

        // Genuine thread switch or fresh start: clean reset
        conversationMemoryRef.current = createInitialConversationMemory();
        setLastGeneratedAssignment(null);
    }, [activeThreadId]);

    // ── UI helpers ──
    const [showScrollButton, setShowScrollButton] = useState(false);
    const hasAppliedInitialContextRef = useRef(false);
    const messagesEndRef = useRef<HTMLDivElement>(null);
    const messagesAreaRef = useRef<HTMLDivElement>(null);
    const isNearBottomRef = useRef(true);
    const abortControllerRef = useRef<AbortController | null>(null);
    const rafRef = useRef<number | null>(null);
    const lastChunkTimeRef = useRef<number>(0);
    const threadCreationLock = useRef<Promise<string> | null>(null);
    const lastSelectedThreadIdRef = useRef<string | null>(null);
    const isMountedRef = useRef(true);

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


    const hasMessagesInActiveThread = messages.some(m => m.role === 'user' || m.role === 'assistant');
    // We can ALWAYS create a new chat if there's no active thread. If there is an active thread, it MUST have messages.
    const canCreateNewChat = canStartNewChat(hasMessagesInActiveThread);
    const activeTeacherSkills = getActiveSkillsForContext('teacher', activeCopilotUseCase);
    const showTeacherSkillIndicator = isTeacherSkillsEnabled()
        && activeTeacherSkills.some((skill) => skill.id === 'elora-teacher-pedagogy');

    // Ensure demo user is "logged in" for backend headers
    useEffect(() => {
        if (isDemo && currentUser?.id !== 'teacher_1' && typeof login === 'function') {
            login('teacher', undefined, false);
        }
    }, [isDemo, currentUser, login]);

    // ── Load context data ─────────────────────────────────────────────────────
    useEffect(() => {
        if (isDemo) {
            setServiceNotice(null);
            setInsights(demoInsights);
            return;
        }

        const load = async () => {
            // Wait for auth to hydrate — avoids redirect race on first mount
            if (isAuthLoading || !currentUser) return;
            const [statsResult, insightsResult] = await Promise.allSettled([
                dataService.getTeacherStats(),
                dataService.getTeacherInsights(),
            ]);

            for (const result of [statsResult, insightsResult]) {
                if (result.status === 'rejected' && result.reason instanceof dataService.RedirectError) {
                    navigate(result.reason.to);
                    return;
                }
            }

            setTeacherStats(statsResult.status === 'fulfilled' ? statsResult.value : []);
            setInsights(insightsResult.status === 'fulfilled' ? insightsResult.value : []);

            const anyRejected = statsResult.status === 'rejected' || insightsResult.status === 'rejected';
            if (anyRejected) {
                const failedResult = [statsResult, insightsResult].find(
                    (r): r is PromiseRejectedResult => r.status === 'rejected'
                );
                const normalized = dataService.toEloraServiceError(failedResult?.reason);
                setServiceNotice(`Some context data is unavailable: ${dataService.getFriendlyServiceErrorMessage(normalized)}`);
            } else {
                setServiceNotice(null);
            }
        };

        load();
    }, [isDemo, navigate, isAuthLoading, currentUser]);

    // ── Apply navState class context ──────────────────────────────────────────
    useEffect(() => {
        if (isDemo || hasAppliedInitialContextRef.current) return;
        if (navState?.contextMode === 'all-classes') {
            setSelectedClassId(null);
            hasAppliedInitialContextRef.current = true;
            return;
        }
        if (navState?.contextMode === 'class' && navState.preferredClassId && classList.length > 0) {
            const has = classList.some((c) => c.id === navState.preferredClassId);
            setSelectedClassId(has ? navState.preferredClassId : null);
            hasAppliedInitialContextRef.current = true;
            return;
        }
        if (!navState) hasAppliedInitialContextRef.current = true;
    }, [classList, isDemo, navState]);

    useEffect(() => {
        if (!selectedClassId) {
            return;
        }

        const hasSelectedClass = classList.some((classItem) => classItem.id === selectedClassId);
        if (!hasSelectedClass) {
            setSelectedClassId(null);
        }
    }, [classList, selectedClassId]);



    // ── Helpers ───────────────────────────────────────────────────────────────

    const mapPersistedToUiMessage = (
        persisted: dataService.TeacherCopilotConversationMessage,
        conversationId: string,
        conversationTitle?: string | null,
        contextClassId?: string | null
    ): Message => {
        const classId = contextClassId ?? selectedClassId ?? null;
        const className = classId ? (classList.find((c: any) => c.id === classId)?.name ?? null) : null;
        return {
            id: persisted.id,
            role: persisted.role,
            content: persisted.content,
            intent: persisted.intent ?? undefined,
            conversationId,
            persistedAt: persisted.createdAt,
            source: persisted.source ?? undefined,
            threadContext: {
                classId,
                className,
                label: conversationTitle ?? buildCurrentWeekTitle(className ?? 'Overview'),
            },
            showFeedback: persisted.role === 'assistant' ? shouldShowFeedback([]) : false,
        };
    };

    const getThreadTitle = (conversation: dataService.TeacherCopilotConversation, className: string) => {
        const currentWeekKey = getWeekKey(new Date());
        const conversationWeekKey = getWeekKey(conversation.createdAt);
        const rawTitle = conversation.title?.trim();
        if (conversationWeekKey === currentWeekKey) return buildCurrentWeekTitle(className);
        if (rawTitle && (rawTitle.startsWith('Week of ') || rawTitle.startsWith('This week –'))) return rawTitle;
        if (rawTitle) return `Previous thread - ${className}`;
        return buildWeekOfTitle(conversation.createdAt, className);
    };

    const currentClass = classList.find((c) => c.id === selectedClassId);
    const currentClassName = currentClass?.name || 'Overview';
    const hasTeacherContextData = classList.length > 0 || insights.length > 0;

    // ── Load threads for current context ─────────────────────────────────────
    useEffect(() => {
        if (isDemo) return;

        let cancelled = false;

        const loadThreadsForContext = async () => {
            setActiveThreadId(null);
            setMessages([]);
            setThreads([]);
            setIsThreadsLoading(true);
            try {
                // Fetch ALL conversations globally — no classId filter.
                // The classId selector controls LLM context only, not thread visibility.
                let conversations = await dataService.listTeacherConversations();
                if (cancelled) return;

                // Auto-Cleanup: filter out completely empty threads matching 'New Chat' 
                // that aren't realistically populated yet, unless it's the only one.
                if (conversations.length > 1) {
                    conversations = conversations.filter((c, idx) => {
                        if (idx === 0) return true; // always keep most recent as fallback
                        if (c.title === 'New Chat' && c.updatedAt === c.createdAt) return false;
                        return true;
                    });
                }

                try {
                    const pinned = JSON.parse(localStorage.getItem('teacher_pinned_threads') || '[]');
                    setThreads(conversations.map(t => ({ ...t, isPinned: pinned.includes(t.id) })));
                } catch (e) {
                    setThreads(conversations);
                }

                if (conversations.length === 0) {
                    setActiveThreadId(null);
                    setActiveConversationTitle(buildCurrentWeekTitle(currentClassName));
                    setMessages([]);
                    return;
                }

                const currentWeekKey = getWeekKey(new Date());
                const currentConversation =
                    conversations.find((c) => getWeekKey(c.createdAt) === currentWeekKey) ?? conversations[0];
                const resolvedTitle = getThreadTitle(currentConversation, currentClassName);

                setActiveThreadId(currentConversation.id);
                setActiveConversationTitle(resolvedTitle);

                const persistedMessages = await dataService.getTeacherConversationMessages(currentConversation.id);
                if (cancelled) return;

                setMessages(
                    persistedMessages.map((p) =>
                        mapPersistedToUiMessage(
                            p,
                            currentConversation.id,
                            resolvedTitle,
                            currentConversation.classId ?? selectedClassId ?? null
                        )
                    )
                );
            } catch (error) {
                console.error('Failed to load teacher copilot conversations:', error);
            } finally {
                if (!cancelled) setIsThreadsLoading(false);
            }
        };

        setActiveThreadId(null);
        setMessages([]);
        setThreads([]);
        loadThreadsForContext();
        return () => {
            cancelled = true;
            setActiveThreadId(null);
            setMessages([]);
            setThreads([]);
        };
    }, [isDemo, classList.length]);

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
    }, [messages, copilotState, scaffoldingPrompt]);

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
        isNearBottomRef.current = true;
        setShowScrollButton(false);
    };

    // ── Demo initial state ────────────────────────────────────────────────────
    // Demo mode starts with a completely empty message list (blank slate).
    // No canned messages or mock student names are injected.

    // ── Context change ────────────────────────────────────────────────────────
    const handleContextChange = (classId: string | null) => {
        if (classId === selectedClassId) return;
        setSelectedClassId(classId);
    };

    // ── Thread management handlers ────────────────────────────────────────────

    const handleSelectThread = useCallback(async (id: string) => {
        if (id === activeThreadId) return;
        const thread = threads.find((t) => t.id === id);
        if (!thread) return;

        lastSelectedThreadIdRef.current = id;
        setActiveThreadId(id);
        const title = getThreadTitle(thread, currentClassName);
        setActiveConversationTitle(title);
        setMessages([]);
        setLastGeneratedAssignment(null);
        conversationMemoryRef.current = createInitialConversationMemory();

        if (id.startsWith('local-') || id.startsWith('temp-')) {
            return;
        }

        try {
            const persistedMessages = await dataService.getTeacherConversationMessages(id);
            if (lastSelectedThreadIdRef.current === id) {
                setMessages(
                    persistedMessages.map((p) =>
                        mapPersistedToUiMessage(p, id, title, thread.classId ?? selectedClassId ?? null)
                    )
                );
            }
        } catch (error) {
            console.error('Failed to load thread messages:', error);
            if (lastSelectedThreadIdRef.current === id) {
                setMessages([]);
            }
        }
    }, [activeThreadId, threads, currentClassName, selectedClassId]);

    const handleNewThread = useCallback(() => {
        if (!canStartNewChat(hasMessagesInActiveThread)) {
            return;
        }

        const preferredTitle = buildCurrentWeekTitle(currentClassName);
        const localId = `local-${Date.now()}`;
        
        const newThread = {
            id: localId,
            title: preferredTitle,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            isPinned: false,
        };
        
        setThreads((prev) => [newThread as any, ...prev]);
        setActiveThreadId(localId);
        setActiveConversationTitle(preferredTitle);
        setMessages([]);
        setLastGeneratedAssignment(null);
        conversationMemoryRef.current = createInitialConversationMemory();
    }, [currentClassName, canStartNewChat, hasMessagesInActiveThread]);

    // handleDeleteThread, handleRenameThread, handlePinThread — provided by useCopilotThreads hook

    // ── Auto-title ────────────────────────────────────────────────────────────
    const activeThread = threads.find((t) => t.id === activeThreadId);

    useAutoTitle({
        conversationId: activeThreadId,
        messages,
        currentTitle: activeThread?.title ?? activeConversationTitle,
        onTitleGenerated: (title) => {
            if (activeThreadId) {
                handleRenameThread(activeThreadId, title);
            }
        },
        enabled: !isDemo && !showAuthGate,
    });

    // ── Suggestion prompts ────────────────────────────────────────────────────
    const buildPrompts = (): string[] => {
        const contextClassName = selectedClassId
            ? (classList.find((c) => c.id === selectedClassId)?.name || 'this class')
            : 'all classes';

        const scopedInsights = insights.filter((i) => {
            if (!selectedClassId) return true;
            return i.className === contextClassName || i.className === 'Overview';
        });

        const weakTopic = scopedInsights.find((i) => i.type === 'weak_topic')?.topicTag?.trim();
        const overdueItem = scopedInsights.find((i) => i.type === 'overdue_assignment');
        const attentionPrompt = 'Which students need my attention before Friday?';

        if (!selectedClassId) {
            return [
                TEACHER_ASSIGNMENT_DRAFT_CHIP,
                TEACHER_SUMMARY_CHIP,
                TEACHER_DIFFERENTIATION_CHIP,
                attentionPrompt,
                overdueItem?.assignmentTitle
                    ? `Draft a parent update for overdue work on ${overdueItem.assignmentTitle}.`
                    : 'Draft a parent update for students with overdue work.',
            ];
        }

        return [
            `Draft an assignment on ${weakTopic || 'this topic'} for ${contextClassName}.`,
            TEACHER_SUMMARY_CHIP,
            `Differentiate this task for struggling learners in ${contextClassName}.`,
            attentionPrompt,
            overdueItem?.assignmentTitle
                ? `Draft a message to families about overdue work on ${overdueItem.assignmentTitle}.`
                : `Draft a progress update for families in ${contextClassName}.`,
        ];
    };

    const currentPrompts = buildPrompts();

    // ── Rescope Trigger ────────────────────────────────────────────────────────
    useEffect(() => {
        if (reScopeRequested) {
            handleSend("I switched classes. Please re-scope the current assignment draft to match this class's curriculum.");
            setReScopeRequested(false);
        }
    }, [reScopeRequested]);

    // ── Send message ──────────────────────────────────────────────────────────
    const handleSend = async (text: string, taggedAssignment?: any, referenceMentions?: import('../lib/llm/types').ReferenceMention[]) => {
        const { message: normalizedMessage, useCase: resolvedUseCase } = resolveTeacherPromptConfig(text);
        const query = normalizedMessage.trim();
        if (!query) return;

        setActiveCopilotUseCase(resolvedUseCase);

        const isFirstMessage = messages.filter((m) => m.role === 'user').length === 0;
        const recentUserPrompts = messages
            .filter((m) => m.role === 'user')
            .map((m) => m.content.trim())
            .filter(Boolean)
            .slice(-3);

        let ensuredConversationId = activeThreadId;
        const preferredCurrentTitle = buildCurrentWeekTitle(currentClassName);
        let ensuredConversationTitle = activeConversationTitle || preferredCurrentTitle;

        const isLocalThread = ensuredConversationId?.startsWith('local-');

        if (!isDemo && (!ensuredConversationId || isLocalThread)) {
            if (threadCreationLock.current) {
                ensuredConversationId = await threadCreationLock.current;
            } else {
                threadCreationLock.current = (async () => {
                    try {
                        const localIdToReplace = ensuredConversationId;
                        const currentLocalTitle = activeConversationTitle || preferredCurrentTitle;

                        const created = await dataService.createTeacherConversation({
                            classId: selectedClassId ?? undefined,
                            title: currentLocalTitle,
                        });
                        
                        swapLocalThread(localIdToReplace, created);
                        return created.id;
                    } catch (error) {
                        console.error('Failed to create conversation. Continuing in local-only mode.', error);
                        return ensuredConversationId || '';
                    } finally {
                        threadCreationLock.current = null;
                    }
                })();
                ensuredConversationId = await threadCreationLock.current;
            }
        }

        const newUserMsg: Message = {
            id: Date.now().toString(),
            role: 'user',
            content: query,
            useCase: resolvedUseCase,
            conversationId: ensuredConversationId ?? undefined,
            threadContext: {
                classId: selectedClassId,
                className: selectedClassId ? (classList.find((c: any) => c.id === selectedClassId)?.name ?? null) : null,
                label: ensuredConversationTitle,
            },
        };

        setMessages((prev) => [...prev, newUserMsg]);
        setScaffoldingPrompt('');
        
        setCopilotState('SUBMITTING');
        const newRequestId = Date.now().toString();
        currentRequestIdRef.current = newRequestId;

        if (isDemo) {
            const matchedStarter = TEACHER_PREVIEW_STARTERS.find(
                (s) => s.prompt === text.trim() || s.prompt === query
            );
            if (matchedStarter && TEACHER_PREVIEW_RESPONSES[matchedStarter.id]) {
                const replyId = 'msg-teacher-preview-' + Date.now();
                const previewMsg: Message = {
                    id: replyId,
                    uiKey: replyId,
                    role: 'assistant',
                    content: TEACHER_PREVIEW_RESPONSES[matchedStarter.id],
                    useCase: resolvedUseCase,
                    conversationId: ensuredConversationId ?? undefined,
                    source: 'ask-elora',
                    threadContext: {
                        classId: selectedClassId,
                        className: null,
                        label: ensuredConversationTitle,
                    },
                    metadata: { isStreaming: false, isPreview: true },
                    isComplete: true,
                    showFeedback: false,
                };
                setTimeout(() => {
                    if (!isMountedRef.current || currentRequestIdRef.current !== newRequestId) return;
                    setMessages((prev) => [...prev, previewMsg]);
                    setCopilotState('COMPLETED');
                }, 180);
                return;
            }
        }

        if (!isDemo && ensuredConversationId) {
            try {
                const persisted = await dataService.appendTeacherConversationMessage(ensuredConversationId, {
                    role: 'user',
                    content: query,
                    source: 'teacher-copilot-ui',
                });
                setMessages((prev) =>
                    prev.map((m) =>
                        m.id === newUserMsg.id
                            ? { ...m, id: persisted.id, persistedAt: persisted.createdAt, source: persisted.source ?? 'teacher-copilot-ui' }
                            : m
                    )
                );
            } catch (error) {
                console.error('Failed to persist user message:', error);
            }
        }

        const streamingMessageId = 'msg-stream-' + Date.now();
        try {
            setServiceNotice(null);
            const currentClassNameText = selectedClassId
                ? (classList.find((c) => c.id === selectedClassId)?.name || 'this class')
                : 'all classes';

            const contextStep: Step = {
                id: `ctx-${Date.now()}`,
                text: selectedClassId
                    ? `Scoped to ${currentClassNameText} — ${(classList.find((c) => c.id === selectedClassId) as any)?.studentsCount ?? '?'} students`
                    : `Looking across all your classes (${classList.map((c) => c.name).join(', ')})`,
            };

            let contextStr = '';

            let telemetrySteps: any[] = [];

            if (abortControllerRef.current) {
                abortControllerRef.current.abort();
            }
            abortControllerRef.current = new AbortController();

            const initialAssistantMsg: Message = {
                id: streamingMessageId,
                uiKey: streamingMessageId, // Stays stable even after id changes to persisted UUID
                role: 'assistant',
                content: '',
                steps: [contextStep],
                useCase: resolvedUseCase,
                conversationId: ensuredConversationId ?? undefined,
                source: 'ask-elora',
                threadContext: {
                    classId: selectedClassId,
                    className: selectedClassId ? (classList.find((c: any) => c.id === selectedClassId)?.name ?? null) : null,
                    label: ensuredConversationTitle,
                },
                isNew: true,
            };
            setMessages((prev) => [...prev, initialAssistantMsg]);

            let isFirstChunk = true;
            let pendingChunkText = '';

            if (activeArtifact) {
                contextStr += `\n<Active_Artifact_Context_v${activeVersionId}>\n${activeArtifact}\n</Active_Artifact_Context>`;
            }

            const response = await askElora({
                message: query,
                role: 'teacher',
                tier,
                useCase: resolvedUseCase,
                context: contextStr,
                currentView: {
                    pathname: window.location.pathname,
                    activeClassId: selectedClassId || null,
                    role: 'teacher',
                },
                signal: abortControllerRef.current?.signal,
                contextMeta: !isDemo ? {
                    role: 'teacher',
                    isDemo,
                    dashboardSource: navState?.source ?? 'teacher_copilot_page',
                    roleContextId: selectedClassId ?? undefined,
                    roleContextLabel: selectedClassId ? currentClassNameText : undefined,
                    selectedClassId: selectedClassId ?? null,
                    selectedClassName: selectedClassId ? currentClassNameText : null,
                    selectedClassDescription: selectedClassId ? (classList.find(c => c.id === selectedClassId)?.description ?? null) : null,
                    studentsCount: selectedClassId ? ((classList.find(c => c.id === selectedClassId) as any)?.studentsCount ?? null) : null,
                    selectedStudentId: null,
                    selectedChildId: null,
                    selectedSubject: selectedClassId ? null : 'all-classes',
                    allClasses: classList,
                    displayName: resolveDisplayName(currentUser, 'teacher') ?? undefined,
                    mentionedAssignment: lastGeneratedAssignment ?? navState?.mentionedAssignment ?? null,
                    referenceMentions: referenceMentions ?? [],
                } : { isDemo, allClasses: classList, mentionedAssignment: lastGeneratedAssignment ?? navState?.mentionedAssignment ?? null, referenceMentions: referenceMentions ?? [] },
                isFirstMessage,
                recentUserPrompts,
                lastSelectedClassId: selectedClassId,
                lastSelectedStudentId: null,
                conversationId: ensuredConversationId ?? null,
                history: messages,
                conversationMemory: conversationMemoryRef.current,
                onMemoryUpdate: (newMemory: any) => {
                    conversationMemoryRef.current = newMemory;
                },
                onChunk: (chunkText: string) => {
                    if (!isMountedRef.current || currentRequestIdRef.current !== newRequestId) return;
                    if (isFirstChunk) {
                        isFirstChunk = false;
                        setCopilotState('STREAMING');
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
                },
                onAssignmentGenerated: (assignment: any) => {
                    if (assignment && assignment.id) {
                        setLastGeneratedAssignment(assignment);
                        if (conversationMemoryRef.current) {
                            conversationMemoryRef.current = updateMemoryOnAssignmentGenerated(
                                conversationMemoryRef.current,
                                assignment.id,
                                assignment.title || assignment.topic || 'Untitled Assignment'
                            );
                        }
                    }
                }
            });

            if (rafRef.current !== null) {
                cancelAnimationFrame(rafRef.current);
                rafRef.current = null;
            }
            if (!isMountedRef.current) return;

            let { cleanContent, suggestions, metadata } = parseSuggestionsFromResponse(response);

            const isAborted = abortControllerRef.current?.signal.aborted;
            if (isAborted) {
                const baseText = (cleanContent || pendingChunkText).trim();
                if (!baseText.endsWith('*🛑 Generation stopped.*')) {
                    cleanContent = baseText ? `${baseText}\n\n*🛑 Generation stopped.*` : '*🛑 Generation stopped.*';
                }
            }

            const assistantMsg: Message = {
                id: streamingMessageId,
                uiKey: streamingMessageId,
                role: 'assistant',
                steps: [contextStep, ...telemetrySteps],
                content: cleanContent,
                suggestions: isAborted ? [] : suggestions,
                useCase: resolvedUseCase,
                showFeedback: isAborted ? false : shouldShowFeedback(messages),
                metadata,
                conversationId: ensuredConversationId ?? undefined,
                source: 'ask-elora',
                threadContext: {
                    classId: selectedClassId,
                    className: selectedClassId ? (classList.find((c: any) => c.id === selectedClassId)?.name ?? null) : null,
                    label: ensuredConversationTitle,
                },
                isNew: true,
            };

            setMessages((prev) =>
                prev.map((m) => (m.id === streamingMessageId ? assistantMsg : m))
            );

            if (!isDemo && ensuredConversationId) {
                try {
                    const persisted = await dataService.appendTeacherConversationMessage(ensuredConversationId, {
                        role: 'assistant',
                        content: cleanContent,
                        source: 'ask-elora',
                    });
                    if (!isMountedRef.current) return;
                    setMessages((prev) =>
                        prev.map((m) =>
                            m.id === streamingMessageId || m.uiKey === streamingMessageId
                                ? { ...m, id: persisted.id, persistedAt: persisted.createdAt, uiKey: streamingMessageId }
                                : m
                        )
                    );
                } catch (error) {
                    console.error('Failed to persist assistant message:', error);
                }
            }
            
            // Phase 3: THE SUCCESS WIPE
            if (typeof window !== 'undefined') {
                localStorage.removeItem('elora_draft_prompt');
            }
        } catch (error: any) {
            if (error?.name === 'AbortError' || error?.name === 'CanceledError' || error?.message === 'Aborted' || error?.message?.includes('AbortError') || abortControllerRef.current?.signal.aborted) {
                if (currentRequestIdRef.current === newRequestId) {
                    setCopilotState('CANCELLED');
                }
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
            if (!isMountedRef.current || currentRequestIdRef.current !== newRequestId) return;
            
            setCopilotState('ERROR');
            
            // Phase 2: THE RESTORATION CATCH
            if (typeof window !== 'undefined') {
                const draft = localStorage.getItem('elora_draft_prompt') || query;
                if (draft) {
                    setScaffoldingPrompt('');
                    setTimeout(() => setScaffoldingPrompt(draft), 50);
                }
            }

            if (error instanceof dataService.RedirectError) {
                navigate(error.to);
                // Do NOT return — allow finally to clear loading states
            } else {
                setServiceNotice("Network error. Your prompt has been restored.");
                setMessages((prev) =>
                    prev.map((m) =>
                        m.id === streamingMessageId
                            ? {
                                  id: Date.now().toString() + '-err',
                                  role: 'assistant',
                                  content: "I'm sorry, I'm having trouble connecting right now. Please try again.",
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
            if (isMountedRef.current && currentRequestIdRef.current === newRequestId) {
                setCopilotState((prev) => (prev === 'SUBMITTING' || prev === 'STREAMING' ? 'COMPLETED' : prev));
            }
        }
    };

    // ── Sidebar content ───────────────────────────────────────────────────────
    const sidebarContent = showAuthGate ? <></> : (
        <div className="flex-1 flex flex-col min-h-0 bg-white">
                <CopilotThreadSidebar
                    role="teacher"
                    threads={threads}
                    activeId={activeThreadId || ''}
                    onSelect={handleSelectThread}
                    onNew={handleNewThread}
                    onDelete={handleDeleteThread}
                    onRename={handleRenameThread}
                    onPin={handlePinThread}
                    themeColor="#14b8a6"
                    isLoading={isThreadsLoading}
                    canCreateNewChat={canCreateNewChat}
                    classes={classList}
                    selectedClassId={selectedClassId}
                    onClassSelect={handleContextChange}
                />
        </div>
    );

    const hasRenderableAssistantReply = messages.some(
        (m) => m.role === 'assistant' && m.content.trim().length > 0
    );

    // ── Render ────────────────────────────────────────────────────────────────
    return (
        <CopilotLayout
            isSidebarOpen={isSidebarOpen}
            setIsSidebarOpen={setIsSidebarOpen}
            isDemo={isDemo}
            role="Teacher"
            themeColor="#14b8a6"
            logout={logout}
            navigate={navigate}
            demoBanner={!embeddedInShell && isDemo && <DemoBanner />}
            hidePrimarySidebar={embeddedInShell || showAuthGate || isDemo}
            lockToViewportHeight={!embeddedInShell && !showAuthGate}
            useViewportHeight={!embeddedInShell && isDemo}
            hideContextSidebar={true}
            sidebar={<></>}
            contentMaxWidth="max-w-none"
            chatAreaClassName={
                isDemo
                    ? 'flex-1 h-full flex flex-col min-w-0 bg-[#FDFBF5] relative overflow-hidden'
                    : 'flex-1 flex flex-col min-w-0 bg-slate-50 dark:bg-[var(--elora-chat-canvas)] relative overflow-hidden transition-colors duration-500'
            }
        >
            {!isDemo && (
                <CopilotMobileHeader themeColor="#14b8a6" onOpenSidebar={() => setIsMobileThreadDrawerOpen(true)} />
            )}


            {showAuthGate ? (
                <CopilotAuthGate role="Teacher" themeColor="#14b8a6" />
            ) : (
                <CopilotLayoutShell 
                    role="teacher" 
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
                                {/* Messages viewport (primary scroll area) */}
                                <div
                                    ref={messagesAreaRef}
                                    onScroll={handleMessagesScroll}
                                    className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden scroll-smooth ${
                                        isDemo ? 'px-4 sm:px-6 py-4 space-y-6' : 'p-4 md:p-6 space-y-6 pb-6 md:pb-8'
                                    }`}
                                >
                            <div className={`${isDemo ? 'max-w-3xl w-full' : 'max-w-[720px]'} mx-auto flex flex-col min-h-full`}>
                                {serviceNotice && (
                                    <div className="rounded-xl border border-orange-200 bg-orange-50 px-4 py-2 text-xs font-medium text-orange-800 mb-6 underline cursor-pointer" onClick={() => window.location.reload()}>
                                        {serviceNotice} (Click to refresh)
                                    </div>
                                )}

                                {!isDemo && !hasTeacherContextData && (
                                    <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-2 text-xs font-medium text-sky-800 mb-6">
                                        We do not see classes or assignments yet, so Copilot will provide general planning guidance.
                                    </div>
                                )}

                                {messages.length === 0 ? (
                                    isDemo ? (
                                        <div className="flex-1 flex flex-col justify-center py-4 sm:py-8">
                                            <div className="w-full">
                                                <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#28193D] font-sans">
                                                    Welcome! Previewing a teacher workspace.
                                                </h1>
                                                <p className="mt-2 text-sm sm:text-base text-[#46315C] leading-relaxed">
                                                    Analyse class errors, spot M1/A1 misconception gaps, and draft targeted revision checklists.
                                                </p>

                                                <div className="mt-6 space-y-2.5">
                                                    {TEACHER_PREVIEW_STARTERS.map((starter) => (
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
                                                themeColor="#14b8a6"
                                                userName={displayName}
                                                title={threads.length === 0 ? 'No Copilot conversations yet. Try one of the suggestions below to get started.' : undefined}
                                                description="I'm your classroom partner. Analyse class data, plan lessons, differentiate activities, draft parent messages, or ask me what I can do. I work best with your class context."
                                                handleSend={handleSend}
                                                prompts={currentPrompts}
                                            />
                                        </div>
                                    )
                                ) : (
                                    <div className="space-y-4">
                                        {messages.map((message) => {
                                             if (message.role === 'assistant' && (!message.content || message.content.trim() === '')) return null;
                                            
                                            const lastAsstIdx = messages.map(m => m.role).lastIndexOf('assistant');
                                            const isLastAsst = message.role === 'assistant' && messages.indexOf(message) === lastAsstIdx;
                                            return (
                                                <CopilotMessageBubble
                                                    key={message.uiKey || message.id}
                                                    message={message}
                                                    themeColor="#14b8a6"
                                                    copilotRole="teacher"
                                                    showFeedback={message.showFeedback}
                                                    isLastAssistantMessage={isLastAsst}
                                                    onSuggestionClick={(text) => {
                                                        setScaffoldingPrompt(text);
                                                        // Give a small delay to allow react to render the input value then scroll
                                                        setTimeout(() => {
                                                            const el = document.querySelector('textarea');
                                                            el?.focus();
                                                            el?.setSelectionRange(text.length, text.length);
                                                        }, 50);
                                                    }}
                                                    feedbackSource="teacher_copilot_page"
                                                />
                                            );
                                        })}
                                        {copilotState === 'SUBMITTING' && (
                                            <CopilotThinkingBubble
                                                themeColor="#14b8a6"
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

                                    {/* Lower suggestion chips removed per request */}

                                <div className="flex-1">
                                    {isDemo && messages.filter(m => m.role === 'user').length >= 3 ? (
                                        <div className="bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl p-6 text-center shadow-xl">
                                            <div className="text-2xl mb-2">✨</div>
                                            <p className="text-sm font-semibold text-slate-800 mb-1">You've reached the end of the demo!</p>
                                            <p className="text-xs text-slate-500 mb-5">Create a free account to unlock Elora's full memory and infinite conversations.</p>
                                            <div className="flex items-center justify-center gap-3">
                                                <button
                                                    onClick={() => navigate('/login')}
                                                    className="px-5 py-2.5 text-sm font-medium rounded-xl border border-slate-200 text-slate-600 hover:border-teal-300 hover:text-teal-700 transition-all"
                                                >
                                                    Log In
                                                </button>
                                                <button
                                                    onClick={() => navigate('/signup')}
                                                    className="px-5 py-2.5 text-sm font-semibold rounded-xl bg-teal-500 text-white hover:bg-teal-600 shadow-sm shadow-teal-200 transition-all"
                                                >
                                                    Create Free Account
                                                </button>
                                            </div>
                                        </div>
                                    ) : (
                                        <CopilotInputBar
                                            initialValue={scaffoldingPrompt}
                                            onSend={handleSend}
                                            isThinking={copilotState === 'SUBMITTING' || copilotState === 'STREAMING'}
                                            themeColor="#14b8a6"
                                            placeholder="Ask about class progress, lesson ideas, or student support..."
                                            role="teacher"
                                            tier={tier}
                                            onTierChange={setTier}
                                            showPrivacyNote={false}
                                            editorial={isDemo}
                                            containerClassName={isDemo ? undefined : 'rounded-[32px]'}
                                            onStop={() => {
                                                abortControllerRef.current?.abort();
                                                setCopilotState('CANCELLED');
                                            }}
                                            mentionContexts={[
                                                ...classList.map((c) => ({
                                                    id: c.id,
                                                    displayLabel: c.name,
                                                    entityType: 'class' as const,
                                                    entityId: c.id,
                                                    subtitle: 'Class Context',
                                                })),
                                                ...Array.from(new Set(insights.filter(i => i.studentName && i.studentId).map(i => JSON.stringify({ id: i.studentId, name: i.studentName }))))
                                                    .map(s => JSON.parse(s))
                                                    .map((s) => ({
                                                    id: s.id,
                                                    displayLabel: s.name,
                                                    entityType: 'student' as const,
                                                    entityId: s.id,
                                                    subtitle: 'Student Context',
                                                })),
                                            ]}
                                        />
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Fixed Scroll-to-bottom button */}
                        {showScrollButton && (
                            <button
                                onClick={scrollToBottom}
                                className="fixed bottom-32 right-8 p-3 bg-white dark:bg-[var(--elora-surface-main)] border border-slate-200 dark:border-[var(--elora-border-subtle)] rounded-full shadow-lg dark:shadow-md text-slate-400 dark:text-[var(--elora-text-muted)] hover:text-[#14b8a6] hover:border-teal-100 dark:hover:text-[#14b8a6] dark:hover:border-[#14b8a6] transition-all animate-in fade-in slide-in-from-bottom-4 duration-300 z-50 hover:shadow-teal-500/10"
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
        </CopilotLayout>
        );
    };

    export default TeacherCopilotPage;
