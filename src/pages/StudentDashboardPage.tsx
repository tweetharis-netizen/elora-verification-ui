import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { RoadmapPreview } from '../components/ui/RoadmapPreview';
import {
    LayoutDashboard,
    BookOpen,
    MessageSquare,
    Calendar,
    Settings,
    LogOut,
    ChevronRight,
    Bell,
    Search,
    ChevronUp,
    ChevronDown,
    Zap,
    Clock,
    CheckCircle2,
    Trophy,
    ListTodo,
    Star,
    RotateCcw,
    Activity,
    TrendingUp,
    Target,
    Shield,
    ExternalLink,
    Play,
    Book,
    Sparkles,
    Gamepad2,
    FileText,
    BarChart2,
    AlertCircle,
    X,
    Lightbulb,
    PanelLeftClose,
    PanelLeftOpen,
    Heart,
    Inbox,
    MessageCircle,
    Menu,
    Flame,
    CalendarDays,
    Users,
    Plus,
    SlidersHorizontal,
    MonitorPlay
} from 'lucide-react';
import {
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer,
    Cell,
    AreaChart,
    Area
} from 'recharts';
import MotivationBanner from '../components/MotivationBanner';
import DashboardGreeting from '../components/DashboardGreeting';
import { getDailyBriefing } from '../utils/dailyBriefing';
import { getUserGreetingName } from '../utils/userGreeting';
import { useAuth } from '../auth/AuthContext';
import * as dataService from '../services/dataService';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import { AssignmentFilterBar, StatusFilterOption, TypeFilterOption } from '../components/assignments/AssignmentFilterBar';
import { AssignmentSearchBar } from '../components/assignments/AssignmentSearchBar';
import { AssignmentRowBase } from '../components/assignments/AssignmentRowBase';
import { ClassSummaryCard } from '../components/ClassSummaryCard';
import { AssignmentRow } from '../components/assignments/AssignmentRow';
import { getStudentSuggestion, StudentSuggestion } from '../services/studentSuggestionService';
import { NotificationsPopover, PopoverNotificationItem } from '../components/NotificationsPopover';
import { useNotifications } from '../hooks/useNotifications';
import { getNotificationDefaultDestination } from '../utils/notificationUi';
import { EloraLogo } from '../components/EloraLogo';
import { DashboardHeader } from '../components/DashboardHeader';
import { DashboardShell } from '../components/ui/DashboardShell';
import { SectionSkeleton, SectionEmpty, SectionError } from '../components/ui/SectionStates';
import { DashboardTour } from '../components/DashboardTour';
import { useDemoMode } from '../hooks/useDemoMode';
import { DemoBanner } from '../components/DemoBanner';
import { getRoleSidebarTheme, type RoleSidebarTheme } from '../lib/roleTheme';
import { loadSettings } from '../services/settingsService';
import { useEloraTheme } from '@/theme/ThemeProvider';
import { useSidebarState } from '../hooks/useSidebarState';
import { useAuthGate } from '../hooks/useAuthGate';
import { AuthGateModal } from '../components/auth/AuthGateModal';
import { SignOutModal } from '../components/auth/SignOutModal';
import { RankBadge } from '../components/student/RankBadge';
import { ScheduleTracker } from '../components/dashboard/ScheduleTracker';
import { FocusRunway } from '../components/quests/FocusRunway';
import { PrismCanvas } from '../components/workspace/PrismCanvas';
import { SelfReferentialMasteryCard } from '../components/dashboard/SelfReferentialMasteryCard';
import { API_BASE } from '../config/api';




interface SidebarItemProps {
    icon: any;
    label: string;
    active?: boolean;
    collapsed?: boolean;
    onClick?: () => void;
    className?: string;
    theme: RoleSidebarTheme;
}

// Shared empty-state helper is now imported from src/components/ui/SectionStates.tsx

// --- COMPONENTS ---

// ── NextStepsStrip ─────────────────────────────────────────────────────────────

interface Rec {
    id: string;
    icon: 'retry' | 'start' | 'improve';
    label: string;
    detail: string;
    href: string;
}

function NextStepsStrip({ recs, onNavigate }: { recs: Rec[]; onNavigate: (href: string) => void }) {
    const iconMap: Record<Rec['icon'], React.ReactNode> = {
        retry: <RotateCcw className="w-5 h-5" />,
        start: <Play className="w-5 h-5" />,
        improve: <Zap className="w-5 h-5" />,
    };
    const colourMap: Record<Rec['icon'], string> = {
        retry: 'bg-orange-50 border-orange-200 text-orange-700',
        start: 'bg-violet-50 border-violet-200 text-violet-700',
        improve: 'bg-emerald-50 border-emerald-200 text-emerald-700',
    };
    const iconBgMap: Record<Rec['icon'], string> = {
        retry: 'bg-orange-100 text-orange-600',
        start: 'bg-violet-100 text-violet-600',
        improve: 'bg-emerald-100 text-emerald-600',
    };

    return (
        <section aria-label="Next Steps">
            <div className="flex items-center gap-2 mb-3">
                <Zap className="w-4 h-4 text-[#68507B]" />
                <h2 className="text-sm font-semibold tracking-tight text-slate-800">Today in your learning</h2>
                <span className="text-[12px] text-slate-400 font-normal ml-1">— personalised for you</span>
            </div>
            {recs.length === 0 ? (
                <div className="bg-[#F7F5F0] border border-purple-900/5 rounded-2xl px-5 py-4 text-[14px] text-slate-500 flex items-center gap-3 shadow-sm">
                    <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                    Complete your first game to see smart recommendations here.
                </div>
            ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {recs.map(rec => (
                        <button
                            key={rec.id}
                            onClick={() => onNavigate(rec.href)}
                            className={`group flex items-start gap-3 p-4 rounded-2xl border text-left transition-all hover:shadow-md hover:-translate-y-0.5 ${colourMap[rec.icon]}`}
                        >
                            <div className={`shrink-0 w-9 h-9 rounded-lg flex items-center justify-center ${iconBgMap[rec.icon]}`}>
                                {iconMap[rec.icon]}
                            </div>
                            <div className="min-w-0">
                                <p className="text-[14px] font-semibold leading-snug line-clamp-2">{rec.label}</p>
                                <p className="text-[12px] mt-1 opacity-80 line-clamp-2 leading-relaxed">{rec.detail}</p>
                            </div>
                            <ChevronRight className="w-4 h-4 shrink-0 self-center ml-auto opacity-50 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
                        </button>
                    ))}
                </div>
            )}
        </section>
    );
}

function SidebarItem({ icon: Icon, label, active, collapsed, onClick, className = '', theme }: SidebarItemProps) {
    const activeClasses = `${theme.navActiveBg} ${theme.navActiveText}`;
    const inactiveClasses = `${theme.navInactiveText} ${theme.navHoverBg} ${theme.navHoverText}`;
    return (
        <button
            type="button"
            onClick={(e) => {
                e.preventDefault();
                onClick?.();
            }}
            className={`group relative flex w-full items-center gap-3 px-4 py-3 rounded-2xl text-sm font-medium transition-colors duration-150 ease-out cursor-pointer ${active ? activeClasses : inactiveClasses} ${collapsed ? 'justify-center focus:outline-none' : ''} ${className}`}
            title={collapsed ? label : undefined}
        >
            <div className="shrink-0 transition-transform duration-150 group-hover:scale-110">
                <Icon size={20} />
            </div>
            {!collapsed && <span className="whitespace-nowrap tracking-tight truncate">{label}</span>}

            {/* Active Vertical Accent Bar */}
            {active && (
                <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[2px] h-6 bg-white/85 rounded-r-full shadow-sm" />
            )}
        </button>
    );
}


export default function StudentDashboardPage({
    activeTab: initialTab = 'dashboard',
    embeddedInShell = false,
    isDemo: isDemoProp,
}: {
    activeTab?: 'dashboard' | 'assignments' | 'classes';
    embeddedInShell?: boolean;
    isDemo?: boolean;
} = {}) {
    const { currentUser, logout, login } = useAuth();
    const navigate = useNavigate();
    const { hash } = useLocation();
    const { isGateOpen, closeGate, gateActionName } = useAuthGate();
    const routeIsDemo = useDemoMode();
    const isDemo = isDemoProp ?? routeIsDemo;

    const [gamePackFilter, setGamePackFilter] = useState('All');

    const [selectedGamePack, setSelectedGamePack] = useState<any>(null);
    const [isSidebarOpen, setIsSidebarOpen] = useSidebarState(true);
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
    const sidebarTheme = getRoleSidebarTheme('student');
    const { theme } = useEloraTheme();
    const [activeTab, setActiveTab] = useState<'dashboard' | 'assignments' | 'classes' | 'settings' | 'library'>(initialTab);
    const [activeClassFilter, setActiveClassFilter] = useState<string | null>(null);
    const [assignmentStatusFilter, setAssignmentStatusFilter] = useState<'all' | 'overdue' | 'in_progress' | 'not_started' | 'completed'>('all');
    const [isSignOutOpen, setIsSignOutOpen] = useState(false);
    const [activeDocumentId, setActiveDocumentId] = useState<string | null>(null);

    const [isCreatingDocument, setIsCreatingDocument] = useState(false);

    const [totalXP, setTotalXP] = useState(0);
    const [masteryData, setMasteryData] = useState<any[]>([]);

    useEffect(() => {
      if (isDemo) {
        const storedXP = localStorage.getItem('elora_student_xp');
        setTotalXP(storedXP !== null ? parseInt(storedXP, 10) || 0 : 0);
        return;
      }
      setTotalXP(Number((currentUser as any)?.total_xp ?? (currentUser as any)?.totalXp ?? 0));
    }, [currentUser, isDemo]);

    useEffect(() => {
      if (isDemo) {
        setMasteryData([]);
        return;
      }
      let cancelled = false;
      fetch(`${API_BASE}/dashboard/student-evidence`, { headers: dataService.getAuthHeaders() })
        .then(response => response.ok ? response.json() : Promise.reject(new Error(`Evidence request failed: ${response.status}`)))
        .then(payload => {
          if (!cancelled) {
            // The card only renders comparisons when both values are persisted;
            // never manufacture a baseline from the current score.
            setMasteryData((payload.evidence || [])
              .filter((item: any) => Number.isFinite(item.previousWeek) && Number.isFinite(item.personalBest))
              .map((item: any, index: number) => ({
                subject: item.subject,
                previousWeek: item.previousWeek,
                currentWeek: item.currentWeek,
                personalBest: item.personalBest,
                note: `${item.attempts} scored evidence records`,
                color: ['#68507B', '#0EA5E9', '#10B981', '#F59E0B'][index % 4],
              })));
          }
        })
        .catch(error => {
          console.error('[StudentDashboard] Failed to load learning evidence:', error);
          if (!cancelled) setMasteryData([]);
        });
      return () => { cancelled = true; };
    }, [isDemo]);

    const getRankDetails = (xp: number) => {
      const tiers = [
        { name: 'Bronze 1', min: 0, max: 499, color: 'text-amber-600', bg: 'bg-amber-100', border: 'border-amber-200' },
        { name: 'Bronze 2', min: 500, max: 999, color: 'text-amber-600', bg: 'bg-amber-100', border: 'border-amber-200' },
        { name: 'Bronze 3', min: 1000, max: 1999, color: 'text-amber-600', bg: 'bg-amber-100', border: 'border-amber-200' },
        { name: 'Silver 1', min: 2000, max: 3499, color: 'text-slate-600', bg: 'bg-slate-100', border: 'border-purple-900/5' },
        { name: 'Silver 2', min: 3500, max: 4999, color: 'text-slate-600', bg: 'bg-slate-100', border: 'border-purple-900/5' },
        { name: 'Silver 3', min: 5000, max: 7499, color: 'text-slate-600', bg: 'bg-slate-100', border: 'border-purple-900/5' },
        { name: 'Gold 1', min: 7500, max: 9999, color: 'text-yellow-600', bg: 'bg-yellow-100', border: 'border-yellow-200' },
        { name: 'Gold 2', min: 10000, max: 14999, color: 'text-yellow-600', bg: 'bg-yellow-100', border: 'border-yellow-200' },
        { name: 'Gold 3', min: 15000, max: 99999, color: 'text-yellow-600', bg: 'bg-yellow-100', border: 'border-yellow-200' },
      ];

      const currentTier = tiers.find(t => xp >= t.min && xp <= t.max) || tiers[tiers.length - 1];
      const nextTier = tiers[tiers.indexOf(currentTier) + 1] || currentTier;

      const progressToNext = currentTier === nextTier 
        ? 100 
        : ((xp - currentTier.min) / (currentTier.max - currentTier.min)) * 100;

      return { ...currentTier, nextMax: currentTier.max, progress: progressToNext };
    };

    const currentRank = getRankDetails(totalXP);

    const handleCreateDocument = async () => {
        if (isCreatingDocument) return;
        setIsCreatingDocument(true);
        try {
            const res = await fetch(`${API_BASE}/documents`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ title: 'Untitled Document', content: '' }),
            });
            if (!res.ok) {
                throw new Error(`Server returned ${res.status}`);
            }
            const doc = await res.json();
            const docId: string | undefined = doc?.id ?? doc?.documentId;
            if (!docId) {
                throw new Error('Server response missing document ID');
            }
            setActiveDocumentId(docId);
        } catch (err) {
            console.error('[PrismCanvas] Failed to create document:', err);
            // Fallback: open a client-side-only ephemeral canvas so UX never dead-ends
            setActiveDocumentId(`local-${Date.now()}`);
        } finally {
            setIsCreatingDocument(false);
        }
    };

    // Synchronize activeTab state and handle hash deep-linking (e.g. from Copilot navigation)
    useEffect(() => {
        if (initialTab !== activeTab) {
            setActiveTab(initialTab);
        }

        // Handle deep-linking hashes
        if (hash === '#practice') {
            setActiveTab('dashboard');
            setTimeout(() => {
                document.getElementById('practice-section')?.scrollIntoView({ behavior: 'smooth' });
            }, 500);
        } else if (hash === '#reports') {
            setActiveTab('dashboard');
            setTimeout(() => {
                document.getElementById('reports-section')?.scrollIntoView({ behavior: 'smooth' });
            }, 500);
        }
    }, [initialTab, hash]);

    // ── Welcome strip state (persisted via localStorage) ──
    const WELCOME_KEY = 'elora_student_welcome_dismissed';
    const [welcomeDismissed, setWelcomeDismissed] = useState<boolean>(
        () => localStorage.getItem(WELCOME_KEY) === 'true'
    );
    const handleDismissWelcome = () => {
        setWelcomeDismissed(true);
        localStorage.setItem(WELCOME_KEY, 'true');
    };

    const handleClassClick = (classId: string, tab: string = 'stream') => {
        const route = isDemo ? `/student/demo/class/${classId}` : `/student/class/${classId}`;
        navigate(`${route}?tab=${tab}`);
    };

    const handleLaunchGame = (gamePackId: string, attemptId?: string) => {
        const url = attemptId ? `/play/${gamePackId}?attemptId=${attemptId}` : `/play/${gamePackId}`;
        navigate(url);
    };

    type AskEloraStatus = 'idle' | 'loading' | 'success' | 'error';
    const [eloraStatus, setEloraStatus] = useState<AskEloraStatus>('idle');
    const [eloraSuggestion, setEloraSuggestion] = useState<StudentSuggestion | null>(null);
    const [eloraError, setEloraError] = useState<string | null>(null);
    const fetchEloraSuggestionRef = React.useRef<(() => Promise<void>) | null>(null);

    // Join Class State
    const [showJoinClass, setShowJoinClass] = useState(false);
    const [joinCode, setJoinCode] = useState('');
    const [joinError, setJoinError] = useState<string | null>(null);
    const [joiningClass, setJoiningClass] = useState(false);
    const [joinSuccess, setJoinSuccess] = useState<string | null>(null);

    // ── Expansion State for Compacting ──
    const [isFiltersOpen, setIsFiltersOpen] = useState(false);
    const [isTasksExpanded, setIsTasksExpanded] = useState(false);
    const [isComingUpExpanded, setIsComingUpExpanded] = useState(false);
    const INITIAL_VISIBLE_COUNT = 3;

    const currentRole: 'student' = 'student';
    const fallbackName = isDemo ? 'Jordan' : (currentUser?.preferredName ?? currentUser?.name ?? 'Student');
    const [displayName, setDisplayName] = useState<string>(() => {
        if (isDemo) return 'Jordan';
        return getUserGreetingName(currentUser, currentRole, fallbackName);
    });

    useEffect(() => {
        if (isDemo) {
            setDisplayName('Jordan');
            return;
        }

        setDisplayName(getUserGreetingName(currentUser, currentRole, fallbackName));
    }, [currentRole, currentUser, fallbackName, isDemo]);

    useEffect(() => {
        const onSettings = (event: Event) => {
            const detail = (event as CustomEvent).detail as { role?: string; displayName?: string } | undefined;
            if (!detail || detail.role !== currentRole) return;
            const updated = typeof detail.displayName === 'string' && detail.displayName.trim()
                ? detail.displayName.trim()
                : getUserGreetingName(currentUser, currentRole, fallbackName);
            setDisplayName(updated);
        };

        window.addEventListener('elora-settings-updated', onSettings as EventListener);
        return () => window.removeEventListener('elora-settings-updated', onSettings as EventListener);
    }, [currentRole, currentUser, fallbackName]);

    // ── Student Copilot Handlers ──
    const getStudentAssignmentsList = () => {
        const unfinished = pendingAssignments;

        const sorted = [...unfinished].sort((a, b) => {
            if (!a.dueDate) return 1;
            if (!b.dueDate) return -1;
            return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
        });

        if (sorted.length === 0) {
            return "I don't see any unfinished assignments — your schedule looks clear right now.";
        }

        let str = `You have ${sorted.length} thing${sorted.length > 1 ? 's' : ''} still to do:\n`;
        const top3 = sorted.slice(0, 3);
        top3.forEach((asgn, i) => {
            const isOverdue = asgn.status === 'danger';
            let dueText = '';
            if (asgn.dueDate) {
                const diffDays = Math.floor((Date.now() - new Date(asgn.dueDate).getTime()) / 86400000);
                if (isOverdue) {
                    dueText = diffDays > 0 ? `was due ${diffDays} day${diffDays > 1 ? 's' : ''} ago` : 'was due today';
                } else {
                    const inDays = Math.ceil((new Date(asgn.dueDate).getTime() - Date.now()) / 86400000);
                    dueText = inDays > 0 ? `is due in ${inDays} day${inDays > 1 ? 's' : ''}` : 'is due today';
                }
            } else {
                dueText = 'has no due date';
            }
            const startHint = i === 0 ? " Start this first." : "";
            str += `\n${asgn.title} — ${dueText}.${startHint}`;
        });

        return str;
    };

    const getStudentNextAction = () => {
        const sorted = [...pendingAssignments].sort((a, b) => {
            if (!a.dueDate) return 1;
            if (!b.dueDate) return -1;
            return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
        });

        const urgent = sorted[0];
        const weakTopic = studentFocus.primaryWeakTopic;

        if (urgent) {
            let str = `The best use of your next 20 minutes is to finish ${urgent.title}. It should take about 15–20 minutes.`;
            if (weakTopic) {
                str += `\n\nIf you have time after that, try one short round on ${weakTopic}.`;
            }
            return str;
        } else if (weakTopic) {
            return `You don't have any urgent assignments. The best use of your next 20 minutes is to try one short round on ${weakTopic}.`;
        }

        return "You have no urgent assignments and your topics look solid. Enjoy your free time or explore new topics!";
    };

    const getStudentWeekSummary = () => {
        if (!streakData || streakData.weeklyScores.length === 0) {
            return "I don't see enough activity to give a summary yet.";
        }

        const thisWeekScore = streakData.scoreThisWeek ?? 0;
        const priorWeekScore = streakData.scorePriorWeek ?? 0;

        const submittedCount = completedAssignments.length;
        const totalCount = assignments.length;

        const weakTopic = studentFocus.primaryWeakTopic;
        const topicString = weakTopic ? ` The main topic to watch is ${weakTopic}.` : "";

        return `Your average score is ${thisWeekScore}% (last week it was ${priorWeekScore}%). You've submitted ${submittedCount} of ${totalCount} assignments.${topicString}`;
    };

    const handleStudentAskElora = async (prompt: string): Promise<string> => {
        await new Promise(r => setTimeout(r, 600));
        const lowerPrompt = prompt.toLowerCase();

        if (lowerPrompt.includes('overdue') || lowerPrompt.includes('unfinished') || lowerPrompt.includes('not finished')) {
            return getStudentAssignmentsList();
        }
        if (lowerPrompt.includes('next') || lowerPrompt.includes('20 minutes') || lowerPrompt.includes('work on') || lowerPrompt.includes('should i work on')) {
            return getStudentNextAction();
        }
        if (lowerPrompt.includes('week') || lowerPrompt.includes('how am i doing')) {
            return getStudentWeekSummary();
        }

        return "I don't see enough activity to answer that yet.";
    };

    // --- Real Data State ---
    const [assignments, setAssignments] = useState<dataService.StudentAssignment[]>([]);
    const [studentClasses, setStudentClasses] = useState<dataService.StudentClass[]>([]);
    const [recentPerformance, setRecentPerformance] = useState<{ scores: { score: number; date: string }[]; weakTopics: string[] } | null>(null);
    const [gameSessions, setGameSessions] = useState<dataService.GameSession[]>([]);
    const [streakData, setStreakData] = useState<dataService.StudentStreak | null>(null);
    const [nudges, setNudges] = useState<dataService.ParentNudge[]>([]);
    const [userInsights, setUserInsights] = useState<dataService.UserInsight[]>([]);
    const [focusBundles, setFocusBundles] = useState<dataService.RemediationBundle[]>([]);
    const [prismQuests, setPrismQuests] = useState<dataService.PrismQuest[]>([]);
    const [activeQuestId, setActiveQuestId] = useState<string | null>(null);

    // Backend Notification records for this student (from the unified /api/notifications endpoint)
    const {
        notifications: backendNotifications,
        markOneRead: handleMarkBackendNotificationRead,
        markAllRead: handleMarkAllBackendNotificationsRead
    } = useNotifications({
        userId: isDemo ? '' : (currentUser?.id || ''),
        role: 'student'
    });

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let isMounted = true;

        const loadAssignmentsAndClasses = async (showFullLoader = false) => {
            if (showFullLoader) setLoading(true);
            try {
                // Fetch from unified async backend
                const classData = await dataService.getClassroomData('student');
                if (!isMounted) return;
                const classes = classData?.classes || [];
                
                const mappedClasses: dataService.StudentClass[] = (classes || []).map((c: any) => ({
                    id: c.id,
                    name: c.name,
                    subject: c.subject || 'General',
                    teacherName: c.teacherName || 'Teacher',
                    joinCode: '',
                    enrolledAt: new Date().toISOString()
                }));
                setStudentClasses(mappedClasses);

                const assignmentsData = await dataService.getAssignments('student');
                if (!isMounted) return;
                const mappedAssignments: dataService.StudentAssignment[] = (assignmentsData || []).map((a: any) => {
                    const cid = a.targetClassId || a.class_id;
                    const parsedQuestions = Array.isArray(a.questions) ? a.questions : (() => {
                        try {
                            return typeof a.questions === 'string' ? JSON.parse(a.questions) : [];
                        } catch {
                            return [];
                        }
                    })();
                    const attemptStatus = a.attempt_status || a.attemptStatus || a.student_submission_status;
                    let derivedStatus = 'not_started';
                    if (attemptStatus === 'submitted' || attemptStatus === 'completed' || a.student_submission_status === 'submitted') {
                        derivedStatus = 'submitted';
                    } else if (attemptStatus === 'in_progress') {
                        derivedStatus = 'in_progress';
                    } else if (attemptStatus === 'not_started') {
                        derivedStatus = 'not_started';
                    } else if (a.status === 'submitted' || a.status === 'completed') {
                        derivedStatus = 'submitted';
                    } else if (a.status === 'in_progress') {
                        derivedStatus = 'in_progress';
                    } else {
                        derivedStatus = 'not_started';
                    }

                    const isSubmitted = derivedStatus === 'submitted';
                    const isInProgress = derivedStatus === 'in_progress';

                    return {
                        id: a.id,
                        title: a.title,
                        status: derivedStatus,
                        dueDate: a.dueDate || a.due_date || null,
                        type: a.type || 'ASSIGNMENT',
                        attemptId: a.attemptId || a.attempt_id,
                        score: a.score,
                        classroomId: cid,
                        className: mappedClasses.find(c => c.id === cid)?.name || 'General',
                        gamePackId: a.gamePackId || a.game_pack_id || 'practice-general',
                        questions: parsedQuestions,
                        metrics: a.metrics || {
                            completed: isSubmitted ? parsedQuestions.length : (isInProgress ? Math.max(1, Math.floor(parsedQuestions.length / 2)) : 0),
                            progress: isSubmitted ? 100 : (isInProgress ? 50 : 0)
                        }
                    };
                });
                setAssignments(mappedAssignments);
                
                setRecentPerformance({ scores: [], weakTopics: [] });
                setGameSessions([]);
                setNudges([]);
                setUserInsights([]);
                setFocusBundles([]);
                setPrismQuests([]);
            } catch (err: any) {
                console.warn('Failed to load assignments', err);
                if (isMounted) {
                    setAssignments([]);
                    setStudentClasses([]);
                }
            } finally {
                if (isMounted) {
                    setLoading(false);
                }
            }
        };

        const handleStorageChange = (e: StorageEvent) => {
            if (e.key === 'elora_classes' || e.key === 'elora_assignments') {
                loadAssignmentsAndClasses(false);
            }
        };

        const handleRefresh = () => {
            loadAssignmentsAndClasses(false);
        };

        loadAssignmentsAndClasses(true);
        // Same-tab updates (custom events dispatched after every write)
        window.addEventListener('elora_classes_updated', handleRefresh);
        window.addEventListener('elora_assignments_updated', handleRefresh);
        // Cross-tab updates (native browser storage event – fires in all OTHER tabs)
        window.addEventListener('storage', handleStorageChange);
        return () => {
            isMounted = false;
            window.removeEventListener('elora_classes_updated', handleRefresh);
            window.removeEventListener('elora_assignments_updated', handleRefresh);
            window.removeEventListener('storage', handleStorageChange);
        };
    }, []);

    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState<StatusFilterOption>('all');
    const [typeFilter, setTypeFilter] = useState<TypeFilterOption>('all');

    // Add polling for nudges to ensure parent sends appear immediately in UI
    useEffect(() => {
        const interval = setInterval(async () => {
            try {
                if (isDemo) {
                    setNudges([]);
                } else {
                    const nudgesData = await dataService.getStudentNudges();
                    setNudges(nudgesData);
                }
            } catch (err) {
                // Ignore silent poll errors
            }
        }, 5000);
        return () => clearInterval(interval);
    }, [isDemo]);

    // The backend notifications fetch logic is now handled by our shared hook.

    useEffect(() => {
        const fetchEloraSuggestion = async () => {
            if (!currentUser || !recentPerformance) return;
            setEloraStatus('loading');
            setEloraError(null);
            try {
                const formattedPerformance = {
                    weakTopics: recentPerformance.weakTopics.map(topic => ({
                        topic,
                        severity: 'severe'
                    })),
                    recentScores: recentPerformance.scores.map((s, i) => ({
                        packId: i === 0 ? 'algebra-basics' : 'practice-general',
                        avgScore: s.score / 100
                    }))
                };

                const targetClassId = studentClasses[0]?.id || '';
                const targetClassName = studentClasses[0]?.name || 'General Class';

                const suggestion = await getStudentSuggestion(
                    currentUser.id,
                    currentUser.name || 'Student',
                    targetClassId,
                    targetClassName,
                    formattedPerformance
                );
                setEloraSuggestion(suggestion);
                setEloraStatus('success');
            } catch (err: any) {
                setEloraError(err.message || 'Unknown error');
                setEloraStatus('error');
            }
        };
        fetchEloraSuggestionRef.current = fetchEloraSuggestion;
    }, [currentUser, recentPerformance, studentClasses]);

    useEffect(() => {
        if (activeTab === 'dashboard' && !loading && !error && recentPerformance && eloraStatus === 'idle') {
            fetchEloraSuggestionRef.current?.();
        }
    }, [activeTab, loading, error, recentPerformance, eloraStatus]);

    // ── Student Focus (mini health) model ─────────────────────────────────
    // IMPORTANT: must remain above any early returns to obey Rules of Hooks.
    const studentFocus = React.useMemo(() => {
        const frictionNodeInsight = userInsights.find(i => i.key === 'friction_node');
        const primaryWeakTopic = frictionNodeInsight ? frictionNodeInsight.value : (recentPerformance?.weakTopics?.[0] ?? null);

        // Inline avg score so we don't depend on a variable computed below early returns
        const scores = recentPerformance?.scores ?? [];
        const avgScore = scores.length
            ? Math.round(scores.reduce((s, r) => s + r.score, 0) / scores.length)
            : null;

        // Confidence trend: use streakData.trend if available; else fall back to avg score
        let confidenceTrend: 'improving' | 'stable' | 'at_risk' = 'stable';
        if (streakData) {
            if (streakData.trend === 'up') confidenceTrend = 'improving';
            else if (streakData.trend === 'down') confidenceTrend = 'at_risk';
            else confidenceTrend = 'stable';
        } else if (avgScore !== null) {
            if (avgScore >= 75) confidenceTrend = 'improving';
            else if (avgScore < 50) confidenceTrend = 'at_risk';
        }

        // Recommended game pack matched to the primary weak topic
        let recommendedPackId = 'practice-general';
        let recommendedPackName = 'General Practice';
        if (primaryWeakTopic) {
            const t = primaryWeakTopic.toLowerCase();
            if (t.includes('algebra') || t.includes('factori')) {
                recommendedPackId = 'algebra-basics';
                recommendedPackName = 'Algebra Basics';
            } else if (t.includes('fraction')) {
                recommendedPackId = 'demo-game-1';
                recommendedPackName = 'Fractions Quest';
            } else if (t.includes('kinematic') || t.includes('physics')) {
                recommendedPackId = 'demo-game-2';
                recommendedPackName = 'Kinematics Lab';
            }
        }

        return { primaryWeakTopic, confidenceTrend, recommendedPackId, recommendedPackName };
    }, [recentPerformance, streakData]);

    if (loading) {
        return (
            <div className="flex h-screen items-center justify-center bg-[#FDFBF5] text-[#68507B]">
                <div className="flex flex-col items-center gap-4">
                    <div className="w-8 h-8 rounded-full border-4 border-[#68507B]/20 border-t-[#68507B] animate-spin"></div>
                    <p className="text-[15px] font-medium text-slate-600">Loading your dashboard...</p>
                </div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="flex h-screen items-center justify-center bg-[#FDFBF5]">
                <div className="flex flex-col items-center gap-4 text-center max-w-sm">
                    <AlertCircle className="w-10 h-10 text-red-500" />
                    <p className="text-[15px] font-semibold text-slate-800">Something went wrong</p>
                    <p className="text-[14px] text-slate-500 truncate">{error}</p>
                    <button onClick={() => window.location.reload()} className="mt-2 px-4 py-2 bg-[#68507B] hover:bg-[#5a456a] transition-colors text-purple-50 rounded-lg text-sm font-medium">
                        Try Again
                    </button>
                </div>
            </div>
        );
    }

    const handleJoinClass = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!joinCode.trim()) return;
        setJoiningClass(true);
        setJoinError(null);
        setJoinSuccess(null);
        try {
            const result = await dataService.joinStudentClass(joinCode.trim());
            const joinedClassName = result?.classroom?.name ?? 'class';
            
            const isAlreadyEnrolled = Boolean(result?.alreadyEnrolled || result?.already_enrolled);
            const joinedClassId = result?.classroom?.id;
            
            // Reload classes & assignments authoritatively in background
            try {
                const classData = await dataService.getClassroomData('student');
                if (classData?.classes) {
                    const mappedClasses: dataService.StudentClass[] = classData.classes.map((c: any) => ({
                        id: c.id,
                        name: c.name,
                        subject: c.subject || 'General',
                        teacherName: c.teacherName || 'Teacher',
                        joinCode: '',
                        enrolledAt: new Date().toISOString()
                    }));
                    setStudentClasses(mappedClasses);
                }
                const assignmentsData = await dataService.getAssignments('student');
                if (assignmentsData) {
                    const mappedAssignments: dataService.StudentAssignment[] = assignmentsData.map((a: any) => {
                        const cid = a.targetClassId || a.class_id;
                        const parsedQuestions = Array.isArray(a.questions) ? a.questions : (() => {
                            try {
                                return typeof a.questions === 'string' ? JSON.parse(a.questions) : [];
                            } catch {
                                return [];
                            }
                        })();
                        const attemptStatus = a.attempt_status || a.attemptStatus || a.student_submission_status;
                        let derivedStatus = 'not_started';
                        if (attemptStatus === 'submitted' || attemptStatus === 'completed' || a.student_submission_status === 'submitted') {
                            derivedStatus = 'submitted';
                        } else if (attemptStatus === 'in_progress') {
                            derivedStatus = 'in_progress';
                        } else if (attemptStatus === 'not_started') {
                            derivedStatus = 'not_started';
                        } else if (a.status === 'submitted' || a.status === 'completed') {
                            derivedStatus = 'submitted';
                        } else if (a.status === 'in_progress') {
                            derivedStatus = 'in_progress';
                        } else {
                            derivedStatus = 'not_started';
                        }

                        const isSubmitted = derivedStatus === 'submitted';
                        const isInProgress = derivedStatus === 'in_progress';

                        return {
                            id: a.id,
                            title: a.title,
                            status: derivedStatus,
                            dueDate: a.dueDate || a.due_date || null,
                            type: a.type || 'ASSIGNMENT',
                            attemptId: a.attemptId || a.attempt_id,
                            score: a.score,
                            classroomId: cid,
                            className: a.class_name || 'General',
                            gamePackId: a.gamePackId || a.game_pack_id || 'practice-general',
                            questions: parsedQuestions,
                            metrics: a.metrics || {
                                completed: isSubmitted ? parsedQuestions.length : (isInProgress ? Math.max(1, Math.floor(parsedQuestions.length / 2)) : 0),
                                progress: isSubmitted ? 100 : (isInProgress ? 50 : 0)
                            }
                        };
                    });
                    setAssignments(mappedAssignments);
                }
            } catch (reloadErr) {
                console.warn('Failed to refresh data after joining class:', reloadErr);
            }

            setJoinCode('');
            setJoinError(null);
            const successMsg = isAlreadyEnrolled
                ? `You're already enrolled in ${joinedClassName}!`
                : `Successfully joined ${joinedClassName}!`;
            setJoinSuccess(successMsg);

            if (typeof window !== 'undefined') {
                window.dispatchEvent(new Event('elora_classes_updated'));
                window.dispatchEvent(new Event('elora_assignments_updated'));
            }
            setTimeout(() => {
                setShowJoinClass(false);
                setJoinSuccess(null);
                if (joinedClassId) {
                    handleClassClick(joinedClassId);
                }
            }, 1200);
        } catch (err: any) {
            setJoinError(err.message || 'Failed to join class. Please check the code.');
        } finally {
            setJoiningClass(false);
        }
    };

    const handleMarkNudgeRead = async (id: string) => {
        try {
            await dataService.markNudgeAsRead(id);
            setNudges(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
        } catch (error) {
            console.error("Failed to mark nudge as read", error);
        }
    };

    // (handleMarkBackendNotificationRead is now handled by the useNotifications hook)

    const studentInitial = displayName.charAt(0).toUpperCase();

    // ── Status normalisation ───────────────────────────────────────────────────
    // The backend returns raw attempt statuses: 'not_started' | 'submitted' | 'in_progress'.
    // Legacy assignment fields use 'danger' | 'warning' | 'info' | 'completed' | 'success'.
    // We normalise here so all downstream filters work against a consistent set.
    const normalisedAssignments = assignments.map(a => {
        let status = a.status as string;
        if (status === 'not_started' || status === 'in_progress') {
            // Determine urgency from dueDate
            const due = a.dueDate ? new Date(a.dueDate) : null;
            const now = new Date();
            if (due && due < now) status = 'danger';           // overdue
            else if (due && (due.getTime() - now.getTime()) < 3 * 86400000) status = 'warning'; // due within 3 days
            else status = status === 'in_progress' ? 'in_progress' : 'info'; // on track or in_progress
        } else if (status === 'submitted') {
            status = 'completed';
        }
        return { ...a, status };
    });

    // Map assignments to categories
    const overdueAssignments = normalisedAssignments.filter(a => a.status === 'danger');
    const dueSoonAssignments = normalisedAssignments.filter(a => a.status === 'warning');
    const completedAssignments = normalisedAssignments.filter(
        a => a.status === 'completed' || a.status === 'success'
    );
    const onTrackAssignments = normalisedAssignments.filter(a => a.status === 'info' || a.status === 'in_progress');
    // Pending = anything not yet submitted
    const pendingAssignments = [...overdueAssignments, ...dueSoonAssignments, ...onTrackAssignments];

    // Stats
    const totalRecentScores = recentPerformance?.scores?.reduce((sum, s) => sum + s.score, 0) || 0;
    const avgRecentScore = recentPerformance?.scores?.length
        ? Math.round(totalRecentScores / recentPerformance.scores.length)
        : null;

    const summaryStats = [
        { id: 1, label: 'Overdue assignments', value: overdueAssignments.length.toString(), icon: AlertCircle, color: 'text-[#9F1239]' },
        { id: 2, label: 'Due soon', value: dueSoonAssignments.length.toString(), icon: Clock, color: 'text-orange-500' },
        { id: 3, label: 'Completed', value: completedAssignments.length.toString(), icon: CheckCircle2, color: 'text-emerald-500' },
        { id: 4, label: 'Average recent score', value: avgRecentScore !== null ? `${avgRecentScore}%` : 'N/A', icon: TrendingUp, color: 'text-[#68507B]' },
    ];

    // ── Relative time helper ──────────────────────────────────────────────────
    const relativeTime = (iso: string): string => {
        const diffMs = Date.now() - new Date(iso).getTime();
        const mins = Math.floor(diffMs / 60_000);
        if (mins < 60) return `${mins}m ago`;
        const hrs = Math.floor(mins / 60);
        if (hrs < 24) return `${hrs}h ago`;
        return `${Math.floor(hrs / 24)}d ago`;
    };

    // Notification items unification
    const popoverNotifications: PopoverNotificationItem[] = [
        // 1. Unread backend Notification records for this student (unified model)
        ...backendNotifications.map(n => ({
            id: `backend-${n.id}`,
            title: n.title ?? (n.type === 'alert' ? 'Alert' : 'Notification'),
            message: n.message,
            time: relativeTime(n.createdAt),
            isRead: n.isRead,
            type: n.type,
            original: n
        })),
        // 2. Unread ParentNudge items (existing flow – unchanged)
        ...nudges.filter(n => !n.read).map(n => ({
            id: `nudge-${n.id}`,
            title: 'Message from your parent',
            message: n.message,
            time: new Date(n.createdAt).toLocaleDateString(),
            isRead: false,
            type: 'message' as const,
            original: n
        })),
        // 3. Overdue assignment alerts (no read tracking yet – unchanged)
        ...overdueAssignments.map(a => ({
            id: `overdue-${a.id}`,
            title: 'Overdue Assignment',
            message: a.title,
            time: a.dueDate ? `Due ${new Date(a.dueDate).toLocaleDateString()}` : 'Now',
            isRead: true, // No unread dot for assignments
            type: 'alert' as const,
            original: a
        }))
    ];

    const handleNotificationClick = (item: PopoverNotificationItem) => {
        if (item.id.startsWith('backend-') && item.original) {
            handleMarkBackendNotificationRead(item.original.id);
            // Optional: navigate based on destination if needed
            // const dest = getNotificationDefaultDestination(item.original);
        } else if (item.id.startsWith('nudge-') && item.original) {
            handleMarkNudgeRead(item.original.id);
        } else if (item.id.startsWith('overdue-') && item.original) {
            navigate(`/student/play/${item.original.gamePackId || 'practice-general'}?attemptId=${item.original.attemptId}`);
        }
    };

    const handleMarkAllNotificationsRead = () => {
        handleMarkAllBackendNotificationsRead();
        // Nudges and assignments don't have a backend "mark all read" yet that we want to trigger here
    };

    // Total unread calculation for the badge
    const notificationsUnreadCount = popoverNotifications.filter(n => !n.isRead).length;


    // Helper to compute hours until due for urgency coloring
    const getHoursUntilDue = (isoDate?: string): number => {
        if (!isoDate) return 999;
        return (new Date(isoDate).getTime() - Date.now()) / (1000 * 60 * 60);
    };

    // Map assignments to "Upcoming items" for the right column
    const upcomingItems = pendingAssignments.slice(0, 4).map(asgn => {
        const hours = getHoursUntilDue(asgn.dueDate);
        const isOverdue = asgn.status === 'danger' || hours < 0;
        
        let label = '';
        if (isOverdue) label = 'Overdue';
        else if (hours < 24) label = `Due in ${Math.ceil(hours)}h`;
        else label = `Due in ${Math.ceil(hours / 24)}d`;

        return {
            id: asgn.id,
            title: asgn.title,
            subjectClass: asgn.className,
            dueDate: label,
            status: isOverdue ? 'Overdue' : (hours < 48 ? 'Due soon' : 'Later'),
            hoursUntilDue: hours,
            originalClassStatus: asgn.status,
            gamePackId: (asgn as any).gamePackId,
            attemptId: (asgn as any).attemptId,
        };
    });

    // ── Next Steps recommendation logic ────────────────────────────────────────
    // All deterministic; no randomisation; derived only from existing API data.

    interface NextStepRec {
        id: string;
        icon: 'retry' | 'start' | 'improve';
        label: string;         // short heading
        detail: string;        // context line
        href: string;          // navigation target
    }

    const nextSteps: NextStepRec[] = [];
    const seenAttemptIds = new Set<string>();

    // [A] Retry weak topic — pick the most-missed topic and find an open assignment for it.
    //     If no matching assignment exists, fall back to the demo game.
    const topWeakTopic = recentPerformance?.weakTopics?.[0];
    if (topWeakTopic) {
        // Find the most-recently played session that had this topic as a wrong answer
        const matchSession = gameSessions.find(gs =>
            gs.results?.some(r => !r.isCorrect && r.topicTag === topWeakTopic)
        );
        const lastScore = matchSession ? Math.round(matchSession.accuracy * 100) : null;
        const href = `/play/practice-general`;
        nextSteps.push({
            id: 'rec-weak-topic',
            icon: 'retry',
            label: `Practise: ${topWeakTopic}`,
            detail: lastScore !== null
                ? `You scored ${lastScore}% last time — let's improve that.`
                : `You've been getting this topic wrong. Time to nail it.`,
            href,
        });
    }

    // [B] Most urgent pending assignment — soonest due, not yet started.
    const urgentAssignment = pendingAssignments
        .filter(a => a.dueDate)
        .sort((x, y) => new Date(x.dueDate).getTime() - new Date(y.dueDate).getTime())[0];
    if (urgentAssignment && !seenAttemptIds.has(urgentAssignment.id)) {
        seenAttemptIds.add(urgentAssignment.id);
        const packId = (urgentAssignment as any).gamePackId || 'practice-general';
        const attemptId = (urgentAssignment as any).attemptId;
        nextSteps.push({
            id: `rec-urgent-${urgentAssignment.id}`,
            icon: 'start',
            label: urgentAssignment.title,
            detail: urgentAssignment.status === 'danger'
                ? `⚠️ Overdue — start as soon as possible.`
                : `Due ${new Date(urgentAssignment.dueDate).toLocaleDateString('en-SG', { day: 'numeric', month: 'short' })}.`,
            href: `/play/${packId}${attemptId ? `?attemptId=${attemptId}` : ''}`,
        });
    }

    // [C] Improve a low score — completed assignment with bestScore < 70%.
    const lowScoreAssignment = completedAssignments
        .filter(a => typeof (a as any).bestScore === 'number' && (a as any).bestScore < 70)
        .sort((x, y) => ((x as any).bestScore ?? 100) - ((y as any).bestScore ?? 100))[0];
    if (lowScoreAssignment && nextSteps.length < 3 && !seenAttemptIds.has(lowScoreAssignment.id)) {
        seenAttemptIds.add(lowScoreAssignment.id);
        const packId = (lowScoreAssignment as any).gamePackId || 'practice-general';
        const attemptId = (lowScoreAssignment as any).attemptId;
        const score = (lowScoreAssignment as any).bestScore;
        nextSteps.push({
            id: `rec-improve-${lowScoreAssignment.id}`,
            icon: 'improve',
            label: `Improve: ${lowScoreAssignment.title}`,
            detail: `You scored ${score}% — aim for 70%+ to master this topic.`,
            href: `/play/${packId}${attemptId ? `?attemptId=${attemptId}` : ''}`,
        });
    }

    // Dynamic focus chip: top weak topic (replaces hardcoded string)
    const focusChipText = topWeakTopic ?? null;
    const copilotTopTasks = pendingAssignments.slice(0, 3).map((assignment) => ({
        id: assignment.id,
        title: assignment.title,
        className: assignment.className,
        dueDate: assignment.dueDate,
        status: assignment.status,
    }));


    // Map game sessions to "GamePacks" table for display
    const displayGamePacks = [
        ...gameSessions.map(session => ({
            id: session.id,
            title: session.packId === 'demo-game-1' ? 'Fractions Quest' : session.packId,
            subject: 'Practice',
            tag: 'Completed',
            lastPlayed: new Date(session.playedAt).toLocaleDateString(),
            progress: 100,
            status: 'Completed',
            score: `${Math.round(session.accuracy * 100)}%`,
            description: `You scored ${session.score}/${session.totalQuestions} in this session.`
        })),
        ...(gameSessions.length === 0 ? [{
            id: 'rec-1',
            title: 'Algebra Basics',
            subject: 'Mathematics',
            tag: 'Recommended',
            lastPlayed: 'Never',
            progress: 0,
            status: 'Recommended',
            score: 'N/A',
            description: 'Master the fundamentals of linear equations and basic variables.'
        }] : [])
    ];

    const filteredGamePacks = displayGamePacks.filter(gp =>
        gamePackFilter === 'All' ? true : gp.status === gamePackFilter
    );

    // Derived objects for modernized UI sections
    const performanceSummary = {
        topicsMastered: completedAssignments.length,
        xpReward: isDemo ? 12450 : 0,
        weeklyRank: 'Bronze 1',
        streak: streakData?.streakWeeks ?? 0
    };

    const studentProfile = {
        firstName: displayName.split(' ')[0],
        streak: streakData?.streakWeeks ?? 0,
        xp: performanceSummary.xpReward,
        rank: performanceSummary.weeklyRank
    };

    const useLocalShell = !embeddedInShell;

    if (activeQuestId) {
        const quest = prismQuests.find(q => q.id === activeQuestId);
        if (quest) {
            return (
                <FocusRunway 
                    questions={quest.questions} 
                    onComplete={() => setActiveQuestId(null)} 
                />
            );
        }
    }

    return (
        <div className="flex h-screen w-full bg-[#FAF9F6] overflow-hidden font-sans" style={{ color: theme.textPrimary }}>
            {/* ── PrismCanvas Full-Screen Overlay ── */}
            <AnimatePresence>
                {activeDocumentId && (
                    <PrismCanvas
                        key={activeDocumentId}
                        documentId={activeDocumentId}
                        onClose={() => setActiveDocumentId(null)}
                    />
                )}
            </AnimatePresence>
                {/* MOBILE BACKDROP (Surface 0) */}
                {useLocalShell && isMobileMenuOpen && (
                    <div
                        className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-[60] md:hidden transition-all duration-500 animate-in fade-in"
                        onClick={() => setIsMobileMenuOpen(false)}
                    />
                )}

                {/* SIDEBAR SURFACE (Surface 1) */}
                {useLocalShell && (
                    <div className="flex-none h-full">
                        <aside
                            id="student-sidebar"
                            className={`fixed inset-y-0 left-0 z-[70] flex flex-col transition-all transition-colors duration-300 ease-in-out md:translate-x-0
                                ${isSidebarOpen ? 'w-64' : 'w-20'} 
                                ${sidebarTheme.asideBg} shadow-xl
                                h-full
                                ${isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full'}
                            `}
                        >
                    {/* Logo & Close toggle */}
                    <div className={`h-16 flex items-center border-b ${sidebarTheme.headerBorder} px-8 ${isSidebarOpen ? 'justify-between' : 'justify-center'}`}>
                        <Link to="/" className="flex items-center text-slate-900 hover:text-slate-950 transition-colors overflow-hidden shrink-0">
                            <EloraLogo className="w-10 h-10 text-current drop-shadow-sm transition-transform hover:scale-105" withWordmark={isSidebarOpen} />
                        </Link>

                        {/* Mobile close toggle */}
                        <button
                            onClick={() => setIsMobileMenuOpen(false)}
                            className="md:hidden p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-2xl transition-all"
                            title="Close menu"
                        >
                            <X size={22} />
                        </button>

                        {/* Desktop collapse toggle */}
                        {isSidebarOpen && (
                            <button
                                onClick={() => setIsSidebarOpen(false)}
                                className="hidden md:flex items-center justify-center p-3 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-2xl transition-all"
                                title="Collapse sidebar"
                            >
                                <PanelLeftClose size={22} />
                            </button>
                        )}
                    </div>

                    {/* Navigation Items */}
                    <nav className="flex-1 px-4 py-8 space-y-2 overflow-y-auto no-scrollbar custom-scrollbar">
                        <SidebarItem
                            icon={LayoutDashboard}
                            label="Overview"
                            active={activeTab === 'dashboard' && !hash} 
                            collapsed={!isSidebarOpen}
                            onClick={() => {
                                navigate(isDemo ? '/student/demo' : '/student/dashboard');
                                setActiveTab('dashboard');
                            }}
                            theme={sidebarTheme}
                        />
                        <SidebarItem
                            icon={BookOpen} 
                            label="My Classes" 
                            active={activeTab === 'classes'}
                            collapsed={!isSidebarOpen} 
                            onClick={() => {
                                navigate(isDemo ? '/student/demo/classes' : '/student/classes');
                                setActiveTab('classes');
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            theme={sidebarTheme} 
                        />
                        <SidebarItem
                            icon={Sparkles}
                            label="Copilot"
                            collapsed={!isSidebarOpen}
                            onClick={() => navigate(isDemo ? '/demo/student' : '/student/copilot', {
                                state: {
                                    source: 'student-dashboard-top-tasks',
                                    preferredSubjectId: urgentAssignment?.className ?? 'all',
                                    topTasks: copilotTopTasks,
                                    weakTopic: focusChipText,
                                }
                            })}
                            theme={sidebarTheme}
                        />
                        <SidebarItem 
                            icon={Gamepad2} 
                            label="Practice & Quizzes" 
                            active={activeTab === 'dashboard' && hash === '#practice'} 
                            collapsed={!isSidebarOpen} 
                            onClick={() => {
                                navigate(`${isDemo ? '/student/demo' : '/student/dashboard'}#practice`);
                                setActiveTab('dashboard');
                                setTimeout(() => {
                                    document.getElementById('practice-section')?.scrollIntoView({ behavior: 'smooth' });
                                }, 100);
                            }}
                            theme={sidebarTheme} 
                        />
                        <SidebarItem 
                            icon={FileText} 
                            label="Assignments" 
                            active={activeTab === 'assignments'} 
                            collapsed={!isSidebarOpen} 
                            onClick={() => {
                                navigate(isDemo ? '/student/demo/assignments' : '/student/assignments');
                                setActiveTab('assignments');
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                            }} 
                            theme={sidebarTheme} 
                        />
                        <SidebarItem 
                            icon={TrendingUp} 
                            label="Reports" 
                            active={activeTab === 'dashboard' && hash === '#reports'} 
                            collapsed={!isSidebarOpen} 
                            onClick={() => {
                                navigate(isDemo ? '/student/demo#reports' : '/student/dashboard#reports');
                                setActiveTab('dashboard');
                                setTimeout(() => {
                                    document.getElementById('reports-section')?.scrollIntoView({ behavior: 'smooth' });
                                }, 100);
                            }} 
                            theme={sidebarTheme} 
                        />
                    </nav>

                    {/* Footer / System menu */}
                    <div className={`mt-auto p-6 border-t ${sidebarTheme.footerBorder} space-y-2`}>
                        {!isSidebarOpen && (
                            <button
                                onClick={() => setIsSidebarOpen(true)}
                                className="flex items-center justify-center w-full p-3 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-2xl transition-all group mb-2"
                                title="Expand sidebar"
                            >
                                <PanelLeftOpen size={22} className="group-hover:scale-110 transition-transform" />
                            </button>
                        )}

                        <SidebarItem
                            icon={MonitorPlay}
                            label="Library"
                            active={activeTab === 'library'}
                            onClick={() => {
                                navigate(isDemo ? '/student/demo/library' : '/student/library');
                                setActiveTab('library');
                            }}
                            collapsed={!isSidebarOpen}
                            theme={sidebarTheme}
                            className={!isSidebarOpen ? "justify-center" : ""}
                        />

                        <SidebarItem
                            icon={Settings}
                            label="Settings"
                            active={activeTab === 'settings'}
                            onClick={() => {
                                navigate(isDemo ? '/student/demo/settings' : '/student/settings');
                                setActiveTab('settings');
                            }}
                            collapsed={!isSidebarOpen}
                            theme={sidebarTheme}
                            className={!isSidebarOpen ? "justify-center" : ""}
                        />

                        <button
                            onClick={() => setIsSignOutOpen(true)}
                            className={`flex w-full items-center gap-4 px-5 py-3.5 rounded-2xl text-[13px] font-semibold text-purple-50/60 hover:bg-violet-500/20 hover:text-violet-300 transition-all group ${!isSidebarOpen ? 'justify-center' : ''}`}
                            title={!isSidebarOpen ? "Sign out" : undefined}
                        >
                            <LogOut size={22} className="shrink-0 group-hover:-translate-x-1 transition-transform" />
                            {isSidebarOpen && <span className="whitespace-nowrap">Sign out</span>}
                        </button>
                    </div>
                </aside>
                </div>)}

                {/* FIXED TOP HEADER - Standard Elora Shell Pattern */}
                <main id="main-content" className="flex-1 h-full overflow-y-auto relative scroll-smooth bg-[#F8FAFC]" style={{ backgroundColor: theme.appBgMuted }}>
                    <div className="w-full min-h-full pb-32">
                        {useLocalShell && <DashboardHeader
                        role="student"
                        displayName={displayName}
                        roleLabel="STUDENT"
                        avatarInitials={studentInitial}
                        onMobileMenuToggle={() => setIsMobileMenuOpen(true)}
                        notificationsNode={
                            <NotificationsPopover
                                items={popoverNotifications}
                                unreadCount={notificationsUnreadCount}
                                onMarkAllRead={handleMarkAllNotificationsRead}
                                onNotificationClick={handleNotificationClick}
                                badgeColor="bg-orange-500"
                                unreadDotColor="bg-orange-500"
                                unreadBgColor="bg-orange-50/20"
                                headerTextColor="text-[#68507B]"
                            />
                        }
                    />}
                    <DashboardShell className="p-3 lg:p-4" contentClassName="space-y-4">
                            {activeTab === 'dashboard' && (
                                <DashboardTour
                                    role="student"
                                    isVisible={!welcomeDismissed}
                                    onAction1={() => navigate('/student/play/practice-general')}
                                    onAction2={() => setShowJoinClass(true)}
                                    onDismiss={handleDismissWelcome}
                                />
                            )}

                            {activeTab === 'dashboard' ? (
                                <div className="space-y-6">
                                    {/* ── [Row 1] Hero & Performance ── */}
                                    <div className="grid grid-cols-1 lg:grid-cols-[2fr_1.1fr] gap-6">
                                        {/* Left: Hero (Welcome) */}
                                        <div className="rounded-2xl px-6 md:px-8 py-5 md:py-6 relative overflow-hidden shadow-md border flex flex-col min-h-[140px]" style={{ backgroundColor: theme.roleAccents.student, borderColor: theme.roleAccents.student }}>
                                            
                                            <div className="relative z-10 flex flex-col h-full">
                                                {(() => {
                                                    const briefing = getDailyBriefing('student', displayName);
                                                    return (
                                                        <>
                                                            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[10px] font-semibold bg-black/15 text-white/90 mb-4 border border-white/15 uppercase tracking-[0.2em] w-fit">
                                                                <Flame size={12} className="text-orange-400" />
                                                                <span>{briefing.badge}</span>
                                                            </div>
                                                            <DashboardGreeting 
                                                                title={briefing.title}
                                                                displayName={displayName}
                                                                subtext={briefing.subtitle}
                                                                subtextClass="text-white/80 max-w-xl leading-relaxed"
                                                                className="mb-2"
                                                            />
                                                        </>
                                                    );
                                                })()}
                                                <div className="mt-auto pt-5 border-t border-white/20 grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                    <button
                                                        onClick={() => {
                                                            navigate(isDemo ? '/student/demo/classes' : '/student/classes');
                                                            setActiveTab('classes');
                                                            window.scrollTo({ top: 0, behavior: 'smooth' });
                                                        }}
                                                        className="w-full py-3 text-sm font-semibold text-white bg-white/15 hover:bg-white/25 rounded-xl transition-colors inline-flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[#68507B]"
                                                    >
                                                        <BookOpen size={16} />
                                                        Enter Classes
                                                    </button>
                                                    <button
                                                        onClick={handleCreateDocument}
                                                        disabled={isCreatingDocument}
                                                        className="w-full py-3 text-sm font-semibold text-white bg-white/10 hover:bg-white/20 rounded-xl transition-colors inline-flex items-center justify-center gap-2 border border-white/20 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[#68507B]"
                                                    >
                                                        {isCreatingDocument ? (
                                                            <>
                                                                <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                                                                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                                                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
                                                                </svg>
                                                                Opening…
                                                            </>
                                                        ) : (
                                                            <>
                                                                <FileText size={16} />
                                                                Blank Document
                                                            </>
                                                        )}
                                                    </button>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Right: Performance Snapshot (Teacher Style Stats) */}
                                        <div className="border rounded-2xl shadow-sm p-6 flex flex-col justify-between hover:shadow-md transition-shadow" style={{ backgroundColor: theme.cardBg, borderColor: theme.cardBorder }}>
                                            <div>
                                                <div className="flex items-center justify-between mb-8">
                                                    <div className="flex items-center gap-2.5">
                                                        <div
                                                            className="w-8 h-8 rounded-lg flex items-center justify-center"
                                                            style={{ backgroundColor: `${theme.roleAccents.student}1A`, color: theme.roleAccents.student }}
                                                        >
                                                            <Activity size={18} />
                                                        </div>
                                                        <h3 className="text-sm font-semibold tracking-tight" style={{ color: theme.textPrimary }}>Performance Snapshot</h3>
                                                    </div>
                                                    <div className="bg-emerald-50 text-emerald-700 text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-tight">On Track</div>
                                                </div>

                                                <div className="grid grid-cols-2 gap-x-8 gap-y-6">
                                                    <div>
                                                        <label className="text-[11px] font-medium text-slate-500 uppercase tracking-widest block mb-1.5 opacity-80">Topics Mastered</label>
                                                        <div className="flex items-baseline gap-2">
                                                            <span className="text-2xl font-semibold text-slate-900 tracking-tighter tabular-nums truncate">{performanceSummary.topicsMastered}</span>
                                                            <span className="text-[11px] font-semibold text-emerald-500">+2</span>
                                                        </div>
                                                    </div>
                                                    <div>
                                                        <label className="text-[11px] font-medium text-slate-500 uppercase tracking-widest block mb-1.5 opacity-80">XP Reward</label>
                                                        <div className="flex items-baseline gap-2">
                                                            <span className="text-2xl font-semibold text-slate-900 tracking-tighter tabular-nums">{totalXP.toLocaleString()}</span>
                                                        </div>
                                                    </div>
                                                    <div className="flex flex-col">
                                                      <div className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">Weekly Rank</div>
                                                      <div className="flex items-center gap-3 mb-3">
                                                        {currentRank.name.toLowerCase().includes('bronze') ? (
                                                          <RankBadge rank={currentRank.name} className="w-10 h-10 shrink-0 drop-shadow-sm" />
                                                        ) : (
                                                          <div className={`p-2.5 rounded-lg border ${currentRank.bg} ${currentRank.border} ${currentRank.color} flex items-center justify-center shadow-sm`}>
                                                            <Star className="w-5 h-5 fill-current"/>
                                                          </div>
                                                        )}
                                                        <div className="text-xl font-bold text-slate-800 truncate">{currentRank.name}</div>
                                                      </div>

                                                      {/* Progress to Next Rank */}
                                                      <div className="w-full">
                                                        <div className="flex justify-between text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                                                          <span>{totalXP} XP</span>
                                                          <span>{currentRank.nextMax} XP</span>
                                                        </div>
                                                        <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                                          <div className={`h-full rounded-full ${currentRank.bg.replace('100', '400')} transition-all duration-1000`} style={{ width: `${currentRank.progress}%` }}></div>
                                                        </div>
                                                      </div>
                                                    </div>
                                                    <div>
                                                        <label className="text-[11px] font-medium text-slate-500 uppercase tracking-widest block mb-1.5 opacity-80">Active Streak</label>
                                                        <div className="flex items-baseline gap-2">
                                                            <span className="text-2xl font-semibold text-slate-900 tracking-tighter tabular-nums">{studentProfile.streak}d</span>
                                                            <Flame size={16} className="text-orange-500 animate-pulse" />
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="mt-8 pt-6 border-t border-slate-50 flex items-center justify-between">
                                                <div className="flex -space-x-2.5">
                                                    <div className="w-8 h-8 rounded-full border-2 border-white bg-slate-100" />
                                                    <div className="w-8 h-8 rounded-full border-2 border-white bg-slate-200" />
                                                    <div className="w-8 h-8 rounded-full border-2 border-white bg-[#68507B]/10 flex items-center justify-center text-[11px] font-semibold text-[#68507B]">
                                                        +12
                                                    </div>
                                                </div>
                                                <span className="text-[11px] font-semibold text-slate-400">Top 5% overall</span>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(0,3fr)] gap-6">
                                        <div className="space-y-6 xl:order-2">
                                            {/* ── Assignment Data Grid (Prism Quests) ── */}
                                            {prismQuests.filter(q => studentClasses.some(c => c.id === q.targetClassId)).length > 0 && (
                                                <section className="border border-purple-900/5 bg-[#FDFCF8] rounded-2xl shadow-sm overflow-hidden flex flex-col mt-10">
                                                    <div className="px-4 py-3 border-b border-purple-900/5 flex items-center justify-between bg-neutral-50/50">
                                                        <div className="flex items-center gap-2">
                                                            <div className="w-5 h-5 rounded-md bg-neutral-100 flex items-center justify-center">
                                                                <Sparkles size={12} className="text-neutral-600" />
                                                            </div>
                                                            <h3 className="text-[13px] font-semibold tracking-tight text-neutral-800">Assigned Quests</h3>
                                                        </div>
                                                        <span className="text-[10px] font-mono text-neutral-500 uppercase tracking-widest px-2 py-0.5 rounded border border-purple-900/5 bg-[#FDFCF8]">Data Grid</span>
                                                    </div>
                                                    <div className="flex flex-col divide-y divide-neutral-100">
                                                        {/* Header Row */}
                                                        <div className="grid grid-cols-12 gap-4 px-4 py-2 bg-neutral-50/30 text-[10px] font-mono font-medium text-neutral-500 uppercase tracking-wider">
                                                            <div className="col-span-5 md:col-span-5">Title</div>
                                                            <div className="hidden md:block md:col-span-3">Subject</div>
                                                            <div className="col-span-4 md:col-span-2">Status</div>
                                                            <div className="col-span-3 md:col-span-2 text-right">Action</div>
                                                        </div>
                                                        
                                                        {/* Data Rows */}
                                                        {prismQuests.filter(q => studentClasses.some(c => c.id === q.targetClassId)).map(quest => {
                                                            const relatedClass = studentClasses.find(c => c.id === quest.targetClassId);
                                                            return (
                                                                <div 
                                                                    key={quest.id} 
                                                                    onClick={() => setActiveQuestId(quest.id)}
                                                                    className="grid grid-cols-12 gap-4 px-4 py-2.5 items-center hover:bg-neutral-50 cursor-pointer transition-colors group"
                                                                >
                                                                    <div className="col-span-5 md:col-span-5 flex flex-col justify-center">
                                                                        <div className="text-[13px] font-medium text-neutral-900 truncate">{quest.topic}</div>
                                                                        <div className="text-[11px] text-neutral-400 mt-0.5 font-mono">{quest.questions.length} Nodes</div>
                                                                    </div>
                                                                    <div className="hidden md:block md:col-span-3">
                                                                        <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-purple-900/5 bg-[#FDFCF8] text-neutral-600 text-[11px] font-medium">
                                                                            <BookOpen size={10} className="opacity-70" />
                                                                            <span className="truncate max-w-[120px]">{relatedClass?.name || 'General'}</span>
                                                                        </div>
                                                                    </div>
                                                                    <div className="col-span-4 md:col-span-2 flex items-center">
                                                                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-purple-50/50 border border-purple-100/50 text-purple-700 text-[10px] font-semibold uppercase tracking-wider">
                                                                            <div className="w-1.5 h-1.5 rounded-full bg-purple-500 animate-pulse" />
                                                                            Available
                                                                        </span>
                                                                    </div>
                                                                    <div className="col-span-3 md:col-span-2 flex justify-end">
                                                                        <div className="w-7 h-7 rounded border border-purple-900/5 flex items-center justify-center text-neutral-400 group-hover:bg-neutral-900 group-hover:border-neutral-900 group-hover:text-purple-50 transition-all">
                                                                            <Play size={12} fill="currentColor" />
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                </section>
                                            )}

                                            {/* FOCUS MODULE (REMEDIATION) */}
                                            {focusBundles.length > 0 && (
                                                <section className="border rounded-2xl shadow-sm overflow-hidden flex flex-col hover:shadow-md transition-all mt-10" style={{ backgroundColor: theme.cardBg, borderColor: theme.cardBorder }}>
                                                    <div className="px-4 py-4 border-b flex items-center justify-between bg-indigo-50 border-indigo-100">
                                                        <div className="flex items-center gap-2.5">
                                                            <div className="w-8 h-8 rounded-lg bg-indigo-600 text-purple-50 flex items-center justify-center shadow-sm">
                                                                <Target size={18} />
                                                            </div>
                                                            <h3 className="text-sm font-semibold tracking-tight text-indigo-900">Focus Module Dispatched</h3>
                                                        </div>
                                                        <span className="text-[11px] font-semibold text-indigo-700 px-2 py-0.5 bg-indigo-100 rounded-md uppercase tracking-widest">
                                                            Teacher Nudge
                                                        </span>
                                                    </div>
                                                    <div className="p-4 space-y-3">
                                                        {focusBundles.map(bundle => (
                                                            <div key={bundle.id} className="p-4 rounded-2xl border border-indigo-100 bg-[#FDFCF8] hover:border-indigo-200 transition-colors shadow-sm relative group">
                                                                <div className="flex items-start justify-between gap-4">
                                                                    <div>
                                                                        <h4 className="text-[14px] font-semibold text-slate-900 mb-1">Target: {bundle.concept_target}</h4>
                                                                        <p className="text-[12px] text-slate-600 line-clamp-2">{bundle.scaffolding_prompt}</p>
                                                                    </div>
                                                                    <button
                                                                        onClick={async () => {
                                                                            try {
                                                                                await dataService.resolveRemediation(bundle.id);
                                                                                setFocusBundles(prev => prev.filter(b => b.id !== bundle.id));
                                                                                navigate(isDemo ? '/demo/student' : '/student/copilot', {
                                                                                    state: {
                                                                                        source: 'focus-module',
                                                                                        scaffoldingPrompt: bundle.scaffolding_prompt,
                                                                                    }
                                                                                });
                                                                            } catch (e) {
                                                                                console.error('Failed to resolve bundle', e);
                                                                            }
                                                                        }}
                                                                        className="shrink-0 px-3 py-1.5 text-[11px] font-semibold bg-indigo-600 text-purple-50 hover:bg-indigo-700 rounded-lg shadow-sm transition-colors"
                                                                    >
                                                                        Complete Module
                                                                    </button>
                                                                </div>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </section>
                                            )}

                                            {/* TODAY'S TASKS - Moved Higher as First Priority Card */}
                                            <section id="tasks-section" className="border rounded-2xl shadow-sm overflow-hidden flex flex-col hover:shadow-md transition-all mt-10" style={{ backgroundColor: theme.cardBg, borderColor: theme.cardBorder }}>
                                                <div className="px-4 py-4 border-b flex items-center justify-between" style={{ borderColor: theme.cardBorder, backgroundColor: theme.cardBgMuted }}>
                                                    <div className="flex items-center gap-2.5">
                                                        <div className="w-8 h-8 rounded-lg bg-purple-500/10 text-[#68507B] flex items-center justify-center">
                                                            <ListTodo size={18} />
                                                        </div>
                                                        <h3 className="text-sm font-semibold tracking-tight" style={{ color: theme.textPrimary }}>Next Steps</h3>
                                                    </div>
                                                    <span className="text-[11px] font-medium text-[#68507B] px-2 py-0.5 bg-purple-100/50 rounded-md border border-purple-200/50 uppercase tracking-widest">
                                                        Merged Focus
                                                    </span>
                                                </div>

                                                <div className="p-4">
                                                    {nextSteps.length > 0 ? (
                                                        <div className="space-y-3">
                                                            {(() => {
                                                                const displayedTasks = isTasksExpanded ? nextSteps : nextSteps.slice(0, INITIAL_VISIBLE_COUNT);
                                                                const hasMoreTasks = nextSteps.length > INITIAL_VISIBLE_COUNT;

                                                                return (
                                                                    <>
                                                                        {displayedTasks.map(item => (
                                                                            <div
                                                                                key={item.id}
                                                                                onClick={() => navigate(item.href)}
                                                                                className="flex items-center gap-4 p-4 rounded-2xl transition-all group cursor-pointer shadow-sm"
                                                                                style={{ backgroundColor: theme.cardBg, border: `1px solid ${theme.cardBorder}` }}
                                                                            >
                                                                                <div className="w-10 h-10 rounded-lg bg-[#68507B] flex items-center justify-center text-purple-50 shadow-lg shadow-purple-900/10 transition-transform group-hover:scale-110">
                                                                                    {item.icon === 'retry' ? <RotateCcw size={16} /> : item.icon === 'improve' ? <Zap size={16} /> : <Play size={16} fill="currentColor" />}
                                                                                </div>
                                                                                <div className="flex-1 min-w-0">
                                                                                    <p className="text-[10px] font-semibold text-[#68507B] uppercase tracking-widest mb-0.5">Smart recommendation</p>
                                                                                    <h4 className="text-[14px] font-semibold text-slate-900 leading-tight truncate">{item.label}</h4>
                                                                                    <p className="text-[12px] text-slate-500 mt-1 truncate">{item.detail}</p>
                                                                                </div>
                                                                                <ChevronRight size={16} className="text-slate-300 group-hover:text-[#68507B] group-hover:translate-x-0.5 transition-transform" />
                                                                            </div>
                                                                        ))}

                                                                        {hasMoreTasks && (
                                                                            <button
                                                                                onClick={() => setIsTasksExpanded(!isTasksExpanded)}
                                                                                className="w-full py-2.5 flex items-center justify-center gap-2 text-[11px] font-semibold uppercase tracking-wider transition-all rounded-2xl"
                                                                                style={{ backgroundColor: theme.cardBgMuted, border: `1px solid ${theme.cardBorder}`, color: theme.textMuted }}
                                                                            >
                                                                                {isTasksExpanded ? (
                                                                                    <> <ChevronUp size={14} /> Show less </>
                                                                                ) : (
                                                                                    <> <ChevronDown size={14} /> Show {nextSteps.length - INITIAL_VISIBLE_COUNT} more </>
                                                                                )}
                                                                            </button>
                                                                        )}
                                                                    </>
                                                                );
                                                            })()}
                                                        </div>
                                                    ) : (
                                                        <div className="text-center py-8">
                                                            <div className="w-14 h-14 bg-emerald-50 text-emerald-500 rounded-2xl flex items-center justify-center mx-auto mb-4">
                                                                <CheckCircle2 size={28} />
                                                            </div>
                                                            <p className="text-[15px] font-semibold text-slate-900">All caught up!</p>
                                                            <p className="text-[12px] text-slate-500 mt-1.5 px-4 font-medium">No urgent tasks for today. You're ahead of schedule!</p>
                                                        </div>
                                                    )}
                                                </div>
                                            </section>

                                            {/* MY CLASSES - Now Higher and More Central */}
                                            {studentClasses.length > 0 && (
                                                <section id="student-my-classes" className="border rounded-2xl shadow-sm overflow-hidden hover:shadow-md transition-all mt-10" style={{ backgroundColor: theme.cardBg, borderColor: theme.cardBorder }}>
                                                    <div className="px-6 py-5 border-b flex items-center justify-between" style={{ borderColor: theme.cardBorder, backgroundColor: theme.cardBgMuted }}>
                                                        <div className="flex items-center gap-2.5">
                                                            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                                                                <BookOpen size={18} />
                                                            </div>
                                                            <h3 className="text-sm font-semibold tracking-tight" style={{ color: theme.textPrimary }}>My Classes</h3>
                                                        </div>
                                                        <button 
                                                            onClick={() => {
                                                                navigate(isDemo ? '/student/demo/classes' : '/student/classes');
                                                                setActiveTab('classes');
                                                                window.scrollTo({ top: 0, behavior: 'smooth' });
                                                            }}
                                                            className="text-[10px] font-semibold text-[#68507B] hover:text-[#5a456a] uppercase tracking-[0.1em] transition-colors"
                                                        >
                                                            VIEW ALL →
                                                        </button>
                                                    </div>
                                                    <div className="p-5">
                                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                                            {studentClasses.map(cls => {
                                                                const classAssignments = normalisedAssignments.filter(a => a.classroomId === cls.id || a.className === cls.name);
                                                                const pendingCount = classAssignments.filter(a => a.status === 'danger' || a.status === 'warning' || a.status === 'info').length;
                                                                
                                                                return (
                                                                    <ClassSummaryCard
                                                                        key={cls.id}
                                                                        role="student"
                                                                        name={cls.name}
                                                                        subject={cls.subject || 'Mathematics'}
                                                                        themeColor={cls.themeColor || 'purple'}
                                                                        playfulBackground={cls.playfulBackground ?? true}
                                                                        onEnter={() => handleClassClick(cls.id)}
                                                                        metaPrimaryNode={
                                                                            <div className="grid grid-cols-2 gap-3">
                                                                                <div className="p-3 rounded-2xl border" style={{ backgroundColor: theme.cardBgMuted, borderColor: theme.cardBorder }}>
                                                                                    <div className="text-[10px] font-semibold uppercase tracking-widest mb-1 leading-none" style={{ color: theme.textMuted }}>
                                                                                        To Do
                                                                                    </div>
                                                                                    <div className="flex items-center gap-1.5">
                                                                                        <span className={`text-[15px] font-semibold ${pendingCount > 0 ? 'text-orange-600' : 'text-purple-900'}`}>
                                                                                            {pendingCount}
                                                                                        </span>
                                                                                        <span className="text-[12px] text-slate-400 font-medium">{pendingCount === 1 ? 'Task' : 'Tasks'}</span>
                                                                                    </div>
                                                                                </div>
                                                                                <div className="p-3 rounded-2xl border" style={{ backgroundColor: theme.cardBgMuted, borderColor: theme.cardBorder }}>
                                                                                    <div className="text-[10px] font-semibold uppercase tracking-widest mb-1 leading-none" style={{ color: theme.textMuted }}>
                                                                                        Avg Score
                                                                                    </div>
                                                                                    <div className="flex items-center gap-1.5">
                                                                                        <span className="text-[15px] font-semibold text-[#68507B]">
                                                                                            {/* Demo score fallback if none exists */}
                                                                                            {isDemo ? (cls.id === 'demo-class-1' ? '42%' : '--') : '--'}
                                                                                        </span>
                                                                                        <TrendingUp size={12} className={cls.id === 'demo-class-1' ? 'text-orange-400' : 'text-emerald-400'} />
                                                                                    </div>
                                                                                </div>
                                                                            </div>
                                                                        }
                                                                        metaSecondaryNode={
                                                                            <div className="flex flex-col gap-0.5">
                                                                                <p className="text-[11px] text-slate-500 font-medium truncate">with {cls.teacherName}</p>
                                                                            </div>
                                                                        }
                                                                    />
                                                                );
                                                            })}
                                                        </div>
                                                    </div>
                                                </section>
                                            )}

                                            {/* MASTERY TREND */}
                                            <section id="mastery-section" className="rounded-2xl border shadow-sm p-7 hover:shadow-md transition-all mt-10" style={{ backgroundColor: theme.cardBg, borderColor: theme.cardBorder }}>
                                                <div className="flex items-center justify-between mb-8">
                                                    <div className="flex items-center gap-2.5">
                                                        <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                                                            <TrendingUp size={18} />
                                                        </div>
                                                        <div>
                                                            <h3 className="text-sm font-semibold tracking-tight" style={{ color: theme.textPrimary }}>Mastery Trend</h3>
                                                            <p className="text-[11px] font-semibold uppercase tracking-wider mt-0.5" style={{ color: theme.textMuted }}>Recent Performance</p>
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-2 px-2 py-1 rounded-lg" style={{ backgroundColor: theme.cardBgMuted, border: `1px solid ${theme.cardBorder}` }}>
                                                        <div className="w-2 h-2 rounded-full bg-[#68507B]" />
                                                        <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-tighter">Avg Accuracy</span>
                                                    </div>
                                                </div>

                                                <div className="w-full" style={{ width: '100%', height: '200px', minHeight: '200px' }}>
                                                    <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
                                                        <BarChart data={(recentPerformance?.scores || []).map(s => ({
                                                            date: new Date(s.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
                                                            score: s.score
                                                        })).slice(-7)}>
                                                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                                                            <XAxis
                                                                dataKey="date"
                                                                axisLine={false}
                                                                tickLine={false}
                                                                tick={{ fill: '#94A3B8', fontSize: 10, fontWeight: 700 }}
                                                                dy={10}
                                                            />
                                                            <YAxis
                                                                axisLine={false}
                                                                tickLine={false}
                                                                tick={{ fill: '#94A3B8', fontSize: 10, fontWeight: 700 }}
                                                                domain={[0, 100]}
                                                                dx={-10}
                                                            />
                                                            <Tooltip
                                                                cursor={{ fill: '#f8fafc' }}
                                                                contentStyle={{ borderRadius: '16px', border: 'none', boxShadow: '0 20px 25px -5px rgb(0 0 0 / 0.1)', padding: '12px' }}
                                                                itemStyle={{ fontSize: '12px', fontWeight: 'bold' }}
                                                                labelStyle={{ fontSize: '10px', color: '#94A3B8', marginBottom: '4px', fontWeight: 800, textTransform: 'uppercase' }}
                                                            />
                                                            <Bar
                                                                dataKey="score"
                                                                fill="#68507B"
                                                                radius={[6, 6, 0, 0]}
                                                                barSize={32}
                                                            >
                                                                {(recentPerformance?.scores || []).slice(-7).map((entry, index) => (
                                                                    <Cell
                                                                        key={`cell-${index}`}
                                                                        fill={entry.score >= 80 ? '#10B981' : entry.score >= 60 ? '#68507B' : '#F59E0B'}
                                                                        fillOpacity={0.9}
                                                                    />
                                                                ))}
                                                            </Bar>
                                                        </BarChart>
                                                    </ResponsiveContainer>
                                                </div>
                                            </section>

                                            {/* SELF-REFERENTIAL MASTERY RADAR (Anxiety-Free Growth) */}
                                            <SelfReferentialMasteryCard className="mt-10" data={masteryData} />
                                        </div>

                                        {/* RIGHT SIDEBAR COLUMN */}
                                        <div className="space-y-6 xl:order-1">
                                            {/* FULL SCHEDULE (Upcoming Assignments) - Moved to Sidebar for balance */}
                                            {/* FULL SCHEDULE (Rolling Chrono-Timeline) */}
                                            <ScheduleTracker userId={currentUser?.id || 'student_1'} className="mt-10" />


                                            {/* MESSAGES FROM HOME */}
                                            <section className="border rounded-2xl shadow-sm overflow-hidden hover:shadow-md transition-all" style={{ backgroundColor: theme.cardBg, borderColor: theme.cardBorder }}>
                                                <div className="px-6 py-5 border-b flex items-center justify-between" style={{ borderColor: theme.cardBorder, backgroundColor: theme.cardBgMuted }}>
                                                    <div className="flex items-center gap-2.5">
                                                        <div className="w-8 h-8 rounded-lg bg-pink-50 text-pink-600 flex items-center justify-center">
                                                            <Heart size={18} />
                                                        </div>
                                                        <h3 className="text-sm font-semibold tracking-tight" style={{ color: theme.textPrimary }}>Messages from Home</h3>
                                                    </div>
                                                    {nudges.filter(n => !n.read).length > 0 && (
                                                        <span className="flex h-2 w-2">
                                                            <span className="animate-ping absolute inline-flex h-2 w-2 rounded-full bg-pink-400 opacity-75"></span>
                                                            <span className="relative inline-flex rounded-full h-2 w-2 bg-accent-pink"></span>
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="divide-y divide-slate-50 max-h-[300px] overflow-y-auto custom-scrollbar">
                                                    {nudges.length > 0 ? (
                                                        [...nudges]
                                                            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
                                                            .slice(0, 3).map(nudge => (
                                                                <div
                                                                    key={nudge.id}
                                                                    onClick={() => !nudge.read && handleMarkNudgeRead(nudge.id)}
                                                                    className={`p-5 transition-colors ${!nudge.read ? 'bg-pink-50/20 cursor-pointer' : ''}`}
                                                                >
                                                                    <div className="flex gap-4">
                                                                        <div className={`w-1.5 h-1.5 rounded-full mt-2 shrink-0 ${!nudge.read ? 'bg-pink-500' : 'bg-slate-200'}`} />
                                                                        <div className="flex-1 min-w-0">
                                                                            <div className="flex justify-between items-start mb-2">
                                                                                <span className="text-[12px] font-semibold text-slate-900 truncate">{nudge.senderName || 'Parent'}</span>
                                                                                <span className="text-[10px] font-semibold text-slate-400 uppercase">{relativeTime(nudge.createdAt)}</span>
                                                                            </div>
                                                                            <div className="relative">
                                                                                <p className="text-[13px] text-purple-900 font-medium italic leading-relaxed pl-3 border-l-2 border-pink-100">
                                                                                    "{nudge.message}"
                                                                                </p>
                                                                            </div>
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            ))
                                                    ) : (
                                                        <div className="p-8 text-center">
                                                            <div className="w-12 h-12 rounded-2xl flex items-center justify-center mx-auto mb-3" style={{ backgroundColor: theme.cardBg, color: theme.textMuted }}>
                                                                <Inbox size={24} />
                                                            </div>
                                                            <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-widest">No recent messages</p>
                                                        </div>
                                                    )}
                                                </div>
                                            </section>
                                        </div>
                                    </div>
                                </div>
                            ) : activeTab === 'assignments' ? (
                                <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-700" id="assignments-section">
                                    {(() => {
                                        const normalisedAssignments = assignments.map(a => ({
                                            ...a,
                                            type: (a as any).type || 'ASSIGNMENT',
                                            topic: (a as any).topic || 'General Practice'
                                        }));

                                        return (
                                            <div className="flex flex-col gap-6">
                                                <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                                                    <div>
                                                        <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Assignments & Quizzes</h2>
                                                        <p className="text-[14px] text-slate-500 mt-1">A focused command center for your active and completed work.</p>
                                                    </div>

                                                </div>



                                                <div className="space-y-4">
                                                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                                                        
                                                        <div className="flex items-center gap-3 w-full md:max-w-md">
                                                            <div className="flex-1">
                                                                <div className="w-full">
                                                            <AssignmentSearchBar 
                                                                value={searchQuery}
                                                                onChange={setSearchQuery}
                                                            />
                                                        </div>
                                                            </div>
                                                            <button
                                                                onClick={() => setIsFiltersOpen(!isFiltersOpen)}
                                                                className={`inline-flex items-center justify-center p-2.5 rounded-2xl border ${isFiltersOpen ? 'border-[#68507B] text-[#68507B] bg-[#F5EEFF]' : 'border-[#68507B]/10 bg-[#FDFCF8] text-slate-600 hover:bg-[#FAF9F6]'} shadow-sm transition-colors`}
                                                            >
                                                                <SlidersHorizontal size={18} />
                                                            </button>
                                                        </div>
        
                                                        
                                                        <AnimatePresence>
                                                            {isFiltersOpen && (
                                                                <motion.div
                                                                    initial={{ height: 0, opacity: 0 }}
                                                                    animate={{ height: 'auto', opacity: 1 }}
                                                                    exit={{ height: 0, opacity: 0 }}
                                                                    transition={{ duration: 0.2 }}
                                                                    className="w-full overflow-hidden"
                                                                >
                                                                    <div className="w-full mt-4">
                                                            <AssignmentFilterBar
                                                                classes={Array.from(new Set(normalisedAssignments.map(a => a.className))).sort()}
                                                                activeClass={activeClassFilter}
                                                                onClassChange={setActiveClassFilter}
                                                                activeStatus={statusFilter}
                                                                onStatusChange={setStatusFilter}
                                                                activeType={typeFilter}
                                                                onTypeChange={setTypeFilter}
                                                            />
                                                        </div>
                                                                </motion.div>
                                                            )}
                                                        </AnimatePresence>
        
                                                    </div>

                                                    <div className="space-y-3">
                                                        {(() => {
                                                            const filtered = normalisedAssignments.filter(a => {
                                                                const matchesSearch = searchQuery === '' || 
                                                                    a.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
                                                                    a.className.toLowerCase().includes(searchQuery.toLowerCase()) ||
                                                                    a.topic.toLowerCase().includes(searchQuery.toLowerCase());
                                                                
                                                                const matchesClass = !activeClassFilter || a.className === activeClassFilter;

                                                                const statusLower = String(a.status || '').toLowerCase();
                                                                const isSubmitted = statusLower === 'submitted' || statusLower === 'scored';
                                                                const isCompleted = statusLower === 'completed' || statusLower === 'success';
                                                                const isOverdue = statusLower === 'danger' || statusLower === 'at_risk' || statusLower === 'overdue';
                                                                const dueDate = a.dueDate ? new Date(a.dueDate).getTime() : Number.POSITIVE_INFINITY;
                                                                const isDueSoon = dueDate <= Date.now() + (48 * 60 * 60 * 1000) && !isCompleted && !isSubmitted && !isOverdue;

                                                                let matchesStatus = true;
                                                                if (statusFilter === 'completed') matchesStatus = isCompleted || isSubmitted;
                                                                else if (statusFilter === 'overdue') matchesStatus = isOverdue;
                                                                else if (statusFilter === 'due_soon') matchesStatus = isDueSoon;
                                                                
                                                                const isMission = (a as any).source === 'mission' || a.type === 'mission' || ((a as any).metrics && (a as any).metrics.xp);
                                                                let matchesType = true;
                                                                if (typeFilter === 'mission') matchesType = isMission;
                                                                else if (typeFilter === 'standard') matchesType = !isMission;

                                                                return matchesSearch && matchesClass && matchesStatus && matchesType;
                                                            });

                                                            if (filtered.length === 0) {
                                                                return (
                                                                    <div className="rounded-2xl border p-16 text-center shadow-sm" style={{ backgroundColor: theme.cardBg, borderColor: theme.cardBorder }}>
                                                                                <div className="w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4" style={{ backgroundColor: theme.cardBgMuted, color: theme.textMuted }}>
                                                                                    <Inbox size={32} />
                                                                                </div>
                                                                                <h3 className="text-lg font-semibold" style={{ color: theme.textPrimary }}>No assignments found</h3>
                                                                        <p className="text-sm text-slate-500 mt-1 max-w-xs mx-auto">Try adjusting your filters or search query to find what you're looking for.</p>
                                                                        {(searchQuery !== '' || activeClassFilter || statusFilter !== 'all' || typeFilter !== 'all') && (
                                                                            <button 
                                                                                onClick={() => {
                                                                                    setSearchQuery('');
                                                                                    setActiveClassFilter(null);
                                                                                    setStatusFilter('all');
                                                                                    setTypeFilter('all');
                                                                                }}
                                                                                className="mt-4 px-4 py-2 bg-slate-100 text-purple-900 rounded-lg hover:bg-slate-200 transition-colors text-sm font-medium"
                                                                            >
                                                                                Clear filters
                                                                            </button>
                                                                        )}
                                                                    </div>
                                                                );
                                                            }

                                                            const getStatusCategory = (a: any) => {
                                                                const statusLower = String(a.status || '').toLowerCase();
                                                                if (statusLower === 'danger' || statusLower === 'overdue' || statusLower === 'at_risk') return 'overdue';
                                                                if (statusLower === 'completed' || statusLower === 'success' || statusLower === 'submitted' || statusLower === 'scored') return 'completed';
                                                                const dueDate = a.dueDate ? new Date(a.dueDate).getTime() : Number.POSITIVE_INFINITY;
                                                                if (dueDate <= Date.now() + (48 * 60 * 60 * 1000)) return 'dueSoon';
                                                                return 'active';
                                                            };

                                                            const overdueItems = filtered.filter(a => getStatusCategory(a) === 'overdue');
                                                            const dueSoonItems = filtered.filter(a => getStatusCategory(a) === 'dueSoon');
                                                            const activeItems = filtered.filter(a => getStatusCategory(a) === 'active');
                                                            const completedItems = filtered.filter(a => getStatusCategory(a) === 'completed');

                                                            const renderAssignment = (item: any) => {
                                                                let normalizedStatus: 'overdue' | 'due_soon' | 'completed' | 'active' | 'attention' = 'active';
                                                                const lower = String(item.status || '').toLowerCase();
                                                                if (lower.includes('completed') || lower.includes('done') || lower.includes('success') || lower.includes('submitted')) {
                                                                    normalizedStatus = 'completed';
                                                                } else if (lower.includes('overdue') || lower.includes('danger') || lower.includes('at_risk')) {
                                                                    normalizedStatus = 'overdue';
                                                                } else if (lower.includes('warning') || lower.includes('due soon')) {
                                                                    normalizedStatus = 'due_soon';
                                                                }

                                                                const displayStatusLabel = (() => {
                                                                    if (normalizedStatus === 'completed') return 'Completed';
                                                                    if (normalizedStatus === 'overdue') return 'Overdue';
                                                                    if (normalizedStatus === 'due_soon') return 'Due Soon';
                                                                    if (lower === 'in_progress' || lower === 'in progress') return 'In Progress';
                                                                    if (lower === 'not_started') return 'Not Started';
                                                                    return item.status || 'Active';
                                                                })();

                                                                const isMission = (item as any).source === 'mission' || item.type === 'mission' || ((item as any).metrics && (item as any).metrics.xp);
                                                                const count = Array.isArray(item.questions) ? item.questions.length : 0;
                                                                const completedCount = (item as any).metrics?.completed || 0;
                                                                
                                                                const displayValue = `${completedCount}/${count}`;

                                                                return (
                                                                    <AssignmentRowBase
                                                                        key={`${item.type}-${item.id}`}
                                                                        role="student"
                                                                        title={item.title}
                                                                        typeLabel={isMission ? 'Mission' : 'Standard'}
                                                                        className={item.className || item.classroomId}
                                                                        topic={item.topic || 'General'}
                                                                        statusLabel={displayStatusLabel}
                                                                        status={normalizedStatus as any}
                                                                        dueDate={item.dueDate ? new Date(item.dueDate).toLocaleDateString() : 'No date'}
                                                                        metrics={
                                                                            isMission ? {
                                                                                label1: 'XP Reward',
                                                                                value1: `+${(item as any).metrics?.xp || 0}`,
                                                                                label2: 'Coins',
                                                                                value2: `+${(item as any).metrics?.coins || 0}`,
                                                                                label3: '',
                                                                                value3: ''
                                                                            } : {
                                                                                label1: 'Questions',
                                                                                value1: displayValue,
                                                                                label2: '',
                                                                                value2: '',
                                                                                label3: '',
                                                                                value3: ''
                                                                            }
                                                                        }
                                                                        progressPercent={(item as any).metrics?.progress || 0}
                                                                        onClick={() => navigate(`/student/play/${item.id}?assignmentId=${item.id}&attemptId=${item.attemptId || item.id}`)}
                                                                        
                                                                        missionType={isMission ? item.title : undefined}
                                                                        rewardXp={(item as any).metrics?.xp}
                                                                        rewardLabel={isMission ? 'Bonus' : undefined}
                                                                    />
                                                                );
                                                            };

                                                            return (
                                                                <div className="space-y-8 pb-10">
                                                                    {overdueItems.length > 0 && (
                                                                        <div className="space-y-4">
                                                                            <h3 className="text-[13px] font-bold uppercase tracking-[0.15em] text-rose-600 border-b border-slate-100 pb-2 flex items-center gap-2">
                                                                                <AlertCircle size={16} /> Needs Attention
                                                                            </h3>
                                                                            <div className="space-y-3">{overdueItems.map(renderAssignment)}</div>
                                                                        </div>
                                                                    )}
                                                                    {dueSoonItems.length > 0 && (
                                                                        <div className="space-y-4">
                                                                            <h3 className="text-[13px] font-bold uppercase tracking-[0.15em] text-amber-600 border-b border-slate-100 pb-2 flex items-center gap-2">
                                                                                <Clock size={16} /> Due Soon
                                                                            </h3>
                                                                            <div className="space-y-3">{dueSoonItems.map(renderAssignment)}</div>
                                                                        </div>
                                                                    )}
                                                                    {activeItems.length > 0 && (
                                                                        <div className="space-y-4">
                                                                            <h3 className="text-[13px] font-bold uppercase tracking-[0.15em] text-slate-500 border-b border-slate-100 pb-2 flex items-center gap-2">
                                                                                <Zap size={16} /> Active Assignments
                                                                            </h3>
                                                                            <div className="space-y-3">{activeItems.map(renderAssignment)}</div>
                                                                        </div>
                                                                    )}
                                                                    {completedItems.length > 0 && (
                                                                        <div className="space-y-4 opacity-80 hover:opacity-100 transition-opacity">
                                                                            <h3 className="text-[13px] font-bold uppercase tracking-[0.15em] text-emerald-600 border-b border-slate-100 pb-2 flex items-center gap-2">
                                                                                <CheckCircle2 size={16} /> Completed
                                                                            </h3>
                                                                            <div className="space-y-3">{completedItems.map(renderAssignment)}</div>
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            );
                                                        })()}
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })()}
                                </div>
                            ) : activeTab === 'classes' ? (
                                <div className="animate-in fade-in slide-in-from-bottom-2 duration-500">
                                    <div className="flex flex-col gap-6">
                                        <div className="flex items-center justify-between mb-2">
                                            <div>
                                                <h2 className="text-[22px] lg:text-[24px] font-semibold text-slate-900 tracking-tight">Manage Classes</h2>
                                                <p className="text-[14px] text-slate-500 mt-1">Join and manage your learning environments</p>
                                            </div>
                                            <button
                                                onClick={() => setShowJoinClass(true)}
                                                className="flex items-center gap-2 px-5 py-2.5 bg-[#68507B] hover:bg-[#523F62] text-purple-50 rounded-2xl font-semibold text-[14px] transition-all shadow-sm active:scale-95 flex-shrink-0"
                                            >
                                                <Plus size={18} /> Join New Class
                                            </button>
                                        </div>

                                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                                            {loading ? (
                                                <div className="col-span-full">
                                                    <SectionSkeleton rows={3} />
                                                </div>
                                            ) : studentClasses.length === 0 ? (
                                                <div className="col-span-full py-12 rounded-2xl border border-dashed" style={{ backgroundColor: theme.cardBg, borderColor: theme.cardBorder }}>
                                                    <SectionEmpty
                                                        headline="No classes yet"
                                                        detail='You haven&apos;t joined any classes yet. Click "Join New Class" and enter your class code to get started.'
                                                    />
                                                </div>
                                            ) : (
                                                studentClasses.map(cls => (
                                                        <ClassSummaryCard
                                                            key={cls.id}
                                                            role="student"
                                                            name={cls.name}
                                                            subject={cls.subject || 'Mathematics'}
                                                            themeColor={cls.themeColor || 'purple'}
                                                            playfulBackground={cls.playfulBackground ?? true}
                                                            onEnter={() => navigate(isDemo ? `/student/demo/class/${cls.id}` : `/student/class/${cls.id}`)}
                                                        metaPrimaryNode={
                                                            <div className="flex flex-col gap-2.5">
                                                                <div className="flex items-center gap-2.5">
                                                                    <div className="w-8 h-8 rounded-full flex items-center justify-center text-[12px] font-semibold shrink-0" style={{ backgroundColor: theme.cardBg, color: theme.roleAccents.student, border: `1px solid ${theme.cardBorder}` }}>
                                                                        {cls.teacherName.charAt(0)}
                                                                    </div>
                                                                    <div className="min-w-0">
                                                                        <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest leading-none mb-1">Teacher</p>
                                                                        <p className="text-[13px] font-semibold text-purple-900 truncate leading-none">{cls.teacherName}</p>
                                                                    </div>
                                                                </div>
                                                                <div className="rounded-2xl p-3 border flex items-center justify-between" style={{ backgroundColor: theme.cardBgMuted, borderColor: theme.cardBorder }}>
                                                                    <div className="flex items-center gap-2" style={{ color: theme.textMuted }}>
                                                                        <Calendar size={14} />
                                                                        <span className="text-[11px] font-semibold uppercase tracking-wider">Joined</span>
                                                                    </div>
                                                                    <span className="text-[12px] font-semibold text-[#68507B]">
                                                                        {new Date(cls.enrolledAt).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}
                                                                    </span>
                                                                </div>
                                                            </div>
                                                        }
                                                        metaSecondaryNode={
                                                            <div className="flex items-center gap-2 text-[#68507B] font-semibold text-[12px]">
                                                                <Trophy size={14} className="text-yellow-500" />
                                                                <span>On track</span>
                                                            </div>
                                                        }
                                                    />
                                                ))
                                            )}
                                        </div>
                                    </div>
                                </div>
                            ) : null}

                            <div className="h-8"></div>
                    </DashboardShell>
                    </div>
                </main>

            {/* DETAIL MODAL */}
            {
                selectedGamePack && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
                        <div className="rounded-2xl shadow-xl w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 duration-200" style={{ backgroundColor: theme.cardBg, borderColor: theme.cardBorder }}>
                            <div className="p-6 flex justify-between items-start" style={{ borderBottom: `1px solid ${theme.cardBorder}` }}>
                                <div>
                                    <div className="flex items-center gap-2 mb-2">
                                        <span className="px-2 py-1 bg-slate-100 text-slate-600 text-[11px] font-medium rounded-md truncate">
                                            {selectedGamePack.subject}
                                        </span>
                                        <span className="px-2 py-1 bg-slate-100 text-slate-600 text-[11px] font-medium rounded-md truncate">
                                            {selectedGamePack.tag}
                                        </span>
                                    </div>
                                    <h2 className="text-[20px] font-semibold text-slate-900 leading-tight">
                                        {selectedGamePack.title}
                                    </h2>
                                </div>
                                <button
                                    onClick={() => setSelectedGamePack(null)}
                                    className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full transition-colors"
                                >
                                    <X className="w-5 h-5" />
                                </button>
                            </div>

                            <div className="p-6 space-y-6">
                                <div>
                                    <h3 className="text-[13px] font-semibold text-slate-500 uppercase tracking-wider mb-2">Description</h3>
                                    <p className="text-[14px] text-purple-900 leading-relaxed truncate">
                                        {selectedGamePack.description}
                                    </p>
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                    <div className="p-4 rounded-2xl border" style={{ backgroundColor: theme.cardBgMuted, borderColor: theme.cardBorder }}>
                                        <p className="text-[12px] font-medium mb-1" style={{ color: theme.textMuted }}>Progress</p>
                                        <p className="text-[18px] font-semibold" style={{ color: theme.textPrimary }}>{selectedGamePack.progress}%</p>
                                    </div>
                                    <div className="p-4 rounded-2xl border" style={{ backgroundColor: theme.cardBgMuted, borderColor: theme.cardBorder }}>
                                        <p className="text-[12px] font-medium mb-1" style={{ color: theme.textMuted }}>Last Score</p>
                                        <p className="text-[18px] font-semibold truncate" style={{ color: theme.textPrimary }}>{selectedGamePack.score}</p>
                                    </div>
                                </div>
                            </div>

                            <div className="p-6 border-t flex justify-end gap-3" style={{ backgroundColor: theme.cardBgMuted, borderColor: theme.cardBorder }}>
                                <button
                                    onClick={() => setSelectedGamePack(null)}
                                    className="px-4 py-2 text-[14px] font-medium text-slate-600 hover:text-slate-900 transition-colors"
                                >
                                    Close
                                </button>
                                <button
                                    onClick={() => {
                                        setSelectedGamePack(null);
                                        if (selectedGamePack.id === 'rec-1') {
                                            navigate('/student/play/algebra-basics');
                                        } else if (selectedGamePack.title === 'Fractions Quest') {
                                            navigate('/student/play/demo-game-1');
                                        } else if (selectedGamePack.packId) {
                                            navigate(`/student/play/${selectedGamePack.packId}`);
                                        }
                                    }}
                                    className="px-5 py-2 bg-[#68507B] hover:bg-[#5a456a] text-purple-50 rounded-lg text-[14px] font-medium transition-colors shadow-sm flex items-center gap-2"
                                >
                                    <Play className="w-4 h-4" />
                                    {selectedGamePack.progress === 100 ? 'Review' : selectedGamePack.progress > 0 ? 'Resume' : 'Start'}
                                </button>
                            </div>
                        </div>
                    </div>
                )
            }

            {/* JOIN CLASS MODAL */}
            {
                showJoinClass && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
                        <div className="rounded-2xl shadow-xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-200" style={{ backgroundColor: theme.cardBg, border: `1px solid ${theme.cardBorder}` }}>
                            <div className="p-6 border-b flex justify-between items-center" style={{ backgroundColor: theme.cardBgMuted, borderColor: theme.cardBorder }}>
                                <div>
                                    <h2 className="text-xl font-semibold" style={{ color: theme.textPrimary }}>Join a Class</h2>
                                    <p className="text-[13px] mt-1" style={{ color: theme.textMuted }}>Ask your teacher for the class join code.</p>
                                </div>
                                <button
                                    onClick={() => setShowJoinClass(false)}
                                    className="p-2 rounded-2xl transition-colors"
                                    style={{ color: theme.textMuted }}
                                >
                                    <X className="w-5 h-5" />
                                </button>
                            </div>
                            <form onSubmit={handleJoinClass}>
                                <div className="p-6 space-y-4">
                                    {joinError && (
                                        <div className="p-3 rounded-2xl flex items-start gap-2 text-sm" style={{ backgroundColor: 'rgba(239, 68, 68, 0.12)', border: '1px solid rgba(239, 68, 68, 0.28)', color: '#fca5a5' }}>
                                            <AlertCircle className="w-5 h-5 shrink-0" />
                                            <p>{joinError}</p>
                                        </div>
                                    )}
                                    {joinSuccess && (
                                        <div className="flex items-center gap-2 text-xs dark:text-emerald-400 text-emerald-700 dark:bg-emerald-950/20 bg-emerald-50 p-3 rounded-2xl border border-emerald-200 dark:border-emerald-900/40 animate-in fade-in slide-in-from-top-1 duration-300">
                                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                                            <span className="font-medium truncate">{joinSuccess}</span>
                                        </div>
                                    )}
                                    <div>
                                        <label htmlFor="joinCode" className="block text-sm font-semibold mb-1.5" style={{ color: theme.textPrimary }}>
                                            Join Code
                                        </label>
                                        <input
                                            id="joinCode"
                                            type="text"
                                            value={joinCode}
                                            onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                                            className="w-full px-4 py-3 rounded-2xl outline-none transition-all font-mono text-center text-lg tracking-widest uppercase"
                                            style={{ backgroundColor: theme.cardBgMuted, border: `1px solid ${theme.cardBorder}`, color: theme.textPrimary }}
                                            placeholder="e.g. X7B9Q2M"
                                            maxLength={8}
                                            autoFocus
                                            required
                                            disabled={joiningClass}
                                        />
                                    </div>
                                </div>
                                <div className="p-6 border-t flex justify-end gap-3" style={{ backgroundColor: theme.cardBgMuted, borderColor: theme.cardBorder }}>
                                    <button
                                        type="button"
                                        onClick={() => setShowJoinClass(false)}
                                        className="px-4 py-2 text-sm font-semibold rounded-2xl transition-colors disabled:opacity-50"
                                        style={{ color: theme.textMuted }}
                                        disabled={joiningClass}
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="submit"
                                        className="flex items-center gap-2 px-6 py-2 bg-[#68507B] hover:bg-[#5a456a] text-purple-50 rounded-2xl text-sm font-semibold transition-colors disabled:opacity-75 shadow-sm"
                                        disabled={joiningClass || !joinCode.trim()}
                                    >
                                        {joiningClass ? 'Joining...' : 'Join Class'}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )
            }

            {/* UNREAD NUDGE TOAST */}
            {nudges.some(n => !n.read) && (() => {
                const unreadNudge = nudges.find(n => !n.read)!;
                return (
                    <div className="fixed bottom-6 right-6 shadow-sm rounded-2xl p-4 w-80 z-50 animate-in slide-in-from-bottom-4 duration-300" style={{ backgroundColor: theme.cardBg, border: `1px solid ${theme.cardBorder}` }}>
                        <div className="flex items-start gap-3">
                            <div className="w-8 h-8 rounded-full flex items-center justify-center shrink-0" style={{ backgroundColor: theme.cardBgMuted, color: theme.roleAccents.student }}>
                                <Heart className="w-4 h-4" />
                            </div>
                            <div className="flex-1">
                                <h4 className="text-[14px] font-semibold" style={{ color: theme.textPrimary }}>Message from your parent</h4>
                                <p className="text-[13px] mt-1 truncate" style={{ color: theme.textMuted }}>{unreadNudge.message}</p>
                            </div>
                            <button onClick={() => handleMarkNudgeRead(unreadNudge.id)} className="p-1 -mt-1 -mr-1 rounded-full transition-colors" style={{ color: theme.textMuted, backgroundColor: theme.cardBgMuted }}>
                                <X className="w-4 h-4" />
                            </button>
                        </div>
                    </div>
                );
            })()}

            {/* FOCUS RUNWAY OVERLAY */}
            {activeQuestId && (
                <div className="fixed inset-0 z-[100] bg-slate-950 flex flex-col">
                    <button 
                        onClick={() => setActiveQuestId(null)}
                        className="absolute top-6 right-6 p-2 rounded-full bg-white/10 hover:bg-white/20 text-purple-50 transition-colors z-[110]"
                    >
                        <X size={20} />
                    </button>
                    <div className="flex-1 w-full h-full relative z-[105] overflow-y-auto">
                        <FocusRunway 
                            questions={prismQuests.find(q => q.id === activeQuestId)?.questions || []} 
                            onComplete={() => setActiveQuestId(null)} 
                        />
                    </div>
                </div>
            )}

            {/* PRISM CANVAS */}
            <AnimatePresence>
                {activeDocumentId && (
                    <PrismCanvas 
                        documentId={activeDocumentId}
                        onClose={() => setActiveDocumentId(null)}
                    />
                )}
            </AnimatePresence>

            <AuthGateModal
                isOpen={isGateOpen}
                onClose={closeGate}
                actionName={gateActionName}
            />
            <SignOutModal isOpen={isSignOutOpen} onClose={() => setIsSignOutOpen(false)} />
        </div>
    );
}
