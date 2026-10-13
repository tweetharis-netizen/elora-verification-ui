// src/pages/TeacherDashboardPage.tsx
import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { loadSettings } from '../services/settingsService';
import {
    LayoutDashboard,
    BookOpen,
    Users,
    Settings,
    Plus,
    FileText,
    Search,
    SlidersHorizontal,
    TrendingUp,
    TrendingDown,
    ArrowUpRight,
    ArrowDownRight,
    Clock,
    ChevronRight,
    ChevronDown,
    ChevronUp,
    X,
    AlertCircle,
    MoreHorizontal,
    Sparkles,
    Check,
    LogOut,
    PanelLeftClose,
    PanelLeftOpen,
    CheckCircle2,
    Send,
    RefreshCw,
    UserMinus,
    Target,
    MonitorPlay,
    UploadCloud,
    ArrowRight,
    ArrowLeft,
    Pencil,
    Trash2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import type { AssignmentMode } from '../lib/llm/types';
import { useAuth } from '../auth/AuthContext';
import { generateAssignmentQuestions, GeneratedQuestion } from '../services/assignmentGenerator';
import * as dataService from '../services/dataService';
import { assignmentSyncService } from '../services/assignmentSyncService';
import { NotificationsPopover, PopoverNotificationItem } from '../components/NotificationsPopover';
import { useNotifications } from '../hooks/useNotifications';
import { getNotificationDefaultDestination } from '../utils/notificationUi';
import { getClassSupportSuggestion, type ClassSuggestion } from '../services/classSuggestionService';
import { RoleQuizGame } from '../components/RoleQuizGame';
import { EloraLogo } from '../components/EloraLogo';
import { DashboardHeader } from '../components/DashboardHeader';
import { SectionSkeleton, SectionEmpty, SectionError } from '../components/ui/SectionStates';
import { SignOutModal } from '../components/auth/SignOutModal';
import { useDemoMode } from '../hooks/useDemoMode';
import { useSidebarState } from '../hooks/useSidebarState';
import { DemoBanner } from '../components/DemoBanner';
import { AssignmentRowBase } from '../components/assignments/AssignmentRowBase';
import { AssignmentDetailsModal } from '../components/assignments/AssignmentDetailsModal';
import { AssignmentFilterBar, StatusFilterOption, TypeFilterOption } from '../components/assignments/AssignmentFilterBar';
import { SubmissionReviewModal } from '../components/assignments/SubmissionReviewModal';
import { TeacherMetricsCards } from '../components/dashboard/teacher/TeacherMetricsCards';
import { SSEAlertBanner } from '../components/dashboard/teacher/SSEAlertBanner';
import { UpcomingAssignmentsTable } from '../components/dashboard/teacher/UpcomingAssignmentsTable';
import { StudentPerformanceTable } from '../components/dashboard/teacher/StudentPerformanceTable';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useAuthGate } from '../hooks/useAuthGate';
import { AuthGateModal } from '../components/auth/AuthGateModal';
import { AuthGate } from '../components/auth/AuthGate';
import { useTeacherClasses } from '../hooks/useTeacherClasses';

import { DashboardShell } from '../components/ui/DashboardShell';
import { DashboardCard } from '../components/ui/DashboardCard';
import { DashboardSectionHeader } from '../components/ui/DashboardSectionHeader';
import { RoadmapPreview } from '../components/ui/RoadmapPreview';
import DashboardGreeting from '../components/DashboardGreeting';
import { getDailyBriefing } from '../utils/dailyBriefing';
import { getUserGreetingName } from '../utils/userGreeting';
import { demoTeacherName } from '../demo/demoTeacherScenarioA';
import { ClassSelector } from '../components/classroom/ClassSelector';
import { getRoleSidebarTheme, type RoleSidebarTheme } from '../lib/roleTheme';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
    ClassroomHeader,
    ClassroomTabs,
    StreamLayout,
    AssignmentsPracticeTab,
    PeopleTab,
    GradesTab,
} from '../components/classroom/ClassroomComponents';
import { ClassroomBreadcrumb } from '../components/layout/ClassroomBreadcrumb';
import { ClassSummaryCard } from '../components/ClassSummaryCard';
import { PracticeGeneratorDrawer, type PracticeGeneratorForm } from '../components/PracticeGeneratorDrawer';
import { FrictionAlerts } from '../components/teacher/FrictionAlerts';
import { API_BASE } from '../config/api';
// AssignmentStudio and TeacherTelemetryGrid are now integrated inline (de-bloated).
const DevShortcut = () => {
    // DO NOT RENDER IN PRODUCTION
    if (!import.meta.env.DEV) return null;

    const auth = useAuth();
    const mockVerify = typeof auth.mockVerify === 'function' ? auth.mockVerify : null;

    if (!mockVerify) return null;

    return (
        <div
            style={{
                background: '#fffbea',
                border: '2px dashed #f59e0b',
                borderRadius: '12px',
                padding: '16px 20px',
                margin: '24px auto',
                maxWidth: '480px',
                textAlign: 'center',
                fontSize: '14px',
                color: '#92400e',
            }}
        >
            <strong>🛠 Dev shortcut</strong> — you reached this page without verifying.
            <br />
            <button
                onClick={() => mockVerify('teacher')}
                style={{
                    marginTop: '10px',
                    background: '#28193D',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '8px',
                    padding: '8px 20px',
                    cursor: 'pointer',
                    fontWeight: 600,
                }}
            >
                Mock verify as Teacher &amp; reload dashboard
            </button>
        </div>
    );
};

const NavItem = ({
    icon,
    label,
    active = false,
    onClick,
    collapsed,
    theme,
    className,
}: {
    icon: React.ReactNode;
    label: string;
    active?: boolean;
    onClick?: () => void;
    collapsed: boolean;
    theme: RoleSidebarTheme;
    className?: string;
}) => {
    const activeClasses = `${theme.navActiveBg} ${theme.navActiveText}`;
    const inactiveClasses = `${theme.navInactiveText} ${theme.navHoverBg} ${theme.navHoverText}`;

    return (
        <button
            type="button"
            onClick={onClick}
            className={`group relative flex w-full items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all duration-200 ${active ? activeClasses : inactiveClasses} ${collapsed ? 'justify-center' : ''} ${className}`}
            title={collapsed ? label : undefined}
        >
            {active && (
                <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[2px] h-6 bg-white/85 rounded-r-full shadow-[0_0_8px_rgba(255,255,255,0.35)]" />
            )}
            <span className="shrink-0 transition-transform group-hover:scale-110 truncate">{icon}</span>
            {!collapsed && <span className="whitespace-nowrap tracking-tight truncate">{label}</span>}
        </button>
    );
};

const StatCard = ({
    icon,
    label,
    value,
    trend,
    trendValue,
    status,
    onClick,
}: {
    icon: React.ReactNode;
    label: string;
    value: string;
    trend?: 'up' | 'down';
    trendValue?: string;
    status?: string;
    onClick?: () => void;
}) => {
    const isUp = trend === 'up';
    const isDown = trend === 'down';
    const trendToken = (trendValue ?? '').toLowerCase();
    const isNegativeOrEmpty = trendToken.includes('no ') || trendToken.includes('not ') || trendToken.includes('unavailable') || trendToken.includes('loading');
    const inferredDown = !isNegativeOrEmpty && (trendToken.includes('down') || trendToken.includes('drop') || status === 'warning');
    const inferredUp = !isNegativeOrEmpty && (trendToken.includes('up') || trendToken.includes('stable'));
    const trendIcon = isDown || inferredDown
        ? <ArrowDownRight size={11} className="opacity-70" />
        : (isUp || inferredUp ? <ArrowUpRight size={11} className="opacity-70" /> : null);

    let statusClass = 'text-teal-600 bg-teal-50 border-teal-100';
    if (status === 'warning' || isDown) statusClass = 'text-orange-600 bg-orange-50 border-orange-200';
    if (status === 'info') statusClass = 'text-blue-600 bg-blue-50 border-blue-100';
    if (status === 'neutral') statusClass = 'text-slate-600 bg-slate-50 border-slate-200';

    return (
        <DashboardCard 
            variant="canonical" 
            bodyClassName="p-4"
        >
            <div 
                className={`flex flex-col gap-4 ${onClick ? 'cursor-pointer hover:opacity-80 transition-opacity' : ''}`}
                onClick={onClick}
                onKeyDown={
                    onClick
                        ? (e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                onClick();
                            }
                        }
                        : undefined
                }
                role={onClick ? 'button' : undefined}
                tabIndex={onClick ? 0 : undefined}
            >
                <div className="flex justify-between items-start">
                    <div className="w-8 h-8 rounded-lg bg-teal-500/10 flex items-center justify-center shrink-0 truncate">
                        {icon}
                    </div>
                    {(trend || trendValue) && (
                        <div
                            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-semibold uppercase tracking-wider border ${statusClass}`}
                        >
                            {trendIcon}
                            {trendValue || (isUp ? 'Trending up' : 'Trending down')}
                        </div>
                    )}
                </div>
                <div>
                    <div className="text-[11px] font-medium text-slate-500 uppercase tracking-widest mb-1.5 truncate">
                        {label}
                    </div>
                    <div className="text-[30px] leading-none font-semibold text-slate-900 tracking-tight tabular-nums truncate">
                        {value}
                    </div>
                </div>
            </div>
        </DashboardCard>
    );
};

// (StatusBadge moved to UI components)
// ── NeedsAttentionCard ─────────────────────────────────────────────────────────

interface NeedsAttentionCardProps {
    insights: dataService.TeacherInsight[];
    loading: boolean;
    error: string | null;
    onInsightClick: (insight: dataService.TeacherInsight) => void;
    onAssignPractice: (insight: dataService.TeacherInsight) => void;
    onNudgeStudent: (insight: dataService.TeacherInsight) => void;
    onDeployFocusCore?: (insight: dataService.TeacherInsight) => void;
    pendingBundles?: dataService.RemediationBundle[];
    onDrillDown?: (filters: { statusFilter?: string, classFilter?: string }) => void;
    generatePracticeLabel?: string;
    onRetry?: () => void;
}

const insightMeta: Record<
    dataService.InsightType,
    { icon: React.ReactNode; label: string; rowBg: string; iconBg: string; iconColor: string }
> = {
    overdue_assignment: {
        icon: <Clock size={14} />,
        label: 'Overdue',
        rowBg: 'bg-white border-[#EAE7DD] hover:border-orange-200 hover:shadow-sm',
        iconBg: 'bg-orange-50',
        iconColor: 'text-orange-600',
    },
    low_scores: {
        icon: <TrendingDown size={14} />,
        label: 'Low scores',
        rowBg: 'bg-white border-[#EAE7DD] hover:border-orange-200 hover:shadow-sm',
        iconBg: 'bg-orange-50',
        iconColor: 'text-orange-600',
    },
    weak_topic: {
        icon: <AlertCircle size={14} />,
        label: 'Weak topic',
        rowBg: 'bg-white border-[#EAE7DD] hover:border-orange-200 hover:shadow-sm',
        iconBg: 'bg-orange-50',
        iconColor: 'text-orange-600',
    },
    needs_attention: {
        icon: <UserMinus size={14} />,
        label: 'Needs Attention',
        rowBg: 'bg-white border-[#EAE7DD] hover:border-red-100 hover:shadow-sm',
        iconBg: 'bg-red-50',
        iconColor: 'text-red-600',
    },
};

const NeedsAttentionCard = ({
    insights,
    loading,
    error,
    onInsightClick,
    onAssignPractice,
    onNudgeStudent,
    onDeployFocusCore,
    pendingBundles = [],
    onDrillDown,
    generatePracticeLabel = 'Generate practice →',
    onRetry,
}: NeedsAttentionCardProps) => {
    const [isExpanded, setIsExpanded] = useState(false);
    const hasInsights = insights.length > 0;
    const INITIAL_COUNT = 2;
    const displayedInsights = isExpanded ? insights : insights.slice(0, INITIAL_COUNT);
    const hasMore = insights.length > INITIAL_COUNT;

    return (
        <section>
            <DashboardSectionHeader
                variant="canonical"
                className="mt-10 mb-3 truncate"
                title="In your classes"
                badge={hasInsights ? (
                    <span className="text-xs font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full shrink-0">
                        {insights.length}
                    </span>
                ) : undefined}
            />

            <div className="space-y-3 relative z-10">
                {loading ? (
                    <div className="bg-white/70 p-4 rounded-xl border border-slate-200 flex flex-col gap-2">
                        <SectionSkeleton rows={2} />
                    </div>
                ) : error ? (
                    <div className="bg-white/70 p-4 rounded-xl border border-red-100 flex flex-col gap-2">
                        <p className="text-xs text-red-600 truncate">{error}</p>
                        {onRetry && (
                            <button
                                onClick={onRetry}
                                className="text-xs font-semibold text-teal-700 underline self-start hover:text-teal-800"
                            >
                                Try again
                            </button>
                        )}
                    </div>
                ) : hasInsights ? (
                    <>
                        {displayedInsights.map((insight) => {
                            const meta = insightMeta[insight.type];
                            const isClickable = !!insight.assignmentId;
                            return (
                                <div
                                    key={insight.id}
                                    onClick={() => {
                                        if (onDrillDown) {
                                            const statusFilter =
                                                insight.type === 'overdue_assignment' ? 'needs_attention' :
                                                    insight.type === 'low_scores' ? 'needs_attention' :
                                                        insight.type === 'weak_topic' ? 'needs_attention' : undefined;
                                            onDrillDown({ statusFilter, classFilter: insight.className });
                                        } else if (isClickable) {
                                            onInsightClick(insight);
                                        }
                                    }}
                                    className={`flex items-start gap-2.5 p-2.5 rounded-xl border ${meta.rowBg} cursor-pointer hover:brightness-[0.98] transition-all`}
                                >
                                    <div
                                        className={`shrink-0 mt-0.5 w-6 h-6 rounded-full flex items-center justify-center ${meta.iconBg} ${meta.iconColor}`}
                                    >
                                        {meta.icon}
                                    </div>

                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                                            {insight.studentName && (
                                                <span className="text-xs font-semibold text-slate-900 truncate">
                                                    {insight.studentName}
                                                </span>
                                            )}
                                            {insight.topicTag && (
                                                <>
                                                    <span className="text-slate-300">·</span>
                                                    <span className="text-xs font-semibold text-orange-700 truncate">
                                                        {insight.topicTag}
                                                    </span>
                                                </>
                                            )}
                                            {insight.assignmentTitle && !insight.topicTag && (
                                                <span className="text-xs font-semibold text-slate-900 truncate">
                                                    {insight.assignmentTitle}
                                                </span>
                                            )}
                                            <span
                                                className={`ml-auto text-[10px] font-semibold uppercase tracking-wide rounded px-1.5 py-0.5 ${meta.iconBg} ${meta.iconColor}`}
                                            >
                                                {meta.label}
                                            </span>
                                        </div>
                                        <p className="text-xs text-slate-600 leading-relaxed truncate">
                                            {insight.detail}
                                        </p>
                                        {insight.className && (
                                            <p className="text-[11px] text-slate-400 mt-0.5">
                                                {insight.className}
                                                {isClickable && (
                                                    <span className="ml-1 text-teal-600 font-medium">
                                                        — tap to view results →
                                                    </span>
                                                )}
                                            </p>
                                        )}

                                    </div>

                                    <div className="flex flex-col gap-2 justify-center self-stretch ml-2 pl-3 border-l border-slate-200/80">
                                        {insight.studentId && onDeployFocusCore && pendingBundles.some(b => b.student_id === insight.studentId && b.concept_target === insight.topicTag && b.status === 'pending') && (
                                            <button
                                                onClick={(e) => { e.stopPropagation(); onDeployFocusCore(insight); }}
                                                className="inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold text-white bg-indigo-600 border border-indigo-700 px-2.5 py-1 rounded-md hover:bg-indigo-700 transition-colors shadow-sm"
                                            >
                                                <Target size={11} />
                                                Deploy Focus Core
                                            </button>
                                        )}
                                        {insight.studentId && (
                                            <button
                                                onClick={(e) => { e.stopPropagation(); onNudgeStudent(insight); }}
                                                className="inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold text-teal-700 bg-white border border-teal-200 px-2.5 py-1 rounded-md hover:bg-teal-50 transition-colors"
                                            >
                                                <Send size={11} />
                                                Nudge
                                            </button>
                                        )}
                                        <button
                                            onClick={(e) => { e.stopPropagation(); onInsightClick(insight); }}
                                            className="inline-flex items-center justify-center px-3 py-1 text-[11px] font-semibold rounded-full border border-teal-200 bg-white text-teal-700 hover:bg-teal-50 transition-all focus:ring-2 focus:ring-teal-500/20 active:scale-95"
                                        >
                                            {insight.type === 'overdue_assignment' ? 'Grade now' : 'View'}
                                        </button>
                                    </div>
                                </div>
                            );
                        })}

                        {hasMore && (
                            <button
                                onClick={() => setIsExpanded(!isExpanded)}
                                className="w-full py-2 flex items-center justify-center gap-1.5 text-sm font-medium text-slate-500 hover:text-teal-600 transition-colors"
                            >
                                {isExpanded ? (
                                    <>
                                        <ChevronUp size={14} />
                                        Show less
                                    </>
                                ) : (
                                    <>
                                        <ChevronDown size={14} />
                                        Show {insights.length - INITIAL_COUNT} more
                                    </>
                                )}
                            </button>
                        )}
                    </>
                ) : (
                    <SectionEmpty
                        headline="No students need attention"
                        detail="No students need attention right now."
                    />
                )}
            </div>
        </section>
    );
};
// ── Types for real data mapped to dashboard display ───────────────────────────

interface DisplayAssignment {
    id: string;
    title: string;
    class: string;
    due: string;
    status: string;
    submitted: number;
    total: number;
}

interface DisplayClass {
    id: string;
    name: string;
    score: number;
    weakTopics: string[];
}

// The canonical Notification shape now comes from the backend (via dataService).
// The local-only NotificationItem + mockNotifications have been removed.
type NotificationItem = dataService.Notification;


// ── Demo banner ────────────────────────────────────────────────────────────────

// Demo banner and switcher are now imported from src/components/


// ── Main Component ─────────────────────────────────────────────────────────────

interface TeacherDashboardProps {
    initialClassId?: string;
    initialClassroomTab?: 'stream' | 'classwork' | 'people' | 'grades';
    forcedClassroomMode?: boolean;
    activeTab?: 'dashboard' | 'classes' | 'work' | 'assignments';
    isDemo?: boolean;
    embeddedInShell?: boolean;
}

export default function TeacherDashboardPage(props: TeacherDashboardProps = {}) {
    const navigate = useNavigate();
    const location = useLocation();
    const { hash, state } = location;
    const { isVerified, logout, currentUser, login } = useAuth();
    const { isGateOpen, closeGate, gateActionName, withGate } = useAuthGate();
    const routeIsDemo = useDemoMode();

    const { initialClassId, initialClassroomTab = 'stream', forcedClassroomMode, isDemo: isDemoProp, embeddedInShell = false } = props;
    const isDemo = isDemoProp ?? routeIsDemo;
    const assignmentsPath = isDemo ? '/teacher/demo/assignments' : '/teacher/assignments';
    const canUseDashboardHashSections = !forcedClassroomMode && (props.activeTab === undefined || props.activeTab === 'dashboard' || props.activeTab === 'work');
    const currentRole: 'teacher' = 'teacher';
    const fallbackName = isDemo ? demoTeacherName : (currentUser?.preferredName ?? currentUser?.name ?? 'Teacher');

    // ── Real data state ──
    const [teacherName, setTeacherName] = useState<string>(() => {
        if (isDemo) return demoTeacherName;
        return getUserGreetingName(currentUser, currentRole, fallbackName);
    });

    useEffect(() => {
        if (isDemo) {
            setTeacherName(demoTeacherName);
            return;
        }

        setTeacherName(getUserGreetingName(currentUser, currentRole, fallbackName));
    }, [currentRole, currentUser, fallbackName, isDemo]);

    React.useEffect(() => {
        const onSettings = (e: Event) => {
            const ev = e as CustomEvent;
            const detail = ev.detail as any;
            if (detail && detail.role === 'teacher') {
                const updated = typeof detail.displayName === 'string' && detail.displayName.trim()
                    ? detail.displayName.trim()
                    : getUserGreetingName(currentUser, currentRole, fallbackName);
                setTeacherName(updated);
            }
        };
        window.addEventListener('elora-settings-updated', onSettings as EventListener);
        return () => window.removeEventListener('elora-settings-updated', onSettings as EventListener);
    }, [currentRole, currentUser, fallbackName]);
    const displayName = teacherName;
    const [selectedClassroomId, setSelectedClassroomId] = useState<string | undefined>(initialClassId);
    const [myClasses, setMyClasses] = useState<dataService.TeacherClass[]>([]);
    const { data: rosterTeacherClasses, refetch: refetchTeacherClasses } = useTeacherClasses();

    const selectedClassroom = React.useMemo(
        () => myClasses.find((cls) => cls.id === selectedClassroomId) ?? myClasses[0] ?? null,
        [myClasses, selectedClassroomId]
    );

    const [stats, setStats] = useState<dataService.TeacherStat[]>([]);
    const [liveMetrics, setLiveMetrics] = useState<dataService.TeacherLiveMetrics | null>(null);
    const [metricsLoading, setMetricsLoading] = useState(true);
    const [metricsError, setMetricsError] = useState<string | null>(null);
    const [upcomingAssignments, setUpcomingAssignments] = useState<DisplayAssignment[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [serviceNotice, setServiceNotice] = useState<string | null>(null);
    const [googleSyncStarting, setGoogleSyncStarting] = useState(false);

    const handleGoogleClassroomSync = async () => {
        if (googleSyncStarting || isDemo) return;
        setGoogleSyncStarting(true);
        try {
            const response = await fetch(`${API_BASE}/auth/google/start`, {
                method: 'POST',
                headers: dataService.getAuthHeaders(),
            });
            const payload = await response.json().catch(() => ({}));
            if (!response.ok || typeof payload.url !== 'string') {
                throw new Error(payload.error || 'Unable to start Google Classroom connection.');
            }
            window.location.assign(payload.url);
        } catch (error) {
            console.error('Failed to start Google Classroom connection:', error);
            toast.error(error instanceof Error ? error.message : 'Unable to start Google Classroom connection.');
            setGoogleSyncStarting(false);
        }
    };

    useEffect(() => {
        let isMounted = true;
        const fetchMetrics = async () => {
            setMetricsLoading(true);
            setMetricsError(null);
            try {
                const targetId = selectedClassroom?.id;
                const metrics = await dataService.getTeacherMetrics(targetId);
                if (isMounted) {
                    setLiveMetrics(metrics);
                    setMetricsLoading(false);
                }
            } catch (err: any) {
                if (isMounted) {
                    console.error('Failed to fetch live metrics', err);
                    setMetricsError(err.message || 'Failed to fetch metrics');
                    setMetricsLoading(false);
                }
            }
        };
        fetchMetrics();
        return () => {
            isMounted = false;
        };
    }, [selectedClassroom?.id]);

    // ── Assignment Creation State ──
    const [assignments, setAssignments] = useState<any[]>([]);
    const [liveClassAssignments, setLiveClassAssignments] = useState<any[]>([]);
    const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
    const [createTargetClass, setCreateTargetClass] = useState('');
    const [createObjective, setCreateObjective] = useState('');

    useEffect(() => {
        if ((state as any)?.openCreateModal) {
            setIsCreateModalOpen(true);
            window.history.replaceState({}, document.title);
            navigate(location.pathname + location.search + location.hash, { replace: true, state: {} });
        }
    }, [state, navigate, location.pathname, location.search, location.hash]);

    
    // New Gamification Wizard State
    const [createStep, setCreateStep] = useState(1);
    const [assignmentMode, setAssignmentMode] = useState<AssignmentMode>('hybrid');
    const [rewardXp, setRewardXp] = useState(100);
    const [rewardBadge, setRewardBadge] = useState('Scholar');
    const [createDueDate, setCreateDueDate] = useState('');

    const closeCreateModal = () => {
        setIsCreateModalOpen(false);
        setCreateObjective('');
        setCreateStep(1);
        setAssignmentMode('hybrid');
        setRewardXp(100);
        setRewardBadge('Scholar');
        setCreateDueDate('');
        setCreateTargetClass('');
    };

    // ── Insights state ──
    const [insights, setInsights] = useState<dataService.TeacherInsight[]>([]);
    const [userInsights, setUserInsights] = useState<dataService.UserInsight[]>([]);
    const [insightsLoading, setInsightsLoading] = useState(true);
    const [insightsError, setInsightsError] = useState<string | null>(null);

    // ── Ask Elora card state ──
    type AskEloraStatus = 'idle' | 'loading' | 'success' | 'error';
    const [eloraStatus, setEloraStatus] = useState<AskEloraStatus>('idle');
    const [eloraSuggestion, setEloraSuggestion] = useState<ClassSuggestion | null>(null);
    const [eloraError, setEloraError] = useState<string | null>(null);

    // ── Remediation Bundles state ──
    const [pendingBundles, setPendingBundles] = useState<dataService.RemediationBundle[]>([]);

    // ── Copilot Handlers ──
    const getClassAttentionList = () => {
        const hasData = myClasses.length > 0;
        if (!hasData) return "I don't see any recent data for your classes right now, so I can't give an attention list yet.";

        const studentAlerts = insights.filter((i: any) => i.studentName || i.student_name);
        if (studentAlerts.length === 0) {
            return `All students in ${myClasses[0]?.name || 'your class'} are currently on track. No urgent attention flags.`;
        }

        let str = `Here are students to focus on in ${myClasses[0]?.name || 'your class'}:\n`;
        studentAlerts.slice(0, 3).forEach((item: any) => {
            const name = item.studentName || item.student_name || 'Student';
            const desc = item.message || item.text || 'Needs attention on recent assignments.';
            str += `\n${name} — ${desc}`;
        });
        return str;
    };

    const getClassTopicSummary = () => {
        const hasData = insights.length > 0;
        if (!hasData) return "I don't see any recent data for this topic, so I can't give a summary yet.";

        const firstInsight = insights[0] as any;
        const topic = firstInsight?.topic || firstInsight?.targetTopic || 'recent topics';
        const msg = firstInsight?.message || firstInsight?.text || 'Review recent assignment scores for detailed breakdowns.';
        return `Topic Summary for ${topic}: ${msg}`;
    };

    const getClassWeekSummary = () => {
        if (myClasses.length === 0) return "I don't see any recent data for your class, so I can't give a summary yet.";
        const c = myClasses[0];
        return `${c.name}: average score is ${c.averageScore ? `${c.averageScore}%` : 'pending live assessments'}. Total enrolled students: ${c.studentsCount || 0}.`;
    };

    const handleTeacherAskElora = async (prompt: string): Promise<string> => {
        await new Promise(r => setTimeout(r, 600));
        const lowerPrompt = prompt.toLowerCase();

        if (lowerPrompt.includes('who needs my attention') || lowerPrompt.includes('attention')) {
            return getClassAttentionList();
        }
        if (lowerPrompt.includes('algebra') || lowerPrompt.includes('factorisation')) {
            return getClassTopicSummary();
        }
        if (lowerPrompt.includes('week') || lowerPrompt.includes('summary')) {
            return getClassWeekSummary();
        }

        return "I don't see any recent data for Sec 3 Mathematics, so I can't give a summary yet.";
    };


    // Ref so the "Ask again" button can call fetchEloraSuggestion defined inside useEffect.
    const fetchEloraSuggestionRef = React.useRef<((data?: dataService.TeacherInsight[], classes?: dataService.TeacherClass[]) => Promise<void>) | null>(null);

    // Use the unified notifications hook
    const {
        notifications,
        unreadCount,
        markOneRead: handleMarkBackendNotificationRead,
        markAllRead: handleMarkAllRead
    } = useNotifications({ userId: currentUser?.id || 'teacher_1', role: 'teacher' });

    const [isSidebarOpen, setIsSidebarOpen] = useSidebarState(true);
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
    const [isSignOutOpen, setIsSignOutOpen] = useState(false);
    const sidebarTheme = getRoleSidebarTheme('teacher');

    const [selectedAssignmentId, setSelectedAssignmentId] = useState<string | null>(null);
    const [selectedAssignmentData, setSelectedAssignmentData] = useState<any>(null);
    const [assignmentResults, setAssignmentResults] = useState<dataService.TeacherAssignmentResults | null>(null);
    const [loadingResults, setLoadingResults] = useState(false);
    const [availablePacks, setAvailablePacks] = useState<Partial<dataService.GamePack>[]>([]);
    const [deleteConfirmAssignment, setDeleteConfirmAssignment] = useState<{ id: string; title: string } | null>(null);
    const [isDeletingAssignment, setIsDeletingAssignment] = useState(false);

    const handleDeleteAssignment = (id: string, title?: string) => {
        setDeleteConfirmAssignment({ id, title: title || 'this assignment' });
    };

    const handleConfirmDeleteAssignment = async () => {
        if (!deleteConfirmAssignment || isDeletingAssignment) return;
        setIsDeletingAssignment(true);
        const { id, title } = deleteConfirmAssignment;
        try {
            await dataService.deleteAssignment(id);
            toast.success(`Deleted "${title}"`);
            setUpcomingAssignments(prev => prev.filter(a => a.id !== id));
            setAssignments(prev => prev.filter(a => a.id !== id));
            setReviewItems(prev => prev.filter(a => a.id !== id));
            setLiveClassAssignments(prev => prev.filter(a => a.id !== id));
            if (selectedAssignmentId === id) {
                setSelectedAssignmentId(null);
                setSelectedAssignmentData(null); // BUG-2 FIX: clear cached detail state
                setAssignmentResults(null);
            }
            setDeleteConfirmAssignment(null);
        } catch (err: any) {
            console.error('Failed to delete assignment:', err);
            toast.error(err?.message || 'Failed to delete assignment');
        } finally {
            setIsDeletingAssignment(false);
        }
    };

    const deleteConfirmModal = deleteConfirmAssignment ? (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <div
                onClick={() => !isDeletingAssignment && setDeleteConfirmAssignment(null)}
                className="absolute inset-0 bg-[#28193D]/40 backdrop-blur-md"
            />
            <div className="relative w-full max-w-md overflow-hidden bg-white rounded-2xl shadow-[0_32px_64px_-16px_rgba(40,25,61,0.25)] border border-[#EAE7DD] z-10 animate-in fade-in zoom-in-95">
                <div className="h-2 w-full bg-rose-500" />
                <div className="absolute top-6 right-4 z-10">
                    <button
                        type="button"
                        disabled={isDeletingAssignment}
                        onClick={() => setDeleteConfirmAssignment(null)}
                        className="p-2 bg-slate-50 hover:bg-slate-100 rounded-full text-slate-400 hover:text-slate-600 transition-all disabled:opacity-50 cursor-pointer"
                    >
                        <X size={20} />
                    </button>
                </div>
                <div className="p-8 pb-10">
                    <div className="flex flex-col items-center text-center">
                        <div className="w-16 h-16 rounded-2xl flex items-center justify-center mb-6 shadow-sm border border-rose-100 bg-rose-50">
                            <Trash2 size={32} className="text-rose-600" />
                        </div>
                        <h2 className="text-2xl font-bold text-slate-800 mb-3 tracking-tight">
                            Delete Assignment
                        </h2>
                        <p className="text-slate-500 font-medium mb-8 leading-relaxed max-w-[320px] text-sm">
                            Are you sure you want to permanently delete <span className="font-semibold text-slate-800">"{deleteConfirmAssignment.title}"</span>? This action cannot be undone.
                        </p>
                        <div className="flex flex-col gap-3 w-full">
                            <button
                                type="button"
                                disabled={isDeletingAssignment}
                                onClick={handleConfirmDeleteAssignment}
                                className="w-full py-3.5 px-4 rounded-xl text-white font-bold text-[15px] bg-rose-600 hover:bg-rose-700 shadow-sm transition-all hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
                            >
                                {isDeletingAssignment && <RefreshCw className="w-4 h-4 animate-spin" />}
                                <span>{isDeletingAssignment ? 'Deleting...' : 'Delete Permanently'}</span>
                            </button>
                            <button
                                type="button"
                                disabled={isDeletingAssignment}
                                onClick={() => setDeleteConfirmAssignment(null)}
                                className="w-full py-3.5 px-4 rounded-xl text-slate-600 font-bold text-[15px] hover:bg-slate-50 border border-slate-200 transition-all disabled:opacity-50 cursor-pointer"
                            >
                                Cancel
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    ) : null;

    useEffect(() => {
        setMyClasses(rosterTeacherClasses);
    }, [rosterTeacherClasses]);

    // BUG-1 FIX: React to assignment deletion/update events from any surface
    // (Studio exit, DocsPage bulk-delete, etc.) so the teacher dashboard never
    // shows stale ghost assignments after a deletion it didn't initiate.
    useEffect(() => {
        // Immediate filter via sync service (same-tab BroadcastChannel)
        const unsubSync = assignmentSyncService.subscribe((event) => {
            if (event?.type === 'ASSIGNMENT_DELETED') {
                const ids = event.ids ?? (event.id ? [event.id] : []);
                const deleted = new Set<string>(ids);
                setUpcomingAssignments(prev => prev.filter(a => !deleted.has(a.id)));
                setAssignments(prev => prev.filter((a: any) => !deleted.has(a.id)));
                setReviewItems(prev => prev.filter((a: any) => !deleted.has(a.id)));
                setLiveClassAssignments(prev => prev.filter((a: any) => !deleted.has(a.id)));
                setSelectedAssignmentId(prev => (prev && deleted.has(prev) ? null : prev));
                setSelectedAssignmentData((prev: any) => (prev && deleted.has(prev?.id) ? null : prev));
                setAssignmentResults(prev => (prev && deleted.has((prev as any)?.assignmentId) ? null : prev));
            }
        });

        // Re-fetch from server when any assignment changes (covers cross-tab, SSE, navigation)
        const handleAssignmentsUpdated = () => {
            dataService.getTeacherDashboardAnalytics().then((analyticsData: any) => {
                setUpcomingAssignments((analyticsData.upcomingAssignments || []).map((a: any) => ({
                    id: a.id,
                    title: a.title,
                    class: a.className,
                    due: a.statusLabel,
                    status: a.status,
                    submitted: parseInt(a.count?.split(' / ')[0] || '0', 10),
                    total: parseInt(a.count?.split(' / ')[1] || '0', 10),
                    ...a
                })));
            }).catch(() => {/* soft-fail: stale data is acceptable over crashing */});
        };
        window.addEventListener('elora_assignments_updated', handleAssignmentsUpdated);

        return () => {
            unsubSync();
            window.removeEventListener('elora_assignments_updated', handleAssignmentsUpdated);
        };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // ── Drill Down State ──
    const assignmentsSectionRef = React.useRef<HTMLElement>(null);
    const [statusFilter, setStatusFilter] = useState<string>('all');
    const [classFilter, setClassFilter] = useState<string>('all');
    const [highlightAssignments, setHighlightAssignments] = useState(false);

    const handleDrillDown = ({ statusFilter, classFilter, action }: { statusFilter?: string; classFilter?: string, action?: string }) => {
        if (action === 'grade') {
            if (classFilter) {
                const classes = rosterTeacherClasses || myClasses;
                const targetClass = classes?.find((c: any) => c.id === classFilter)
                    || classes?.find((c: any) => c.name === classFilter);
                if (targetClass) setSelectedClassroomId(targetClass.id);
            }
            setActiveTab('classes');
            setClassroomActiveTab('grades');
            return;
        }

        if (statusFilter) setStatusFilter(statusFilter);
        if (classFilter) setClassFilter(classFilter);

        if (assignmentsSectionRef.current) {
            assignmentsSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
            setHighlightAssignments(true);
            setTimeout(() => setHighlightAssignments(false), 1500);
        }
    };

    const handleNotificationClick = async (item: PopoverNotificationItem) => {
        if (!item.original) return;

        // Mark as read in backend
        if (!item.isRead) {
            await handleMarkBackendNotificationRead(item.original.id);
        }

        const dest = getNotificationDefaultDestination(item.original);
        // Teacher currently only has dashboard/classes tabs, but this prepares for more
        if (dest === 'classes') {
            setActiveTab('classes');
        } else {
            setActiveTab('dashboard');
        }

        // Drill down logic from context
        const context = item.original.context;
        if (context) {
            if (context.statusFilter || context.classId) {
                handleDrillDown({
                    statusFilter: context.statusFilter,
                    classFilter: context.classId // Assuming classId matches className for this demo
                });
            }
        }
    };

    // ── UI state ──
    const [filter, setFilter] = useState('Weekly');
    const [perfTab, setPerfTab] = useState('Classes');
    const [selectedItem, setSelectedItem] = useState<Record<string, unknown> | null>(null);
    const [generatorPrefill, setGeneratorPrefill] = useState<Partial<PracticeGeneratorForm> | undefined>(undefined);
    const [showPracticeGeneratorDrawer, setShowPracticeGeneratorDrawer] = useState(false);
    const [activeTab, setActiveTab] = useState<'dashboard' | 'classes' | 'classroom' | 'assignments' | 'settings' | 'library'>(() => {
        if (forcedClassroomMode) return 'classroom';
        if (props.activeTab === 'classes') return 'classes';
        if (props.activeTab === 'assignments') return 'assignments';
        if (props.activeTab === 'work') return 'dashboard'; // 'work' maps to dashboard for now
        return 'dashboard';
    });

    // Synchronize activeTab state when prop changes (e.g. from browser back/forward navigation)
    useEffect(() => {
        if (props.activeTab === 'classes') {
            setActiveTab('classes');
        } else if (props.activeTab === 'assignments') {
            setActiveTab('assignments');
        } else if (props.activeTab === 'dashboard' || props.activeTab === 'work') {
            setActiveTab('dashboard');
        }

        // Deep linking hash synchronization is only valid on dashboard-like routes.
        if (canUseDashboardHashSections) {
            if (hash === '#practice') {
                setActiveTab('dashboard');
                setShowPracticeGeneratorDrawer(true);
            } else if (hash === '#reports') {
                setActiveTab('dashboard');
                setTimeout(() => {
                    document.getElementById('reports-section')?.scrollIntoView({ behavior: 'smooth' });
                }, 500);
            } else if (hash === '#resources') {
                setActiveTab('dashboard');
                setTimeout(() => {
                    document.getElementById('resources-section')?.scrollIntoView({ behavior: 'smooth' });
                }, 500);
            }
        }
    }, [props.activeTab, hash, canUseDashboardHashSections]);
    const [classroomActiveTab, setClassroomActiveTab] = useState<'stream' | 'classwork' | 'people' | 'grades'>(initialClassroomTab);
    const [classroomDraft, setClassroomDraft] = useState('');
    const [classroomComposerOpen, setClassroomComposerOpen] = useState(false);
    const [classroomComposerAIMode, setClassroomComposerAIMode] = useState(false);
    const [teacherAnnouncements, setTeacherAnnouncements] = useState<Array<{
        id: string;
        title: string;
        body: string;
        timestamp: string;
        kind: 'announcement';
    }>>([]);
    const [showCreateClass, setShowCreateClass] = useState(false);
    const [newClassName, setNewClassName] = useState('');
    const [newClassSubject, setNewClassSubject] = useState('');
    const [newClassSchedule, setNewClassSchedule] = useState('');
    const [createClassError, setCreateClassError] = useState<string | null>(null);
    const [creatingClass, setCreatingClass] = useState(false);

    // ── Welcome strip state (persisted via localStorage) ──
    const WELCOME_KEY = 'elora_teacher_welcome_dismissed';
    const [welcomeDismissed, setWelcomeDismissed] = useState<boolean>(
        () => localStorage.getItem(WELCOME_KEY) === 'true'
    );
    const handleDismissWelcome = () => {
        setWelcomeDismissed(true);
        localStorage.setItem(WELCOME_KEY, 'true');
    };

    const handleCreateClass = async (e: React.FormEvent) => {
        e.preventDefault();
        setCreatingClass(true);
        setCreateClassError(null);
        try {
            await dataService.createTeacherClass(newClassName, newClassSubject, newClassSchedule);
            if (refetchTeacherClasses) {
                await refetchTeacherClasses();
            } else {
                window.dispatchEvent(new Event('elora_classes_updated'));
            }
            
            setShowCreateClass(false);
            setNewClassName('');
            setNewClassSubject('');
            setNewClassSchedule('');
        } catch (err: unknown) {
            setCreateClassError(err instanceof Error ? err.message : 'Failed to create class');
        } finally {
            setCreatingClass(false);
        }
    };

    // ── Review mode state ──
    const [reviewGamePack, setReviewGamePack] = useState<dataService.GamePack | null>(null);
    const [reviewQuestionIndex, setReviewQuestionIndex] = useState(0);

    // ── Assign pack state ──
    const [showAssignModal, setShowAssignModal] = useState(false);
    const [packToAssign, setPackToAssign] = useState<dataService.GamePack | null>(null);
    const [assignClassId, setAssignClassId] = useState('');
    const [assignPackId, setAssignPackId] = useState('');
    const [assignDueDate, setAssignDueDate] = useState('');
    const [assignDescription, setAssignDescription] = useState('');
    const [assigningError, setAssigningError] = useState<string | null>(null);
    const [assigning, setAssigning] = useState(false);

    // ── Targeted Practice flow (Milestone 2) ──
    const [insightAssignModalOpen, setInsightAssignModalOpen] = useState(false);
    const [reviewModalData, setReviewModalData] = useState<{assignmentId: string, studentId: string, studentName: string} | null>(null);
    const [insightToAssign, setInsightToAssign] = useState<dataService.TeacherInsight | null>(null);
    const [insightGeneratedPack, setInsightGeneratedPack] = useState<dataService.GamePack | null>(null);
    const [insightGenerating, setInsightGenerating] = useState(false);
    const [insightDueDate, setInsightDueDate] = useState('');
    const [insightAssigningError, setInsightAssigningError] = useState<string | null>(null);
    const [insightAssigning, setInsightAssigning] = useState(false);

    // ── Nudge student state ──
    const [nudgeModalOpen, setNudgeModalOpen] = useState(false);
    const [nudgeInsight, setNudgeInsight] = useState<dataService.TeacherInsight | null>(null);
    const [nudgeText, setNudgeText] = useState('');
    const [isSendingNudge, setIsSendingNudge] = useState(false);
    const [nudgeError, setNudgeError] = useState<string | null>(null);


    const handleNudgeClick = (insight: dataService.TeacherInsight) => {
        setNudgeInsight(insight);
        setNudgeModalOpen(true);
        setNudgeText('');
        setNudgeError(null);
    };

    const handleSendNudge = async () => {
        if (!nudgeInsight?.studentId || !nudgeText.trim()) return;

        setIsSendingNudge(true);
        setNudgeError(null);
        try {
            await dataService.sendTeacherNudge(nudgeInsight.studentId, nudgeText);
            setNudgeModalOpen(false);
            setNudgeInsight(null);
            setNudgeText('');
        } catch (err: unknown) {
            setNudgeError(err instanceof Error ? err.message : 'Failed to send nudge');
        } finally {
            setIsSendingNudge(false);
        }
    };

    // ── Generate practice prefill hook ──
    const handleGeneratePractice = withGate((insight: dataService.TeacherInsight) => {
        setGeneratorPrefill({
            topic: insight.topicTag || insight.assignmentTitle || 'Targeted Practice',
            level: insight.className || 'General'
        });
        setShowPracticeGeneratorDrawer(true);
    }, "generate AI practice modules");

    const handleTargetedPracticeClick = async (insight: dataService.TeacherInsight) => {
        setInsightToAssign(insight);
        setInsightAssignModalOpen(true);
        setInsightGenerating(true);
        setInsightAssigningError(null);
        setInsightGeneratedPack(null);

        try {
            const pack = await dataService.generateGamePack({
                topic: insight.topicTag || insight.assignmentTitle || 'Targeted Practice',
                level: insight.className || 'General',
                questionCount: 5,
                difficulty: 'mixed'
            });
            setInsightGeneratedPack(pack);
        } catch (err: unknown) {
            setInsightAssigningError(err instanceof Error ? err.message : 'Failed to generate practice pack.');
        } finally {
            setInsightGenerating(false);
        }
    };

    const handleInsightAssignSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!insightGeneratedPack || !insightToAssign || !insightDueDate) {
            setInsightAssigningError('Please select a due date.');
            return;
        }

        setInsightAssigning(true);
        setInsightAssigningError(null);
        try {
            // Find class ID from myClasses (using insight.className)
            const matchedClass = myClasses.find(c => c.name === insightToAssign.className);
            const classroomId = matchedClass ? matchedClass.id : (myClasses[0]?.id || '');
            if (!classroomId) {
                setInsightAssigningError('No valid class available to assign this recommendation to.');
                return;
            }

            await dataService.createTeacherAssignment({
                classId: classroomId,
                gamePackId: insightGeneratedPack.id,
                title: `${insightGeneratedPack.title} (Targeted)`,
                dueDate: insightDueDate,
                description: `Targeted practice for ${insightToAssign.studentName || 'class'}`
            });
            setInsightAssignModalOpen(false);
            setInsightToAssign(null);

            // Refresh counts and dashboard
            const [a] = await Promise.all([
                dataService.getUpcomingAssignments(),
                refetchTeacherClasses()
            ]);
            setUpcomingAssignments(
                a.map((asgn) => ({
                    id: asgn.id,
                    title: asgn.title,
                    class: asgn.className,
                    due: asgn.dueDate
                        ? new Date(asgn.dueDate).toLocaleDateString()
                        : asgn.statusLabel ?? asgn.status ?? '',
                    status: asgn.statusLabel ?? asgn.status ?? 'Scheduled',
                    submitted: 0,
                    total: 0,
                }))
            );
        } catch (err: unknown) {
            setInsightAssigningError(err instanceof Error ? err.message : 'Failed to assign practice');
        } finally {
            setInsightAssigning(false);
        }
    };

    const handleAssignClick = withGate((pack: dataService.GamePack) => {
        setPackToAssign(pack);
        setAssignPackId(pack.id);
        setShowAssignModal(true);
        setAssignClassId('');
        setAssignDueDate('');
        setAssignDescription('');
        setAssigningError(null);
    }, "assign learning content");

    const handleAssignToClassClick = (classroomId: string) => {
        setPackToAssign(null);
        setAssignPackId('');
        setAssignClassId(classroomId);
        setShowAssignModal(true);
        setAssignDueDate('');
        setAssignDescription('');
        setAssigningError(null);
    };

    const handleViewRosterClick = (classroomId: string) => {
        setSelectedClassroomId(classroomId);
        setClassroomActiveTab('people');
        setActiveTab('classroom');
    };

    const handleAssignSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const finalPackId = packToAssign?.id || assignPackId;
        const finalPackTitle = packToAssign?.title || availablePacks.find(p => p.id === assignPackId)?.title || 'Assignment';

        if (!finalPackId || !assignClassId || !assignDueDate) {
            setAssigningError('Please select a game pack, a class, and a due date.');
            return;
        }

        setAssigning(true);
        setAssigningError(null);
        try {
            await dataService.createTeacherAssignment({
                classId: assignClassId,
                gamePackId: finalPackId,
                title: finalPackTitle,
                dueDate: assignDueDate,
                description: assignDescription,
                ...(packToAssign?.questions?.length ? { questions: packToAssign.questions } : {}),
            });
            setShowAssignModal(false);
            setPackToAssign(null);

            // Refresh counts and dashboard
            const [a] = await Promise.all([
                dataService.getUpcomingAssignments(),
                refetchTeacherClasses(),
            ]);

            setUpcomingAssignments(
                a.map((asgn) => ({
                    id: asgn.id,
                    title: asgn.title,
                    class: asgn.className,
                    due: asgn.dueDate
                        ? new Date(asgn.dueDate).toLocaleDateString()
                        : asgn.statusLabel ?? asgn.status ?? '',
                    status: asgn.statusLabel ?? asgn.status ?? 'Scheduled',
                    submitted: 0,
                    total: 0,
                }))
            );
        } catch (err: unknown) {
            setAssigningError(err instanceof Error ? err.message : 'Failed to assign pack');
        } finally {
            setAssigning(false);
        }
    };

    useEffect(() => {
        let isMounted = true;

        const initializeDashboard = async () => {
            setLoading(true);
            setInsightsLoading(true);

            try {
                const [
                    analyticsData,
                    realInsights,
                    packs,
                    uInsights,
                    remediationData
                ] = await Promise.all([
                    dataService.getTeacherDashboardAnalytics(selectedClassroom?.id).catch(() => ({ upcomingAssignments: [] })),
                    dataService.getTeacherInsights().catch(() => []),
                    dataService.getAvailableGamePacks().catch(() => []),
                    dataService.getUserInsights().catch(() => []),
                    dataService.fetchRemediationBundles().catch(() => [])
                ]);

                if (!isMounted) return;

                setStats([]);
                
                // setMyClasses is managed by useTeacherClasses hooks
                setUpcomingAssignments((analyticsData.upcomingAssignments || []).map((a: any) => ({
                    id: a.id,
                    title: a.title,
                    class: a.className,
                    due: a.statusLabel,
                    status: a.status,
                    submitted: parseInt(a.count?.split(' / ')[0] || '0', 10),
                    total: parseInt(a.count?.split(' / ')[1] || '0', 10),
                    ...a
                })));
                setInsights(realInsights || []);

                setTeacherName(getUserGreetingName(currentUser, currentRole, fallbackName));
                
                setAvailablePacks(packs);
                setUserInsights(uInsights);
                setPendingBundles((remediationData as dataService.RemediationBundle[]).filter((b: dataService.RemediationBundle) => b.status === 'pending'));

                if (fetchEloraSuggestionRef.current) {
                    fetchEloraSuggestionRef.current(realInsights || [], (selectedClassroom ? [selectedClassroom] : rosterTeacherClasses) || []);
                }
            } catch (err) {
                console.warn("Failed to fetch real data from Supabase", err);
                if (!isMounted) return;
                setStats([]);
                // setMyClasses([]);
                setUpcomingAssignments([]);
                setInsights([]);
                setAvailablePacks([]);
            }

            if (isMounted) {
                setLoading(false);
                setInsightsLoading(false);
            }
            return;
        };

        // Expose fetchEloraSuggestion for the "Ask again" button.
        const fetchEloraSuggestion = async (
            insightData?: dataService.TeacherInsight[],
            classesData?: Array<Pick<dataService.TeacherClass, 'id' | 'name'>>
        ) => {
            if (!isMounted) return;
            setEloraStatus('loading');
            setEloraError(null);
            try {
                const fallbackClass = selectedClassroom ?? classesData?.[0];
                if (!fallbackClass || (insightData?.length ?? 0) === 0) {
                    if (!isMounted) return;
                    setEloraSuggestion({
                        kind: 'lesson_idea',
                        title: 'Add a class to unlock suggestions',
                        body: 'Once you have a class and some activity, I can suggest a practical next step for your teaching flow.',
                        suggestedTargets: ['your class'],
                        suggestedTopic: 'your classroom',
                    });
                    setEloraStatus('success');
                    return;
                }
                const firstClassId = fallbackClass.id;
                const firstClassName = fallbackClass.name;
                const dataToUse = insightData ?? [];
                const suggestion = await getClassSupportSuggestion(
                    firstClassId,
                    firstClassName,
                    dataToUse
                );
                if (!isMounted) return;
                setEloraSuggestion(suggestion);
                setEloraStatus('success');
            } catch (err: unknown) {
                if (!isMounted) return;
                setEloraError(err instanceof Error ? err.message : 'Unknown error');
                setEloraStatus('error');
            }
        };
        fetchEloraSuggestionRef.current = fetchEloraSuggestion;

        initializeDashboard();

        return () => {
            isMounted = false;
        };
    }, [isDemo, currentUser, navigate, rosterTeacherClasses]);

    // ── Map real class data → performance display shape ──
    const classPerformance = (myClasses || []).map((cls) => ({
        id: cls.id,
        name: cls.name,
        // Use real average score from backend if available, otherwise default to 0
        score: cls.averageScore ?? 0,
        // nextTopic gives us one topic; weakTopics stays empty until backend supplies more
        weakTopics: cls.nextTopic ? (cls.nextTopic.includes(',') ? cls.nextTopic.split(',').map(s => s.trim()) : [cls.nextTopic]) : [],
    }));

    // ── Computed Filtered Assignments ──
    const availableClasses = Array.from(new Set(upcomingAssignments.map(a => a.class))).filter(Boolean);
    const filteredAssignments = upcomingAssignments.filter(assignment => {
        const sFilter = statusFilter.toLowerCase();
        let matchesStatus = true;
        if (sFilter === 'needs_attention') {
            matchesStatus = ['needs attention', 'due tomorrow', 'warning'].includes(assignment.status.toLowerCase());
        } else if (sFilter === 'completed') {
            matchesStatus = ['completed', 'success'].includes(assignment.status.toLowerCase());
        } else if (sFilter === 'on_track') {
            matchesStatus = ['active', 'scheduled'].includes(assignment.status.toLowerCase());
        } else if (sFilter !== 'all') {
            matchesStatus = assignment.status.toLowerCase() === sFilter;
        }

        const matchesClass = classFilter === 'all' || assignment.class === classFilter;
        return matchesStatus && matchesClass;
    });

    const [reviewItems, setReviewItems] = useState<dataService.TeacherReviewWorkItem[]>([]);
    const [reviewLoading, setReviewLoading] = useState(false);
    const [reviewStatusFilter, setReviewStatusFilter] = useState<StatusFilterOption>('all');
    const [reviewTypeFilter, setReviewTypeFilter] = useState<TypeFilterOption>('all');
    const [reviewClassFilter, setReviewClassFilter] = useState<string | null>(null);
    const [reviewSearchQuery, setReviewSearchQuery] = useState('');
    
    const [isReviewFilterMenuOpen, setIsReviewFilterMenuOpen] = useState(false);

    useEffect(() => {
        if (activeTab !== 'assignments' && isReviewFilterMenuOpen) {
            setIsReviewFilterMenuOpen(false);
        }
    }, [activeTab, isReviewFilterMenuOpen]);

    useEffect(() => {
        if (activeTab !== 'assignments') return;

        let cancelled = false;
        const loadReviewItems = async () => {
            setReviewLoading(true);
            try {
                const items = await dataService.getTeacherReviewWorkItemsMock();
                if (!cancelled) {
                    setReviewItems(items);
                }
            } catch (err) {
                console.error('Failed to load teacher review items', err);
                if (!cancelled) {
                    setReviewItems([]);
                }
            } finally {
                if (!cancelled) {
                    setReviewLoading(false);
                }
            }
        };

        void loadReviewItems();

        return () => {
            cancelled = true;
        };
    }, [activeTab]);

    const reviewClasses = React.useMemo(() => Array.from(new Set((reviewItems || []).map((item) => item.className))), [reviewItems]);
    const normalizedReviewSearch = reviewSearchQuery.trim().toLowerCase();
    const filteredReviewItems = React.useMemo(() => {
        return reviewItems.filter((item) => {
            const classMatch = reviewClassFilter === null || reviewClassFilter === 'all' || item.className === reviewClassFilter;
            const typeMatch = reviewTypeFilter === 'all' || (reviewTypeFilter === 'mission' && (item.type as string) === 'mission') || (reviewTypeFilter === 'standard' && (item.type as string) !== 'mission');
            
            let statusCategory = 'active';
            if (item.needsAttention) {
                statusCategory = 'overdue';
            } else {
                const statusStr = String(item.statusLabel || '').toLowerCase();
                if (statusStr.includes('completed') || statusStr.includes('done')) statusCategory = 'completed';
                else if (statusStr.includes('overdue')) statusCategory = 'overdue';
                else if (statusStr.includes('due soon')) statusCategory = 'due_soon';
                else {
                    const dueDate = item.dueDate ? new Date(item.dueDate).getTime() : Number.POSITIVE_INFINITY;
                    if (dueDate < Date.now()) statusCategory = 'overdue';
                    else if (dueDate <= Date.now() + (48 * 60 * 60 * 1000)) statusCategory = 'due_soon';
                }
            }

            const statusMatch = reviewStatusFilter === 'all' || statusCategory === reviewStatusFilter;
            
            const searchMatch = normalizedReviewSearch === '' || [
                item.title,
                item.className,
                item.topic,
                item.statusLabel,
                item.type,
                item.dueDate ? new Date(item.dueDate).toLocaleDateString() : ''
            ].some((value) => String(value || '').toLowerCase().includes(normalizedReviewSearch));

            return statusMatch && classMatch && typeMatch && searchMatch;
        });
    }, [reviewItems, reviewStatusFilter, reviewTypeFilter, reviewClassFilter, reviewSearchQuery]);

    const reviewLifecycleCounts = React.useMemo(() => {
        const active = reviewItems.filter((item) => item.status !== 'completed').length;
        const attention = reviewItems.filter((item) => item.status === 'overdue' || item.needsAttention).length;
        const closed = reviewItems.filter((item) => item.status === 'completed').length;

        return {
            all: reviewItems.length,
            active,
            attention,
            closed,
        };
    }, [reviewItems]);

    const prioritizedReviewItems = React.useMemo(() => {
        const attentionItems = filteredReviewItems.filter((item) => item.status === 'overdue' || item.needsAttention);
        const otherItems = filteredReviewItems.filter((item) => !(item.status === 'overdue' || item.needsAttention));
        return [...attentionItems, ...otherItems];
    }, [filteredReviewItems]);

    // ── Derive honest metric cards from live backend metrics ──
    const classesTodayStat = React.useMemo(() => {
        if (metricsLoading) {
            return { label: 'Classes Today', value: '…', trendValue: 'Loading…', status: 'neutral' };
        }
        if (metricsError) {
            return { label: 'Classes Today', value: '—', trendValue: 'Data unavailable', status: 'warning' };
        }
        if (liveMetrics && !liveMetrics.hasClassesTodayScheduled) {
            return { label: 'Classes Today', value: '—', trendValue: 'Schedule data unavailable', status: 'neutral' };
        }
        const count = liveMetrics?.classesToday ?? 0;
        if (count > 0) {
            return { label: 'Classes Today', value: String(count), trendValue: `${count} session${count === 1 ? '' : 's'} scheduled`, status: 'neutral' };
        }
        return { label: 'Classes Today', value: '0', trendValue: 'No classes scheduled today', status: 'neutral' };
    }, [metricsLoading, metricsError, liveMetrics?.classesToday, liveMetrics?.hasClassesTodayScheduled]);

    const studentsStat = React.useMemo(() => {
        if (metricsLoading) {
            return { label: 'Active Students', value: '…', trendValue: 'Loading…', status: 'neutral' };
        }
        if (metricsError) {
            return { label: 'Active Students', value: '—', trendValue: 'Data unavailable', status: 'warning' };
        }
        const count = liveMetrics ? (liveMetrics.activeStudents ?? 0) : (selectedClassroom?.studentsCount ?? 0);
        if (count > 0) {
            return { label: 'Active Students', value: String(count), trendValue: `${count} enrolled student${count === 1 ? '' : 's'}`, status: 'neutral' };
        }
        return { label: 'Active Students', value: '0', trendValue: 'No active students yet', status: 'neutral' };
    }, [metricsLoading, metricsError, liveMetrics?.activeStudents, selectedClassroom?.studentsCount]);

    const gradingStat = React.useMemo(() => {
        if (metricsLoading) {
            return { label: 'Pending Grading', value: '…', trendValue: 'Loading…', status: 'neutral' };
        }
        if (metricsError) {
            return { label: 'Pending Grading', value: '—', trendValue: 'Data unavailable', status: 'warning' };
        }
        const pending = liveMetrics?.pendingGrading ?? 0;
        if (pending > 0) {
            return { label: 'Pending Grading', value: String(pending), trendValue: `${pending} submission${pending === 1 ? '' : 's'} to review`, status: 'warning' };
        }
        return { label: 'Pending Grading', value: '0', trendValue: 'No pending grading', status: 'neutral' };
    }, [metricsLoading, metricsError, liveMetrics?.pendingGrading]);

    const avgScoreStat = React.useMemo(() => {
        if (metricsLoading) {
            return { label: 'Average Score', value: '…', trendValue: 'Loading…', status: 'neutral' };
        }
        if (metricsError) {
            return { label: 'Average Score', value: '—', trendValue: 'Data unavailable', status: 'warning' };
        }
        const avg = liveMetrics?.averageScore;
        if (typeof avg === 'number' && !isNaN(avg)) {
            return { label: 'Average Score', value: `${Math.round(avg)}%`, trendValue: 'Based on graded work', status: 'neutral' };
        }
        return { label: 'Average Score', value: '—', trendValue: 'No scores yet', status: 'neutral' };
    }, [metricsLoading, metricsError, liveMetrics?.averageScore]);

    // ── Derive Class Health with authoritative classroom identity ──
    const classHealth = React.useMemo(() => {
        const currentClass = selectedClassroom ?? myClasses[0] ?? null;
        if (!currentClass) return null;

        const classInsights = insights.filter((i) => i.className === currentClass.name);

        let studentsNeedingSupport = 0;
        let supportInitials: string[] = [];
        let topStruggleTopic: string | null = null;
        let topStruggleDetail: string | null = null;

        if (liveMetrics) {
            studentsNeedingSupport = liveMetrics.studentsNeedingSupport || 0;
            supportInitials = liveMetrics.supportInitials || [];
            topStruggleTopic = liveMetrics.topStruggleTopic || null;
            topStruggleDetail = liveMetrics.topStruggleDetail || null;
        } else {
            const supportNames: string[] = Array.from(
                new Set<string>(
                    classInsights
                        .map((i) => i.studentName)
                        .filter((name): name is string => typeof name === 'string' && name.trim().length > 0)
                )
            );
            studentsNeedingSupport = supportNames.length;
            supportInitials = supportNames
                .slice(0, 2)
                .map((name) =>
                    name
                        .split(' ')
                        .map((part) => part[0])
                        .join('')
                        .slice(0, 2)
                        .toUpperCase()
                );

            const topics = classInsights.filter((i) => i.topicTag).map((i) => i.topicTag as string);
            const focusInsight = userInsights.find((i) => i.key === 'dashboard_focus');

            if (focusInsight) {
                topStruggleTopic = focusInsight.value;
            } else if (topics.length > 0) {
                const counts = topics.reduce((acc, topic) => {
                    acc[topic] = (acc[topic] || 0) + 1;
                    return acc;
                }, {} as Record<string, number>);
                topStruggleTopic = Object.entries(counts).sort((a, b) => (b[1] as number) - (a[1] as number))[0][0];
            }
        }

        const activeStudents = liveMetrics ? (liveMetrics.activeStudents ?? 0) : (currentClass.studentsCount ?? 0);

        let status: 'At risk' | 'Stable' | 'Improving' = 'Stable';
        const lowScoreCount = classInsights.filter((i) => i.type === 'low_scores').length;

        if (lowScoreCount >= 1 || studentsNeedingSupport >= 3) {
            status = 'At risk';
        } else if (lowScoreCount === 0 && studentsNeedingSupport === 0 && (liveMetrics?.averageScore ?? 0) >= 80) {
            status = 'Improving';
        } else {
            status = 'Stable';
        }

        return {
            classId: currentClass.id,
            className: currentClass.name,
            status,
            studentsNeedingSupport,
            topStruggleTopic,
            topStruggleDetail,
            supportInitials,
            activeStudents,
            hasActivity: liveMetrics ? liveMetrics.hasActivity : (activeStudents > 0),
            statusMessage: liveMetrics ? liveMetrics.statusMessage : null,
        };
    }, [selectedClassroom, myClasses, insights, userInsights, liveMetrics]);

    useEffect(() => {
        if (isCreateModalOpen) {
            if (!createTargetClass || createTargetClass === 'Chemistry 101' || !myClasses.some(c => c.name === createTargetClass)) {
                const defaultClass = selectedClassroom?.name || myClasses[0]?.name || '';
                if (defaultClass) {
                    setCreateTargetClass(defaultClass);
                }
            }
        }
    }, [isCreateModalOpen, selectedClassroom, myClasses]);

    const selectedClassroomInsights = React.useMemo(() => {
        if (!selectedClassroom) return [] as dataService.TeacherInsight[];
        return insights.filter((insight) => insight.className === selectedClassroom.name);
    }, [insights, selectedClassroom]);

    const selectedClassroomUpcoming = React.useMemo(() => {
        if (!selectedClassroom) return [] as typeof upcomingAssignments;
        return upcomingAssignments
            .filter((assignment) => assignment.class === selectedClassroom.name)
            .slice(0, 4);
    }, [selectedClassroom, upcomingAssignments]);

    const [classroomMockBundle, setClassroomMockBundle] = useState<dataService.ClassroomMockBundle>({
        streamItems: [],
        assignments: [],
        practices: [],
        people: [],
    });

    useEffect(() => {
        let cancelled = false;

        const loadClassroomMock = async () => {
            const bundle = await dataService.getTeacherClassroomMockData(selectedClassroom?.id);
            if (!cancelled) {
                setClassroomMockBundle(bundle);
            }
        };

        void loadClassroomMock();

        return () => {
            cancelled = true;
        };
    }, [selectedClassroom?.id]);

    // ── Live assignments for the selected class (real DB) ────────────────────────
    useEffect(() => {
        if (!selectedClassroom?.id) {
            setLiveClassAssignments([]);
            return;
        }
        let cancelled = false;
        dataService.getAssignmentsByClassId(selectedClassroom.id).then((rows) => {
            if (!cancelled) setLiveClassAssignments(rows);
        });
        return () => { cancelled = true; };
    }, [selectedClassroom?.id]);


    const selectedClassroomWithPeople = React.useMemo(() => {
        if (!selectedClassroom) return selectedClassroom;
        return {
            ...selectedClassroom,
            students: classroomMockBundle.people.filter((person) => person.role === 'student'),
        };
    }, [selectedClassroom, classroomMockBundle.people]);

    const handlePostClassroomAnnouncement = withGate(() => {
        const trimmedDraft = classroomDraft.trim();
        if (!trimmedDraft) return;

        setTeacherAnnouncements((previous) => [
            {
                id: `announcement-${Date.now()}`,
                title: 'Announcement',
                body: trimmedDraft,
                timestamp: 'Just now',
                kind: 'announcement',
            },
            ...previous,
        ]);
        setClassroomDraft('');
        setClassroomComposerOpen(false);
    }, "post classroom announcements");

    const classroomFeedCards = React.useMemo(() => {
        const announcementCards = (teacherAnnouncements || []).map((item) => ({
            id: item.id,
            title: item.title,
            body: item.body,
            meta: item.timestamp,
            tone: 'announcement' as const,
        }));

        const insightCards = (selectedClassroomInsights || []).slice(0, 3).map((insight, index) => ({
            id: `${insight.id}-${index}`,
            title: insight.studentName ? `${insight.studentName} needs support` : 'Class insight',
            body: insight.detail || insight.topicTag || 'Teacher insight',
            meta: insight.topicTag || insight.type,
            tone: insight.type === 'needs_attention' ? ('alert' as const) : ('info' as const),
        }));

        const upcomingCards = (selectedClassroomUpcoming || []).slice(0, 2).map((assignment) => ({
            id: assignment.id,
            title: assignment.title,
            body: assignment.due && assignment.due.toLowerCase().includes('overdue') ? assignment.due : `Due ${assignment.due || assignment.status}`,
            meta: assignment.status,
            tone: assignment.status === 'needs attention' || assignment.status === 'warning' ? ('alert' as const) : ('info' as const),
        }));

        return [...announcementCards, ...insightCards, ...upcomingCards].slice(0, 6);
    }, [selectedClassroomInsights, selectedClassroomUpcoming, teacherAnnouncements]);

    useEffect(() => {
        if (activeTab !== 'classroom' || myClasses.length === 0) return;

        const classroomExists = selectedClassroomId ? myClasses.some((cls) => cls.id === selectedClassroomId) : false;
        if (!classroomExists) {
            setSelectedClassroomId(myClasses[0].id);
        }
    }, [activeTab, myClasses, selectedClassroomId]);

    // ── Guard: show dev shortcut if auth was bypassed (skip in demo mode) ──
    // Only shows in DEV mode; in PROD this is effectively handled by ProtectedRoute.
    if (!isVerified && !isDemo && import.meta.env.DEV) {
        return (
            <div className="min-h-screen w-full bg-[#28193D] flex flex-col items-center justify-center p-4">
                <DevShortcut />
            </div>
        );
    }

    // ── Initials for avatar ──
    const initials = teacherName
        .split(' ')
        .map((w) => w[0])
        .join('')
        .slice(0, 2)
        .toUpperCase() || 'T';

    if (reviewGamePack) {
        const question = reviewGamePack.questions[reviewQuestionIndex];
        const totalQuestions = reviewGamePack.questions.length;

        return (
            <RoleQuizGame
                role="teacher"
                mode="review"
                gameTitle={reviewGamePack.title}
                topicLabel={reviewGamePack.topic}
                totalQuestions={totalQuestions}
                currentQuestionIndex={reviewQuestionIndex}
                score={0} // Not really applicable when Teacher is just reviewing
                maxScore={totalQuestions}
                livesLeft={3}
                question={{
                    text: question.prompt,
                    choices: question.options,
                    // In review mode for teacher, just select the right answer visually
                    selectedIndex: question.correctIndex,
                    correctIndex: question.correctIndex,
                    explanation: question.explanation || 'This is the explanation provided when you generated the game.'
                }}
                status="finished"
                onSelectChoice={() => { }}
                onCheckAnswer={() => { }}
                onNextQuestion={() => {
                    setReviewQuestionIndex(prev => Math.min(prev + 1, totalQuestions - 1));
                }}
                onPrevQuestion={() => {
                    setReviewQuestionIndex(prev => Math.max(prev - 1, 0));
                }}
                onQuit={() => {
                    setReviewGamePack(null);
                    setReviewQuestionIndex(0);
                }}
            />
        );
    }
    const handleViewAssignment = (id: string, initialData?: any) => {
        setSelectedAssignmentId(id);
        setSelectedAssignmentData(initialData || null);
    };

    return (
        <div className="flex h-screen w-full bg-slate-50 overflow-hidden font-sans text-slate-900">
            {/* Demo banner & Role Switcher – only shown in demo mode */}
            {!embeddedInShell && isDemo && (
                <>
                    <DemoBanner />
                </>
            )}
                {/* Mobile Sidebar */}
                <div className={`fixed inset-0 z-50 transition-opacity duration-300 md:hidden ${isMobileMenuOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}>
                    <div 
                        className={`absolute inset-0 bg-slate-900/60 backdrop-blur-sm transition-opacity duration-300 ${isMobileMenuOpen ? 'opacity-100' : 'opacity-0'}`}
                        onClick={() => setIsMobileMenuOpen(false)}
                    />
                    
                    <aside className={`absolute top-0 left-0 bottom-0 w-72 bg-teal-900 text-teal-50 shadow-2xl transition-transform duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] ${isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full'}`}>
                        <div className="flex flex-col h-full">
                            <div className="p-6 pb-2 border-b border-teal-800/50 bg-teal-950/20">
                                <Link to="/" onClick={() => setIsMobileMenuOpen(false)} className="inline-block">
                                    <EloraLogo className="w-8 h-8 text-white drop-shadow-sm transition-transform hover:scale-105" />
                                </Link>
                            </div>

                            <nav className="flex-1 overflow-y-auto p-4 space-y-1">
                                {/* ... */}
                            </nav>
                            
                            <div className="p-4 border-t border-teal-800/50 bg-teal-950/20">
                                <button
                                    onClick={() => setIsSignOutOpen(true)}
                                    className="flex w-full items-center justify-center gap-3 px-4 py-3 rounded-xl text-sm font-medium text-teal-100 hover:bg-teal-800/50 hover:text-white transition-colors"
                                >
                                    <LogOut size={18} />
                                    Sign out
                                </button>
                            </div>
                        </div>
                    </aside>
                </div>
                
                <SignOutModal isOpen={isSignOutOpen} onClose={() => setIsSignOutOpen(false)} />

                {/* ── Sidebar ── */}
                {!embeddedInShell && (
                    <div className="flex-none h-full">
                        <aside
                            className={`${sidebarTheme.asideBg} ${sidebarTheme.text} flex flex-col h-full fixed inset-y-0 left-0 z-40 md:translate-x-0 transition-all transition-colors duration-300 ease-in-out ${isSidebarOpen ? 'w-64' : 'w-20'} ${isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full'} md:flex shrink-0 shadow-xl`}
                        >
                    {/* Logo & Close toggle */}
                    <div className={`h-24 flex items-center border-b ${sidebarTheme.headerBorder} px-8 ${isSidebarOpen ? 'justify-between' : 'justify-center'}`}>
                        <Link to="/" className="flex items-center text-slate-900 hover:text-slate-950 transition-colors overflow-hidden shrink-0">
                            <EloraLogo className="w-10 h-10 text-current drop-shadow-sm transition-transform hover:scale-105" withWordmark={isSidebarOpen} />
                        </Link>

                        {/* Mobile close toggle */}
                        <button
                            onClick={() => setIsMobileMenuOpen(false)}
                            className="md:hidden p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-all"
                            title="Close menu"
                        >
                            <X size={22} />
                        </button>

                        {/* Desktop collapse toggle */}
                        {isSidebarOpen && (
                            <button
                                onClick={() => setIsSidebarOpen(false)}
                                className="hidden md:flex items-center justify-center p-2.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                                title="Collapse sidebar"
                            >
                                <PanelLeftClose size={20} />
                            </button>
                        )}
                    </div>

                    {/* Nav */}
                    <nav className="flex-1 px-4 py-6 space-y-1.5 overflow-y-auto">
                        <NavItem
                            icon={<LayoutDashboard size={20} />}
                            label="Dashboard"
                            active={activeTab === 'dashboard' && !hash}
                            onClick={() => {
                                setIsMobileMenuOpen(false);
                                navigate(isDemo ? '/teacher/demo' : '/teacher/dashboard');
                                setActiveTab('dashboard');
                                setShowPracticeGeneratorDrawer(false);
                            }}
                            collapsed={!isSidebarOpen}
                            theme={sidebarTheme}
                        />
                        <NavItem
                            icon={<BookOpen size={20} />}
                            label="My Classes"
                            active={activeTab === 'classes'}
                            onClick={() => {
                                setIsMobileMenuOpen(false);
                                navigate(isDemo ? '/teacher/demo/classes' : '/teacher/classes');
                                setActiveTab('classes');
                                setShowPracticeGeneratorDrawer(false);
                            }}
                            collapsed={!isSidebarOpen}
                            theme={sidebarTheme}
                        />
                        <NavItem
                            icon={<FileText size={20} />}
                            label="Assignments"
                            active={activeTab === 'assignments'}
                            onClick={() => {
                                setIsMobileMenuOpen(false);
                                navigate(isDemo ? '/teacher/demo/assignments' : '/teacher/assignments');
                                setActiveTab('assignments');
                                setShowPracticeGeneratorDrawer(false);
                            }}
                            collapsed={!isSidebarOpen}
                            theme={sidebarTheme}
                        />
                        {!isDemo && (
                            <NavItem
                                icon={<Sparkles size={20} />}
                                label="Copilot"
                                onClick={() => {
                                    setIsMobileMenuOpen(false);
                                    navigate('/teacher/copilot', {
                                        state: {
                                            source: selectedClassroomId ? 'teacher-class-context' : 'teacher-overview-context',
                                            preferredClassId: selectedClassroomId ?? null,
                                            contextMode: selectedClassroomId ? 'class' : 'all-classes',
                                        }
                                    });
                                    setShowPracticeGeneratorDrawer(false);
                                }}
                                theme={sidebarTheme}
                                collapsed={!isSidebarOpen}
                            />
                        )}
                        {!isDemo && (
                            <NavItem
                                icon={<TrendingUp size={20} />}
                                label="Reports"
                                active={activeTab === 'dashboard' && hash === '#reports'}
                                onClick={() => {
                                    setIsMobileMenuOpen(false);
                                    navigate('/teacher/dashboard#reports');
                                    setActiveTab('dashboard');
                                    setShowPracticeGeneratorDrawer(false);
                                    setTimeout(() => {
                                        document.getElementById('reports-section')?.scrollIntoView({ behavior: 'smooth' });
                                    }, 100);
                                }}
                                collapsed={!isSidebarOpen}
                                theme={sidebarTheme}
                            />
                        )}
                        {/* <NavItem icon={<Users size={20} />} label="Students" collapsed={!isSidebarOpen} theme={sidebarTheme} /> */}
                    </nav>

                    {/* Footer cluster */}
                    <div className="mt-auto px-4 pt-5 pb-4 border-t border-teal-800/50 space-y-1.5">
                        {!isSidebarOpen && (
                            <button
                                onClick={() => setIsSidebarOpen(true)}
                                className="flex items-center justify-center w-full p-2.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors mb-2"
                                title="Open sidebar"
                            >
                                <PanelLeftOpen size={20} />
                            </button>
                        )}
                        <NavItem
                            icon={<MonitorPlay size={20} />}
                            label="Library"
                            active={activeTab === 'library'}
                            onClick={() => {
                                setIsMobileMenuOpen(false);
                                navigate(isDemo ? '/teacher/demo/library' : '/teacher/library');
                                setActiveTab('library');
                                setShowPracticeGeneratorDrawer(false);
                            }}
                            collapsed={!isSidebarOpen}
                            theme={sidebarTheme}
                        />
                        <NavItem
                            icon={<Settings size={20} />}
                            label="Settings"
                            active={activeTab === 'settings'}
                            onClick={() => {
                                navigate(isDemo ? '/teacher/demo/settings' : '/teacher/settings');
                                setActiveTab('settings');
                            }}
                            collapsed={!isSidebarOpen}
                            theme={sidebarTheme}
                            className={isSidebarOpen ? "justify-center" : ""}
                        />
                        <button
                            onClick={() => setIsSignOutOpen(true)}
                            className={`flex w-full items-center justify-center gap-3 px-4 py-3 rounded-xl text-sm font-medium text-teal-100 hover:bg-teal-800/50 hover:text-white transition-colors`}
                            title={!isSidebarOpen ? "Sign out" : undefined}
                        >
                            <LogOut size={20} className="shrink-0" />
                            {isSidebarOpen && <span className="whitespace-nowrap">Sign out</span>}
                        </button>
                    </div>
                </aside>
                </div>)}

                {/* MAIN CONTENT AREA - Handles the Y-axis scroll */}
                <main className="flex-1 h-full overflow-y-auto relative scroll-smooth bg-[#F8FAFC]">
                    <div className="w-full min-h-full pb-32">
                    {!embeddedInShell && (
                        <DashboardHeader
                            role="teacher"
                            displayName={displayName}
                            roleLabel="TEACHER"
                            avatarInitials={initials}
                            onMobileMenuToggle={() => setIsMobileMenuOpen(true)}
                            searchPlaceholder="Search classes..."
                            notificationsNode={
                                <NotificationsPopover
                                    items={
                                        notifications
                                            .slice(0, 10)
                                            .map(n => ({
                                                id: n.id,
                                                title: n.title,
                                                message: n.message,
                                                time: (() => {
                                                    const diffMs = Date.now() - new Date(n.createdAt).getTime();
                                                    const mins = Math.floor(diffMs / 60_000);
                                                    if (mins < 60) return `${mins}m ago`;
                                                    const hrs = Math.floor(mins / 60);
                                                    if (hrs < 24) return `${hrs}h ago`;
                                                    return `${Math.floor(hrs / 24)}d ago`;
                                                })(),
                                                isRead: n.isRead,
                                                type: n.type,
                                                original: n
                                            }))
                                    }
                                    unreadCount={unreadCount}
                                    onMarkAllRead={handleMarkAllRead}
                                    onNotificationClick={handleNotificationClick}
                                    badgeColor="bg-orange-500"
                                    unreadDotColor="bg-orange-500"
                                    unreadBgColor="bg-orange-50/20"
                                    headerTextColor="text-teal-600"
                                    emptyMessage="No new notifications"
                                />
                            }
                        />
                    )}
                    <DashboardShell className="p-3 lg:p-4" contentClassName="space-y-4">

                        {/* ── Active View Content ── */}
                        {activeTab === 'dashboard' ? (
                            <div className="space-y-4">

                                        {/* ── [Row 0] Hero & Quick Pulse ── */}
                                        <div className="bg-[#2D6A6A] rounded-3xl px-5 md:px-6 py-5 md:py-6 relative overflow-hidden shadow-lg border border-[#2D6A6A] min-h-[180px]">
                                            <div className="absolute top-0 right-0 w-[400px] h-[400px] bg-white/5 rounded-full -translate-y-1/2 translate-x-1/4 blur-3xl opacity-40" />
                                            <div className="absolute bottom-0 left-0 w-48 h-48 bg-teal-400/10 rounded-full translate-y-1/2 -translate-x-1/4 blur-2xl opacity-40" />

                                    <div className="relative z-10 flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between h-full">
                                        <div className="min-w-0">
                                            {(() => {
                                                const briefing = getDailyBriefing('teacher', displayName);
                                                return (
                                                    <>
                                                        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[10px] font-semibold bg-white/10 text-white/90 mb-2 border border-white/20 uppercase tracking-[0.2em] w-fit">
                                                            <Users size={12} className="text-teal-200" />
                                                            <span>{briefing.badge}</span>
                                                        </div>
                                                        <DashboardGreeting 
                                                            title={briefing.title}
                                                            displayName={displayName}
                                                            subtext={briefing.subtitle}
                                                            subtextClass="text-teal-100 max-w-2xl leading-snug"
                                                            className="mb-0"
                                                        />
                                                    </>
                                                );
                                            })()}
                                        </div>

                                        <div className="shrink-0 flex items-center gap-3 flex-nowrap md:self-end">
                                            <button
                                                onClick={() => setIsCreateModalOpen(true)}
                                                className="px-4 py-2 bg-teal-500 text-white border border-teal-400 rounded-xl font-semibold text-sm shadow-md hover:bg-teal-600 hover:shadow-lg hover:scale-[1.02] active:scale-95 transition-all inline-flex items-center gap-2 cursor-pointer"
                                            >
                                                <Plus size={16} />
                                                Create Assignment
                                            </button>
                                            <button
                                                onClick={() => {
                                                    navigate(isDemo ? '/teacher/demo/classes' : '/teacher/classes');
                                                    setActiveTab('classes');
                                                }}
                                                className="px-4 py-2 bg-white/10 text-white border border-white/20 rounded-xl font-semibold text-sm hover:bg-white/20 active:scale-95 transition-all backdrop-blur-md inline-flex items-center gap-2 cursor-pointer"
                                            >
                                                <BookOpen size={16} />
                                                Manage Classes
                                            </button>
                                        </div>
                                    </div>
                                </div>

                                {/* Relocated welcome banner (secondary weight) */}
                                {!welcomeDismissed && !isDemo && isVerified && currentUser && (
                                    <DashboardCard variant="canonical" bodyClassName="px-4 py-2.5">
                                        <div className="flex items-start justify-between gap-4">
                                            <div className="min-w-0">
                                                <h3 className="text-sm font-semibold text-slate-800">Welcome to Elora</h3>
                                                <p className="mt-1 text-xs text-slate-600">
                                                    To get the most out of your dashboard, start with one of these quick steps.
                                                </p>
                                            </div>
                                            <button
                                                onClick={handleDismissWelcome}
                                                aria-label="Dismiss welcome strip"
                                                className="shrink-0 text-xs font-semibold text-slate-500 hover:text-slate-700 transition-colors"
                                                title="Dismiss welcome"
                                            >
                                                Dismiss
                                            </button>
                                        </div>
                                    </DashboardCard>
                                )}

                                {/* Tier 2: Compact snapshot */}
                                <TeacherMetricsCards
                                    classHealth={classHealth}
                                    loading={loading}
                                    insightsLoading={insightsLoading}
                                    handleDrillDown={handleDrillDown}
                                    stats={{ classesTodayStat, studentsStat, gradingStat, avgScoreStat }}
                                    StatCard={StatCard}
                                    selectedClassroomId={selectedClassroomId || selectedClassroom?.id}
                                />

                                {/* Error banner */}
                                {error && (
                                    <div className="mb-6">
                                        <SectionError
                                            message="We couldn't load your dashboard data. Please try again."
                                            onRetry={() => window.location.reload()}
                                        />
                                    </div>
                                )}

                                {/* Two-column layout (reorganized: time-sensitive left, reference right) */}
                                <div id="reports-section" className="grid grid-cols-1 xl:grid-cols-4 gap-4">

                                    {/* ── Left column (wider): Time-sensitive items ── */}
                                    <div className="xl:col-span-2 flex flex-col gap-4">

                                        {/* Upcoming Assignments */}
                                        <UpcomingAssignmentsTable
                                            assignmentsSectionRef={assignmentsSectionRef}
                                            highlightAssignments={highlightAssignments}
                                            upcomingAssignments={upcomingAssignments}
                                            setIsCreateModalOpen={setIsCreateModalOpen}
                                            statusFilter={statusFilter}
                                            setStatusFilter={setStatusFilter}
                                            classFilter={classFilter}
                                            setClassFilter={setClassFilter}
                                            availableClasses={availableClasses}
                                            loading={loading}
                                            assignments={assignments}
                                            filteredAssignments={filteredAssignments}
                                            handleViewAssignment={handleViewAssignment}
                                            navigate={navigate}
                                            isDemo={isDemo}
                                            setActiveTab={setActiveTab}
                                        />



                                        {/* ── Live Friction Alerts (Teacher Telemetry) ── */}
                                        <FrictionAlerts />

                                        {/* ── Needs Attention (live data) ── */}
                                        <DashboardCard variant="canonical" bodyClassName="p-3.5">
                                            <NeedsAttentionCard
                                                insights={insights.slice(0, 5)}
                                                loading={insightsLoading}
                                                error={insightsError}
                                                onInsightClick={(insight) => {
                                                    if (insight.assignmentId) {
                                                        handleViewAssignment(insight.assignmentId);
                                                    }
                                                }}
                                                onAssignPractice={handleGeneratePractice}
                                                onNudgeStudent={handleNudgeClick}
                                                onDrillDown={handleDrillDown}
                                                pendingBundles={pendingBundles}
                                                onDeployFocusCore={async (insight) => {
                                                    const bundle = pendingBundles.find(b => b.student_id === insight.studentId && b.concept_target === insight.topicTag);
                                                    if (bundle) {
                                                        try {
                                                            await dataService.dispatchRemediation(bundle.id);
                                                            setPendingBundles(prev => prev.filter(b => b.id !== bundle.id));
                                                            // Maybe show a toast or update local insight state
                                                        } catch (e) {
                                                            console.error('Failed to dispatch focus core:', e);
                                                        }
                                                    }
                                                }}
                                                generatePracticeLabel="Generate practice →"
                                                onRetry={() => {
                                                    setInsightsLoading(true);
                                                    setInsightsError(null);
                                                    // Force data refresh
                                                    setTimeout(() => {
                                                        refetchTeacherClasses();
                                                        setInsightsLoading(false);
                                                    }, 500);
                                                }}
                                            />
                                        </DashboardCard>

                                    </div>

                                    {/* ── Right column (narrower): Reference items ── */}
                                    <div className="xl:col-span-2 flex flex-col gap-6">

                                        {/* My Classes table */}
                                        <section className="bg-white dark:bg-[var(--elora-surface-main)] rounded-2xl border border-[#EAE7DD] dark:border-[var(--elora-border-subtle)] shadow-sm overflow-hidden transition-colors duration-300">
                                            <div className="p-5 lg:p-6 border-b border-[#EAE7DD] dark:border-[var(--elora-border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors duration-300">
                                                <h2 className="text-[18px] lg:text-[20px] font-semibold text-slate-900 dark:text-[var(--elora-text-strong)] tracking-tight transition-colors duration-300">
                                                    My Classes
                                                </h2>
                                                <div className="flex items-center gap-2 bg-[#FDFBF5] dark:bg-[var(--elora-surface-alt)] p-1 rounded-lg border border-[#EAE7DD] dark:border-[var(--elora-border-subtle)] transition-colors duration-300">
                                                    {['Weekly', 'Monthly', 'Overall'].map((f) => (
                                                        <button
                                                            key={f}
                                                            onClick={() => setFilter(f)}
                                                            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${filter === f
                                                                ? 'bg-white dark:bg-[var(--elora-surface-main)] text-slate-900 dark:text-[var(--elora-text-strong)] shadow-sm border border-[#EAE7DD] dark:border-[var(--elora-border-subtle)]'
                                                                : 'text-slate-500 dark:text-[var(--elora-text-muted)] hover:text-slate-700 dark:hover:text-[var(--elora-text-strong)]'
                                                                }`}
                                                        >
                                                            {f}
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                            {loading ? (
                                                <div className="px-6 py-4"><SectionSkeleton rows={3} /></div>
                                            ) : myClasses.length === 0 ? (
                                                <div className="px-6 py-2">
                                                    <SectionEmpty
                                                        headline="No classes yet"
                                                        detail="Create a class to get started, then share the join code with your students."
                                                    />
                                                </div>
                                            ) : (
                                                <div className="p-5 bg-[#FDFBF5]/30 dark:bg-transparent transition-colors duration-300">
                                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                        {(myClasses || []).map(cls => (
                                                            <ClassSummaryCard
                                                                key={cls.id}
                                                                role="teacher"
                                                                name={cls.name}
                                                                subject={cls.subject || 'Subject'}
                                                                themeColor="green" // to use emerald/teal gradient
                                                                progress={cls.progress}
                                                                onEnter={() => handleViewRosterClick(cls.id)}
                                                                metaPrimaryNode={
                                                                    <div className="flex flex-col gap-2">
                                                                        <div className="flex items-center gap-2 text-[13px] text-slate-600 font-medium">
                                                                            <Users size={16} className="text-teal-600" />
                                                                            <span>{cls.studentsCount} Students</span>
                                                                        </div>
                                                                        <div className="flex items-center gap-2 text-[13px] text-slate-600 font-medium">
                                                                            <FileText size={16} className="text-teal-600" />
                                                                            <span>{cls.activeAssignments || 0} Active Assignments</span>
                                                                        </div>
                                                                    </div>
                                                                }
                                                                metaSecondaryNode={
                                                                    <div className="flex items-center gap-1.5">
                                                                        <span>Code:</span>
                                                                        <span className="font-mono bg-slate-100 text-slate-700 font-semibold px-1.5 py-0.5 rounded tracking-wider truncate">
                                                                            {cls.joinCode || '...'}
                                                                        </span>
                                                                    </div>
                                                                }
                                                            />
                                                        ))}
                                                    </div>
                                                </div>
                                            )}
                                        </section>

                                        <DashboardCard
                                            variant="canonical"
                                            header={
                                                <div className="px-4 py-3">
                                                    <DashboardSectionHeader
                                                        title="What's new"
                                                        subtitle="Recent updates and product improvements"
                                                        variant="canonical"
                                                        className="mb-2"
                                                        badge={
                                                            <span className="text-[10px] font-semibold text-teal-600 bg-teal-50 px-2 py-0.5 rounded-full uppercase tracking-widest shrink-0">
                                                                Update
                                                            </span>
                                                        }
                                                        action={
                                                            <Link
                                                                to="/our-story"
                                                                className="text-sm font-semibold text-teal-600 hover:text-teal-700 hover:underline flex items-center gap-1 transition-all"
                                                            >
                                                                View Details
                                                            </Link>
                                                        }
                                                    />
                                                </div>
                                            }
                                            bodyClassName="px-4 py-3"
                                        >
                                            <p className="text-xs text-slate-600 font-medium">
                                                New: A calmer <span className="italic">Our Story</span> page and a smarter parent AI assistant experience.
                                            </p>
                                        </DashboardCard>



                                    </div>
                                </div>

                                {/* Composition Velocity metrics are now surfaced as inline Auth badges in the student results table above */}

                                {/* Quick Actions (below fold) - Removed per request */}

                                {/* AI Generation Panel (toggled) */}
                            </div>) : activeTab === 'classes' ? (
                                <div id="classes-section" className="flex flex-col gap-6">
                                    <div className="flex items-center justify-between mb-2">
                                        <h2 className="text-xl font-semibold text-slate-900 tracking-tight">Manage Classes</h2>
                                        <div className="flex items-center gap-3">
                                            {/* ── Google Classroom Sync ─────────────────────────────── */}
                                            <button
                                                type="button"
                                                onClick={handleGoogleClassroomSync}
                                                disabled={googleSyncStarting || isDemo || !currentUser?.id}
                                                aria-busy={googleSyncStarting}
                                                className="flex items-center gap-2 px-4 py-2 bg-white border border-[#68507B]/20 text-[#2B1B38] rounded-xl hover:bg-[#F5EEFF] transition-all font-medium shadow-sm text-sm disabled:opacity-50 disabled:cursor-not-allowed"
                                                title="Import your active Google Classroom courses"
                                            >
                                                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                                                    <path d="M12.24 10.285V14.4h6.806c-.275 1.765-2.056 5.174-6.806 5.174-4.095 0-7.439-3.389-7.439-7.574s3.345-7.574 7.439-7.574c2.33 0 3.891.989 4.785 1.849l3.254-3.138C18.189 1.186 15.479 0 12.24 0c-6.635 0-12 5.365-12 12s5.365 12 12 12c6.926 0 11.52-4.869 11.52-11.726 0-.788-.085-1.39-.189-1.989H12.24z"/>
                                                </svg>
                                                {googleSyncStarting ? 'Connecting…' : 'Sync Google Classroom'}
                                            </button>
                                            <button
                                                onClick={() => setShowCreateClass(true)}
                                                className="flex items-center gap-2 px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-medium text-sm transition-colors shadow-sm"
                                            >
                                                <Plus size={16} /> Create New Class
                                            </button>
                                        </div>
                                    </div>


                                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                                        {loading ? (
                                            <div className="col-span-full bg-white rounded-2xl border border-[#EAE7DD] p-6">
                                                <SectionSkeleton rows={3} />
                                            </div>
                                        ) : myClasses.length === 0 ? (
                                            <div className="col-span-full py-4 bg-white rounded-2xl border border-[#EAE7DD] border-dashed">
                                                <SectionEmpty
                                                    headline="No classes yet"
                                                    detail='Click "Create New Class" to set up your first class and share the join code with students.'
                                                />
                                            </div>
                                        ) : (
                                            (myClasses || []).map(cls => (
                                                <ClassSummaryCard
                                                    key={cls.id}
                                                    role="teacher"
                                                    name={cls.name}
                                                    subject={cls.subject || 'Subject'}
                                                    themeColor="green" // to use emerald/teal gradient
                                                    progress={cls.progress}
                                                    onEnter={() => handleViewRosterClick(cls.id)}
                                                    metaPrimaryNode={
                                                        <div className="flex flex-col gap-2">
                                                            <div className="flex items-center gap-2 text-[13px] text-slate-600 font-medium">
                                                                <Users size={16} className="text-teal-600" />
                                                                <span>{cls.studentsCount} Students</span>
                                                            </div>
                                                            <div className="flex items-center gap-2 text-[13px] text-slate-600 font-medium">
                                                                <FileText size={16} className="text-teal-600" />
                                                                <span>{cls.activeAssignments || 0} Active Assignments</span>
                                                            </div>
                                                        </div>
                                                    }
                                                    metaSecondaryNode={
                                                        <div className="flex items-center gap-1.5">
                                                            <span>Code:</span>
                                                            <span className="font-mono bg-slate-100 text-slate-700 font-semibold px-1.5 py-0.5 rounded tracking-wider truncate">
                                                                {cls.joinCode || '...'}
                                                            </span>
                                                        </div>
                                                    }
                                                />
                                            ))
                                        )}
                                    </div>
                                </div>
                            ) : activeTab === 'assignments' ? (
                                <div className={isDemo ? 'space-y-3' : 'space-y-8'}>
                                    <div className="mb-8 space-y-6">
                                        <div className="flex flex-wrap items-center justify-between gap-4">
                                            <h2 className={isDemo ? 'text-xl font-bold text-slate-900 tracking-tight' : 'text-[30px] font-bold leading-tight tracking-tight text-slate-900'}>Review All Assignments</h2>

                                            <div className="relative inline-flex items-center gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => setIsReviewFilterMenuOpen((prev) => !prev)}
                                                    className={`inline-flex h-10 w-10 items-center justify-center rounded-lg border transition-all duration-200 ${
                                                        isReviewFilterMenuOpen 
                                                            ? 'border-teal-200 bg-teal-50 text-teal-700' 
                                                            : 'border-slate-200/70 bg-white text-slate-600 hover:-translate-y-[1px] hover:border-slate-300 hover:text-slate-900'
                                                    }`}
                                                    aria-label="Toggle assignment filters"
                                                    title="Filters"
                                                >
                                                    <SlidersHorizontal size={15} />
                                                </button>
                                                <button
                                                    onClick={() => setIsCreateModalOpen(true)}
                                                    className={isDemo
                                                        ? 'inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-teal-700'
                                                        : 'inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-teal-700'}
                                                >
                                                    <Plus size={15} />
                                                    Create Assignment
                                                </button>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 gap-6 items-start">
                                        <section>
                                            {reviewLoading ? (
                                                <div className={isDemo ? 'rounded-xl border border-[#E2E8F0] bg-white shadow-none p-6' : 'rounded-xl border border-[#E2E8F0] bg-white shadow-none p-6'}>
                                                    <SectionSkeleton rows={4} />
                                                </div>
                                            ) : filteredReviewItems.length === 0 ? (
                                                <div className={isDemo ? 'rounded-xl border border-[#E2E8F0] bg-white shadow-none p-10 text-center' : 'rounded-xl border border-[#E2E8F0] bg-white shadow-none p-10 text-center'}>
                                                    <h3 className="text-lg font-semibold tracking-tight text-slate-900">No assignments match these filters</h3>
                                                    <p className="mt-2 text-sm text-slate-500">Try another filter, or create a new assignment to populate this review queue.</p>
                                                    <button
                                                        onClick={() => {
                                                            setIsCreateModalOpen(true);
                                                        }}
                                                        className={isDemo
                                                            ? 'mt-5 inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-teal-700'
                                                            : 'mt-5 inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-teal-700'}
                                                    >
                                                        <Plus size={15} />
                                                        Create Assignment
                                                    </button>
                                                </div>
                                            ) : (
                                                <div className="space-y-4 pt-3">
                                                    {!isDemo && (
                                                        
                                                        <AnimatePresence>
                                                            {isReviewFilterMenuOpen && (
                                                                <motion.div
                                                                    initial={{ height: 0, opacity: 0, marginTop: 0 }}
                                                                    animate={{ height: 'auto', opacity: 1, marginTop: 16 }}
                                                                    exit={{ height: 0, opacity: 0, marginTop: 0 }}
                                                                    transition={{ duration: 0.2 }}
                                                                    className="w-full overflow-hidden"
                                                                >
                                                                    <div className="w-full pb-4">
                                                                        <AssignmentFilterBar
                                                                            accentColor="text-[#28536B]"
                                                                            classes={reviewClasses}
                                                                            activeClass={reviewClassFilter}
                                                                            onClassChange={setReviewClassFilter}
                                                                            activeStatus={reviewStatusFilter}
                                                                            onStatusChange={setReviewStatusFilter}
                                                                            activeType={reviewTypeFilter}
                                                                            onTypeChange={setReviewTypeFilter}
                                                                        />
                                                                    </div>
                                                                </motion.div>
                                                            )}
                                                        </AnimatePresence>
        
                                                    )}

                                                    <div className="rounded-full border border-slate-200 bg-white px-3 py-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.04),_0_8px_20px_rgba(15,23,42,0.06)]">
                                                        <label className="relative flex items-center">
                                                            <Search size={14} strokeWidth={1.5} className="pointer-events-none absolute left-3 text-slate-400" />
                                                            <input
                                                                value={reviewSearchQuery}
                                                                onChange={(event) => setReviewSearchQuery(event.target.value)}
                                                                placeholder="Search assignments, classes, topics, status, or due date"
                                                                className="h-10 w-full rounded-full bg-transparent pl-8 pr-16 text-sm text-slate-700 outline-none placeholder:text-slate-400"
                                                            />
                                                            <kbd className="pointer-events-none absolute right-2 inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold font-mono text-slate-400">
                                                                Ctrl+K
                                                            </kbd>
                                                        </label>
                                                    </div>

                                                    {!isDemo && (
                                                        <div className="flex items-center justify-between px-1">
                                                            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
                                                                {reviewStatusFilter === 'all' ? 'All assignments' : reviewStatusFilter === 'due_soon' ? 'Due soon' : reviewStatusFilter === 'overdue' ? 'Priority queue' : 'Closed assignments'}
                                                            </p>
                                                            <p className="text-xs font-medium text-slate-500 tabular-nums font-mono [font-family:'JetBrains_Mono','Geist_Mono',ui-monospace,SFMono-Regular,Menlo,monospace]">
                                                                {filteredReviewItems.length} shown
                                                            </p>
                                                        </div>
                                                    )}

                                                    {(() => {
                                                        const renderAssignment = (item: any) => {
                                                            const totalCount = Math.max(item.totalCount || 0, 0);
                                                            const submittedCount = Math.min(Math.max(item.submittedCount || 0, 0), totalCount || 0);
                                                            const submissionPercent = totalCount > 0 ? Math.round((submittedCount / totalCount) * 100) : 0;
                                                            const avgScore = item.averageScore != null ? `${item.averageScore}%` : '--';

                                                            const handleViewDetails = () => {
                                                                handleViewAssignment(item.id, {
                                                                    id: item.id,
                                                                    title: item.title,
                                                                    className: item.className,
                                                                    topic: item.topic,
                                                                    dueDate: item.dueDate,
                                                                    statusLabel: item.statusLabel,
                                                                    status: item.status,
                                                                    questionCount: item.questionCount,
                                                                    assignmentMode: item.assignmentMode || (item.type === 'mission' ? 'mission' : 'standard'),
                                                                    submittedCount: item.submittedCount,
                                                                    totalCount: item.totalCount,
                                                                    averageScore: item.averageScore,
                                                                });
                                                            };

                                                            let normalizedStatus = 'active';
                                                            const lower = String(item.statusLabel || '').toLowerCase();
                                                            if (lower.includes('completed') || lower.includes('done')) {
                                                                normalizedStatus = 'completed';
                                                            } else if (lower.includes('overdue')) {
                                                                normalizedStatus = 'overdue';
                                                            } else if (lower.includes('due soon')) {
                                                                normalizedStatus = 'due_soon';
                                                            } else if (item.needsAttention) {
                                                                normalizedStatus = 'attention';
                                                            }

                                                            return (
                                                                <AssignmentRowBase
                                                                    key={`${item.type}-${item.id}`}
                                                                    role="teacher"
                                                                    title={item.title}
                                                                    typeLabel={item.type === 'mission' ? 'Mission' : 'Standard'}
                                                                    className={item.className}
                                                                    topic={item.topic}
                                                                    statusLabel={item.statusLabel}
                                                                    status={normalizedStatus as any}
                                                                    dueDate={item.dueDate ? new Date(item.dueDate).toLocaleDateString() : 'No date'}
                                                                    metrics={{
                                                                        label1: 'Submitted',
                                                                        value1: `${submittedCount}/${totalCount}`,
                                                                        label2: 'Pending',
                                                                        value2: `${totalCount - submittedCount}`,
                                                                        label3: 'Avg Score',
                                                                        value3: avgScore
                                                                    }}
                                                                    progressPercent={submissionPercent}
                                                                    onClick={handleViewDetails}
                                                                    onEdit={item.type === 'assignment' ? () => {
                                                                        navigate(`/teacher/assignments/studio?assignmentId=${encodeURIComponent(item.id)}&topic=${encodeURIComponent(item.topic || item.title)}`);
                                                                    } : undefined}
                                                                    onDelete={item.type === 'assignment' ? () => {
                                                                        handleDeleteAssignment(item.id, item.title);
                                                                    } : undefined}
                                                                    missionType={item.type === 'mission' ? item.title : undefined}
                                                                    difficulty={item.difficulty}
                                                                    rewardXp={item.rewardXp}
                                                                    rewardBadge={item.rewardBadge}
                                                                    rewardLabel={item.rewardLabel}
                                                                />
                                                            );
                                                        };

                                                        const currentItems = isDemo ? filteredReviewItems : prioritizedReviewItems;
                                                        
                                                        const getStatusCategory = (a: any) => {
                                                            if (a.needsAttention) return 'overdue';
                                                            
                                                            const statusStr = String(a.statusLabel || '').toLowerCase();
                                                            if (statusStr.includes('completed') || statusStr.includes('done')) return 'completed';
                                                            if (statusStr.includes('overdue')) return 'overdue';
                                                            if (statusStr.includes('due soon')) return 'dueSoon';
                                                            
                                                            const dueDate = a.dueDate ? new Date(a.dueDate).getTime() : Number.POSITIVE_INFINITY;
                                                            if (dueDate < Date.now()) return 'overdue';
                                                            if (dueDate <= Date.now() + (48 * 60 * 60 * 1000)) return 'dueSoon';
                                                            
                                                            return 'active';
                                                        };

                                                        const overdueItems = currentItems.filter(a => getStatusCategory(a) === 'overdue');
                                                        const dueSoonItems = currentItems.filter(a => getStatusCategory(a) === 'dueSoon');
                                                        const activeItems = currentItems.filter(a => getStatusCategory(a) === 'active');
                                                        const completedItems = currentItems.filter(a => getStatusCategory(a) === 'completed');

                                                        return (
                                                            <div className="space-y-8 pb-10">
                                                                {overdueItems.length > 0 && (
                                                                    <div className="space-y-4">
                                                                        <h3 className="text-[13px] font-bold uppercase tracking-[0.15em] text-rose-600 border-b border-slate-100 pb-2 flex items-center gap-2">
                                                                            <AlertCircle size={16} /> Needs Attention
                                                                        </h3>
                                                                        <div className="space-y-3">{(overdueItems || []).map(renderAssignment)}</div>
                                                                    </div>
                                                                )}
                                                                {dueSoonItems.length > 0 && (
                                                                    <div className="space-y-4">
                                                                        <h3 className="text-[13px] font-bold uppercase tracking-[0.15em] text-amber-600 border-b border-slate-100 pb-2 flex items-center gap-2">
                                                                            <Clock size={16} /> Due Soon
                                                                        </h3>
                                                                        <div className="space-y-3">{(dueSoonItems || []).map(renderAssignment)}</div>
                                                                    </div>
                                                                )}
                                                                {activeItems.length > 0 && (
                                                                    <div className="space-y-4">
                                                                        <h3 className="text-[13px] font-bold uppercase tracking-[0.15em] text-teal-700 border-b border-slate-100 pb-2 flex items-center gap-2">
                                                                            <FileText size={16} /> Active Assignments
                                                                        </h3>
                                                                        <div className="space-y-3">{(activeItems || []).map(renderAssignment)}</div>
                                                                    </div>
                                                                )}
                                                                {completedItems.length > 0 && (
                                                                    <div className="space-y-4">
                                                                        <h3 className="text-[13px] font-bold uppercase tracking-[0.15em] text-emerald-600 border-b border-slate-100 pb-2 flex items-center gap-2">
                                                                            <CheckCircle2 size={16} /> Completed
                                                                        </h3>
                                                                        <div className="space-y-3">{(completedItems || []).map(renderAssignment)}</div>
                                                                    </div>
                                                                )}
                                                                {currentItems.length === 0 && (
                                                                    <div className="py-12 text-center border-2 border-dashed border-slate-200 rounded-2xl bg-slate-50 flex flex-col items-center justify-center space-y-3">
                                                                        <FileText size={48} className="text-slate-300" />
                                                                        <h3 className="text-lg font-bold text-slate-700">No assignments found</h3>
                                                                        <p className="text-sm text-slate-500 max-w-sm mx-auto">
                                                                            There are no assignments matching your current filter criteria.
                                                                        </p>
                                                                        <button 
                                                                            onClick={() => setShowAssignModal(true)}
                                                                            className="mt-4 px-5 py-2.5 bg-teal-800 text-teal-100 hover:bg-teal-700 hover:text-white font-medium rounded-xl text-sm transition-colors border border-teal-800"
                                                                        >
                                                                            Create Assignment
                                                                        </button>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        );
                                                    })()}
                                                </div>
                                            )}
                                        </section>
                                    </div>
                                </div>
                            ) : activeTab === 'classroom' ? (
                                <div className="space-y-8">
                                    {loading ? (
                                        <SectionSkeleton rows={3} />
                                    ) : selectedClassroom ? (
                                        <>
                                            <ClassroomBreadcrumb
                                                items={[
                                                    { label: 'Classes', href: isDemo ? '/teacher/demo/classes' : '/teacher/classes' },
                                                    { label: selectedClassroom.name }
                                                ]}
                                            />

                                            <div className="flex flex-col gap-0">
                                                <ClassroomHeader
                                                    currentClass={selectedClassroom}
                                                    classroomTitle={selectedClassroom.name}
                                                    role="teacher"
                                                    subject={selectedClassroom.subject}
                                                    onPrimaryAction={() => handleViewRosterClick(selectedClassroom.id)}
                                                    primaryActionLabel="Class Settings"
                                                    primaryActionIcon={<Settings size={16} />}
                                                />
                                                <ClassroomTabs
                                                    activeTab={classroomActiveTab}
                                                    onTabChange={setClassroomActiveTab}
                                                    subject={selectedClassroom.subject}
                                                    currentClass={selectedClassroom}
                                                    className="-mt-px"
                                                />
                                            </div>

                                            <div className="grid grid-cols-1 xl:grid-cols-[320px_minmax(0,1fr)] gap-6 items-start">
                                                <aside className="space-y-6 xl:sticky xl:top-6">
                                                    <DashboardCard variant="canonical" className="overflow-hidden" bodyClassName="p-0">
                                                        <div className="border-b border-slate-100 px-4 py-3 flex items-start justify-between gap-4">
                                                            <div>
                                                                <p className="text-[11px] font-medium uppercase tracking-widest text-slate-500">Workspace</p>
                                                                <h3 className="mt-1 text-lg font-semibold tracking-tight text-slate-900">Upcoming</h3>
                                                            </div>
                                                            <button
                                                                onClick={() => setClassroomActiveTab('classwork')}
                                                                className="text-sm font-medium text-teal-600 transition-colors hover:text-teal-700"
                                                            >
                                                                View all
                                                            </button>
                                                        </div>
                                                        <div className="p-4 space-y-3">
                                                            {selectedClassroomUpcoming.length > 0 ? (
                                                                (selectedClassroomUpcoming || []).map((assignment) => {
                                                                    const dueText = assignment.due || 'soon';
                                                                    const isOverdue = dueText.toLowerCase().includes('overdue');

                                                                    return (
                                                                        <div
                                                                            key={assignment.id}
                                                                            className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3.5 shadow-sm"
                                                                        >
                                                                            <div className="flex items-start justify-between gap-3">
                                                                                <div className="min-w-0">
                                                                                    <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-slate-500 truncate">
                                                                                        {assignment.status}
                                                                                    </p>
                                                                                    <h4 className="mt-1 truncate text-sm font-semibold tracking-tight text-slate-900">
                                                                                        {assignment.title}
                                                                                    </h4>
                                                                                    <p className={`mt-1 text-sm ${isOverdue ? 'font-semibold text-[#9F1239]' : 'text-slate-600'}`}>
                                                                                        {isOverdue ? dueText : `Due ${dueText}`}
                                                                                    </p>
                                                                                </div>
                                                                                <ChevronRight size={16} className="mt-1 shrink-0 text-slate-400" />
                                                                            </div>
                                                                        </div>
                                                                    );
                                                                })
                                                            ) : (
                                                                <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 p-4">
                                                                    <p className="text-sm font-medium text-slate-700">Nothing due yet.</p>
                                                                    <p className="mt-1 text-sm text-slate-500">Create a classwork item to populate this queue.</p>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </DashboardCard>
                                                </aside>

                                                <section className="w-full max-w-[800px] xl:justify-self-end rounded-2xl border border-[#EAE7DD] bg-white p-4 lg:p-6 shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
                                                    {classroomActiveTab === 'stream' && (
                                                        <StreamLayout
                                                            role="teacher"
                                                            isComposerOpen={classroomComposerOpen}
                                                            setIsComposerOpen={setClassroomComposerOpen}
                                                            isComposerAIMode={classroomComposerAIMode}
                                                            setIsComposerAIMode={setClassroomComposerAIMode}
                                                            composerText={classroomDraft}
                                                            setComposerText={setClassroomDraft}
                                                            teacherAnnouncements={teacherAnnouncements.map((item) => ({
                                                                id: item.id,
                                                                text: item.body,
                                                                timestamp: item.timestamp,
                                                                author: displayName,
                                                            }))}
                                                            setTeacherAnnouncements={(next: any[]) => {
                                                                setTeacherAnnouncements(
                                                                    next.map((item) => ({
                                                                        id: item.id,
                                                                        title: 'Announcement',
                                                                        body: item.text || item.body || '',
                                                                        timestamp: item.timestamp || 'Just now',
                                                                        kind: 'announcement' as const,
                                                                    }))
                                                                );
                                                            }}
                                                            displayName={displayName}
                                                            classroomStreamItems={classroomMockBundle.streamItems}
                                                            onNavigateToWork={() => setClassroomActiveTab('classwork')}
                                                            themeColor="teal"
                                                            subject={selectedClassroom?.subject}
                                                            currentClass={selectedClassroom}
                                                        />
                                                    )}

                                                    {classroomActiveTab === 'classwork' && (
                                                        <AssignmentsPracticeTab
                                                            role="teacher"
                                                            assignments={
                                                                // Use live DB data when available; fall back to mock bundle for demo mode
                                                                liveClassAssignments.length > 0
                                                                    ? liveClassAssignments.map((a: any) => ({
                                                                          id: a.id,
                                                                          title: a.title,
                                                                          topic: a.description || '',
                                                                          dueDate: a.due_date,
                                                                          status: a.status || 'Upcoming',
                                                                          statusLabel: a.statusLabel || a.status || 'Upcoming',
                                                                          submittedCount: a.submitted_count ?? 0,
                                                                          totalCount: a.total_students ?? 0,
                                                                          averageScore: a.averageScore ?? undefined,
                                                                          needsAttention: false,
                                                                      }))
                                                                    : (isDemo ? classroomMockBundle.assignments : [])
                                                            }
                                                            practices={classroomMockBundle.practices}
                                                            onEditAssignment={(id, topic) => {
                                                                navigate(`/teacher/assignments/studio?assignmentId=${encodeURIComponent(id)}&topic=${encodeURIComponent(topic || '')}`);
                                                            }}
                                                            onDeleteAssignment={(id, title) => {
                                                                handleDeleteAssignment(id, title);
                                                            }}
                                                            onViewAssignment={(id, item) => {
                                                                handleViewAssignment(id, item);
                                                            }}
                                                            onCreateAssignment={() => {
                                                                setIsCreateModalOpen(true);
                                                            }}
                                                        />
                                                    )}

                                                    {classroomActiveTab === 'people' && (
                                                        <PeopleTab role="teacher" currentClass={selectedClassroomWithPeople} />
                                                    )}

                                                    {classroomActiveTab === 'grades' && (
                                                        <GradesTab role="teacher" currentClass={selectedClassroomWithPeople} themeColor="teal" subject={selectedClassroom?.subject} />
                                                    )}
                                                </section>
                                            </div>
                                        </>
                                    ) : (
                                        <SectionEmpty
                                            headline="No classroom selected"
                                            detail="Please select a classroom to view."
                                        />
                                    )}
                                </div>
                            ) : null}
                    </DashboardShell>
                    </div>
                </main>

                {/* ── Detail Modal ── */}
                {selectedItem && (
                    <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
                        <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
                            <div className="flex items-center justify-between p-5 border-b border-[#EAE7DD] bg-[#FDFBF5]">
                                <h3 className="text-lg font-semibold text-slate-900">Details</h3>
                                <button
                                    onClick={() => setSelectedItem(null)}
                                    className="p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full transition-colors"
                                >
                                    <X size={20} />
                                </button>
                            </div>
                            <div className="p-6">
                                <div className="mb-4">
                                    <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">
                                        Name
                                    </div>
                                    <div className="text-base font-medium text-slate-900">
                                        {String(selectedItem.name ?? '')}
                                    </div>
                                </div>
                                <div className="mb-4">
                                    <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">
                                        Class
                                    </div>
                                    <div className="text-base font-medium text-slate-900">
                                        {String(selectedItem.class ?? selectedItem.name ?? '')}
                                    </div>
                                </div>
                                {selectedItem.tag != null && (
                                    <div className="mb-4">
                                        <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">
                                            Next Topic
                                        </div>
                                        <span className="inline-block px-2.5 py-1 bg-slate-100 text-slate-700 rounded-md text-sm font-medium">
                                            {String(selectedItem.tag)}
                                        </span>
                                    </div>
                                )}
                                {selectedItem.score != null && (
                                    <div className="mb-4">
                                        <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">
                                            Average Score
                                        </div>
                                        <div className="text-2xl font-semibold text-teal-600">
                                            {String(selectedItem.score)}%
                                        </div>
                                    </div>
                                )}
                            </div>
                            <div className="p-5 border-t border-[#EAE7DD] bg-slate-50 flex justify-end gap-3">
                                <button
                                    onClick={() => setSelectedItem(null)}
                                    className="px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-200 rounded-xl transition-colors"
                                >
                                    Close
                                </button>
                                <button
                                    onClick={() => setSelectedItem(null)}
                                    className="px-4 py-2 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-xl transition-colors"
                                >
                                    View Full Report
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Assign Modal */}
                {showAssignModal && (
                    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
                        <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => setShowAssignModal(false)} />
                        <div className="bg-white rounded-2xl shadow-xl w-full max-w-md relative z-10 p-6 animate-in fade-in zoom-in-95 duration-200">
                            <div className="flex justify-between items-center mb-6">
                                <h3 className="text-xl font-semibold text-slate-900">Assign Work</h3>
                                <button onClick={() => setShowAssignModal(false)} className="p-2 -mr-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full transition-colors">
                                    <X size={20} />
                                </button>
                            </div>
                            <form onSubmit={handleAssignSubmit} className="flex flex-col gap-5">
                                <div>
                                    <label className="block text-sm font-semibold text-slate-700 mb-1.5">Practice / Assignment</label>
                                    {availablePacks.length === 0 && !packToAssign ? (
                                        <div className="text-sm text-orange-600 bg-orange-50 border border-orange-200 rounded-xl p-3 flex items-start gap-2">
                                            <AlertCircle size={16} className="mt-0.5 shrink-0" />
                                            <p>No practice sessions available yet. Use the <strong>AI Generation Panel</strong> to create one first!</p>
                                        </div>
                                    ) : packToAssign ? (
                                        <div className="text-slate-900 font-medium px-4 py-3 bg-slate-50 border border-[#EAE7DD] rounded-xl flex justify-between items-center">
                                            <span>{packToAssign.title}</span>
                                            <Sparkles size={14} className="text-teal-600" />
                                        </div>
                                    ) : (
                                        <select
                                            required
                                            value={assignPackId}
                                            onChange={(e) => setAssignPackId(e.target.value)}
                                            className="w-full px-4 py-3 rounded-xl border border-[#EAE7DD] text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/50 focus:border-teal-500 bg-white"
                                        >
                                            <option value="" disabled>-- Select work to assign --</option>
                                            {(availablePacks || []).map(p => (
                                                <option key={p.id} value={p.id}>{p.title} ({p.topic})</option>
                                            ))}
                                        </select>
                                    )}
                                </div>
                                <div>
                                    <label className="block text-sm font-semibold text-slate-700 mb-1.5">Select Class</label>
                                    <ClassSelector
                                        classes={myClasses}
                                        selectedClassId={assignClassId || null}
                                        onSelect={(classId) => setAssignClassId(classId || '')}
                                        placeholder="-- Select a class --"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-semibold text-slate-700 mb-1.5">Due Date</label>
                                    <input
                                        required
                                        type="date"
                                        value={assignDueDate}
                                        onChange={(e) => setAssignDueDate(e.target.value)}
                                        min={new Date().toISOString().split('T')[0]}
                                        className="w-full px-4 py-3 rounded-xl border border-[#EAE7DD] text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/50 focus:border-teal-500"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-semibold text-slate-700 mb-1.5">Description (Optional)</label>
                                    <textarea
                                        value={assignDescription}
                                        onChange={(e) => setAssignDescription(e.target.value)}
                                        placeholder="Add instructions for your students..."
                                        rows={3}
                                        className="w-full px-4 py-3 rounded-xl border border-[#EAE7DD] text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/50 focus:border-teal-500 resize-none bg-white"
                                    />
                                </div>
                                {assigningError && (
                                    <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-xl p-3 truncate">
                                        {assigningError}
                                    </div>
                                )}
                                <div className="flex justify-end gap-3 mt-2">
                                    <button type="button" onClick={() => setShowAssignModal(false)} className="px-5 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors">
                                        Cancel
                                    </button>
                                    <button type="submit" disabled={assigning} className="px-5 py-2.5 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-60 rounded-xl shadow-sm transition-colors">
                                        {assigning ? 'Assigning...' : 'Assign Pack'}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )}

                {/* Targeted Practice Modal (Milestone 2) */}
                {insightAssignModalOpen && insightToAssign && (
                    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
                        <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => setInsightAssignModalOpen(false)} />
                        <div className="bg-white rounded-2xl shadow-xl w-full max-w-md relative z-10 p-6 animate-in fade-in zoom-in-95 duration-200">
                            <div className="flex justify-between items-center mb-6">
                                <h3 className="text-xl font-semibold text-slate-900 flex items-center gap-2">
                                    <Sparkles className="text-teal-600 w-5 h-5" />
                                    Targeted Practice
                                </h3>
                                <button onClick={() => setInsightAssignModalOpen(false)} className="p-2 -mr-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full transition-colors">
                                    <X size={20} />
                                </button>
                            </div>

                            <div className="mb-6 p-4 bg-orange-50 border border-orange-100 rounded-xl flex gap-3">
                                <AlertCircle className="shrink-0 text-orange-500 mt-0.5" size={18} />
                                <div>
                                    <h4 className="font-semibold text-slate-800 text-sm">Addressing Insight:</h4>
                                    <p className="text-sm text-slate-600 mt-1">
                                        {insightToAssign.type === 'weak_topic'
                                            ? `${insightToAssign.studentName} is struggling with ${insightToAssign.topicTag}.`
                                            : `${insightToAssign.className} needs review on ${insightToAssign.assignmentTitle || 'recent topics'}.`}
                                    </p>
                                </div>
                            </div>

                            {insightGenerating ? (
                                <div className="flex flex-col items-center justify-center py-8">
                                    <div className="w-8 h-8 rounded-full border-2 border-slate-200 border-t-teal-600 animate-spin mb-3"></div>
                                    <p className="text-slate-600 font-medium">✨ AI is crafting practice questions...</p>
                                    <p className="text-xs text-slate-400 mt-2 italic">(Mocked LLM generation)</p>
                                </div>
                            ) : insightGeneratedPack ? (
                                <form onSubmit={handleInsightAssignSubmit} className="flex flex-col gap-5">
                                    <div>
                                        <label className="block text-sm font-semibold text-slate-700 mb-1.5">Generated Pack</label>
                                        <div className="text-slate-900 font-medium px-4 py-3 bg-teal-50 border border-teal-200 rounded-xl flex justify-between items-center">
                                            <span>{insightGeneratedPack.title}</span>
                                            <span className="text-xs font-semibold px-2 py-0.5 bg-teal-100 text-teal-800 rounded">5 Qs</span>
                                        </div>
                                        <p className="text-xs text-slate-500 mt-2 px-1 truncate">
                                            {insightGeneratedPack.topic}
                                        </p>
                                    </div>

                                    <div className="grid grid-cols-2 gap-4">
                                        <div>
                                            <label className="block text-sm font-semibold text-slate-700 mb-1.5">Target</label>
                                            <div className="px-4 py-2.5 bg-slate-50 border border-[#EAE7DD] rounded-xl text-sm font-medium text-slate-700 truncate">
                                                {insightToAssign.studentName || insightToAssign.className}
                                            </div>
                                        </div>
                                        <div>
                                            <label className="block text-sm font-semibold text-slate-700 mb-1.5">Due Date</label>
                                            <input
                                                required
                                                type="date"
                                                value={insightDueDate}
                                                onChange={(e) => setInsightDueDate(e.target.value)}
                                                min={new Date().toISOString().split('T')[0]}
                                                className="w-full px-3 py-2.5 rounded-xl border border-[#EAE7DD] text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/50 focus:border-teal-500"
                                            />
                                        </div>
                                    </div>

                                    {insightAssigningError && (
                                        <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-xl p-3 truncate">
                                            {insightAssigningError}
                                        </div>
                                    )}

                                    <div className="flex justify-end gap-3 mt-2">
                                        <button type="button" onClick={() => setInsightAssignModalOpen(false)} className="px-5 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors">
                                            Cancel
                                        </button>
                                        <button type="submit" disabled={insightAssigning} className="px-5 py-2.5 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-60 rounded-xl shadow-sm transition-colors flex items-center gap-2">
                                            <Send size={16} />
                                            {insightAssigning ? 'Sending...' : 'Assign Now'}
                                        </button>
                                    </div>
                                </form>
                            ) : null}
                        </div>
                    </div>
                )}

                {/* Nudge Modal */}
                {nudgeModalOpen && nudgeInsight && (
                    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
                        <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => setNudgeModalOpen(false)} />
                        <div className="bg-white rounded-2xl shadow-xl w-full max-w-md relative z-10 p-6 animate-in fade-in zoom-in-95 duration-200">
                            <div className="flex justify-between items-center mb-6">
                                <h3 className="text-xl font-semibold text-slate-900 flex items-center gap-2">
                                    <Send className="text-orange-500 w-5 h-5" />
                                    Send a Nudge
                                </h3>
                                <button onClick={() => setNudgeModalOpen(false)} className="p-2 -mr-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full transition-colors">
                                    <X size={20} />
                                </button>
                            </div>

                            <div className="mb-6 p-4 bg-orange-50 border border-orange-100 rounded-xl flex gap-3">
                                <AlertCircle className="shrink-0 text-orange-500 mt-0.5" size={18} />
                                <div>
                                    <h4 className="font-semibold text-slate-800 text-sm">To: {nudgeInsight.studentName}</h4>
                                    <p className="text-sm text-slate-600 mt-1">
                                        {nudgeInsight.type === 'weak_topic'
                                            ? `Identifying that they are struggling with ${nudgeInsight.topicTag}.`
                                            : `Addressing ${nudgeInsight.assignmentTitle || 'recent performance'}.`}
                                    </p>
                                </div>
                            </div>

                            <div className="flex flex-col gap-4">
                                <div>
                                    <label className="block text-sm font-semibold text-slate-700 mb-1.5">Your Message</label>
                                    <textarea
                                        autoFocus
                                        value={nudgeText}
                                        onChange={(e) => setNudgeText(e.target.value)}
                                        placeholder={`Hi ${nudgeInsight.studentName.split(' ')[0]}, just a quick nudge to...`}
                                        rows={4}
                                        className="w-full px-4 py-3 rounded-xl border border-[#EAE7DD] text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/50 focus:border-teal-500 resize-none bg-white"
                                    />
                                    <p className="text-xs text-slate-400 mt-2 px-1">
                                        This will appear as a personal message on their dashboard.
                                    </p>
                                </div>

                                {nudgeError && (
                                    <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-xl p-3 truncate">
                                        {nudgeError}
                                    </div>
                                )}

                                <div className="flex justify-end gap-3 mt-2">
                                    <button type="button" onClick={() => setNudgeModalOpen(false)} className="px-5 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors">
                                        Cancel
                                    </button>
                                    <button
                                        onClick={handleSendNudge}
                                        disabled={isSendingNudge || !nudgeText.trim()}
                                        className="px-5 py-2.5 text-sm font-semibold text-white bg-orange-500 hover:bg-orange-600 disabled:opacity-60 rounded-xl shadow-sm transition-colors flex items-center gap-2"
                                    >
                                        {isSendingNudge ? (
                                            <>
                                                <RefreshCw className="w-4 h-4 animate-spin" />
                                                Sending...
                                            </>
                                        ) : (
                                            <>
                                                <Send size={16} />
                                                Send Nudge
                                            </>
                                        )}
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                )}
                {/* ── Create Class Modal ── */}
                {showCreateClass && (
                    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
                        <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => { setShowCreateClass(false); setCreateClassError(null); }} />
                        <div className="bg-white rounded-2xl shadow-xl w-full max-w-md relative z-10 p-6 animate-in fade-in zoom-in-95 duration-200">
                            <div className="flex justify-between items-center mb-6">
                                <h3 className="text-xl font-semibold text-slate-900 flex items-center gap-2">
                                    <Plus className="text-teal-600 w-5 h-5" />
                                    Create New Class
                                </h3>
                                <button
                                    onClick={() => { setShowCreateClass(false); setCreateClassError(null); }}
                                    className="p-2 -mr-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full transition-colors"
                                >
                                    <X size={20} />
                                </button>
                            </div>

                            <form onSubmit={handleCreateClass} className="flex flex-col gap-5">
                                <div>
                                    <label className="block text-sm font-semibold text-slate-700 mb-1.5">Class Name <span className="text-red-500">*</span></label>
                                    <input
                                        required
                                        type="text"
                                        value={newClassName}
                                        onChange={(e) => setNewClassName(e.target.value)}
                                        placeholder="e.g. Sec 3 Mathematics"
                                        className="w-full px-4 py-3 rounded-xl border border-[#EAE7DD] text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/50 focus:border-teal-500 bg-white"
                                    />
                                </div>

                                <div>
                                    <label className="block text-sm font-semibold text-slate-700 mb-1.5">Subject <span className="text-red-500">*</span></label>
                                    <select
                                        required
                                        value={newClassSubject}
                                        onChange={(e) => setNewClassSubject(e.target.value)}
                                        className="w-full px-4 py-3 rounded-xl border border-[#EAE7DD] text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/50 focus:border-teal-500 bg-white text-slate-700"
                                    >
                                        <option value="" disabled>-- Select a subject --</option>
                                        <option>Mathematics</option>
                                        <option>Science</option>
                                        <option>English</option>
                                        <option>Physics</option>
                                        <option>Chemistry</option>
                                        <option>Biology</option>
                                        <option>History</option>
                                        <option>Geography</option>
                                        <option>Literature</option>
                                        <option>Other</option>
                                    </select>
                                </div>

                                <div>
                                    <label className="block text-sm font-semibold text-slate-700 mb-1.5">Schedule <span className="text-slate-400 font-normal">(optional)</span></label>
                                    <input
                                        type="text"
                                        value={newClassSchedule}
                                        onChange={(e) => setNewClassSchedule(e.target.value)}
                                        placeholder="e.g. Mon & Wed, 2:00 PM"
                                        className="w-full px-4 py-3 rounded-xl border border-[#EAE7DD] text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/50 focus:border-teal-500 bg-white"
                                    />
                                    <p className="text-xs text-slate-400 mt-1.5 px-1">This will be shown on the class card for quick reference.</p>
                                </div>

                                {createClassError && (
                                    <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-xl p-3 truncate">
                                        {createClassError}
                                    </div>
                                )}

                                <div className="flex justify-end gap-3 mt-2">
                                    <button
                                        type="button"
                                        onClick={() => { setShowCreateClass(false); setCreateClassError(null); }}
                                        className="px-5 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={creatingClass}
                                        className="px-5 py-2.5 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-60 rounded-xl shadow-sm transition-colors flex items-center gap-2"
                                    >
                                        {creatingClass ? (
                                            <><RefreshCw className="w-4 h-4 animate-spin" /> Creating...</>
                                        ) : (
                                            <><Plus size={16} /> Create Class</>
                                        )}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )}

                {/* Practice Generator Drawer */}
                <PracticeGeneratorDrawer
                    isOpen={showPracticeGeneratorDrawer}
                    visualMode={isDemo ? 'default' : 'teacher-full'}
                    initialValues={generatorPrefill}
                    onClose={() => {
                        setShowPracticeGeneratorDrawer(false);
                        setGeneratorPrefill(undefined);
                    }}
                    onReview={(game) => {
                        setReviewGamePack(game);
                        setReviewQuestionIndex(0);
                        setShowPracticeGeneratorDrawer(false);
                        setGeneratorPrefill(undefined);
                    }}
                    onAssign={(game) => {
                        setPackToAssign(game);
                        setShowAssignModal(true);
                        setShowPracticeGeneratorDrawer(false);
                        setGeneratorPrefill(undefined);
                    }}
                />

            <AuthGateModal
                isOpen={isGateOpen}
                onClose={closeGate}
                actionName={gateActionName}
            />

            {/* ✨ Premium Multi-Step Assignment Creation Wizard Gateway ✨ */}
            {isCreateModalOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
                     onClick={(e) => { if (e.target === e.currentTarget) closeCreateModal(); }}>
                    <div className="bg-white/95 dark:bg-[var(--elora-surface-main)] backdrop-blur-md shadow-2xl rounded-2xl max-w-lg w-full border border-teal-100 dark:border-teal-900/30 flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                        {/* Header */}
                        <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex flex-col gap-3">
                            <div className="flex items-center justify-between">
                                <div>
                                    <div className="text-[11px] font-bold uppercase tracking-wider text-teal-600 dark:text-teal-400 mb-0.5">
                                        Step {createStep} of 4 &middot; {createStep === 1 ? 'Objective' : createStep === 2 ? 'Mode Selection' : createStep === 3 ? 'Rewards & Schedule' : 'Final Review'}
                                    </div>
                                    <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                                        {createStep === 1 ? 'Create New Assignment' : createStep === 2 ? 'Choose Assignment Mode' : createStep === 3 ? 'Set Rewards & Schedule' : 'Review & Generate'}
                                    </h2>
                                </div>
                                <button onClick={closeCreateModal} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
                                    <X size={20} />
                                </button>
                            </div>
                            {/* Step Progress Bar */}
                            <div className="grid grid-cols-4 gap-1.5 pt-1">
                                {[1, 2, 3, 4].map((stepNum) => (
                                    <div 
                                        key={stepNum}
                                        className={`h-1.5 rounded-full transition-all duration-300 ${
                                            stepNum <= createStep 
                                                ? 'bg-teal-500 shadow-sm shadow-teal-500/30' 
                                                : 'bg-slate-100 dark:bg-slate-800'
                                        }`} 
                                    />
                                ))}
                            </div>
                        </div>

                        {/* Step Body */}
                        <div className="p-6 space-y-5 flex-1 overflow-y-auto">
                            {/* STEP 1: CORE OBJECTIVE */}
                            {createStep === 1 && (
                                <>
                                    <div>
                                        <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">Target Class</label>
                                        <select 
                                            value={createTargetClass} 
                                            onChange={e => setCreateTargetClass(e.target.value)}
                                            className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500 transition-shadow text-sm"
                                        >
                                            {myClasses.length === 0 ? (
                                                <option disabled value="">No classes yet</option>
                                            ) : (
                                                <>
                                                    <option value="" disabled>-- Select a class --</option>
                                                    {myClasses.map((cls) => (
                                                        <option key={cls.id} value={cls.name}>{cls.name}</option>
                                                    ))}
                                                </>
                                            )}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">Learning Objective</label>
                                        <textarea 
                                            value={createObjective}
                                            onChange={e => setCreateObjective(e.target.value)}
                                            placeholder="E.g., Assess the students' understanding of the water cycle..."
                                            className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-slate-800 dark:text-slate-100 min-h-[110px] resize-y focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500 transition-shadow placeholder:text-slate-400 text-sm"
                                        />
                                    </div>
                                </>
                            )}

                            {/* STEP 2: ASSIGNMENT MODE SELECTOR */}
                            {createStep === 2 && (
                                <div className="space-y-4">
                                    <div>
                                        <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">Pedagogical Delivery Mode</label>
                                        <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">Select how students will interact with and complete this assignment.</p>
                                        
                                        {/* 3-Way Segmented Control / Pill Selector */}
                                        <div className="grid grid-cols-3 gap-2 p-1.5 bg-slate-100 dark:bg-slate-900/80 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-inner">
                                            {[
                                                { id: 'hybrid', label: '🔀 Hybrid' },
                                                { id: 'gamified', label: '🎮 Gamified' },
                                                { id: 'questions', label: '📝 Questions' },
                                            ].map((modeItem) => {
                                                const isActive = assignmentMode === modeItem.id;
                                                return (
                                                    <button
                                                        key={modeItem.id}
                                                        type="button"
                                                        onClick={() => setAssignmentMode(modeItem.id as AssignmentMode)}
                                                        className={`py-2.5 px-3 rounded-xl text-xs font-bold transition-all duration-200 flex items-center justify-center gap-1.5 ${
                                                            isActive
                                                                ? 'bg-teal-600 text-white shadow-md shadow-teal-600/20 scale-[1.02]'
                                                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-white/60 dark:hover:bg-slate-800/50'
                                                        }`}
                                                    >
                                                        {modeItem.label}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>

                                    {/* Mode Description Card */}
                                    <div className="p-4 rounded-xl border border-teal-100 dark:border-teal-900/40 bg-teal-50/50 dark:bg-teal-950/20 text-xs text-slate-700 dark:text-slate-300 space-y-1.5 animate-in fade-in duration-300">
                                        <div className="font-bold text-teal-900 dark:text-teal-400 flex items-center gap-1.5">
                                            <span>
                                                {assignmentMode === 'hybrid' ? '🔀 Socratic Hybrid Mode' : assignmentMode === 'gamified' ? '🎮 HTML5 Arcade Game Mode' : '📝 Standard Questions Mode'}
                                            </span>
                                        </div>
                                        <p className="leading-relaxed">
                                            {assignmentMode === 'hybrid' && 'Combines interactive step-by-step Socratic guidance with structured assessment checkpoints for deep conceptual mastery.'}
                                            {assignmentMode === 'gamified' && 'Generates an interactive HTML5 Arcade Canvas simulation / mini-game with real-time scoring, streaks, and visual rewards.'}
                                            {assignmentMode === 'questions' && 'Generates a clean, structured question set with clear rubrics, worked solutions, and detailed answer keys.'}
                                        </p>
                                    </div>
                                </div>
                            )}

                            {/* STEP 3: REWARDS & ADD-ONS */}
                            {createStep === 3 && (
                                <>
                                    <div>
                                        <div className="flex justify-between items-center mb-1.5">
                                            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200">XP Reward</label>
                                            <span className="text-teal-600 dark:text-teal-400 font-bold bg-teal-50 dark:bg-teal-950/40 px-2.5 py-0.5 rounded-full text-xs border border-teal-100 dark:border-teal-900/30">+{rewardXp} XP</span>
                                        </div>
                                        <input
                                            type="range"
                                            min="50"
                                            max="500"
                                            step="50"
                                            value={rewardXp}
                                            onChange={e => setRewardXp(Number(e.target.value))}
                                            className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-teal-600"
                                        />
                                        <div className="flex justify-between text-xs text-slate-400 mt-2 font-medium">
                                            <span>50 XP</span>
                                            <span>500 XP</span>
                                        </div>
                                    </div>
                                    <div>
                                        <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-2">Completion Badge</label>
                                        <div className="grid grid-cols-3 gap-3">
                                            {[{id: 'Scholar', icon: '🧠'}, {id: 'Explorer', icon: '🌍'}, {id: 'Master', icon: '⚡️'}].map(badge => (
                                                <button
                                                    key={badge.id}
                                                    type="button"
                                                    onClick={() => setRewardBadge(badge.id)}
                                                    className={`p-3 rounded-xl border flex flex-col items-center justify-center gap-1 transition-all ${rewardBadge === badge.id ? 'border-teal-500 bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 shadow-sm font-semibold' : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:border-teal-200 hover:bg-slate-50'}`}
                                                >
                                                    <span className="text-2xl">{badge.icon}</span>
                                                    <span className="text-xs">{badge.id}</span>
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                    <div>
                                        <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">Due Date & Time (Optional)</label>
                                        <input 
                                            type="datetime-local" 
                                            value={createDueDate || ''} 
                                            onChange={(e) => setCreateDueDate(e.target.value)} 
                                            className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500 transition-all shadow-sm text-sm" 
                                        />
                                    </div>
                                </>
                            )}

                            {/* STEP 4: FINAL REVIEW */}
                            {createStep === 4 && (
                                <div className="space-y-4">
                                    <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 space-y-3">
                                        <div className="flex justify-between items-start border-b border-slate-200/60 dark:border-slate-800 pb-2.5">
                                            <div>
                                                <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Target Class</span>
                                                <div className="font-semibold text-slate-900 dark:text-slate-100 text-sm">{createTargetClass || myClasses[0]?.name || 'Overview'}</div>
                                            </div>
                                            <div className="text-right">
                                                <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Mode</span>
                                                <div className="font-semibold text-teal-600 dark:text-teal-400 text-sm">
                                                    {assignmentMode === 'hybrid' ? '🔀 Hybrid' : assignmentMode === 'gamified' ? '🎮 Gamified' : '📝 Questions'}
                                                </div>
                                            </div>
                                        </div>
                                        <div>
                                            <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Learning Objective</span>
                                            <p className="text-xs text-slate-700 dark:text-slate-300 mt-0.5 line-clamp-3 leading-relaxed">{createObjective}</p>
                                        </div>
                                        <div className="flex justify-between items-center pt-2 border-t border-slate-200/60 dark:border-slate-800 text-xs">
                                            <span className="text-slate-500 dark:text-slate-400">Rewards: <strong className="text-slate-700 dark:text-slate-200">+{rewardXp} XP ({rewardBadge})</strong></span>
                                            <span className="text-slate-500 dark:text-slate-400">{createDueDate ? `Due: ${createDueDate.replace('T', ' ')}` : 'No due date'}</span>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Footer Navigation Buttons */}
                        <div className="px-6 py-4 bg-slate-50/80 dark:bg-slate-900/80 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                            {createStep === 1 && (
                                <>
                                    <button 
                                        type="button"
                                        onClick={closeCreateModal}
                                        className="px-4 py-2 rounded-xl text-slate-600 dark:text-slate-400 font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-sm"
                                    >
                                        Cancel
                                    </button>
                                    <button 
                                        type="button"
                                        onClick={() => setCreateStep(2)}
                                        disabled={!createObjective.trim()}
                                        className="px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-semibold hover:bg-slate-800 dark:hover:bg-white shadow-sm transition-all disabled:opacity-50 flex items-center gap-2 text-sm"
                                    >
                                        Next: Choose Assignment Mode <ArrowRight size={16} />
                                    </button>
                                </>
                            )}

                            {createStep === 2 && (
                                <>
                                    <button 
                                        type="button"
                                        onClick={() => setCreateStep(1)}
                                        className="px-4 py-2 rounded-xl text-slate-600 dark:text-slate-400 font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-2 text-sm"
                                    >
                                        <ArrowLeft size={16} /> Back
                                    </button>
                                    <button 
                                        type="button"
                                        onClick={() => setCreateStep(3)}
                                        className="px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-semibold hover:bg-slate-800 dark:hover:bg-white shadow-sm transition-all flex items-center gap-2 text-sm"
                                    >
                                        Next: Set Rewards <ArrowRight size={16} />
                                    </button>
                                </>
                            )}

                            {createStep === 3 && (
                                <>
                                    <button 
                                        type="button"
                                        onClick={() => setCreateStep(2)}
                                        className="px-4 py-2 rounded-xl text-slate-600 dark:text-slate-400 font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-2 text-sm"
                                    >
                                        <ArrowLeft size={16} /> Back
                                    </button>
                                    <button 
                                        type="button"
                                        onClick={() => setCreateStep(4)}
                                        className="px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-semibold hover:bg-slate-800 dark:hover:bg-white shadow-sm transition-all flex items-center gap-2 text-sm"
                                    >
                                        Next: Review <ArrowRight size={16} />
                                    </button>
                                </>
                            )}

                            {createStep === 4 && (
                                <>
                                    <button 
                                        type="button"
                                        onClick={() => setCreateStep(3)}
                                        className="px-4 py-2 rounded-xl text-slate-600 dark:text-slate-400 font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-2 text-sm"
                                    >
                                        <ArrowLeft size={16} /> Back
                                    </button>
                                    <button 
                                        type="button"
                                        onClick={() => {
                                            const matchedClass = myClasses.find(c => c.name === createTargetClass);
                                            const targetClassId = matchedClass ? matchedClass.id : (selectedClassroom ? selectedClassroom.id : (myClasses[0]?.id || ''));
                                            const targetClassName = createTargetClass || (matchedClass ? matchedClass.name : (selectedClassroom ? selectedClassroom.name : (myClasses[0]?.name || '')));

                                            const assignmentContextMeta = {
                                                assignmentMode,
                                                targetClass: targetClassName,
                                                targetClassId,
                                                selectedClassId: targetClassId,
                                                classId: targetClassId,
                                                learningObjective: createObjective,
                                                rewardXp,
                                                rewardBadge,
                                                dueDate: createDueDate,
                                            };

                                            const params = new URLSearchParams();
                                            if (targetClassId) {
                                                params.append('classId', targetClassId);
                                            }
                                            if (targetClassName) {
                                                params.append('className', targetClassName);
                                            }
                                            params.append('class', targetClassName);
                                            params.append('topic', createObjective);
                                            params.append('mode', assignmentMode);
                                            params.append('assignmentMode', assignmentMode);
                                            params.append('reward_xp', rewardXp.toString());
                                            params.append('reward_badge', rewardBadge);
                                            if (createDueDate) {
                                                params.append('dueDate', createDueDate);
                                                params.append('due_date', createDueDate);
                                            }
                                            closeCreateModal();
                                            navigate(`/teacher/assignments/studio?${params.toString()}`, { state: { assignmentContextMeta } });
                                        }}
                                        className="px-5 py-2.5 rounded-xl bg-teal-600 text-white font-bold hover:bg-teal-700 shadow-md shadow-teal-600/20 transition-all flex items-center gap-2 text-sm"
                                    >
                                        <Sparkles size={16} />
                                        Generate Assignment <ArrowRight size={16} />
                                    </button>
                                </>
                            )}
                        </div>
                    </div>
                </div>
            )}
            
            <AssignmentDetailsModal
                isOpen={Boolean(selectedAssignmentId)}
                onClose={() => {
                    setSelectedAssignmentId(null);
                    setSelectedAssignmentData(null);
                }}
                assignmentId={selectedAssignmentId}
                initialData={selectedAssignmentData}
                onEdit={(id, topic) => {
                    setSelectedAssignmentId(null);
                    setSelectedAssignmentData(null);
                    const topicParam = topic ? `&topic=${encodeURIComponent(topic)}` : '';
                    navigate(`/teacher/assignments/studio?assignmentId=${encodeURIComponent(id)}${topicParam}`);
                }}
                onDelete={(id, title) => {
                    setSelectedAssignmentId(null);
                    setSelectedAssignmentData(null);
                    handleDeleteAssignment(id, title);
                }}
            />
            {deleteConfirmModal}
            <SSEAlertBanner />
        </div>
    );
}



