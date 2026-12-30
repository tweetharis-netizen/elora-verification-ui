import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
    ChevronDown,
    PanelLeft,
} from 'lucide-react';
import { useAssignmentContext } from '../contexts/AssignmentContext';
import type { MentionedAssignment } from '../lib/llm/types';
import { useAuth } from '../auth/AuthContext';
import { useDemoMode } from '../hooks/useDemoMode';
import { shouldGateCopilotAccess } from '../hooks/useAuthGate';
import { useSidebarState } from '../hooks/useSidebarState';
import { useStudentClasses } from '../hooks/useStudentClasses';
import { DemoBanner } from '../components/DemoBanner';
import { askElora } from '../services/askElora';
import { getAuthoritativeTimeContext } from '../lib/timeContext';
import { uploadCopilotFile } from '../services/fileUploadService';
import { ActionProposalModal } from '../components/StudentCopilot/ActionProposalModal';
import {
    demoStudentData,
    demoStudentStreak,
    demoGameSessions,
    demoStudentClasses,
    demoStudentName,
} from '../demo/demoStudentScenarioA';
import { getUserGreetingName } from '../utils/userGreeting';
import * as dataService from '../services/dataService';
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
import { FeynmanVoiceCoach } from '../components/feynman/FeynmanVoiceCoach';
import { STUDENT_PREVIEW_RESPONSES } from '../demo/previewResponses';
import type { UseCase, CopilotFileAttachment } from '../lib/llm/types';
import { isStudentSkillsEnabled } from '../lib/config/featureFlags';
import { getActiveSkillsForContext } from '../lib/llm/skills';

const PRACTISE_VOICE_COACH_TOPIC = 'Sec 3 Physics: Speed, Velocity & Acceleration';
const PRACTISE_VOICE_COACH_OBJECTIVE =
    'Explain the difference between speed, velocity, and acceleration using an everyday example, clearly distinguishing scalar and vector quantities.';

const PRACTISE_STARTERS = [
    {
        id: 'a-math-working',
        title: 'Check my A-Math working',
        subtitle: 'Sec 3 G3 Additional Mathematics · "Find k if x² + kx + 9 = 0 has no real roots → b² - 4ac < 0 → k² - 36 < 0 → k < ±6"',
        prompt: 'Check my working: Find the range of values of k for which x² + kx + 9 = 0 has no real roots. Line 1: b² - 4ac < 0. Line 2: k² - 36 < 0. Line 3: k < ±6',
        action: 'send' as const,
    },
    {
        id: 'physics-voice-coach',
        title: 'Explain a Physics concept out loud',
        subtitle: 'Sec 3 Physics · Spoken check on speed, velocity, and acceleration',
        action: 'voice_coach' as const,
    },
    {
        id: 'inequality-rule',
        title: 'Break down a rule step by step',
        subtitle: 'Mathematics · "Why do we flip the inequality sign when dividing both sides by a negative number?"',
        prompt: 'Why do we flip the inequality sign when dividing both sides by a negative number?',
        action: 'send' as const,
    },
];

const getIsoWeekKey = (value: Date) => {
    const date = new Date(Date.UTC(value.getFullYear(), value.getMonth(), value.getDate()));
    const day = date.getUTCDay() || 7;
    date.setUTCDate(date.getUTCDate() + 4 - day);
    const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil((((date.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
    return `${date.getUTCFullYear()}-${String(weekNo).padStart(2, '0')}`;
};

const buildWeeklyTitle = (subjectLabel: string) => subjectLabel;

const topicExplanations: Record<string, string> = {
    'Algebra – Factorisation': "Factorisation is like 'un-multiplying'. You're taking an expression and finding simpler terms that multiply together to make it. For example, x² + 5x + 6 becomes (x+2)(x+3). It's a key skill for solving complex equations later on.",
    'Quadratic Equations': "A quadratic equation is any equation that can be written in the form ax² + bx + c = 0. The graph of these equations always forms a curve called a parabola. They are used everywhere from physics to business to model curved paths or changing rates.",
    'Linear Inequalities': "Inequalities are like equations but use signs like > or < instead of =. They describe a range of possible answers rather than just one. For example, 2x > 6 means x must be any number greater than 3.",
    'Fractions': "Fractions represent parts of a whole. The top number (numerator) tells you how many parts you have, and the bottom number (denominator) tells you how many parts make up the full whole. Adding them is easiest when the denominators are the same!",
    'Kinematics': "Kinematics is the study of motion. We use terms like displacement, velocity, and acceleration to describe how objects move without worrying about the forces that cause the movement. It's the foundation of almost everything in classical physics."
};

const STUDENT_EXPLAIN_CHIP = 'Explain this concept simply';
const STUDENT_EXPLAIN_PROMPT =
    'Explain this concept to me in simpler language, then give one short example.';
const STUDENT_PRACTICE_CHIP = 'Give me practice questions about this topic';
const STUDENT_PRACTICE_PROMPT =
    'Give me practice questions about this topic with one easy, one medium, and one challenge question.';
const STUDENT_PREP_CHIP = 'Help me prepare for my next assignment';
const STUDENT_PREP_PROMPT =
    'Help me review for my next assignment or test on this topic with a short study plan.';
const STUDENT_STUDY_MODE_HINT_PATTERN = /\b(study session|ask me questions|quiz me|drill me|practice session)\b/i;

const resolveStudentPromptConfig = ({
    rawText,
    activeUseCase,
}: {
    rawText: string;
    activeUseCase: UseCase;
}): { message: string; useCase: UseCase } => {
    const trimmed = rawText.trim();

    if (trimmed === STUDENT_EXPLAIN_CHIP) {
        return {
            message: STUDENT_EXPLAIN_PROMPT,
            useCase: 'student_chat',
        };
    }

    if (trimmed === STUDENT_PRACTICE_CHIP) {
        return {
            message: STUDENT_PRACTICE_PROMPT,
            useCase: 'student_study_help',
        };
    }

    if (trimmed === STUDENT_PREP_CHIP) {
        return {
            message: STUDENT_PREP_PROMPT,
            useCase: 'student_study_help',
        };
    }

    if (activeUseCase === 'student_study_mode' || STUDENT_STUDY_MODE_HINT_PATTERN.test(trimmed)) {
        return {
            message: trimmed,
            useCase: 'student_study_mode',
        };
    }

    return {
        message: trimmed,
        useCase: 'student_chat',
    };
};

/**
 * Detect if a raw user message is "freeform" (not a quick-action chip).
 * Returns true if the message does not match any quick-action pattern.
 */
const isFreeformMessage = (rawText: string, activeUseCase: UseCase): boolean => {
    const trimmed = rawText.trim();

    const quickActionChips = [
        STUDENT_EXPLAIN_CHIP,
        STUDENT_PRACTICE_CHIP,
        STUDENT_PREP_CHIP,
    ];

    if (quickActionChips.includes(trimmed)) {
        return false;
    }

    // If it's detected as study mode by pattern, it's not considered "freeform" for guard purposes
    if (STUDENT_STUDY_MODE_HINT_PATTERN.test(trimmed)) {
        return false;
    }

    return true;
};

const HorizontalChips: React.FC<{
    prompts: string[],
    onSend: (p: string) => void,
    themeColor: string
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
        <div className="relative md:hidden">
            <div
                ref={scrollRef}
                onScroll={checkScroll}
                className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar pr-10"
            >
                {prompts.map((prompt, idx) => (
                    <button
                        key={idx}
                        onClick={() => onSend(prompt)}
                        className="shrink-0 rounded-full px-3.5 py-1.5 text-[12px] font-medium whitespace-nowrap transition-all duration-200 border shadow-sm hover:shadow-md active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-0"
                        style={{
                            backgroundColor: themeColor + '10',
                            borderColor: themeColor + '33',
                            color: themeColor
                        }}
                    >
                        {prompt}
                    </button>
                ))}
            </div>
            {showOverlay && (
                <div
                    className="absolute right-0 top-0 h-[calc(100%-4px)] w-10 pointer-events-none rounded-r-full"
                    style={{ background: 'linear-gradient(to right, transparent, var(--elora-surface-main))' }}
                />
            )}
        </div>
    );
};

const StudentCopilotPage: React.FC<{ embeddedInShell?: boolean }> = ({ embeddedInShell = false }) => {
    const DEMO_STUDENT_ID = 'demo-student-jordan';
    const { logout, currentUser, login, isGuest, isVerified, isAuthLoading } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const isDemo = useDemoMode();
    const showAuthGate = !isDemo && shouldGateCopilotAccess({ isVerified, isGuest });
    const [isSidebarOpen, setIsSidebarOpen] = useSidebarState(!isDemo, { persist: !isDemo });
    const [isMobileThreadDrawerOpen, setIsMobileThreadDrawerOpen] = useState(false);
    const [isVoiceCoachOpen, setIsVoiceCoachOpen] = useState(false);

    useEffect(() => {
        if (!isVoiceCoachOpen) return;
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setIsVoiceCoachOpen(false);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [isVoiceCoachOpen]);

    const [studentDisplayName, setStudentDisplayName] = useState<string>(() => {
        if (isDemo) return demoStudentName;
        return getUserGreetingName(currentUser, 'student', 'Student');
    });

    useEffect(() => {
        if (isDemo) {
            setStudentDisplayName(demoStudentName);
            return;
        }
        setStudentDisplayName(getUserGreetingName(currentUser, 'student', 'Student'));
    }, [currentUser, isDemo]);

    useEffect(() => {
        const onSettings = (event: Event) => {
            const detail = (event as CustomEvent).detail as { role?: string; displayName?: string } | undefined;
            if (!detail || detail.role !== 'student') return;
            setStudentDisplayName(detail.displayName || (isDemo ? demoStudentName : 'Student'));
        };
        window.addEventListener('elora-settings-updated', onSettings as EventListener);
        return () => window.removeEventListener('elora-settings-updated', onSettings as EventListener);
    }, [isDemo]);

    type StudentCopilotNavState = {
        source?: string;
        preferredSubjectId?: string;
        weakTopic?: string | null;
        topTasks?: Array<{ title?: string; className?: string }>;
        scaffoldingPrompt?: string;
        mentionedAssignment?: MentionedAssignment | null;
        assignmentId?: string;
        assignmentTitle?: string;
        assignmentMode?: string;
        learningObjective?: string;
        currentQuestion?: string | any;
        dueDate?: string;
        progress?: any;
    };

    const navState = (location.state as StudentCopilotNavState | null) ?? null;
    const initialSubjectId = navState?.preferredSubjectId && navState.preferredSubjectId !== 'all'
        ? navState.preferredSubjectId
        : 'all';

    // Context selector state
    const [selectedSubjectId, setSelectedSubjectId] = useState(initialSubjectId);

    // Initialise student data state
    const [assignments, setAssignments] = useState<any[]>([]);
    const [recentPerformance, setRecentPerformance] = useState<any>(null);
    const [streakData, setStreakData] = useState<any>(null);
    const [gameSessions, setGameSessions] = useState<any[]>([]);
    const { data: studentClasses } = useStudentClasses();
    const [isClassDropdownOpen, setIsClassDropdownOpen] = useState(false);
    const classDropdownRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (classDropdownRef.current && !classDropdownRef.current.contains(event.target as Node)) {
                setIsClassDropdownOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    // Demo user auto-login
    useEffect(() => {
        if (isDemo && currentUser?.id !== 'student_1' && typeof login === 'function') {
            login('student', undefined, false);
        }
    }, [isDemo, currentUser, login]);

    useEffect(() => {
        const fetchData = async () => {
            if (isDemo) {
                setAssignments(demoStudentData.assignments);
                setRecentPerformance(demoStudentData.recentPerformance);
                setStreakData(demoStudentStreak);
                setGameSessions(demoGameSessions);
            } else {
                // Wait for auth to hydrate — avoids redirect race on first mount
                if (isAuthLoading || !currentUser) return;
                const [studentDataResult, sessionsResult, streakResult] = await Promise.allSettled([
                        dataService.getStudentAssignments(),
                        dataService.getStudentGameSessions(),
                        dataService.getStudentStreak()
                    ]);

                    for (const result of [studentDataResult, sessionsResult, streakResult]) {
                        if (result.status === 'rejected' && result.reason instanceof dataService.RedirectError) {
                            navigate(result.reason.to);
                            return;
                        }
                    }

                    const studentData = studentDataResult.status === 'fulfilled' ? studentDataResult.value : null;
                    setAssignments(studentData?.assignments ?? []);
                    setRecentPerformance(studentData?.recentPerformance ?? { scores: [], weakTopics: [] });
                    setGameSessions(sessionsResult.status === 'fulfilled' ? sessionsResult.value : []);
                    setStreakData(streakResult.status === 'fulfilled' ? streakResult.value : null);

                    const anyRejected = studentDataResult.status === 'rejected' || sessionsResult.status === 'rejected' || streakResult.status === 'rejected';
                    if (anyRejected) {
                        const failedReason = [studentDataResult, sessionsResult, streakResult]
                            .find(r => r.status === 'rejected')?.reason;
                        const normalized = dataService.toEloraServiceError(failedReason);
                        setServiceNotice(dataService.getFriendlyServiceErrorMessage(normalized));
                    } else {
                        setServiceNotice(null);
                    }
            }
        };
        fetchData();
    }, [isDemo, navigate, isAuthLoading, currentUser]);

    const [isEphemeral, setIsEphemeral] = useState(false);
    const [messages, setMessages] = useState<Message[]>([]);
    const [isThinking, setIsThinking] = useState(false);
    const [tier, setTier] = useState<'pulse' | 'prism'>('pulse');
    const [serviceNotice, setServiceNotice] = useState<string | null>(null);
    const [scaffoldingPrompt, setScaffoldingPrompt] = useState('');
    const artifactState = useArtifactState();
    const { activeArtifact, setActiveArtifact, isBuilding, setIsBuilding, activeVersionId } = artifactState;
    const [attachedFiles, setAttachedFiles] = useState<CopilotFileAttachment[]>([]);
    const [isUploading, setIsUploading] = useState(false);
    const [activeCopilotUseCase, setActiveCopilotUseCase] = useState<UseCase>('student_chat');
    const [isThreadsLoading, setIsThreadsLoading] = useState(false);
    const [consecutiveFreeformCount, setConsecutiveFreeformCount] = useState(0);
    const [showActionProposal, setShowActionProposal] = useState(false);
    const [pendingMessage, setPendingMessage] = useState<{ text: string; taggedAssignment?: any; referenceMentions?: import('../lib/llm/types').ReferenceMention[] } | null>(null);
    const messagesEndRef = useRef<HTMLDivElement>(null);
    const messagesAreaRef = useRef<HTMLDivElement>(null);
    const isNearBottomRef = useRef(true);
    const abortControllerRef = useRef<AbortController | null>(null);
    const rafRef = useRef<number | null>(null);
    const lastChunkTimeRef = useRef<number>(0);
    const threadCreationLock = useRef<Promise<string> | null>(null);
    const lastSelectedThreadIdRef = useRef<string | null>(null);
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

    // ── Skill indicator ───────────────────────────────────────────────────────
    const activeStudentSkills = getActiveSkillsForContext('student', activeCopilotUseCase);
    const showStudentSkillIndicator =
        isStudentSkillsEnabled() &&
        activeStudentSkills.some((skill) => skill.id === 'elora-student-socratic-tutor');

    // Derived logic from Student Dashboard
    const primaryFocusTopic = recentPerformance?.weakTopics?.[0] ?? null;

    // Defensive array guarantees
    const safeAssignments = Array.isArray(assignments) ? assignments : [];
    const safeStudentClasses = Array.isArray(studentClasses) ? studentClasses : [];
    const safeDemoStudentClasses = Array.isArray(demoStudentClasses) ? demoStudentClasses : [];
    const safeMessages = Array.isArray(messages) ? messages : [];

    // Derived subjects list for selector. For real users, include class roster names
    // so context switching still works even before assignment data is populated.
    const assignmentSubjects = safeAssignments
        .map((a) => a?.className)
        .filter((subject): subject is string => typeof subject === 'string' && subject.trim().length > 0);
    const rosterSubjects = isDemo
        ? safeDemoStudentClasses.map((cls) => cls?.name).filter((name): name is string => typeof name === 'string' && name.trim().length > 0)
        : safeStudentClasses
            .map((cls) => cls?.name)
            .filter((subject): subject is string => typeof subject === 'string' && subject.trim().length > 0);
    const subjects = Array.from(new Set([...assignmentSubjects, ...rosterSubjects]));
    const selectedSubjectName = selectedSubjectId === 'all' ? 'All subjects' : selectedSubjectId;
    const subjectFilter = selectedSubjectName === 'All subjects' ? undefined : selectedSubjectName;
    const weekKey = getIsoWeekKey(new Date());
    const weeklyTitle = buildWeeklyTitle(selectedSubjectName);

    // ── Thread management (unified hook) ──────────────────────────────────────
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
        swapLocalThread,
        canStartNewChat,
    } = useCopilotThreads<dataService.StudentCopilotConversation>({
        role: 'student',
        emptyTitle: weeklyTitle,
        apiDeleteThread: async (id) => { await dataService.deleteStudentConversation(id); },
        apiRenameThread: async (id, title) => { await dataService.updateStudentConversationTitle(id, title); },
        onActiveThreadChange: async (nextId, nextTitle) => {
            lastSelectedThreadIdRef.current = nextId;
            if (!nextId || nextId.startsWith('local-') || nextId.startsWith('temp-')) {
                setMessages([]);
                return;
            }
            try {
                const msgs = await dataService.getStudentConversationMessages(nextId);
                if (lastSelectedThreadIdRef.current === nextId) {
                    setMessages(Array.isArray(msgs) ? msgs.map((p) => toUiMessage(p, nextId, nextTitle)) : []);
                }
            } catch {
                if (lastSelectedThreadIdRef.current === nextId) {
                    setMessages([]);
                }
            }
        },
    });

    const safeThreads = Array.isArray(threads) ? threads : [];

    // Filtered data based on context
    const filteredAssignments = selectedSubjectId === 'all'
        ? safeAssignments
        : safeAssignments.filter(a => a && a.className === selectedSubjectId);

    const filteredPending = filteredAssignments.filter(a => a && ['not_started', 'danger', 'warning', 'info'].includes(a.status || ''));
    const hasStudentContextData = safeAssignments.length > 0 || subjects.length > 0;

    const activeThemeColor = isEphemeral ? '#171717' : isDemo ? '#28193D' : '#68507B';

    // Thread management helpers
    const hasMessagesInActiveThread = messages.some(m => m.role === 'user' || m.role === 'assistant');
    const canCreateNewChat = canStartNewChat(hasMessagesInActiveThread);

    useEffect(() => {
        if (selectedSubjectId === 'all') {
            return;
        }

        const validClassNames = new Set(subjects);

        if (!validClassNames.has(selectedSubjectId)) {
            setSelectedSubjectId('all');
        }
    }, [selectedSubjectId, subjects]);

    const weakTopic = navState?.weakTopic?.trim() || primaryFocusTopic;

    const currentPrompts = [
        STUDENT_EXPLAIN_CHIP,
        STUDENT_PRACTICE_CHIP,
        STUDENT_PREP_CHIP,
        weakTopic ? `Quiz me on ${weakTopic}.` : 'Quiz me on this topic.',
        'Give me a 20-minute revision plan for tonight.',
    ];

    const toUiMessage = (
        persisted: dataService.StudentCopilotConversationMessage,
        conversationId: string,
        conversationTitle: string
    ): Message => {
        return {
            id: persisted.id,
            role: persisted.role,
            content: persisted.content,
            intent: persisted.intent ?? undefined,
            source: persisted.source ?? undefined,
            conversationId,
            threadContext: {
                label: conversationTitle,
            },
            persistedAt: persisted.createdAt,
            showFeedback: persisted.role === 'assistant' ? shouldShowFeedback([]) : false,
        };
    };

    useEffect(() => {
        if (isDemo || !currentUser || currentUser.role !== 'student') {
            return;
        }

        let cancelled = false;

        const loadConversations = async () => {
            setActiveConversationId(null);
            setMessages([]);
            setThreads([]);
            setIsThreadsLoading(true);
            try {
                const conversations = await dataService.listStudentConversations({
                    weekKey,
                    subject: subjectFilter,
                });
                if (cancelled) return;

                // Auto-cleanup: filter out completely empty threads
                let filtered = conversations.length > 1
                    ? conversations.filter((c, idx) => {
                        if (idx === 0) return true;
                        if (c.title === 'New Chat' && c.updatedAt === c.createdAt) return false;
                        return true;
                    })
                    : conversations;

                try {
                    const pinned = JSON.parse(localStorage.getItem('student_pinned_threads') || '[]');
                    setThreads(filtered.map(t => ({ ...t, isPinned: pinned.includes(t.id) })));
                } catch (e) {
                    setThreads(filtered);
                }

                if (filtered.length === 0) {
                    setActiveConversationId(null);
                    setActiveConversationTitle(weeklyTitle);
                    setMessages([]);
                    return;
                }

                const currentConversation = filtered[0];
                const resolvedTitle = currentConversation.title?.trim() || weeklyTitle;
                setActiveConversationId(currentConversation.id);
                setActiveConversationTitle(resolvedTitle);

                const persistedMessages = await dataService.getStudentConversationMessages(currentConversation.id);
                if (cancelled) return;

                setMessages(
                    persistedMessages.map((p) =>
                        toUiMessage(p, currentConversation.id, resolvedTitle)
                    )
                );
            } catch (error) {
                console.error('Failed to load student copilot conversations:', error);
            } finally {
                if (!cancelled) setIsThreadsLoading(false);
            }
        };

        loadConversations();
        return () => {
            cancelled = true;
            setActiveConversationId(null);
            setMessages([]);
            setThreads([]);
        };
    }, [isDemo, currentUser?.id, currentUser?.role, weekKey, weeklyTitle, subjectFilter]);

    const ensureActiveConversation = async () => {
        if (activeConversationId) {
            return {
                id: activeConversationId,
                title: activeConversationTitle,
            };
        }

        const existing = await dataService.listStudentConversations({
            weekKey,
            subject: subjectFilter,
        });
        if (existing.length > 0) {
            const latest = existing[0];
            const resolvedTitle = latest.title?.trim() || weeklyTitle;
            setActiveConversationId(latest.id);
            setActiveConversationTitle(resolvedTitle);
            return {
                id: latest.id,
                title: resolvedTitle,
            };
        }

        const created = await dataService.createStudentConversation({
            weekKey,
            subject: subjectFilter,
            title: weeklyTitle,
            threadType: 'weekly_subject',
        });

        const createdTitle = created.title?.trim() || weeklyTitle;
        setActiveConversationId(created.id);
        setActiveConversationTitle(createdTitle);

        return {
            id: created.id,
            title: createdTitle,
        };
    };

    const handleSelectThread = useCallback(async (id: string) => {
        if (id === activeConversationId) return;
        const thread = threads.find((t) => t.id === id);
        if (!thread) return;

        lastSelectedThreadIdRef.current = id;
        setActiveCopilotUseCase('student_chat');
        setActiveConversationId(id);
        const title = thread.title?.trim() || weeklyTitle;
        setActiveConversationTitle(title);
        setMessages([]);

        if (id.startsWith('local-') || id.startsWith('temp-')) {
            return;
        }

        try {
            const persistedMessages = await dataService.getStudentConversationMessages(id);
            if (lastSelectedThreadIdRef.current === id) {
                setMessages(
                    persistedMessages.map((p) =>
                        toUiMessage(p, id, title)
                    )
                );
            }
        } catch (error) {
            console.error('Failed to load thread messages:', error);
            if (lastSelectedThreadIdRef.current === id) {
                setMessages([]);
            }
        }
    }, [activeConversationId, threads, weeklyTitle]);

    const handleNewThread = useCallback(() => {
        if (!canStartNewChat(messages.some(m => m.role === 'user' || m.role === 'assistant'))) {
            return;
        }

        const localId = `local-${Date.now()}`;
        
        const newThread = {
            id: localId,
            title: weeklyTitle,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            isPinned: false,
        };

        setThreads((prev) => [newThread as any, ...prev]);
        setActiveConversationId(localId);
        setActiveConversationTitle(weeklyTitle);
        setActiveCopilotUseCase('student_chat');
        setMessages([]);
    }, [weeklyTitle, messages, canStartNewChat]);

    // handleDeleteThread, handleRenameThread, handlePinThread — provided by useCopilotThreads hook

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

    const handleSend = async (text: string, taggedAssignment?: any, referenceMentions?: import('../lib/llm/types').ReferenceMention[], bypassProposal?: boolean) => {
        if (isThinking) {
            return;
        }
        const { message: normalizedMessage, useCase: resolvedUseCase } = resolveStudentPromptConfig({
            rawText: text,
            activeUseCase: activeCopilotUseCase,
        });
        const query = normalizedMessage.trim();
        if (!query || showAuthGate) return;

        if (bypassProposal || isDemo) {
            setConsecutiveFreeformCount(0);
        } else {
            // Guardrail: track consecutive freeform messages
            const isFreeform = isFreeformMessage(text, activeCopilotUseCase);
            let updatedFreeformCount = isFreeform ? consecutiveFreeformCount + 1 : 0;
            setConsecutiveFreeformCount(updatedFreeformCount);

            // If we've hit 2 consecutive freeform messages, show action proposal
            if (updatedFreeformCount >= 2) {
                setPendingMessage({ text, taggedAssignment, referenceMentions });
                setShowActionProposal(true);
                // Reset input but save pending message
                setScaffoldingPrompt('');
                return;
            }
        }

        if (resolvedUseCase !== activeCopilotUseCase) {
            setActiveCopilotUseCase(resolvedUseCase);
        }

        const isFirstMessage = messages.filter((msg) => msg.role === 'user').length === 0;
        const recentUserPrompts = messages
            .filter((msg) => msg.role === 'user')
            .map((msg) => msg.content.trim())
            .filter(Boolean)
            .slice(-3);

        let conversationIdForMessage: string | null = activeConversationId;
        let conversationTitleForMessage = activeConversationTitle || weeklyTitle;

        const isLocalThread = conversationIdForMessage?.startsWith('local-');

        if (!isDemo && currentUser?.role === 'student' && (!conversationIdForMessage || isLocalThread)) {
            if (threadCreationLock.current) {
                conversationIdForMessage = await threadCreationLock.current;
            } else {
                threadCreationLock.current = (async () => {
                    try {
                        const localIdToReplace = conversationIdForMessage;
                        const currentLocalTitle = activeConversationTitle || weeklyTitle;

                        const created = await dataService.createStudentConversation({
                            weekKey,
                            subject: subjectFilter,
                            title: currentLocalTitle,
                            threadType: 'weekly_subject',
                        });
                        
                        swapLocalThread(localIdToReplace, created);
                        return created.id;
                    } catch (error) {
                        console.error('Failed to ensure student conversation:', error);
                        return conversationIdForMessage || '';
                    } finally {
                        threadCreationLock.current = null;
                    }
                })();
                conversationIdForMessage = await threadCreationLock.current;
            }
        }

        const newUserMsg: Message = {
            id: Date.now().toString(),
            role: 'user',
            content: query,
            useCase: resolvedUseCase,
            conversationId: conversationIdForMessage ?? undefined,
            threadContext: {
                label: conversationTitleForMessage,
            },
        };

        setMessages(prev => [...prev, newUserMsg]);
        setScaffoldingPrompt('');
        setIsThinking(true);
        setServiceNotice(null);

        // Deterministic SEAB-style preview response for starter prompts (never hits 401 teacher fallback)
        if (isDemo) {
            const matchedStarter = PRACTISE_STARTERS.find(
                (s) => s.action === 'send' && (s.prompt === text.trim() || s.prompt === query)
            );
            if (matchedStarter && STUDENT_PREVIEW_RESPONSES[matchedStarter.id]) {
                const replyId = 'msg-preview-' + Date.now();
                const previewMsg: Message = {
                    id: replyId,
                    role: 'assistant',
                    content: STUDENT_PREVIEW_RESPONSES[matchedStarter.id],
                    useCase: resolvedUseCase,
                    conversationId: conversationIdForMessage ?? undefined,
                    source: 'copilot_page',
                    threadContext: {
                        label: conversationTitleForMessage,
                    },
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

        const streamingMessageId = 'msg-stream-' + Date.now();
        try {
            if (conversationIdForMessage && !isDemo && !isEphemeral) {
                try {
                    await dataService.appendStudentConversationMessage(conversationIdForMessage, {
                        role: 'user',
                        content: query,
                        source: 'copilot_page',
                    });
                } catch (persistError) {
                    console.error('Failed to persist student user message:', persistError);
                }
            }

            // Build Context for Elora
            let contextStr = [
                `Student profile: ${isDemo ? 'an anonymous student (demo mode)' : (currentUser?.name || 'Student')}.`,
                `Subject Selector: ${selectedSubjectName}.`,
                primaryFocusTopic ? `Your current focus area is ${primaryFocusTopic}.` : '',
                filteredPending[0] ? `Upcoming/Overdue task: "${filteredPending[0].title}" (Status: ${filteredPending[0].statusLabel || filteredPending[0].status}).` : 'No urgent assignments.',
                streakData ? `Average this week: ${streakData.scoreThisWeek}%. Trend: ${streakData.trend}.` : ''
            ].filter(Boolean).join(' ');

            const selectedDemoClass = isDemo
                ? demoStudentClasses.find((cls) => cls.name === selectedSubjectId)
                : null;
            const selectedRealClass = !isDemo
                ? studentClasses.find((cls) => cls.name === selectedSubjectId)
                : null;
            const resolvedStudentId = isDemo ? DEMO_STUDENT_ID : (currentUser?.id ?? null);
            const resolvedClassId = isDemo
                ? (selectedDemoClass?.id ?? null)
                : (selectedRealClass?.id ?? null);

            let telemetrySteps: any[] | undefined;
 
            if (abortControllerRef.current) {
                abortControllerRef.current.abort();
            }
            abortControllerRef.current = new AbortController();

            const initialAssistantMsg: Message = {
                id: streamingMessageId,
                role: 'assistant',
                content: '',
                useCase: resolvedUseCase,
                conversationId: conversationIdForMessage ?? undefined,
                source: 'copilot_page',
                threadContext: {
                    label: conversationTitleForMessage,
                },
                isNew: true,
            };
            setMessages(prev => [...prev, initialAssistantMsg]);

            let isFirstChunk = true;
            let pendingChunkText = '';

            if (activeArtifact) {
                contextStr += `\n<Active_Artifact_Context_v${activeVersionId}>\n${activeArtifact}\n</Active_Artifact_Context>`;
            }

            const response = await askElora({
                message: query,
                role: 'student',
                tier,
                useCase: resolvedUseCase,
                context: contextStr,
                currentView: {
                    pathname: window.location.pathname,
                    activeClassId: resolvedClassId || (selectedSubjectId !== 'all' ? selectedSubjectId : null),
                    role: 'student',
                },
                signal: abortControllerRef.current?.signal,
                contextMeta: !isDemo ? {
                    role: 'student',
                    isDemo,
                    dashboardSource: navState?.source ?? 'student_copilot_page',
                    roleContextId: selectedSubjectId === 'all' ? undefined : (resolvedClassId ?? selectedSubjectId),
                    roleContextLabel: selectedSubjectId === 'all' ? undefined : selectedSubjectName,
                    selectedClassId: resolvedClassId,
                    selectedClassName: selectedSubjectId === 'all' ? null : selectedSubjectId,
                    selectedStudentId: resolvedStudentId,
                    selectedStudentName: currentUser?.name ?? null,
                    selectedChildId: null,
                    selectedSubject: selectedSubjectId === 'all' ? undefined : selectedSubjectName,
                    mentionedAssignment: taggedAssignment ?? navState?.mentionedAssignment ?? (navState?.assignmentId ? {
                        id: navState.assignmentId,
                        title: navState.assignmentTitle,
                        mode: navState.assignmentMode,
                        learningObjective: navState.learningObjective,
                        currentQuestion: navState.currentQuestion,
                        dueDate: navState.dueDate,
                        progress: navState.progress,
                    } : null),
                    referenceMentions: referenceMentions ?? [],
                } : {
                    isEphemeral,
                    isDemo,
                    studentAssignments: safeAssignments,
                    mentionedAssignment: taggedAssignment ?? navState?.mentionedAssignment ?? (navState?.assignmentId ? {
                        id: navState.assignmentId,
                        title: navState.assignmentTitle,
                        mode: navState.assignmentMode,
                        learningObjective: navState.learningObjective,
                        currentQuestion: navState.currentQuestion,
                        dueDate: navState.dueDate,
                        progress: navState.progress,
                    } : null),
                    referenceMentions: referenceMentions ?? [],
                    timeContext: getAuthoritativeTimeContext()
                },
                isFirstMessage,
                recentUserPrompts,
                lastSelectedClassId: subjectFilter ?? null,
                lastSelectedStudentId: resolvedStudentId,
                conversationId: conversationIdForMessage,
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
                    const steps = [];
                    if (telemetry.tools_used && telemetry.tools_used.length > 0) {
                        steps.push({ id: 'tool', text: `Tools used: ${telemetry.tools_used.join(', ')}` });
                    } else {
                        steps.push({ id: 'tool', text: 'Thinking: Standard conversational flow, no tools invoked.' });
                    }
                    if (telemetry.memory_injected) {
                        steps.push({ id: 'mem', text: 'Context: Retrieving past interaction relevant to [Subject].' });
                    }
                    if (telemetry.detected_state && telemetry.detected_state !== 'NEUTRAL') {
                        steps.push({ id: 'emotion', text: `Emotion Matrix: Adjusted response for ${telemetry.detected_state} state.` });
                    }
                    if (steps.length > 0) telemetrySteps = steps;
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

            const eloraMsg: Message = {
                id: streamingMessageId,
                role: 'assistant',
                content: cleanContent,
                suggestions: isAborted ? [] : suggestions,
                useCase: resolvedUseCase,
                showFeedback: isAborted ? false : shouldShowFeedback(messages),
                metadata,
                conversationId: conversationIdForMessage ?? undefined,
                source: 'copilot_page',
                threadContext: {
                    label: conversationTitleForMessage,
                },
                isNew: true,
                steps: telemetrySteps,
            };

            if (conversationIdForMessage && !isDemo && !isEphemeral) {
                try {
                    await dataService.appendStudentConversationMessage(conversationIdForMessage, {
                        role: 'assistant',
                        content: cleanContent,
                        source: 'copilot_page',
                    });
                } catch (persistError) {
                    console.error('Failed to persist student assistant message:', persistError);
                }
            }

            if (!isMountedRef.current) return;
            setMessages(prev =>
                prev.map(m => (m.id === streamingMessageId ? eloraMsg : m))
            );
            setAttachedFiles([]);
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
                return;
            }

            const normalized = dataService.toEloraServiceError(error);
            setServiceNotice(dataService.getFriendlyServiceErrorMessage(normalized));

            let errorContent = "I'm sorry, I'm having trouble connecting right now...";
            if (error instanceof Error && error.message === 'Authentication missing') {
                errorContent = "Authentication missing. Please sign in to continue.";
            }

            setMessages(prev =>
                prev.map(m =>
                    m.id === streamingMessageId
                        ? {
                              id: (Date.now() + 1).toString(),
                              role: 'assistant',
                              content: errorContent,
                          }
                        : m
                )
            );
        } finally {
            if (rafRef.current !== null) {
                cancelAnimationFrame(rafRef.current);
                rafRef.current = null;
            }
            if (isMountedRef.current) {
                setIsThinking(false);
            }
        }
    };

    const handleSelectTask = () => {
        setShowActionProposal(false);
        setConsecutiveFreeformCount(0);
        setPendingMessage(null);
        if (filteredPending[0]) {
            handleSend(`Help me with this task: ${filteredPending[0].title}`, undefined, undefined, true);
        }
    };

    const handleSelectSprint = () => {
        setShowActionProposal(false);
        setConsecutiveFreeformCount(0);
        setPendingMessage(null);
        handleSend('Let\'s do a 10-minute focused drill. Quiz me on what I\'ve been working on.', undefined, undefined, true);
    };

    const handleSelectTopic = () => {
        setShowActionProposal(false);
        setConsecutiveFreeformCount(0);
        setPendingMessage(null);
        if (weakTopic) {
            handleSend(`Help me master ${weakTopic} with targeted practice.`, undefined, undefined, true);
        }
    };

    const handleDismissProposal = () => {
        setShowActionProposal(false);
        setConsecutiveFreeformCount(0);
        if (pendingMessage) {
            const msgToSend = pendingMessage;
            setPendingMessage(null);
            handleSend(msgToSend.text, msgToSend.taggedAssignment, msgToSend.referenceMentions, true);
        }
    };

    const handleFileAttach = async (file: File) => {
        if (attachedFiles.length >= 5) return;
        setIsUploading(true);
        try {
            const result = await uploadCopilotFile(file);
            if (result.success && result.file) {
                setAttachedFiles((prev) => [...prev, result.file!]);
            } else if (result.error) {
                setServiceNotice(result.error);
            }
        } finally {
            setIsUploading(false);
        }
    };

    const handleFileRemove = (fileId: string) => {
        setAttachedFiles((prev) => prev.filter((file) => file.id !== fileId));
    };

    const sidebarContent = showAuthGate ? <></> : (
        <div className="flex-1 flex flex-col min-h-0 bg-white">
            <CopilotThreadSidebar
                threads={threads}
                activeId={activeConversationId || ''}
                onSelect={handleSelectThread}
                onNew={handleNewThread}
                onDelete={handleDeleteThread}
                onRename={handleRenameThread}
                onPin={handlePinThread}
                role="student"
                themeColor={activeThemeColor}
                isLoading={isThreadsLoading}
                canCreateNewChat={canCreateNewChat}
                classes={(safeStudentClasses.length > 0 ? safeStudentClasses : subjects.map(s => ({ id: s, name: s }))).map(cls => ({ ...cls, id: cls.name }))}
                selectedClassId={selectedSubjectId === 'all' ? null : selectedSubjectId}
                onClassSelect={(id) => setSelectedSubjectId(id ?? 'all')}
            />
        </div>
    );

    const hasRenderableAssistantReply = messages.some(
        (m) => m.role === 'assistant' && m.content.trim().length > 0
    );
    const isDemoGateReached = isDemo && messages.filter(m => m.role === 'user').length >= 3;

    return (
        <CopilotLayout
            role="Student"
            isSidebarOpen={isSidebarOpen}
            setIsSidebarOpen={setIsSidebarOpen}
            isDemo={isDemo}
            themeColor={activeThemeColor}
            logout={logout}
            navigate={navigate}
            hideContextSidebar={true}
            sidebar={<></>}
            demoBanner={!embeddedInShell && isDemo && <DemoBanner />}
            hidePrimarySidebar={embeddedInShell || showAuthGate || isDemo}
            lockToViewportHeight={!embeddedInShell && !showAuthGate}
            useViewportHeight={!embeddedInShell && isDemo}
            contentMaxWidth="max-w-none"
            chatAreaClassName={
                isDemo
                    ? 'flex-1 h-full flex flex-col min-w-0 bg-[#FDFBF5] relative overflow-hidden'
                    : 'flex-1 h-full flex flex-col min-w-0 bg-slate-50 dark:bg-[var(--elora-chat-canvas)] relative overflow-hidden transition-colors duration-500'
            }
        >

            {isDemo ? (
                <div className="md:hidden px-4 h-12 bg-[#FDFBF5] border-b border-[#28193D]/12 flex items-center justify-between shrink-0">
                    <button
                        type="button"
                        onClick={() => setIsMobileThreadDrawerOpen(true)}
                        className="inline-flex items-center gap-2 -ml-1.5 px-2 py-1.5 rounded-lg text-xs font-medium text-[#46315C] hover:text-[#28193D] hover:bg-[#28193D]/[0.04] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007d7b]"
                        aria-label="Open sidebar"
                        aria-expanded={isMobileThreadDrawerOpen}
                    >
                        <PanelLeft size={16} />
                        <span>History</span>
                    </button>
                    {hasMessagesInActiveThread && (
                        <button
                            type="button"
                            onClick={handleNewThread}
                            className="text-xs font-medium text-[#46315C] hover:text-[#28193D] px-2 py-1 rounded-lg hover:bg-[#28193D]/[0.04] transition-colors"
                        >
                            New chat
                        </button>
                    )}
                </div>
            ) : (
                <CopilotMobileHeader themeColor={activeThemeColor} onOpenSidebar={() => setIsMobileThreadDrawerOpen(true)} />
            )}

            {showAuthGate ? (
                <CopilotAuthGate role="Student" themeColor={activeThemeColor} />
            ) : (
                <CopilotLayoutShell 
                    role="student" 
                    leftRail={sidebarContent}
                    isMobileSidebarOpen={isMobileThreadDrawerOpen}
                    onCloseMobileSidebar={() => setIsMobileThreadDrawerOpen(false)}
                    isDesktopSidebarOpen={isDemo ? isSidebarOpen : true}
                    canvasBgClassName={isDemo ? 'bg-[#FDFBF5]' : undefined}
                >
                    <ArtifactContext.Provider value={artifactState}>
                        <div
                            className={`flex flex-col lg:flex-row w-full min-h-0 overflow-hidden relative transition-colors duration-500 ${
                                isDemo
                                    ? 'flex-1 bg-[#FDFBF5]'
                                    : 'h-[calc(100vh-4rem)] h-[calc(100dvh-4rem)] bg-gray-50/50 dark:bg-[var(--elora-chat-canvas)]'
                            } ${activeArtifact ? 'p-3 md:p-5 gap-4' : ''}`}
                        >
                            <div className={`flex flex-col min-h-0 min-w-0 transition-all duration-300 ${activeArtifact ? 'flex-1 lg:w-1/2 xl:w-7/12 border border-slate-200/80 rounded-2xl overflow-hidden shadow-sm bg-white' : 'flex-1 w-full'}`}>
                                {isDemo && (
                                    <div className="hidden md:flex items-center justify-between px-4 sm:px-6 pt-3 pb-1 shrink-0">
                                        <button
                                            type="button"
                                            onClick={() => setIsSidebarOpen(!isSidebarOpen)}
                                            aria-label={isSidebarOpen ? 'Collapse sidebar' : 'Open sidebar'}
                                            aria-expanded={isSidebarOpen}
                                            className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#46315C] hover:text-[#28193D] hover:bg-[#28193D]/[0.04] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007d7b]"
                                        >
                                            <PanelLeft size={15} />
                                            <span>{isSidebarOpen ? 'Hide sidebar' : 'History'}</span>
                                        </button>
                                        {hasMessagesInActiveThread && (
                                            <button
                                                type="button"
                                                onClick={handleNewThread}
                                                className="text-xs font-medium text-[#46315C] hover:text-[#28193D] px-2.5 py-1.5 rounded-lg hover:bg-[#28193D]/[0.04] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007d7b]"
                                            >
                                                New chat
                                            </button>
                                        )}
                                    </div>
                                )}

                                <div
                                    ref={messagesAreaRef}
                                    onScroll={handleMessagesScroll}
                                    className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden w-full scroll-smooth ${
                                        isDemo ? 'px-4 sm:px-6 py-4 space-y-6' : 'p-4 md:p-6 space-y-6 pb-6 md:pb-8'
                                    }`}
                                >
                                    <div className={`${isDemo ? 'max-w-3xl w-full' : 'max-w-[720px]'} mx-auto flex flex-col min-h-full`}>
                                        {serviceNotice && (
                                            <div className="rounded-xl border border-orange-200 bg-orange-50 px-4 py-2 text-xs font-medium text-orange-800 mb-6">
                                                {serviceNotice}
                                            </div>
                                        )}

                                        {!isDemo && !hasStudentContextData && (
                                            <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-2 text-xs font-medium text-sky-800 mb-6">
                                                We do not see assignments or classes yet, so Copilot will give general study guidance.
                                            </div>
                                        )}

                                        {messages.length === 0 ? (
                                            isDemo ? (
                                                <div className="flex-1 flex flex-col justify-center py-4 sm:py-8">
                                                    <div className="w-full">
                                                        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#28193D] font-sans">
                                                            What are you working on today?
                                                        </h1>
                                                        <p className="mt-2 text-sm sm:text-base text-[#46315C] leading-relaxed">
                                                            Paste your working for line-by-line M1/A1 feedback, or explain a topic out loud.
                                                        </p>

                                                        <div className="mt-6 space-y-2.5">
                                                            {PRACTISE_STARTERS.map((starter) => (
                                                                <button
                                                                    key={starter.id}
                                                                    type="button"
                                                                    onClick={() => {
                                                                        if (starter.action === 'voice_coach') {
                                                                            setIsVoiceCoachOpen(true);
                                                                        } else {
                                                                            handleSend(starter.prompt);
                                                                        }
                                                                    }}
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
                                                        themeColor={activeThemeColor}
                                                        userName={studentDisplayName}
                                                        title={
                                                            isEphemeral
                                                                ? 'Ghost Session active. Chat history will not be saved.'
                                                                : threads.length === 0 ? 'No Copilot conversations yet. Try one of the suggestions below to get started.' : undefined
                                                        }
                                                        description={
                                                            filteredPending.length > 0
                                                                ? `Ready to tackle your upcoming task: ${filteredPending[0].title}?`
                                                                : weakTopic
                                                                    ? `Let's work on mastering ${weakTopic} today.`
                                                                    : "I can explain tricky topics, quiz you, and help build a realistic revision plan."
                                                        }
                                                        prompts={
                                                            filteredPending.length > 0
                                                                ? [`Help me start ${filteredPending[0].title}`, `Quiz me on ${filteredPending[0].subject}`, 'Give me a 20-minute revision plan']
                                                                : currentPrompts
                                                        }
                                                        handleSend={handleSend}
                                                    />
                                                </div>
                                            )
                                        ) : (
                                            <div className="space-y-4">
                                                {!isDemo && activeConversationTitle && activeConversationTitle.toLowerCase() !== 'all subjects' && (
                                                    <div className="mb-6 md:mb-8">
                                                        <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#68507B] mb-2">
                                                            {activeConversationTitle}
                                                        </p>
                                                    </div>
                                                )}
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
                                                            themeColor={activeThemeColor}
                                                            shouldAutoExpandSteps={messages.filter(m => m.role === 'assistant' && m.steps && m.steps.length > 0).findIndex(m => m.id === msg.id) < 3}
                                                            copilotRole="student"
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
                                                            feedbackSource="student_copilot_page"
                                                        />
                                                    );
                                                })}
                                                {isThinking && (
                                                    <CopilotThinkingBubble
                                                        themeColor={activeThemeColor}
                                                        assistantName="Elora"
                                                    />
                                                )}
                                                {isDemo && !isDemoGateReached && messages.length >= 2 && hasRenderableAssistantReply && (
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

                                <div
                                    className={
                                        isDemo
                                            ? 'shrink-0 bg-[#FDFBF5] px-4 sm:px-6 pt-2 pb-5 sm:pb-6 z-10'
                                            : 'shrink-0 border-t border-slate-200/80 dark:border-[var(--elora-border-subtle)] bg-white dark:bg-[var(--elora-surface-main)] px-3 sm:px-6 py-3 sm:py-4 z-10 transition-colors duration-500'
                                    }
                                >
                                    <div className="max-w-3xl mx-auto w-full space-y-4">

                                        <div className="flex-1">
                                            {isDemoGateReached ? (
                                                <div className="bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl p-6 text-center shadow-xl">
                                                    <div className="text-2xl mb-2">✨</div>
                                                    <p className="text-sm font-semibold text-slate-800 mb-1">You've reached the end of the demo!</p>
                                                    <p className="text-xs text-slate-500 mb-5">Create a free account to unlock Elora's full memory and infinite assignments.</p>
                                                    <div className="flex items-center justify-center gap-3">
                                                        <button
                                                            onClick={() => navigate('/login')}
                                                            className="px-5 py-2.5 text-sm font-medium rounded-xl border border-slate-200 text-slate-600 hover:border-purple-300 hover:text-purple-700 transition-all"
                                                        >
                                                            Log In
                                                        </button>
                                                        <button
                                                            onClick={() => navigate('/signup')}
                                                            className="px-5 py-2.5 text-sm font-semibold rounded-xl bg-[#68507B] text-white hover:bg-[#56416a] shadow-sm shadow-purple-200 transition-all"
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
                                                    themeColor={activeThemeColor}
                                                    placeholder={isDemo ? 'Paste your working, or ask about a topic...' : 'Ask about a topic, assignment, or study plan...'}
                                                    files={attachedFiles}
                                                    onFileAttach={handleFileAttach}
                                                    onFileRemove={handleFileRemove}
                                                    isUploading={isUploading}
                                                    role="student"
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
                                                        ...studentClasses.map((c) => ({
                                                            id: c.id,
                                                            displayLabel: c.name,
                                                            entityType: 'class' as const,
                                                            entityId: c.id,
                                                            subtitle: 'Classroom Context',
                                                        })),
                                                        ...safeAssignments.map((a: any) => ({
                                                            id: a.id,
                                                            displayLabel: a.title,
                                                            entityType: 'assignment' as const,
                                                            entityId: a.id,
                                                            subtitle: 'Active Task',
                                                        })),
                                                    ]}
                                                />
                                            )}
                                        </div>
                                    </div>
                                </div>

                                {showScrollButton && (
                                    <button
                                        onClick={scrollToBottom}
                                        className="fixed bottom-32 right-8 p-3 bg-white dark:bg-[var(--elora-surface-main)] border border-slate-200 dark:border-[var(--elora-border-subtle)] rounded-full shadow-lg dark:shadow-md text-slate-400 dark:text-[var(--elora-text-muted)] hover:text-[#8b5cf6] hover:border-purple-100 dark:hover:text-[#8b5cf6] dark:hover:border-[#8b5cf6] transition-all animate-in fade-in slide-in-from-bottom-4 duration-300 z-50 hover:shadow-purple-500/10"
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
            {!isDemo && (
                <ActionProposalModal
                    isOpen={showActionProposal}
                    weakTopic={weakTopic}
                    nearestTask={filteredPending[0]}
                    onSelectTask={handleSelectTask}
                    onSelectSprint={handleSelectSprint}
                    onSelectTopic={handleSelectTopic}
                    onDismiss={handleDismissProposal}
                    themeColor={activeThemeColor}
                />
            )}
            {isDemo && isVoiceCoachOpen && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-label="Feynman Voice Coach"
                    className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#28193D]/40 overflow-hidden"
                    onClick={(e) => {
                        if (e.target === e.currentTarget) {
                            setIsVoiceCoachOpen(false);
                        }
                    }}
                >
                    <div className="w-full max-w-2xl">
                        <FeynmanVoiceCoach
                            variant="editorial"
                            initialConcept={PRACTISE_VOICE_COACH_TOPIC}
                            initialObjective={PRACTISE_VOICE_COACH_OBJECTIVE}
                            onClose={() => setIsVoiceCoachOpen(false)}
                        />
                    </div>
                </div>
            )}
        </CopilotLayout>
    );
};

export default StudentCopilotPage;
