// src/pages/ParentDashboardPage.tsx
import React, { useState } from 'react';
import * as dataService from '../services/dataService';
import { RoadmapPreview } from '../components/ui/RoadmapPreview';
import {
    LayoutDashboard,
    Users,
    BarChart2,
    FileText,
    MessageSquare,
    Settings,
    Bell,
    TrendingUp,
    TrendingDown,
    Calendar,
    CheckCircle2,
    Clock,
    AlertCircle,
    Lightbulb,
    Send,
    X,
    Search,
    PanelLeftClose,
    PanelLeftOpen,
    LogOut,
    Award,
    BookOpen,
    Gamepad2,
    UserCircle2,
    Inbox,
    RefreshCw,
    Heart,
    Sparkles,
    Menu,
    Plus,
    Zap,
    MonitorPlay
} from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer,
    Cell,
} from 'recharts';
import { useAuth } from '../auth/AuthContext';
import { getDemoGamePack, getGamePackById, GamePack, getParentChildSummary, ParentChildSummary, sendParentNudge, getNotifications, markNotificationRead, markAllNotificationsRead, Notification } from '../services/dataService';
import { RoleQuizGame } from '../components/RoleQuizGame';
import { NotificationsPopover, PopoverNotificationItem } from '../components/NotificationsPopover';
import { useNotifications } from '../hooks/useNotifications';
import { getNotificationDefaultDestination } from '../utils/notificationUi';
import { EloraLogo } from '../components/EloraLogo';
import { DashboardHeader } from '../components/DashboardHeader';
import { DashboardShell } from '../components/ui/DashboardShell';
import { SignOutModal } from '../components/auth/SignOutModal';
import { AssignmentRow } from '../components/assignments/AssignmentRow';
import DashboardGreeting from '../components/DashboardGreeting';
import { getDailyBriefing } from '../utils/dailyBriefing';
import { getUserGreetingName } from '../utils/userGreeting';
import { Link } from 'react-router-dom';
import { SectionSkeleton, SectionEmpty, SectionError } from '../components/ui/SectionStates';
import { DashboardTour } from '../components/DashboardTour';
import { useDemoMode } from '../hooks/useDemoMode';
import { useSidebarState } from '../hooks/useSidebarState';
import { useAuthGate } from '../hooks/useAuthGate';
import { AuthGateModal } from '../components/auth/AuthGateModal';
import { useParentChildren } from '../hooks/useParentChildren';
import { parentChildrenService } from '../services/parentChildrenService';
import { DemoBanner } from '../components/DemoBanner';
import { getRoleSidebarTheme, type RoleSidebarTheme } from '../lib/roleTheme';
import { loadSettings } from '../services/settingsService';
import {
    demoChildren,
    demoChildSummary,
    demoParentName
} from '../demo/demoParentScenarioA';
import { ClassSummaryCard } from '../components/ClassSummaryCard';
import { AssignmentFilterBar, StatusFilterOption, TypeFilterOption } from '../components/assignments/AssignmentFilterBar';
import { AssignmentSearchBar } from '../components/assignments/AssignmentSearchBar';
import { AssignmentRowBase } from '../components/assignments/AssignmentRowBase';
import { AssignmentLifecycleTabs, AssignmentLifecycleFilter } from '../components/assignments/AssignmentLifecycleTabs';

// ─── BRAND CONSTANTS ──────────────────────────────────────────────────────────
const BRAND = '#DB844A';

const SIDEBAR_ITEMS = [
    { icon: LayoutDashboard, label: 'Overview', id: 'overview' },
    { icon: Sparkles, label: 'Copilot', id: 'copilot' },
    { icon: Users, label: 'Children', id: 'children' },
    { icon: BarChart2, label: 'Progress & Reports', id: 'progress' },
    { icon: FileText, label: 'Assignments & Quizzes', id: 'assignments' },
    { icon: MessageSquare, label: 'Messages', id: 'messages' },
];

// ─── SHARED STATE HELPERS & UTILITIES ─────────────────────────────────────────

/**
 * Maps icon names (from API) to actual icon components.
 * Used when converting ParentChildSummary.stats[].iconName to JSX.
 */
const iconNameMap: Record<string, any> = {
    FileText,
    Gamepad2,
    TrendingUp,
    CheckCircle2,
};

// Shared state display components are now imported from src/components/ui/SectionStates.tsx

// ─── SUBCOMPONENTS ────────────────────────────────────────────────────────────

function SidebarItem({
    icon: Icon,
    label,
    active,
    collapsed,
    onClick,
    className = "",
    theme,
}: {
    icon: any;
    label: string;
    active?: boolean;
    collapsed?: boolean;
    onClick?: () => void;
    className?: string;
    key?: string | number;
    theme: RoleSidebarTheme;
}) {
    const activeClasses = `${theme.navActiveBg} ${theme.navActiveText}`;
    const inactiveClasses = `${theme.navInactiveText} ${theme.navHoverBg} ${theme.navHoverText}`;
    return (
        <button
            type="button"
            onClick={(e) => { e.preventDefault(); onClick?.(); }}
            className={`group relative flex w-full items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-colors duration-150 ease-out cursor-pointer ${active ? activeClasses : inactiveClasses} ${collapsed ? 'justify-center focus:outline-none' : ''} ${className}`}
            title={collapsed ? label : undefined}
        >
            <div className="shrink-0 transition-transform duration-150 group-hover:scale-110">
                <Icon size={20} />
            </div>
            {!collapsed && <span className="whitespace-nowrap tracking-tight truncate">{label}</span>}

            {/* Active Vertical Accent Bar */}
            {active && (
                <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[2px] h-6 bg-white/85 rounded-r-full shadow-[0_0_8px_rgba(255,255,255,0.35)]" />
            )}
        </button>
    );
}

function SummaryCard({
    icon: Icon,
    label,
    value,
    trend,
}: {
    icon: any;
    label: string;
    value: string;
    trend?: 'up' | 'down' | 'neutral';
    key?: string | number;
}) {
    return (
        <div className="bg-white rounded-2xl border border-[#EAE7DD] shadow-[0_8px_30px_rgb(0,0,0,0.04)] p-5 lg:p-6 flex items-start gap-4">
            <div className="w-8 h-8 rounded-lg shrink-0 flex items-center justify-center" style={{ backgroundColor: '#F973161A', color: BRAND }}>
                <Icon className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
                <p className="text-[11px] font-medium text-slate-500 uppercase tracking-widest truncate">{label}</p>
                <div className="flex items-end gap-2 mt-1">
                    <p className="text-2xl font-semibold text-slate-900 tabular-nums truncate">{value}</p>
                    {trend === 'up' && <TrendingUp className="w-4 h-4 text-emerald-500 mb-1" />}
                    {trend === 'down' && <TrendingDown className="w-4 h-4 text-red-500 mb-1" />}
                </div>
            </div>
        </div>
    );
}

function StatusBadge({ status }: { status: string }) {
    const statusMap: Record<string, string> = {
        'at_risk': 'At Risk',
        'success': 'Success',
        'needs_attention': 'Needs Attention',
        'practice': 'Practice'
    };
    const displayStatus = statusMap[status] || status;

    const styles: Record<string, string> = {
        'On track': 'bg-emerald-50 text-emerald-700 border-emerald-200/60',
        'Completed': 'bg-emerald-50 text-emerald-700 border-emerald-200/60',
        'Success': 'bg-emerald-50 text-emerald-700 border-emerald-200/60',
        'Due soon': 'bg-orange-50 text-orange-700 border-orange-200/60',
        'In Progress': 'bg-orange-50 text-orange-700 border-orange-200/60',
        'Overdue': 'bg-rose-50 text-[#9F1239] border-rose-200/60',
        'Needs Attention': 'bg-rose-50 text-[#9F1239] border-rose-200/60',
        'At Risk': 'bg-rose-50 text-[#9F1239] border-rose-200/60',
    };
    return (
        <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border whitespace-nowrap shadow-sm ${styles[displayStatus] ?? 'bg-slate-50 text-slate-600 border-slate-200'}`}>
            {displayStatus}
        </span>
    );
}


function ProgressSection({
    subjectScores,
    weakTopics,
    perfTab,
    onTabChange,
    isLoading,
    isError,
    onRetry,
    childName = "student",
    lastUpdated
}: {
    subjectScores: { name: string; score: number }[];
    weakTopics: string[];
    perfTab: string;
    onTabChange: (tab: string) => void;
    isLoading?: boolean;
    isError?: boolean;
    onRetry?: () => void;
    childName?: string;
    lastUpdated?: string | null;
}) {
    return (
        <section>
            <div className="flex items-center justify-between mt-10 mb-3">
                <div className="flex items-center gap-3">
                    <h2 className="text-[18px] lg:text-[20px] font-semibold tracking-tight text-slate-900">Detailed Reports</h2>
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
                        <span className="w-1 h-1 rounded-full bg-emerald-500 animate-pulse" />
                        Live data {lastUpdated && `• Last updated ${lastUpdated}`}
                    </span>
                </div>
                <div className="flex items-center gap-3 border-b border-slate-200">
                    {['Subjects', 'Topics', 'Practice & quizzes'].map((tab) => (
                        <button
                            key={tab}
                            onClick={() => onTabChange(tab)}
                            className={`relative px-1 py-2 text-[13px] font-medium transition-colors ${perfTab === tab ? '' : 'text-slate-500 hover:text-slate-700'}`}
                            style={perfTab === tab ? { color: BRAND } : undefined}
                        >
                            {tab}
                            <span
                                className={`absolute left-0 right-0 -bottom-px h-[3px] transition-opacity ${perfTab === tab ? 'opacity-100' : 'opacity-0'}`}
                                style={{ backgroundColor: BRAND }}
                            />
                        </button>
                    ))}
                </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#EAE7DD] shadow-[0_8px_30px_rgb(0,0,0,0.04)] p-5 lg:p-6 min-h-[220px] flex flex-col justify-center">
                {isLoading ? (
                    <SectionSkeleton rows={5} />
                ) : isError ? (
                    <SectionError
                        message={`We couldn't load ${childName}'s latest progress data. Please try again.`}
                        onRetry={onRetry}
                    />
                ) : subjectScores.length === 0 ? (
                    <SectionEmpty
                        headline="No progress data yet"
                        detail={`${childName}'s progress will appear here once they complete their first assessment.`}
                    />
                ) : (
                    <>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {subjectScores.map((entry, index) => (
                                <div key={`${entry.name}-${index}`} className="rounded-xl border border-slate-100 bg-slate-50/50 p-4">
                                    <div className="flex items-center justify-between">
                                        <span className="text-[11px] font-medium uppercase tracking-widest text-slate-500 truncate">{entry.name}</span>
                                        <span className="text-lg font-semibold text-slate-900 tabular-nums">{entry.score}%</span>
                                    </div>
                                    <div className="mt-2 h-2 rounded-full bg-slate-200 overflow-hidden">
                                        <div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, entry.score))}%`, backgroundColor: BRAND }} />
                                    </div>
                                </div>
                            ))}
                        </div>

                        <div className="mt-6 pt-6 border-t border-slate-100">
                            <h3 className="text-[14px] font-semibold text-slate-800 mb-3 flex items-center gap-2">
                                <AlertCircle className="w-4 h-4 text-orange-500" />
                                Topics needing more practice
                            </h3>
                            <div className="flex flex-wrap gap-2">
                                {weakTopics.length > 0 ? (
                                    weakTopics.map((topic, i) => (
                                        <span key={i} className="px-3 py-1.5 bg-orange-50 text-orange-700 border border-orange-200/60 rounded-md text-[13px] font-medium truncate">
                                            {topic}
                                        </span>
                                    ))
                                ) : (
                                    <span className="text-[13px] text-slate-500 italic">No weak topics identified yet – {childName} is doing great!</span>
                                )}
                            </div>
                        </div>
                    </>
                )}
            </div>
        </section>
    );
}

function ActivityList({
    activities,
    filter,
    onFilterChange,
    onActivityClick,
    isLoading,
    isError,
    onRetry,
    childName = "student"
}: {
    activities: Array<{
        id: string;
        title: string;
        subject: string;
        tag: string;
        type: string;
        score?: string;
        date: string;
        status: string;
    }>;
    filter: string;
    onFilterChange: (f: string) => void;
    onActivityClick?: (activity: any) => void;
    isLoading?: boolean;
    isError?: boolean;
    onRetry?: () => void;
    childName?: string;
}) {
    const filtered = filter === 'All' ? activities : activities.filter((a) => a.type === filter);

    return (
        <section>
            <div className="flex items-center justify-between mb-4">
                <h2 className="text-[18px] lg:text-[20px] font-semibold tracking-tight text-slate-900">Recent Activity</h2>
                <div className="flex items-center gap-3 border-b border-slate-200 overflow-x-auto">
                    {['All', 'Practice', 'Assignment'].map((f) => (
                        <button
                            key={f}
                            onClick={() => onFilterChange(f)}
                            className={`relative px-1 py-2 text-[13px] font-medium transition-colors whitespace-nowrap ${filter === f ? '' : 'text-slate-500 hover:text-slate-700'}`}
                            style={filter === f ? { color: BRAND } : undefined}
                        >
                            {f}
                            <span
                                className={`absolute left-0 right-0 -bottom-px h-[3px] transition-opacity ${filter === f ? 'opacity-100' : 'opacity-0'}`}
                                style={{ backgroundColor: BRAND }}
                            />
                        </button>
                    ))}
                </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#EAE7DD] shadow-[0_8px_30px_rgb(0,0,0,0.04)] overflow-hidden min-h-[200px] flex flex-col justify-center">
                {isLoading ? (
                    <div className="p-6"><SectionSkeleton rows={4} /></div>
                ) : isError ? (
                    <div className="p-6">
                        <SectionError
                            message={`We couldn't load ${childName}'s activity list.`}
                            onRetry={onRetry}
                        />
                    </div>
                ) : filtered.length === 0 ? (
                    <div className="p-6">
                        <SectionEmpty
                            headline={filter === 'All' ? "No activity yet" : `No recent ${filter}s`}
                            detail={filter === 'All'
                                ? `Recent activity for ${childName} will appear here once they start their learning sessions.`
                                : `No ${filter.toLowerCase()}s were found for ${childName} in the recent period.`}
                        />
                    </div>
                ) : (
                    <div className="divide-y divide-slate-100">
                        {filtered.map((item) => (
                            <div key={item.id} className="p-4 hover:bg-slate-50 transition-colors cursor-pointer" onClick={() => onActivityClick?.(item)}>
                                <div className="flex justify-between items-start gap-3">
                                    <div className="flex-1">
                                        <div className="flex items-center gap-2 mb-1">
                                            <span className="inline-flex items-center px-2 py-0.5 bg-slate-50 border border-slate-200 text-slate-600 text-[10px] font-bold uppercase tracking-wider rounded-full shadow-sm truncate">
                                                {item.type}
                                            </span>
                                            <span
                                                className="inline-flex items-center px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-full border shadow-sm truncate"
                                                style={{ backgroundColor: `${BRAND}10`, color: BRAND, borderColor: `${BRAND}30` }}
                                            >
                                                {item.tag}
                                            </span>
                                        </div>
                                        <h3 className="text-[14px] font-semibold text-slate-900 leading-tight truncate">{item.title}</h3>
                                        <p className="text-[13px] text-slate-500 mt-0.5 truncate">{item.subject}</p>
                                        <div className="flex items-center gap-3 mt-2">
                                            <div className="flex items-center gap-1.5 text-[12px] text-slate-500">
                                                <Calendar className="w-3.5 h-3.5 truncate" />
                                                {item.date}
                                            </div>
                                            {item.score && (
                                                <div className="flex items-center gap-1.5 text-[12px] font-medium"
                                                    style={{ color: parseInt(item.score) >= 75 ? '#10B981' : parseInt(item.score) >= 60 ? '#F59E0B' : '#EF4444' }}>
                                                    <Award className="w-3.5 h-3.5" />
                                                    Score: {item.score}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                    <StatusBadge status={item.status} />
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </section>
    );
}

function UpcomingList({
    items,
    onViewAll,
    isLoading,
    isError,
    onRetry,
    childName = "student"
}: {
    items: Array<{
        id: string;
        title: string;
        subject: string;
        dueDate: string;
        status: string;
    }>;
    onViewAll?: () => void;
    isLoading?: boolean;
    isError?: boolean;
    onRetry?: () => void;
    childName?: string;
}) {
    const iconMap = {
        'On track': <CheckCircle2 className="w-4 h-4 text-emerald-500" />,
        'Due soon': <Clock className="w-4 h-4 text-orange-500" />,
        'Overdue': <AlertCircle className="w-4 h-4 text-[#9F1239]" />,
    };

    return (
        <section>
            <h2 className="text-[18px] lg:text-[20px] font-semibold tracking-tight text-slate-900 mb-4">
                At a Glance
            </h2>
            <div className="bg-white rounded-2xl border border-[#EAE7DD] shadow-[0_8px_30px_rgb(0,0,0,0.04)] overflow-hidden min-h-[200px] flex flex-col justify-center">
                {isLoading ? (
                    <div className="p-6"><SectionSkeleton rows={3} /></div>
                ) : isError ? (
                    <div className="p-6">
                        <SectionError
                            message={`We couldn't load ${childName}'s upcoming tasks.`}
                            onRetry={onRetry}
                        />
                    </div>
                ) : items.length === 0 ? (
                    <div className="p-8">
                        <SectionEmpty
                            headline="No upcoming assignments"
                            detail={`Any assignments or tasks created for ${childName} will show up here.`}
                        />
                    </div>
                ) : (
                    <>
                        <div className="divide-y divide-slate-100">
                            {items.map((item) => (
                                <div key={item.id} className="p-4 hover:bg-slate-50 transition-colors cursor-pointer">
                                    <div className="flex justify-between items-start gap-3">
                                        <div>
                                            <h3 className="text-[14px] font-semibold text-slate-900 leading-tight truncate">{item.title}</h3>
                                            <p className="text-[13px] text-slate-500 mt-1 truncate">{item.subject}</p>
                                            <div className="flex items-center gap-1.5 mt-2.5">
                                                {(iconMap as any)[item.status]}
                                                <span className="text-[12px] font-medium text-slate-600 truncate">{item.dueDate}</span>
                                            </div>
                                        </div>
                                        <StatusBadge status={item.status} />
                                    </div>
                                </div>
                            ))}
                        </div>
                        <div className="p-3 bg-slate-50 border-t border-slate-100 text-center">
                            <button
                                onClick={() => onViewAll?.()}
                                className="text-[13px] font-medium transition-colors hover:opacity-80"
                                style={{ color: BRAND }}
                            >
                                View All Tasks
                            </button>
                        </div>
                    </>
                )}
            </div>
        </section>
    );
}

function MessageFeed({
    messages,
    tips,
    activeTab,
    onTabChange,
    isLoading,
    isError,
    onRetry,
    childName = "student"
}: {
    messages: Array<{
        id: string;
        from: string;
        subject: string;
        body: string;
        time: string;
        unread: boolean;
    }>;
    tips: Array<{
        id: string;
        title: string;
        body: string;
    }>;
    activeTab: string;
    onTabChange: (tab: string) => void;
    isLoading?: boolean;
    isError?: boolean;
    onRetry?: () => void;
    childName?: string;
}) {
    return (
        <section>
            <div className="flex items-center justify-between mb-4">
                <h2 className="text-[18px] lg:text-[20px] font-semibold text-slate-900">Messages & Tips</h2>
                <div className="flex items-center gap-3 border-b border-slate-200">
                    {['Messages', 'Tips'].map((tab) => (
                        <button
                            key={tab}
                            onClick={() => onTabChange(tab)}
                            className={`relative px-1 py-2 text-[13px] font-medium transition-colors ${activeTab === tab ? '' : 'text-slate-500 hover:text-slate-700'}`}
                            style={activeTab === tab ? { color: BRAND } : undefined}
                        >
                            <span className="inline-flex items-center gap-1.5">
                                <span>{tab}</span>
                                {tab === 'Messages' && messages.some((m) => m.unread) && (
                                    <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-red-500 text-white text-[10px] font-semibold">
                                        {messages.filter((m) => m.unread).length}
                                    </span>
                                )}
                            </span>
                            <span
                                className={`absolute left-0 right-0 -bottom-px h-[3px] transition-opacity ${activeTab === tab ? 'opacity-100' : 'opacity-0'}`}
                                style={{ backgroundColor: BRAND }}
                            />
                        </button>
                    ))}
                </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#EAE7DD] shadow-[0_8px_30px_rgb(0,0,0,0.04)] min-h-[250px] flex flex-col justify-center overflow-hidden">
                {isLoading ? (
                    <div className="p-6"><SectionSkeleton rows={4} /></div>
                ) : isError ? (
                    <div className="p-6">
                        <SectionError
                            message={`We couldn't load ${childName}'s messages.`}
                            onRetry={onRetry}
                        />
                    </div>
                ) : (
                    <>
                        {activeTab === 'Messages' ? (
                            <>
                                <div className="divide-y divide-slate-100 flex-1">
                                    {messages.map((msg) => (
                                        <div key={msg.id} className="p-4 hover:bg-slate-50 transition-colors cursor-pointer">
                                            <div className="flex items-start justify-between gap-3 mb-1">
                                                <div className="flex items-center gap-2">
                                                    {msg.unread && <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: BRAND }} />}
                                                    <span className="text-[13px] font-semibold text-slate-900 truncate">{msg.from}</span>
                                                </div>
                                                <span className="text-[11px] text-slate-400 whitespace-nowrap truncate">{msg.time}</span>
                                            </div>
                                            <p className="text-[12px] font-medium text-slate-600 mb-1 truncate">{msg.subject}</p>
                                            <p className="text-[13px] text-slate-600 leading-relaxed line-clamp-2">{msg.body}</p>
                                        </div>
                                    ))}
                                    {messages.length === 0 && (
                                        <div className="p-8">
                                            <SectionEmpty
                                                headline="No messages yet"
                                                detail={`Any messages or feedback for ${childName} from their teachers will appear here.`}
                                            />
                                        </div>
                                    )}
                                </div>
                                <div className="p-3 bg-slate-50 border-t border-slate-100 text-center">
                                    <button className="text-[13px] font-medium transition-colors hover:opacity-80" style={{ color: BRAND }}>
                                        View All Messages
                                    </button>
                                </div>
                            </>
                        ) : (
                            <div className="p-5 lg:p-6 relative overflow-hidden">
                                {tips.length > 0 ? (
                                    <div className="relative z-10 space-y-4">
                                        {tips.map((tip) => (
                                            <div key={tip.id} className="flex items-start gap-3">
                                                <div className="mt-0.5 p-1.5 bg-white rounded-md shadow-[0_8px_30px_rgb(0,0,0,0.04)]" style={{ color: BRAND }}>
                                                    <Lightbulb className="w-4 h-4" />
                                                </div>
                                                <div>
                                                    <h4 className="text-[14px] font-semibold text-slate-900 truncate">{tip.title}</h4>
                                                    <p className="text-[13px] text-slate-700 mt-1 leading-relaxed truncate">{tip.body}</p>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <SectionEmpty
                                        headline="No tips for today"
                                        detail="Check back later for personalized insights on how to support your child's learning."
                                    />
                                )}
                            </div>
                        )}
                    </>
                )}
            </div>
        </section>
    );
}

// ─── MAIN COMPONENT ───────────────────────────────────────────────────────────

export default function ParentDashboardPage({ embeddedInShell = false, isDemo: isDemoProp }: { embeddedInShell?: boolean; isDemo?: boolean } = {}) {
    const navigate = useNavigate();
    const location = useLocation();
    const { isGateOpen, closeGate, gateActionName } = useAuthGate();
    const routeIsDemo = useDemoMode();
    const isDemo = isDemoProp ?? routeIsDemo;
    const [isSidebarOpen, setIsSidebarOpen] = useSidebarState(true);
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
    const [activePage, setActivePage] = useState('overview');
    const sidebarTheme = getRoleSidebarTheme('parent');

    // ── Welcome strip state (persisted via localStorage) ──
    const WELCOME_KEY = 'elora_parent_welcome_dismissed';
    const [welcomeDismissed, setWelcomeDismissed] = useState<boolean>(
        () => localStorage.getItem(WELCOME_KEY) === 'true'
    );
    const handleDismissWelcome = () => {
        setWelcomeDismissed(true);
        localStorage.setItem(WELCOME_KEY, 'true');
    };
    const [activeChildId, setActiveChildId] = useState<string | null>(null);
    const [isSignOutOpen, setIsSignOutOpen] = useState(false);
    const [perfTab, setPerfTab] = useState('Subjects');
    const [activityFilter, setActivityFilter] = useState('All');
    const [parentAssignmentStatusFilter, setParentAssignmentStatusFilter] = useState<AssignmentLifecycleFilter>('all');
    const [parentAssignmentTypeFilter, setParentAssignmentTypeFilter] = useState<TypeFilterOption>('all');
    const [parentAssignmentClassFilter, setParentAssignmentClassFilter] = useState<string | null>(null);
    const [msgTab, setMsgTab] = useState('Messages');
    const [parentAssignmentSearchQuery, setParentAssignmentSearchQuery] = useState('');
    const [nudgeOpen, setNudgeOpen] = useState(false);
    const [nudgeText, setNudgeText] = useState('');
    const [lastUpdated, setLastUpdated] = useState<string | null>(null);

    const [isAddChildModalOpen, setIsAddChildModalOpen] = useState(false);
    const [addChildCode, setAddChildCode] = useState('');
    const [isAddingChild, setIsAddingChild] = useState(false);

    const { currentUser, login, logout } = useAuth();
    const currentRole: 'parent' = 'parent';
    const fallbackName = isDemo ? demoParentName : (currentUser?.preferredName ?? currentUser?.name ?? 'Parent');
    const [parentName, setParentName] = useState<string>(() => {
        if (isDemo) return demoParentName;
        return getUserGreetingName(currentUser, currentRole, fallbackName);
    });
    const parentId = currentUser?.role === 'parent' ? currentUser.id : 'parent_1';

    React.useEffect(() => {
        if (isDemo) {
            setParentName(demoParentName);
            return;
        }

        setParentName(getUserGreetingName(currentUser, currentRole, fallbackName));
    }, [currentRole, currentUser, fallbackName, isDemo]);

    React.useEffect(() => {
        const onSettings = (event: Event) => {
            const detail = (event as CustomEvent).detail as { role?: string; displayName?: string } | undefined;
            if (!detail || detail.role !== currentRole) return;
            const updated = typeof detail.displayName === 'string' && detail.displayName.trim()
                ? detail.displayName.trim()
                : getUserGreetingName(currentUser, currentRole, fallbackName);
            setParentName(updated);
        };

        window.addEventListener('elora-settings-updated', onSettings as EventListener);
        return () => window.removeEventListener('elora-settings-updated', onSettings as EventListener);
    }, [currentRole, currentUser, fallbackName]);

    React.useEffect(() => {
        const hash = location.hash.replace('#', '').toLowerCase();
        if (!hash) return;

        const hashToPage: Record<string, string> = {
            overview: 'overview',
            children: 'children',
            progress: 'progress',
            assignments: 'assignments',
            messages: 'messages',
        };

        const nextPage = hashToPage[hash];
        if (nextPage) {
            setActivePage(nextPage);
        }
    }, [location.hash]);

    const {
        notifications: parentNotifications,
        unreadCount: notificationsUnreadCount,
        markAllRead: handleMarkAllRead,
        markOneRead: handleMarkOneRead
    } = useNotifications({ userId: isDemo ? '' : parentId, role: 'parent' });

    const handleNotificationClick = async (item: PopoverNotificationItem) => {
        if (!item.original) return;

        // Mark as read in backend
        await handleMarkOneRead(item.original.id);

        // Use the centralized UI helper for default destination mapping.
        const dest = getNotificationDefaultDestination(item.original);
        setActivePage(dest);
    };

    // Format for the popover
    const popoverNotifications: PopoverNotificationItem[] = parentNotifications.map(n => ({
        id: n.id,
        title: n.title,
        message: n.message,
        time: new Date(n.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }),
        type: n.type,
        isRead: n.isRead,
        original: n
    }));

    const [reviewGamePack, setReviewGamePack] = useState<GamePack | null>(null);
    const [reviewActivity, setReviewActivity] = useState<any>(null);
    const [reviewQuestionIndex, setReviewQuestionIndex] = useState(0);

    const [childrenList, setChildrenList] = useState<{ id: string; name: string; level: string }[]>([]);
    const {
        data: rosterChildren,
        isLoading: isLoadingChildren,
        error: childrenError,
        refetch: refetchChildren,
    } = useParentChildren();

    // Listen for child updates
    React.useEffect(() => {
        const updateList = () => {
            const list = parentChildrenService.getChildren();
            setChildrenList(list);
            if (list.length > 0 && !activeChildId) {
                setActiveChildId(list[0].id);
            }
        };
        updateList();
        window.addEventListener('elora-children-updated', updateList);
        return () => window.removeEventListener('elora-children-updated', updateList);
    }, [activeChildId]);
    const [summaryData, setSummaryData] = useState<ParentChildSummary | null>(null);
    const [userInsights, setUserInsights] = useState<dataService.UserInsight[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [isSendingNudge, setIsSendingNudge] = useState(false);

    React.useEffect(() => {
        if (isDemo) {
            const mapped = demoChildren.map((c: any, i: number) => ({
                id: c.id,
                name: c.name,
                level: (c as any).level || (i === 0 ? 'Sec 3 Express' : 'Sec 2NA'),
            }));
            setChildrenList(mapped);
            if (mapped.length > 0) {
                setActiveChildId((prev) => (prev && mapped.some((child) => child.id === prev) ? prev : mapped[0].id));
            }
            setIsLoading(false);
            return;
        }

        // Sync roster children if they exist and we're not in demo
        if (!isDemo && rosterChildren.length > 0) {
            const mapped = rosterChildren.map((child, i) => ({
                id: child.id,
                name: child.name,
                level: (child as any).level || (i === 0 ? 'Sec 3 Express' : 'Sec 2NA'),
            }));
            setChildrenList(mapped);
        }
        setLoadError(null);
        setIsLoading(isLoadingChildren);
    }, [isDemo, rosterChildren, isLoadingChildren, childrenError]);

    const handleRetry = () => {
        if (activeChildId) {
            setIsLoading(true);
            setLoadError(null);
            getParentChildSummary(activeChildId).then(data => {
                setSummaryData(data);
            }).catch(() => {
                setLoadError(`We couldn't load ${activeChild?.name}'s latest data. Please try again.`);
            }).finally(() => setIsLoading(false));
        } else {
            setIsLoading(true);
            void refetchChildren().finally(() => setIsLoading(false));
        }
    };

    React.useEffect(() => {
        if (!activeChildId) return;
        console.log('[ParentDashboard] Fetching summary for child:', activeChildId);
        setIsLoading(true);
        setLoadError(null);

        if (isDemo) {
            dataService.getUserInsights().then(setUserInsights).catch(() => {});
            setSummaryData(demoChildSummary);
            setLastUpdated('Just now');
            setIsLoading(false);
            return;
        }

        Promise.all([
            getParentChildSummary(activeChildId),
            dataService.getUserInsights().catch(() => [])
        ]).then(([data, uInsights]) => {
            console.log('[ParentDashboard] Summary received for:', activeChildId);
            setSummaryData(data);
            setUserInsights(uInsights);
            setLastUpdated(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        }).catch(err => {
            console.warn('[ParentDashboard] Error loading summary (using fallback):', err);
            // Fallback to demoChildSummary to keep the dashboard visual and prevent crashes during pitch/network issues
            setSummaryData(demoChildSummary);
            setLastUpdated('Fallback');
            setLoadError(null);
        }).finally(() => setIsLoading(false));
    }, [activeChildId, isDemo]);

    // Debug logging for the "Human"
    console.log('[ParentDashboard] Render state:', {
        isLoading,
        loadError: !!loadError,
        activeChildId,
        childrenCount: childrenList.length,
        hasSummary: !!summaryData
    });

    const activeChild = childrenList.find((c) => c.id === activeChildId) || null;

    // ── Map API data to UI view model ──────────────────────────────────────
    // Convert stats with iconName strings to components
    const stats = (summaryData?.stats || []).map((s: any) => ({
        ...s,
        icon: iconNameMap[s.iconName] || FileText
    }));

    // ── Linked student profiles + milestone state ──────────────────────────
    const [linkedStudents, setLinkedStudents] = useState<any[]>([]);
    const [milestones, setMilestones] = useState<any[]>([]);

    // Seed localStorage with gorgeous default data on first load (pitch-safe)
    React.useEffect(() => {
        const SEED_KEY = 'elora_parent_data_seeded_v2';
        if (localStorage.getItem(SEED_KEY)) return; // already seeded

        const defaultStudents = [
            {
                id: 'student-alex',
                name: 'Alex',
                level: 'Sec 3 Express',
                className: 'Sec 3 English',
                avatarInitials: 'AL',
                completedAssignments: 7,
                totalAssignments: 10,
                streak: 5,
                lastActive: 'Today',
                status: 'on_track',
            },
            {
                id: 'student-sam',
                name: 'Sam',
                level: 'Sec 1NA',
                className: 'Sec 1 Science',
                avatarInitials: 'SM',
                completedAssignments: 3,
                totalAssignments: 8,
                streak: 2,
                lastActive: 'Yesterday',
                status: 'needs_attention',
            },
        ];

        const defaultMilestones = [
            {
                id: 'ms-1',
                studentId: 'student-alex',
                title: 'BioTech Presentation Preparation',
                dueDate: '2026-07-14',
                progress: 65,
                status: 'in_progress',
            },
            {
                id: 'ms-2',
                studentId: 'student-sam',
                title: 'Science Chapter 4 Quiz',
                dueDate: '2026-07-10',
                progress: 30,
                status: 'at_risk',
            },
        ];

        localStorage.setItem('elora_students', JSON.stringify(defaultStudents));
        localStorage.setItem('elora_milestones', JSON.stringify(defaultMilestones));
        localStorage.setItem(SEED_KEY, 'true');
        window.dispatchEvent(new Event('elora_students_seeded'));
    }, []);

    // Keep linkedStudents + milestones in sync with localStorage
    React.useEffect(() => {
        const load = async () => {
            try {
                // Optimistic Local-First Hydration
                const localS = JSON.parse(localStorage.getItem('elora_students') || '[]');
                const localM = JSON.parse(localStorage.getItem('elora_milestones') || '[]');
                setLinkedStudents(localS);
                setMilestones(localM);

                // Fetch from unified async backend
                const classData = await dataService.getClassroomData('parent');
                const s = classData?.students || [];
                const m = classData?.milestones || [];
                setLinkedStudents(s);
                setMilestones(m);
            } catch { /* safe fallback */ }
        };
        load();
        window.addEventListener('elora_students_seeded', load);
        return () => window.removeEventListener('elora_students_seeded', load);
    }, []);

    const [upcoming, setUpcoming] = useState<any[]>([]);
    const [recentActivity, setRecentActivity] = useState<any[]>([]);

    React.useEffect(() => {
        const syncLocalData = async () => {
            try {
                // Optimistic Local-First Hydration
                const localStoredAssignments = JSON.parse(localStorage.getItem('elora_assignments') || '[]');
                const students = JSON.parse(localStorage.getItem('elora_students') || '[]');
                const currentStudent = students.find((s: any) => s.id === activeChildId) || students[0];
                
                const processAssignments = (assignments: any[]) => {
                    const validAssignments = (assignments || []).filter((a: any) => {
                        const matchesClass = currentStudent?.classes?.some((c: any) => c.id === a.targetClassId);
                        const matchesStudent = a.studentId && currentStudent && a.studentId === currentStudent.id;
                        const isGeneral = a.targetClassId === 'general';
                        return matchesClass || matchesStudent || isGeneral;
                    });
                    
                    const mappedUpcoming = validAssignments.filter((a: any) => a.status !== 'completed').map((a: any) => ({
                        id: a.id,
                        title: a.title,
                        subject: a.subjectName || currentStudent?.classes?.find((c: any) => c.id === a.targetClassId)?.name || undefined,
                        dueDate: a.dueDate ? new Date(a.dueDate).toLocaleDateString() : 'Upcoming',
                        status: a.status === 'overdue' ? 'Overdue' : 'Due soon'
                    }));

                    const mappedActivity = validAssignments.map((a: any) => ({
                        id: `act-${a.id}`,
                        title: a.title,
                        subject: a.subjectName || currentStudent?.classes?.find((c: any) => c.id === a.targetClassId)?.name || undefined,
                        tag: 'Homework',
                        type: 'Assignment',
                        score: a.status === 'completed' ? '100' : undefined,
                        date: a.createdAt ? new Date(a.createdAt).toLocaleDateString() : new Date().toLocaleDateString(),
                        status: a.status === 'completed' ? 'Success' : 'In Progress'
                    }));

                    setUpcoming(mappedUpcoming);
                    setRecentActivity(mappedActivity);
                };

                // Hydrate optimistic read
                processAssignments(localStoredAssignments);

                // Fetch from unified async backend
                const storedAssignments = await dataService.getAssignments('parent', activeChildId || undefined);
                processAssignments(storedAssignments);
            } catch (err) {
                console.error('Failed to sync parent local data', err);
            }
        };

        syncLocalData();

        const handleStorageChange = (e: StorageEvent) => {
            if (e.key === 'elora_assignments' || e.key === 'elora_classes') {
                syncLocalData();
            }
        };

        window.addEventListener('storage', handleStorageChange);
        window.addEventListener('elora_assignments_updated', syncLocalData);

        return () => {
            window.removeEventListener('storage', handleStorageChange);
            window.removeEventListener('elora_assignments_updated', syncLocalData as EventListener);
        };
    }, [activeChildId]);

    const weakTopics = summaryData?.weakTopics || [];
    const subjectScores = (summaryData?.subjectScores && summaryData.subjectScores.length > 0)
        ? summaryData.subjectScores
        : [];

    // Mock data for messages & tips that varies by child
    const messages = React.useMemo(() => {
        if (!activeChildId) return [];
        return [
            {
                id: 'msg-1',
                from: 'Ms. Sarah Lee',
                subject: 'Great progress in Science!',
                body: `I wanted to let you know that ${activeChild?.name || 'your child'} did exceptionally well in today's Science practical. Their understanding of basic circuits is very strong.`,
                time: '2h ago',
                unread: true
            },
            {
                id: 'msg-2',
                from: 'Mr. David Tan',
                subject: 'Math homework reminder',
                body: `Just a friendly reminder that the algebra assignment is due this Friday. ${activeChild?.name || 'your child'} has started but hasn't submitted yet.`,
                time: 'Yesterday',
                unread: false
            }
        ];
    }, [activeChildId, activeChild?.name]);

    const tips = React.useMemo(() => {
        if (!activeChildId) return [];
        const baseTips = [
            {
                id: 'tip-1',
                title: 'Building consistency',
                body: `Try to set a fixed 20-minute slot for ${activeChild?.name || 'your child'} to review weak topics like '${weakTopics.slice(0, 1) || 'Algebra'}' after dinner.`
            },
            {
                id: 'tip-2',
                title: 'Encouragement goes a long way',
                body: "Celebrate small wins! A positive remark about their effort in tough subjects can boost their confidence significantly."
            }
        ];

        const focusInsight = userInsights.find(i => i.key === 'dashboard_focus');
        if (focusInsight) {
            return [
                {
                    id: 'tip-focus',
                    title: 'Current Focus Area',
                    body: focusInsight.value
                },
                ...baseTips
            ];
        }

        return baseTips;
    }, [activeChildId, activeChild?.name, weakTopics, userInsights]);

    const parentInitials = parentName
        .split(' ')
        .map((word) => word.charAt(0).toUpperCase())
        .slice(0, 2)
        .join('');

    const handleOpenNudge = () => setNudgeOpen(true);

    const handleViewReports = () => setActivePage('progress');

    const handleActivityClick = async (activity: any) => {
        if (activity.type === 'quiz' && activity.status === 'at_risk') {
            try {
                // Fetch demo pack to show in review mode
                const pack = await getGamePackById('algebra-basics');
                setReviewGamePack(pack);
                setReviewActivity(activity);
                setReviewQuestionIndex(0);
            } catch (error) {
                console.error("Failed to load game pack for review", error);
            }
        }
    };

    const [showNudgeSuccess, setShowNudgeSuccess] = useState(false);

    // Keep dashboard resilient if any unsupported page id is set.
    React.useEffect(() => {
        const validPages = ['overview', 'children', 'progress', 'assignments', 'messages', 'settings', 'library'];
        if (!validPages.includes(activePage)) {
            setActivePage('overview');
        }
    }, [activePage]);

    const handleSendNudge = async () => {
        if (!activeChildId || !nudgeText.trim()) return;
        setIsSendingNudge(true);
        try {
            await sendParentNudge(activeChildId, nudgeText.trim());
            setNudgeOpen(false);
            setNudgeText('');
            if (isDemo) {
                setShowNudgeSuccess(true);
                setTimeout(() => setShowNudgeSuccess(false), 3000);
            }
        } catch (error) {
            console.error("Failed to send nudge", error);
            alert("Failed to send nudge. Please try again.");
        } finally {
            setIsSendingNudge(false);
        }
    };

    if (reviewGamePack && reviewActivity) {
        const question = reviewGamePack.questions[reviewQuestionIndex];
        const scoreMatch = reviewActivity.score ? parseInt(reviewActivity.score) : 0;
        const totalQuestions = reviewGamePack.questions.length;
        const score = Math.round((scoreMatch / 100) * totalQuestions);

        return (
            <RoleQuizGame
                role="parent"
                mode="review"
                gameTitle={reviewActivity.title}
                topicLabel={reviewGamePack.topic}
                totalQuestions={totalQuestions}
                currentQuestionIndex={reviewQuestionIndex}
                score={score}
                maxScore={totalQuestions}
                livesLeft={3}
                question={{
                    text: question.prompt,
                    choices: question.options,
                    // Mocking selectedIndex to be the correct one if they mostly got it right
                    selectedIndex: question.correctIndex,
                    correctIndex: question.correctIndex,
                    explanation: question.explanation || 'Good job! This is the explanation.'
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
                    setReviewActivity(null);
                }}
            />
        );
    }

    const useLocalShell = !embeddedInShell;

    return (
        <div className="flex h-screen w-full bg-slate-50 overflow-hidden font-sans text-slate-900">
            {isDemo && (
                <>
                    <DemoBanner />
                </>
            )}
                {/* MOBILE BACKDROP */}
                {useLocalShell && isMobileMenuOpen && (
                    <div
                        className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-[60] md:hidden transition-all duration-500 animate-in fade-in"
                        onClick={() => setIsMobileMenuOpen(false)}
                    />
                )}

                {/* ── SIDEBAR ─────────────────────────────────────────────────────── */}
                {useLocalShell && (
                    <div className="flex-none h-full">
                        <aside
                            id="parent-sidebar"
                            className={`fixed inset-y-0 left-0 z-[70] flex flex-col transition-all transition-colors duration-300 ease-in-out 
                                ${isSidebarOpen ? 'w-64' : 'w-20'} 
                                ${sidebarTheme.asideBg} shadow-2xl shadow-slate-900/20
                                h-full md:translate-x-0 
                                ${isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full'}
                                ${sidebarTheme.text}
                            `}
                        >
                    {/* Logo + Header area */}
                    <div className={`h-24 flex items-center border-b ${sidebarTheme.headerBorder} px-8 ${isSidebarOpen ? 'justify-between' : 'justify-center'}`}>
                        <Link to="/" className="flex items-center text-slate-900 hover:text-slate-950 transition-colors overflow-hidden">
                            <EloraLogo className="w-10 h-10 text-current drop-shadow-[0_8px_30px_rgb(0,0,0,0.04)] transition-transform hover:scale-105" withWordmark={isSidebarOpen} />
                        </Link>

                        {/* Mobile close toggle */}
                        <button
                            onClick={() => setIsMobileMenuOpen(false)}
                            className="md:hidden p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-all"
                            title="Close menu"
                        >
                            <X size={22} />
                        </button>
                    </div>

                    {/* Navigation Items */}
                    <nav className="flex-1 px-4 py-8 space-y-2 overflow-y-auto no-scrollbar custom-scrollbar">
                        {SIDEBAR_ITEMS
                            .filter((item) => !(isDemo && (item.id === 'copilot' || item.id === 'progress')))
                            .map((item) => (
                            <SidebarItem
                                key={item.id}
                                icon={item.icon}
                                label={item.label}
                                active={activePage === item.id}
                                collapsed={!isSidebarOpen}
                                onClick={() => {
                                    if (item.id === 'copilot') {
                                        navigate(isDemo ? '/parent/copilot/demo' : '/parent/copilot', {
                                            state: {
                                                source: 'parent-dashboard-overview',
                                                preferredChildId: activeChildId,
                                                childName: activeChild?.name ?? null,
                                            }
                                        });
                                    } else {
                                        setActivePage(item.id);
                                    }
                                }}
                                theme={sidebarTheme}
                            />
                        ))}
                    </nav>

                    {/* Footer / System menu */}
                    <div className={`mt-auto px-4 pt-5 pb-4 border-t ${sidebarTheme.footerBorder} space-y-1.5`}>
                        {!isSidebarOpen && (
                            <button
                                onClick={() => setIsSidebarOpen(true)}
                                className="flex items-center justify-center w-full p-2.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors mb-2"
                                title="Expand sidebar"
                            >
                                <PanelLeftOpen size={20} />
                            </button>
                        )}

                        <SidebarItem
                            icon={MonitorPlay}
                            label="Library"
                            active={activePage === 'library'}
                            onClick={() => {
                                setIsMobileMenuOpen(false);
                                navigate(isDemo ? '/parent/demo/library' : '/parent/library');
                                setActivePage('library');
                            }}
                            collapsed={!isSidebarOpen}
                            theme={sidebarTheme}
                            className={isSidebarOpen ? "justify-center" : ""}
                        />
                        <SidebarItem
                            icon={Settings}
                            label="Settings"
                            active={activePage === 'settings'}
                            onClick={() => {
                                setIsMobileMenuOpen(false);
                                navigate(isDemo ? '/parent/demo/settings' : '/parent/settings');
                                setActivePage('settings');
                            }}
                            collapsed={!isSidebarOpen}
                            theme={sidebarTheme}
                            className={isSidebarOpen ? "justify-center" : ""}
                        />
                        <button
                            onClick={() => setIsSignOutOpen(true)}
                            className={`flex w-full items-center justify-center gap-3 px-4 py-3 rounded-xl text-sm font-medium text-slate-500 hover:bg-orange-50 hover:text-[#D97706] transition-colors`}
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
                        {useLocalShell && <DashboardHeader
                        role="parent"
                        displayName={parentName}
                        roleLabel="PARENT"
                        avatarInitials={parentInitials}
                        onMobileMenuToggle={() => setIsMobileMenuOpen(true)}
                        searchPlaceholder="Search kids' progress..."
                        notificationsNode={
                            <NotificationsPopover
                                items={popoverNotifications}
                                unreadCount={notificationsUnreadCount}
                                onMarkAllRead={handleMarkAllRead}
                                onNotificationClick={handleNotificationClick}
                                badgeColor="bg-orange-500"
                                unreadDotColor="bg-orange-500"
                                unreadBgColor="bg-orange-50/20"
                                headerTextColor="text-orange-600"
                            />
                        }
                    />}
                    <DashboardShell className="p-3 lg:p-4" contentClassName="space-y-4">

                            {activePage === 'overview' && (
                                <div className="bg-[#DB844A] rounded-3xl px-6 md:px-8 py-4 md:py-5 relative overflow-hidden shadow-lg border border-[#DB844A] flex flex-col min-h-[140px]">

                                    <div className="relative z-10 flex flex-col h-full text-white">
                                        {(() => {
                                            const briefing = getDailyBriefing('parent', parentName);
                                            return (
                                                <>
                                                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[10px] font-semibold bg-slate-950/20 text-white/90 mb-4 border border-white/10 uppercase tracking-[0.2em] w-fit">
                                                        <Heart size={12} className="text-orange-200" />
                                                        <span>{briefing.badge}</span>
                                                    </div>
                                                    <DashboardGreeting 
                                                        title={briefing.title}
                                                        displayName={parentName}
                                                        subtext={briefing.subtitle}
                                                        subtextClass="text-orange-100 max-w-xl leading-relaxed"
                                                        className="mb-2"
                                                    />
                                                </>
                                            );
                                        })()}

                                        <div className="mt-4 flex flex-wrap gap-3">
                                            <button
                                                onClick={() => handleOpenNudge()}
                                                className="px-5 py-2 bg-white text-[#DB844A] rounded-xl font-semibold text-sm shadow-md hover:shadow-lg hover:scale-[1.02] active:scale-95 transition-all flex items-center gap-2"

                                            >
                                                <Send size={16} />
                                                Send a Nudge
                                            </button>
                                        </div>

                                        <button
                                            onClick={() => handleViewReports()}
                                            className="mt-4 w-full border-t border-orange-200/50 py-3 text-sm font-semibold text-white hover:bg-orange-50/20 transition-colors inline-flex items-center justify-center gap-2"
                                        >
                                            <BookOpen size={16} />
                                            Review latest results
                                        </button>
                                    </div>
                                </div>
                            )}

                            {activePage !== 'overview' && activePage !== 'settings' && (
                                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                                    <div>
                                        <h1 className="text-[24px] lg:text-[26px] font-semibold text-slate-900 tracking-tight">
                                            {activePage === 'progress' && 'Progress & Reports'}
                                            {activePage === 'assignments' && 'Assignments & Quizzes'}
                                            {activePage === 'messages' && 'Messages & Tips'}
                                            {activePage === 'children' && 'My Children'}
                                        </h1>
                                        {activeChild && (
                                            <div className="flex items-center gap-2 mt-1">
                                                <p className="text-[15px] text-slate-500">Viewing</p>
                                                {childrenList.length > 1 ? (
                                                    <select
                                                        value={activeChildId || ''}
                                                        onChange={(e) => setActiveChildId(e.target.value)}
                                                        className="text-[15px] font-medium bg-transparent outline-none cursor-pointer hover:opacity-80 transition-opacity"
                                                        style={{ color: BRAND }}
                                                    >
                                                        {childrenList.map((c) => (
                                                            <option key={c.id} value={c.id} className="text-slate-900">
                                                                {c.name} – {c.level}
                                                            </option>
                                                        ))}
                                                    </select>
                                                ) : (
                                                    <p className="text-[15px] text-slate-500">
                                                        <span className="font-medium truncate" style={{ color: BRAND }}>
                                                            {activeChild.name}
                                                        </span>{' '}
                                                        – {activeChild.level}
                                                    </p>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-3">
                                        <button
                                            onClick={() => handleOpenNudge()}
                                            className="flex items-center gap-2 px-4 py-2 text-white rounded-lg text-[14px] font-medium transition-colors shadow-[0_8px_30px_rgb(0,0,0,0.04)] hover:opacity-90"
                                            style={{ backgroundColor: BRAND }}
                                        >
                                            <Send className="w-4 h-4" />
                                            Send a Nudge
                                        </button>
                                    </div>
                                </div>
                            )}

                            {/* ── DATA VIEW ── */}
                            {isLoading && !activeChild ? (
                                <div className="space-y-6">
                                    <SectionSkeleton rows={3} />
                                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                        <SectionSkeleton rows={5} />
                                        <SectionSkeleton rows={5} />
                                    </div>
                                </div>
                            ) : loadError && !activeChild ? (
                                <div className="bg-white rounded-2xl border border-[#EAE7DD] shadow-[0_8px_30px_rgb(0,0,0,0.04)] p-12 text-center">
                                    <SectionError
                                        message="We encountered an issue loading your family data. Please try again."
                                        onRetry={handleRetry}
                                    />
                                </div>
                            ) : !activeChild ? (
                                <div className="bg-white rounded-2xl border border-[#EAE7DD] shadow-[0_8px_30px_rgb(0,0,0,0.04)] p-12 text-center">
                                    <SectionEmpty
                                        headline="No children found"
                                        detail="It looks like there are no students linked to this parent account. Please contact support if this is an error."
                                    />
                                </div>
                            ) : (
                                <div className="relative">
                                    {/* Loading Overlay (Optional, but user wanted sections to handle it) */}
                                    {/* We now pass isLoading and loadError to sections individually */}
                                    <>

                                        {/* ── OVERVIEW ──────────────────────────────────────────────── */}
                                        {activePage === 'overview' && (
                                            <>
                                                <DashboardTour
                                                    role="parent"
                                                    isVisible={!welcomeDismissed}
                                                    onAction1={() => navigate(isDemo ? '/parent/copilot/demo' : '/parent/copilot', {
                                                        state: {
                                                            source: 'parent-dashboard-tour',
                                                            preferredChildId: activeChildId,
                                                            childName: activeChild?.name ?? null,
                                                        }
                                                    })}
                                                    onAction2={() => setActivePage('progress')}
                                                    onDismiss={handleDismissWelcome}
                                                />

                                                {/* ── LINKED STUDENT PROFILES CARD ─────────────────── */}
                                                {linkedStudents.length > 0 && (
                                                    <div className="mt-6">
                                                        <div className="flex items-center justify-between mb-3">
                                                            <h2 className="text-sm font-semibold tracking-tight text-slate-800">
                                                                Linked Student Profiles
                                                            </h2>
                                                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-700 uppercase tracking-wider">
                                                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                                                                {linkedStudents.length} tracked
                                                            </span>
                                                        </div>
                                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                                            {linkedStudents.map((student: any) => {
                                                                const myMilestone = milestones.find((m: any) => m.studentId === student.id);
                                                                const completionPct = student.totalAssignments > 0
                                                                    ? Math.round((student.completedAssignments / student.totalAssignments) * 100)
                                                                    : 0;
                                                                const isOnTrack = student.status === 'on_track';
                                                                return (
                                                                    <div
                                                                        key={student.id}
                                                                        className="bg-white border border-amber-100 rounded-xl p-5 shadow-[0_2px_12px_rgba(245,158,11,0.05)] hover:shadow-[0_4px_20px_rgba(245,158,11,0.12)] transition-shadow group"
                                                                    >
                                                                        {/* Profile header */}
                                                                        <div className="flex items-start gap-3 mb-4">
                                                                            <div
                                                                                className="w-11 h-11 rounded-full flex items-center justify-center text-white text-[13px] font-bold shrink-0 shadow-md truncate"
                                                                                style={{ background: 'linear-gradient(135deg, #DB844A 0%, #F59E0B 100%)' }}
                                                                            >
                                                                                {student.avatarInitials}
                                                                            </div>
                                                                            <div className="flex-1 min-w-0">
                                                                                <div className="flex items-center justify-between gap-2">
                                                                                    <p className="text-[15px] font-semibold text-slate-900 truncate">{student.name}</p>
                                                                                    <span
                                                                                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border shrink-0 ${
                                                                                            isOnTrack
                                                                                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                                                                : 'bg-orange-50 text-orange-700 border-orange-200'
                                                                                        }`}
                                                                                    >
                                                                                        {isOnTrack ? 'On Track' : 'Needs Help'}
                                                                                    </span>
                                                                                </div>
                                                                                <p className="text-[12px] text-slate-500 mt-0.5">{student.className} · {student.level}</p>
                                                                            </div>
                                                                        </div>

                                                                        {/* Assignment velocity bar */}
                                                                        <div className="mb-3">
                                                                            <div className="flex items-center justify-between mb-1.5">
                                                                                <span className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">Assignment Velocity</span>
                                                                                <span className="text-[12px] font-semibold tabular-nums" style={{ color: BRAND }}>
                                                                                    {student.completedAssignments}/{student.totalAssignments} done
                                                                                </span>
                                                                            </div>
                                                                            <div className="h-2 rounded-full bg-amber-100 overflow-hidden">
                                                                                <div
                                                                                    className="h-full rounded-full transition-all duration-700"
                                                                                    style={{
                                                                                        width: `${completionPct}%`,
                                                                                        background: 'linear-gradient(90deg, #DB844A 0%, #F59E0B 100%)'
                                                                                    }}
                                                                                />
                                                                            </div>
                                                                            <div className="flex items-center justify-between mt-1">
                                                                                <span className="text-[11px] text-slate-400">
                                                                                    🔥 {student.streak}-day streak · Last active: {student.lastActive}
                                                                                </span>
                                                                                <span className="text-[11px] font-semibold" style={{ color: BRAND }}>{completionPct}%</span>
                                                                            </div>
                                                                        </div>

                                                                        {/* Milestone chip */}
                                                                        {myMilestone && (
                                                                            <div className="mb-4 px-3 py-2 rounded-lg bg-amber-50/70 border border-amber-200/60">
                                                                                <div className="flex items-center justify-between gap-2">
                                                                                    <div className="flex items-center gap-2 min-w-0">
                                                                                        <Award className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                                                                        <span className="text-[12px] font-medium text-slate-700 truncate">{myMilestone.title}</span>
                                                                                    </div>
                                                                                    <span
                                                                                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded border shrink-0 ${
                                                                                            myMilestone.status === 'at_risk'
                                                                                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                                                                                : 'bg-amber-50 text-amber-700 border-amber-300'
                                                                                        }`}
                                                                                    >
                                                                                        {myMilestone.progress}%
                                                                                    </span>
                                                                                </div>
                                                                            </div>
                                                                        )}

                                                                        {/* Ask Copilot micro-button */}
                                                                        <button
                                                                            onClick={() => navigate(
                                                                                isDemo ? '/parent/copilot/demo' : '/parent/copilot',
                                                                                {
                                                                                    state: {
                                                                                        source: 'parent-student-profile-card',
                                                                                        preferredChildId: student.id,
                                                                                        childName: student.name,
                                                                                        scaffoldingPrompt: `Tell me how ${student.name} is doing overall, and what I can do at home to help them improve in ${student.className}.`,
                                                                                    }
                                                                                }
                                                                            )}
                                                                            className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-[13px] font-semibold text-white transition-all hover:opacity-90 hover:shadow-md active:scale-[0.98] mt-1"
                                                                            style={{ background: 'linear-gradient(135deg, #DB844A 0%, #F59E0B 100%)' }}
                                                                        >
                                                                            <Sparkles className="w-3.5 h-3.5" />
                                                                            Ask Copilot about {student.name}
                                                                        </button>
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>
                                                    </div>
                                                )}

                                                {/* TODAY AT A GLANCE – SUMMARY TILES */}

                                                <div>
                                                    <h2 className="text-sm font-semibold tracking-tight text-slate-800 mt-10 mb-3">
                                                        Overview for {activeChild?.name || 'your child'}
                                                    </h2>
                                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                                                        {isLoading ? (
                                                            Array.from({ length: 4 }).map((_, i) => (
                                                                <div key={i} className="bg-white rounded-2xl border border-[#EAE7DD] shadow-[0_8px_30px_rgb(0,0,0,0.04)] p-5 flex items-center gap-4 animate-pulse">
                                                                    <div className="w-10 h-10 bg-slate-100 rounded-lg shrink-0" />
                                                                    <div className="flex-1 space-y-2">
                                                                        <div className="h-2.5 bg-slate-100 rounded w-1/2" />
                                                                        <div className="h-4 bg-slate-200 rounded w-3/4" />
                                                                    </div>
                                                                </div>
                                                            ))
                                                        ) : loadError ? (
                                                            <div className="col-span-full">
                                                                <SectionError
                                                                    message={`We couldn't load ${activeChild?.name}'s stats.`}
                                                                    onRetry={handleRetry}
                                                                />
                                                            </div>
                                                        ) : (
                                                            stats.map((stat, i) => (
                                                                <SummaryCard
                                                                    key={i}
                                                                    icon={stat.icon}
                                                                    label={stat.label}
                                                                    value={stat.value}
                                                                    trend={stat.trend}
                                                                />
                                                            ))
                                                        )}
                                                    </div>
                                                </div>

                                                {/* TWO-COLUMN LAYOUT */}
                                                <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,3fr)] gap-6 mt-6">
                                                    <div className="space-y-6 lg:order-2">
                                                        <ProgressSection
                                                            subjectScores={subjectScores}
                                                            weakTopics={weakTopics}
                                                            perfTab={perfTab}
                                                            onTabChange={setPerfTab}
                                                            isLoading={isLoading}
                                                            isError={!!loadError}
                                                            onRetry={handleRetry}
                                                            childName={activeChild?.name}
                                                            lastUpdated={lastUpdated}
                                                        />
                                                        <ActivityList
                                                            activities={recentActivity}
                                                            filter={activityFilter}
                                                            onFilterChange={setActivityFilter}
                                                            onActivityClick={handleActivityClick}
                                                            isLoading={isLoading}
                                                            isError={!!loadError}
                                                            onRetry={handleRetry}
                                                            childName={activeChild?.name}
                                                        />
                                                    </div>
                                                    <div className="space-y-6 lg:order-1 lg:mt-6">
                                                        <UpcomingList
                                                            items={upcoming}
                                                            onViewAll={() => setActivePage('assignments')}
                                                            isLoading={isLoading}
                                                            isError={!!loadError}
                                                            onRetry={handleRetry}
                                                            childName={activeChild?.name}
                                                        />
                                                        <MessageFeed
                                                            messages={messages}
                                                            tips={tips}
                                                            activeTab={msgTab}
                                                            onTabChange={setMsgTab}
                                                            isLoading={isLoading}
                                                            isError={!!loadError}
                                                            onRetry={handleRetry}
                                                            childName={activeChild?.name}
                                                        />
                                                    </div>
                                                </div>
                                            </>
                                        )}

                                        {/* ── PROGRESS & REPORTS ────────────────────────────────────── */}
                                        {activePage === 'progress' && (
                                            <div className="space-y-6">
                                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                                    {isLoading ? (
                                                        Array.from({ length: 3 }).map((_, i) => (
                                                            <div key={i} className="bg-white rounded-2xl border border-[#EAE7DD] shadow-[0_8px_30px_rgb(0,0,0,0.04)] p-6 flex items-center gap-4 animate-pulse">
                                                                <div className="w-10 h-10 bg-slate-100 rounded-lg shrink-0" />
                                                                <div className="flex-1 space-y-2">
                                                                    <div className="h-2.5 bg-slate-100 rounded w-1/2" />
                                                                    <div className="h-4 bg-slate-200 rounded w-3/4" />
                                                                </div>
                                                            </div>
                                                        ))
                                                    ) : loadError ? (
                                                        <div className="col-span-full">
                                                            <SectionError message={`We couldn't load ${activeChild?.name}'s status cards.`} onRetry={handleRetry} />
                                                        </div>
                                                    ) : (
                                                        stats.map((stat, i) => (
                                                            <SummaryCard key={i} icon={stat.icon} label={stat.label} value={stat.value} trend={stat.trend} />
                                                        ))
                                                    )}
                                                </div>
                                                <ProgressSection
                                                    subjectScores={subjectScores}
                                                    weakTopics={weakTopics}
                                                    perfTab={perfTab}
                                                    onTabChange={setPerfTab}
                                                    isLoading={isLoading}
                                                    isError={!!loadError}
                                                    onRetry={handleRetry}
                                                    childName={activeChild?.name}
                                                    lastUpdated={lastUpdated}
                                                />
                                                {!isLoading && !loadError && (
                                                    weakTopics.length > 0 ? (
                                                        <div className="flex flex-col gap-2.5 p-4 sm:px-5 sm:py-4 bg-white border border-slate-200 rounded-2xl shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
                                                            <div className="flex items-center">
                                                                <span className="px-2.5 py-1 rounded-full text-[12px] font-medium border bg-orange-50 text-orange-700 border-orange-200">
                                                                    Needs practice
                                                                </span>
                                                            </div>
                                                            <div className="flex flex-col gap-0.5">
                                                                <span className="text-[14px] font-medium text-slate-900">
                                                                    {weakTopics.join(', ')}
                                                                </span>
                                                                <span className="text-[13px] text-slate-500 leading-relaxed">
                                                                    {activeChild?.name} could use a bit more support here.
                                                                </span>
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <div className="flex flex-col gap-2.5 p-4 sm:px-5 sm:py-4 bg-white border border-slate-200 rounded-2xl shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
                                                            <div className="flex items-center">
                                                                <span className="px-2.5 py-1 rounded-full text-[12px] font-medium border bg-teal-50 text-teal-700 border-teal-200">
                                                                    On track
                                                                </span>
                                                            </div>
                                                            <div className="flex flex-col gap-0.5">
                                                                <span className="text-[14px] font-medium text-slate-900">
                                                                    Everything looks great
                                                                </span>
                                                                <span className="text-[13px] text-slate-500 leading-relaxed">
                                                                    {activeChild?.name} is making steady progress.
                                                                </span>
                                                            </div>
                                                        </div>
                                                    )
                                                )}
                                            </div>
                                        )}

                                        {/* ── ASSIGNMENTS ───────────────────────────────────────────── */}
                                        {activePage === 'assignments' && (
                                            <div className="flex flex-col gap-6">
                                                <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                                                    <div>
                                                        <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Assignments & Quizzes</h2>
                                                        <p className="text-[14px] text-slate-500 mt-1">Review your child's current work, deadlines, and learning outcomes.</p>
                                                    </div>
                                                </div>


                                                <div className="space-y-4">
                                                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                                                        <div className="w-full md:max-w-md">
                                                            <AssignmentSearchBar 
                                                                value={parentAssignmentSearchQuery}
                                                                onChange={setParentAssignmentSearchQuery}
                                                                placeholder={`Search ${activeChild?.name || 'child'}'s assignments...`}
                                                            />
                                                        </div>
                                                        <AssignmentLifecycleTabs
                                                            role="parent"
                                                            activeFilter={parentAssignmentStatusFilter as AssignmentLifecycleFilter}
                                                            onFilterChange={(f) => setParentAssignmentStatusFilter(f)}
                                                            counts={{
                                                                all: upcoming.length + recentActivity.length,
                                                                active: upcoming.filter(a => { const s = String(a.status || '').toLowerCase(); return !s.includes('overdue') && !s.includes('at_risk') && !s.includes('at risk'); }).length,
                                                                // Attention = incomplete items that need action (overdue or at risk, not yet submitted)
                                                                attention: upcoming.filter(a => { const s = String(a.status || '').toLowerCase(); return s.includes('overdue') || s.includes('at_risk') || s.includes('at risk'); }).length,
                                                                // Closed = all completed activity items (regardless of at_risk flag)
                                                                closed: recentActivity.length
                                                            }}
                                                        />
                                                    </div>

                                                    <section>
                                                        {(() => {
                                                            const mergedItems = [
                                                                ...upcoming.map((item) => ({
                                                                    id: `upcoming-${item.id}`,
                                                                    title: item.title,
                                                                    subject: item.subject,
                                                                    dueDate: item.dueDate,
                                                                    status: item.status,
                                                                    score: '--',
                                                                    source: 'upcoming' as const,
                                                                    original: item,
                                                                })),
                                                                ...recentActivity.map((item) => ({
                                                                    id: `activity-${item.id}`,
                                                                    title: item.title,
                                                                    subject: item.subject,
                                                                    dueDate: item.date,
                                                                    status: item.status,
                                                                    score: item.score || '--',
                                                                    source: 'activity' as const,
                                                                    original: item,
                                                                })),
                                                            ];

                                                            const filtered = mergedItems.filter((item) => {
                                                                const matchesSearch = parentAssignmentSearchQuery === '' || 
                                                                    item.title.toLowerCase().includes(parentAssignmentSearchQuery.toLowerCase()) ||
                                                                    item.subject.toLowerCase().includes(parentAssignmentSearchQuery.toLowerCase());

                                                                const statusLower = String(item.status || '').toLowerCase();
                                                                const isAtRisk = statusLower.includes('at_risk') || statusLower.includes('at risk');
                                                                const isOverdue = statusLower.includes('overdue');
                                                                const isCompleted = item.source === 'activity';
                                                                let matchesLifecycle = true;
                                                                if (parentAssignmentStatusFilter === 'active')
                                                                    // Active: upcoming items that are NOT overdue or at_risk
                                                                    matchesLifecycle = item.source === 'upcoming' && !isOverdue && !isAtRisk;
                                                                else if (parentAssignmentStatusFilter === 'attention')
                                                                    // Attention: upcoming items that need action (overdue or at_risk but not yet submitted)
                                                                    matchesLifecycle = item.source === 'upcoming' && (isOverdue || isAtRisk);
                                                                else if (parentAssignmentStatusFilter === 'closed')
                                                                    // Closed: all completed items (including at-risk ones)
                                                                    matchesLifecycle = isCompleted;

                                                                return matchesSearch && matchesLifecycle;
                                                            });

                                                            if (filtered.length === 0) {
                                                                return (
                                                                    <div className="bg-white rounded-2xl border border-slate-100 p-16 text-center shadow-sm">
                                                                        <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-4 text-slate-300">
                                                                            <Inbox size={32} />
                                                                        </div>
                                                                        <h3 className="text-lg font-semibold text-slate-900">No assignments found</h3>
                                                                        <p className="text-sm text-slate-500 mt-1 max-w-xs mx-auto">Try adjusting your filters or search query.</p>
                                                                    </div>
                                                                );
                                                            }

                                                            const renderAssignment = (item: any) => {
                                                                const statusLower = String(item.status || '').toLowerCase();
                                                                let statusType: 'overdue' | 'due_soon' | 'completed' | 'active' | 'attention' = 'active';
                                                                if (statusLower.includes('overdue')) statusType = 'overdue';
                                                                else if (item.source === 'activity') statusType = 'completed';
                                                                else if (statusLower.includes('at_risk') || statusLower.includes('at risk')) statusType = 'attention';
                                                                
                                                                // check if due soon
                                                                const dueDate = item.dueDate ? new Date(item.dueDate).getTime() : Number.POSITIVE_INFINITY;
                                                                if (statusType === 'active' && dueDate <= Date.now() + (48 * 60 * 60 * 1000)) {
                                                                    statusType = 'due_soon';
                                                                }
                                                                
                                                                const parsedScore = Number.parseInt(String(item.score || ''), 10);
                                                                const hasNumericScore = Number.isFinite(parsedScore);

                                                                return (
                                                                    <AssignmentRowBase
                                                                        key={item.id}
                                                                        role="parent"
                                                                        title={item.title}
                                                                        typeLabel={item.source === 'activity' ? 'COMPLETED' : 'UPCOMING'}
                                                                        className={item.subject}
                                                                        topic={item.title.split(' ')[0]} // Mock topic
                                                                        status={statusType}
                                                                        statusLabel={item.status || (item.source === 'activity' ? 'Completed' : 'Active')}
                                                                        dueDate={item.dueDate || 'No date'}
                                                                        metrics={{
                                                                            label1: 'SCORE',
                                                                            value1: hasNumericScore ? `${parsedScore}%` : '--',
                                                                            label2: 'AVG. TIME',
                                                                            value2: '12m',
                                                                            label3: 'STATUS',
                                                                            value3: statusType.toUpperCase()
                                                                        }}
                                                                        progressPercent={hasNumericScore ? parsedScore : (statusType === 'completed' ? 100 : 30)}
                                                                        missionType={item.original?.missionType}
                                                                        difficulty={item.original?.difficulty}
                                                                        rewardXp={item.original?.rewardXp}
                                                                        rewardBadge={item.original?.rewardBadge}
                                                                        rewardLabel={item.original?.rewardLabel}
                                                                        onClick={() => {
                                                                            if (item.source === 'activity') {
                                                                                void handleActivityClick(item.original);
                                                                            } else {
                                                                                setActivePage('progress');
                                                                            }
                                                                        }}
                                                                    />
                                                                );
                                                            };

                                                            const getStatusCategory = (item: any) => {
                                                                const statusLower = String(item.status || '').toLowerCase();
                                                                if (statusLower.includes('overdue') || statusLower.includes('at_risk') || statusLower.includes('at risk')) return 'overdue';
                                                                if (item.source === 'activity') return 'completed';
                                                                const dueDate = item.dueDate ? new Date(item.dueDate).getTime() : Number.POSITIVE_INFINITY;
                                                                if (dueDate <= Date.now() + (48 * 60 * 60 * 1000)) return 'dueSoon';
                                                                return 'active';
                                                            };

                                                            const overdueItems = filtered.filter(a => getStatusCategory(a) === 'overdue');
                                                            const dueSoonItems = filtered.filter(a => getStatusCategory(a) === 'dueSoon');
                                                            const activeItems = filtered.filter(a => getStatusCategory(a) === 'active');
                                                            const completedItems = filtered.filter(a => getStatusCategory(a) === 'completed');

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
                                                    </section>
                                                </div>
                                            </div>
                                        )}

                                        {/* ── MESSAGES & TIPS ───────────────────────────────────────── */}
                                        {activePage === 'messages' && (
                                            <div className="max-w-2xl">
                                                <MessageFeed
                                                    messages={messages}
                                                    tips={tips}
                                                    activeTab={msgTab}
                                                    onTabChange={setMsgTab}
                                                    isLoading={isLoading}
                                                    isError={!!loadError}
                                                    onRetry={handleRetry}
                                                    childName={activeChild?.name}
                                                />
                                            </div>
                                        )}

                                        {/* ── CHILDREN ──────────────────────────────────────────────── */}
                                        {activePage === 'children' && (
                                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                                                {childrenList.map(child => (
                                                    <ClassSummaryCard
                                                        key={child.id}
                                                        role="parent"
                                                        name={child.name}
                                                        subject={child.level}
                                                        themeColor={activeChildId === child.id ? 'orange' : undefined}
                                                        onEnter={() => {
                                                            setActiveChildId(child.id);
                                                            setActivePage('overview');
                                                        }}
                                                        metaPrimaryNode={
                                                            <div className="space-y-2">
                                                                <div className="flex items-center gap-2">
                                                                    <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                                                                    <span className="text-[12px] font-medium text-slate-600">Active in Math Classroom</span>
                                                                </div>
                                                                <div className="flex items-center gap-2 text-slate-400 text-[11px] font-medium">
                                                                    <Clock size={14} />
                                                                    <span>Last active 2h ago</span>
                                                                </div>
                                                            </div>
                                                        }
                                                        metaSecondaryNode={
                                                            activeChildId === child.id ? (
                                                                <span className="text-orange-600 font-semibold uppercase tracking-widest text-[9px] bg-orange-50 px-2 py-0.5 rounded-full border border-orange-100">
                                                                    Selected
                                                                </span>
                                                            ) : undefined
                                                        }
                                                    />
                                                ))}

                                                {/* Add Child Card */}
                                                <div 
                                                    onClick={() => setIsAddChildModalOpen(true)}
                                                    className="group cursor-pointer rounded-2xl border-2 border-dashed border-slate-200 bg-white p-6 flex flex-col items-center justify-center text-center gap-4 hover:border-[#DB844A] hover:bg-[#DB844A]/5 transition-all min-h-[220px]"
                                                >
                                                    <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 group-hover:bg-[#DB844A]/10 group-hover:text-[#DB844A] transition-colors">
                                                        <Plus size={24} />
                                                    </div>
                                                    <div>
                                                        <h3 className="text-[14px] font-bold text-slate-900">Add a Child</h3>
                                                        <p className="text-[12px] text-slate-500 mt-1">Connect your child's Elora account to see their progress.</p>
                                                    </div>
                                                </div>
                                            </div>
                                        )}

                                        {/* Bottom padding */}
                                        <div className="h-8" />

                                    </>
                                </div>
                            )}

                    </DashboardShell>
                    </div>
                </main>

                {/* ── SEND A NUDGE MODAL ──────────────────────────────────────────── */}
                {nudgeOpen && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
                        <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
                            <div className="p-6 border-b border-slate-100 flex justify-between items-start">
                                <div>
                                    <div className="flex items-center gap-2 mb-1">
                                        <span
                                            className="px-2 py-0.5 text-[11px] font-semibold rounded-md"
                                            style={{ backgroundColor: `${BRAND}15`, color: BRAND }}
                                        >
                                            {activeChild?.name} – {activeChild?.level}
                                        </span>
                                    </div>
                                    <h2 className="text-[20px] font-semibold text-slate-900">Send a Nudge</h2>
                                    <p className="text-[13px] text-slate-500 mt-1">Encourage {activeChild?.name || 'your child'} to get back on track.</p>
                                </div>
                                <button
                                    onClick={() => setNudgeOpen(false)}
                                    className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full transition-colors"
                                >
                                    <X className="w-5 h-5" />
                                </button>
                            </div>

                            <div className="p-6 space-y-4">
                                <div className="flex flex-wrap gap-2">
                                    {[
                                        `Keep it up, ${activeChild?.name || 'buddy'}! 💪`,
                                        'Time to practice! ⏰',
                                        `Don't forget your assignment! 📝`,
                                    ].map((preset) => (
                                        <button
                                            key={preset}
                                            onClick={() => setNudgeText(preset)}
                                            className="px-3 py-1.5 bg-slate-50 border border-slate-200 text-[13px] font-medium text-slate-700 rounded-lg hover:border-slate-300 transition-colors"
                                        >
                                            {preset}
                                        </button>
                                    ))}
                                </div>
                                <textarea
                                    value={nudgeText}
                                    onChange={(e) => setNudgeText(e.target.value)}
                                    rows={3}
                                    placeholder={`Write a custom message to ${activeChild?.name || 'your child'}…`}
                                    className="w-full px-4 py-3 border border-slate-200 rounded-xl text-[14px] text-slate-700 focus:outline-none resize-none placeholder:text-slate-400 focus:ring-2"
                                    style={{ '--tw-ring-color': `${BRAND}40` } as any}
                                />
                            </div>

                            <div className="p-6 bg-slate-50 border-t border-slate-100 flex justify-end gap-3">
                                <button
                                    onClick={() => setNudgeOpen(false)}
                                    className="px-4 py-2 text-[14px] font-medium text-slate-600 hover:text-slate-900 transition-colors"
                                    disabled={isSendingNudge}
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={handleSendNudge}
                                    disabled={!nudgeText.trim() || isSendingNudge}
                                    className="px-5 py-2 text-white rounded-lg text-[14px] font-medium transition-colors shadow-[0_8px_30px_rgb(0,0,0,0.04)] flex items-center gap-2 hover:opacity-90 disabled:opacity-50"
                                    style={{ backgroundColor: BRAND }}
                                >
                                    <Send className="w-4 h-4" />
                                    {isSendingNudge ? 'Sending...' : 'Send Nudge'}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* ── ADD CHILD MODAL ──────────────────────────────────────────── */}
                {isAddChildModalOpen && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
                        <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
                            <div className="p-6 border-b border-slate-100 flex justify-between items-start">
                                <div>
                                    <h2 className="text-[20px] font-semibold text-slate-900">Add a Child</h2>
                                    <p className="text-[13px] text-slate-500 mt-1">Enter the connection code provided by your child's school.</p>
                                </div>
                                <button
                                    onClick={() => setIsAddChildModalOpen(false)}
                                    className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full transition-colors"
                                >
                                    <X className="w-5 h-5" />
                                </button>
                            </div>

                            <div className="p-6 space-y-4">
                                <input
                                    type="text"
                                    value={addChildCode}
                                    onChange={(e) => setAddChildCode(e.target.value.toUpperCase())}
                                    placeholder="e.g. A7B9-C3D4"
                                    className="w-full px-4 py-3 border border-slate-200 rounded-xl text-[16px] text-center font-mono tracking-widest text-slate-700 focus:outline-none placeholder:text-slate-400 focus:ring-2 uppercase"
                                    style={{ '--tw-ring-color': `${BRAND}40` } as any}
                                    maxLength={9}
                                />
                            </div>

                            <div className="p-6 bg-slate-50 border-t border-slate-100 flex justify-end gap-3">
                                <button
                                    onClick={() => setIsAddChildModalOpen(false)}
                                    className="px-4 py-2 text-[14px] font-medium text-slate-600 hover:text-slate-900 transition-colors"
                                    disabled={isAddingChild}
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={() => {
                                        if (!addChildCode.trim()) return;
                                        setIsAddingChild(true);
                                        // Simulate API call and connect a mock child
                                        setTimeout(() => {
                                            setIsAddingChild(false);
                                            setIsAddChildModalOpen(false);
                                            
                                            // Realistically, different codes could link different mock profiles
                                            // For now, we'll just add "Wei Ting" as a new connected child
                                            const newChild = parentChildrenService.addChild('Wei Ting', 'Sec 3 Express');
                                            
                                            setActiveChildId(newChild.id);
                                            setAddChildCode('');
                                            // No alert, just smooth UI transition
                                        }, 1200);
                                    }}
                                    disabled={!addChildCode.trim() || isAddingChild}
                                    className="px-5 py-2 text-white rounded-lg text-[14px] font-medium transition-colors shadow-[0_8px_30px_rgb(0,0,0,0.04)] flex items-center gap-2 hover:opacity-90 disabled:opacity-50"
                                    style={{ backgroundColor: BRAND }}
                                >
                                    {isAddingChild ? 'Connecting...' : 'Connect Child'}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

            <AuthGateModal 
                isOpen={isGateOpen} 
                onClose={closeGate} 
                actionName={gateActionName} 
            />
        </div>
    );
}


