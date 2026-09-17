import React from 'react';
import { BookOpen, Users, Clock, TrendingUp } from 'lucide-react';
import { DashboardCard } from '../../ui/DashboardCard';
import { StatusBadge } from '../../ui/StatusBadge';

// We import StatCard if it's available or define it here if not, but it seems to exist in TeacherDashboardPage.tsx or somewhere else.
// I will just define a StatCard inline if not imported, or copy it.
// Let's assume it can be imported or we can just pass the classHealth and stats props directly.

export interface TeacherMetricsCardsProps {
    classHealth: any;
    loading: boolean;
    insightsLoading: boolean;
    handleDrillDown: (filters: { statusFilter?: string, classFilter?: string, action?: string }) => void;
    stats: {
        classesTodayStat?: any;
        studentsStat?: any;
        gradingStat?: any;
        avgScoreStat?: any;
    };
    StatCard: React.FC<any>;
    selectedClassroomId?: string;
}

export function TeacherMetricsCards({ 
    classHealth, 
    loading, 
    insightsLoading, 
    handleDrillDown, 
    stats: { classesTodayStat, studentsStat, gradingStat, avgScoreStat },
    StatCard,
    selectedClassroomId
}: TeacherMetricsCardsProps) {
    if (!classHealth || loading || insightsLoading) return null;

    const authoritativeClassId = selectedClassroomId || classHealth?.classId;
    const targetClassFilter = authoritativeClassId || classHealth?.className;

    return (
        <section className="space-y-1">
            <DashboardCard variant="canonical" bodyClassName="p-3.5">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <DashboardCard variant="canonical" className="border-l-4 border-l-teal-500" bodyClassName="p-0">
                            <div className="p-3.5 bg-teal-50/20 dark:bg-transparent">
                                <div className="flex items-start justify-between gap-3">
                                    <div>
                                        <p className="text-[11px] font-medium uppercase tracking-widest text-slate-500">Students needing support</p>
                                        <div className="mt-2 flex items-center gap-2">
                                            <span className="text-[40px] leading-none font-semibold text-teal-700 tabular-nums truncate">
                                                {classHealth.studentsNeedingSupport ?? 0}
                                            </span>
                                            <div className="flex -space-x-2">
                                                {(classHealth.supportInitials ?? []).map((initials: string, idx: number) => (
                                                    <span
                                                        key={`${initials}-${idx}`}
                                                        className="w-6 h-6 rounded-full border border-white dark:border-zinc-700 bg-teal-500/10 dark:bg-zinc-800 text-teal-700 dark:text-teal-400 text-[10px] font-medium inline-flex items-center justify-center truncate"
                                                    >
                                                        {initials}
                                                    </span>
                                                ))}
                                            </div>
                                            {classHealth.studentsNeedingSupport > 0 && (
                                                <span className="px-2 py-1 rounded-full bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400 border border-teal-200 dark:border-teal-800/50 text-xs font-semibold">
                                                    Priority
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                </div>
                                {classHealth.activeStudents === 0 ? (
                                    <p className="mt-3 text-sm text-slate-600">No students enrolled yet — Invite students to get started.</p>
                                ) : classHealth.studentsNeedingSupport === 0 ? (
                                    <p className="mt-3 text-sm text-slate-600">All tracked students are currently on track.</p>
                                ) : (
                                    <p className="mt-3 text-sm text-slate-600">
                                        {classHealth.studentsNeedingSupport} student{classHealth.studentsNeedingSupport === 1 ? '' : 's'} flagged for extra guidance.
                                    </p>
                                )}
                            </div>
                            {classHealth.studentsNeedingSupport > 0 && (
                                <button
                                    onClick={() => handleDrillDown({ statusFilter: 'needs_attention', classFilter: classHealth.className })}
                                    className="w-full border-t border-teal-100 dark:border-zinc-800 py-3 text-sm font-semibold text-teal-700 dark:text-teal-400 hover:bg-teal-50/50 dark:hover:bg-zinc-800/50 transition-colors"
                                >
                                    View students needing support
                                </button>
                            )}
                        </DashboardCard>

                        <DashboardCard variant="canonical" bodyClassName="p-3.5">
                            <p className="text-[11px] font-medium uppercase tracking-widest text-slate-500">Class status</p>
                            <div className="mt-2">
                                <StatusBadge status={classHealth.status} />
                            </div>
                            <p className="mt-2 text-sm text-slate-600 truncate">{classHealth.className}</p>
                        </DashboardCard>

                        <DashboardCard variant="canonical" className="sm:col-span-2" bodyClassName="p-3.5">
                            <p className="text-[11px] font-medium uppercase tracking-widest text-slate-500">Top struggle topic</p>
                            <p className="mt-2 text-base font-semibold text-slate-900 truncate">
                                {classHealth.topStruggleTopic ?? 'No major topic risk'}
                            </p>
                            <p className="mt-1 text-xs text-slate-500">
                                {classHealth.topStruggleTopic
                                    ? (classHealth.topStruggleDetail || 'Identified from recent student submissions')
                                    : (classHealth.activeStudents === 0 ? 'No students enrolled yet' : 'All recent topics on track')}
                            </p>
                        </DashboardCard>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <StatCard
                            icon={<BookOpen className="text-teal-600" size={20} />}
                            label={classesTodayStat?.label ?? 'Classes Today'}
                            value={loading ? '…' : classesTodayStat?.value ?? '—'}
                            trendValue={classesTodayStat?.trendValue}
                            status={classesTodayStat?.status}
                        />
                        <StatCard
                            icon={<Users className="text-teal-600" size={20} />}
                            label={studentsStat?.label ?? 'Active Students'}
                            value={loading ? '…' : studentsStat?.value ?? '—'}
                            trendValue={studentsStat?.trendValue}
                            status={studentsStat?.status}
                        />
                        <StatCard
                            icon={<Clock className="text-orange-500" size={20} />}
                            label={gradingStat?.label ?? 'Pending Grading'}
                            value={loading ? '…' : gradingStat?.value ?? '—'}
                            trendValue={gradingStat?.trendValue}
                            status={gradingStat?.status}
                            onClick={
                                Number(gradingStat?.value) > 0 && targetClassFilter
                                    ? () => handleDrillDown({ action: 'grade', classFilter: targetClassFilter })
                                    : undefined
                            }
                        />
                        <StatCard
                            icon={<TrendingUp className="text-teal-600" size={20} />}
                            label={avgScoreStat?.label ?? 'Average Score'}
                            value={loading ? '…' : avgScoreStat?.value ?? '—'}
                            trendValue={avgScoreStat?.trendValue}
                            status={avgScoreStat?.status}
                        />
                    </div>
                </div>
            </DashboardCard>
        </section>
    );
}
