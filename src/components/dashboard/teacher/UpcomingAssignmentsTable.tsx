import React from 'react';
import { Plus, MoreHorizontal, FileText, Clock } from 'lucide-react';
import { DashboardCard } from '../../ui/DashboardCard';
import { SectionSkeleton } from '../../ui/SectionStates';

export interface UpcomingAssignmentsTableProps {
    assignmentsSectionRef: React.RefObject<HTMLElement>;
    highlightAssignments: boolean;
    upcomingAssignments: any[];
    setIsCreateModalOpen: (isOpen: boolean) => void;
    statusFilter: string;
    setStatusFilter: (status: string) => void;
    classFilter: string;
    setClassFilter: (cls: string) => void;
    availableClasses: string[];
    loading: boolean;
    assignments: any[];
    filteredAssignments: any[];
    handleViewAssignment: (id: string) => void;
    navigate: (path: string) => void;
    isDemo: boolean;
    setActiveTab: any;
}

export function UpcomingAssignmentsTable({
    assignmentsSectionRef,
    highlightAssignments,
    upcomingAssignments,
    setIsCreateModalOpen,
    statusFilter,
    setStatusFilter,
    classFilter,
    setClassFilter,
    availableClasses,
    loading,
    assignments,
    filteredAssignments,
    handleViewAssignment,
    navigate,
    isDemo,
    setActiveTab
}: UpcomingAssignmentsTableProps) {
    return (
        <section ref={assignmentsSectionRef}>
            <DashboardCard
                variant="canonical"
                as="section"
                className={`scroll-mt-6 ${highlightAssignments ? 'border-teal-400 shadow-md ring-4 ring-teal-50' : ''} transition-all duration-700`}
                bodyClassName="p-3.5"
            >
                <div className="flex items-center justify-between mb-3 gap-3 flex-wrap">
                    <h2 className="text-[18px] lg:text-[20px] font-semibold text-slate-900 tracking-tight">
                        Upcoming {upcomingAssignments.length > 0 && <span className="text-slate-400 font-normal">· {upcomingAssignments.length}</span>}
                    </h2>
                    <div className="flex items-center gap-2 ml-auto">
                        <button
                            onClick={() => setIsCreateModalOpen(true)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-semibold transition-all shadow-sm hover:shadow-md active:scale-95"
                        >
                            <Plus size={13} />
                            New
                        </button>
                        <button className="text-teal-600 hover:text-teal-700 p-1">
                            <MoreHorizontal size={20} />
                        </button>
                    </div>
                </div>

                {/* Slim Filter Bar */}
                <div className="flex flex-wrap items-center gap-2 mb-4 bg-[#FDFBF5] p-2 rounded-xl border border-[#EAE7DD] text-sm">
                    <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider px-2">Filters:</div>

                    <select
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                        className="bg-white border border-[#EAE7DD] rounded-lg px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-teal-500/50 focus:border-teal-500 font-medium text-slate-700"
                    >
                        <option value="all">All Statuses</option>
                        <option value="needs_attention">Needs Attention</option>
                        <option value="on_track">On Track</option>
                        <option value="completed">Completed</option>
                    </select>

                    <select
                        value={classFilter}
                        onChange={(e) => setClassFilter(e.target.value)}
                        className="bg-white border border-[#EAE7DD] rounded-lg px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-teal-500/50 focus:border-teal-500 font-medium text-slate-700"
                    >
                        <option value="all">All Classes</option>
                        {(availableClasses || []).map(cls => (
                            <option key={cls} value={cls}>{cls}</option>
                        ))}
                    </select>

                    {(statusFilter !== 'all' || classFilter !== 'all') && (
                        <button
                            onClick={() => { setStatusFilter('all'); setClassFilter('all'); }}
                            className="text-xs font-semibold text-slate-500 hover:text-slate-800 ml-auto px-2 transition-colors"
                        >
                            Clear filters
                        </button>
                    )}
                </div>

                {loading ? (
                    <SectionSkeleton rows={2} />
                ) : (
                    <div className="space-y-3">
                        {/* Local state-driven assignments (newly created) */}
                        {assignments.map((task: any) => (
                            <div key={task.id} className="group flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-3.5 rounded-[14px] border border-transparent hover:border-slate-200/60 bg-transparent hover:bg-slate-50/50 transition-all cursor-pointer">
                                <div className="flex items-center gap-3.5 min-w-0">
                                    <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-sm border bg-slate-50/50 border-slate-100/50 text-slate-500">
                                        <FileText size={18} />
                                    </div>
                                    <div className="min-w-0">
                                        <h3 className="text-[14px] font-bold text-slate-800 truncate group-hover:text-teal-700 transition-colors">
                                            {task.title}
                                        </h3>
                                        <div className="flex items-center gap-2 mt-0.5 text-[12px] font-medium text-slate-500 truncate">
                                            <span className="text-slate-700 truncate">{task.class}</span>
                                            <span className="text-slate-300">•</span>
                                            <span className="flex items-center gap-1">
                                                <Clock size={10} /> {task.due}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                                <div className="flex items-center gap-3 shrink-0 text-right pl-2">
                                    <span className="px-2.5 py-1 rounded-full text-[10px] font-bold tracking-wide uppercase bg-teal-50 text-teal-700 border border-teal-100">{task.difficulty} • {task.xp} XP</span>
                                    <div className="px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-widest bg-slate-100 text-slate-600">Active</div>
                                </div>
                            </div>
                        ))}
                        {/* Backend-driven assignments */}
                        {(filteredAssignments || []).map((item: any) => {
                            const statusLower = item.status.toLowerCase();
                            let statusType: 'overdue' | 'due_soon' | 'completed' | 'active' | 'attention' = 'active';
                            if (['needs attention', 'warning', 'overdue'].includes(statusLower)) statusType = 'overdue';
                            else if (['due tomorrow', 'due soon'].includes(statusLower)) statusType = 'due_soon';
                            else if (['completed', 'scored'].includes(statusLower)) statusType = 'completed';

                            return (
                                <div key={item.id} onClick={() => handleViewAssignment(item.id)} className="group flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-3.5 rounded-[14px] border border-transparent hover:border-slate-200/60 bg-transparent hover:bg-slate-50/50 transition-all cursor-pointer">
                                    <div className="flex items-center gap-3.5 min-w-0">
                                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-sm border ${statusType === 'overdue' ? 'bg-rose-50/50 border-rose-100/50 text-rose-600' : statusType === 'due_soon' ? 'bg-amber-50/50 border-amber-100/50 text-amber-600' : 'bg-slate-50/50 border-slate-100/50 text-slate-500'}`}>
                                            <FileText size={18} />
                                        </div>
                                        <div className="min-w-0">
                                            <h3 className="text-[14px] font-bold text-slate-800 truncate group-hover:text-teal-700 transition-colors">
                                                {item.title}
                                            </h3>
                                            <div className="flex items-center gap-2 mt-0.5 text-[12px] font-medium text-slate-500 truncate">
                                                <span className="text-slate-700 truncate">{item.class}</span>
                                                <span className="text-slate-300">•</span>
                                                <span className={`flex items-center gap-1 ${statusType === 'overdue' ? 'text-rose-600' : statusType === 'due_soon' ? 'text-amber-600' : ''}`}>
                                                    <Clock size={10} /> {item.due !== 'No date' ? item.due : 'No date'}
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-4 shrink-0 text-right pl-2">
                                        <div className="hidden xs:block">
                                            <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-0.5">Submitted</div>
                                            <div className="text-[13px] font-bold text-slate-700 tabular-nums font-mono">{item.submitted}/{item.total}</div>
                                        </div>
                                        <div className={`px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-widest ${statusType === 'overdue' ? 'bg-rose-50 text-rose-600' : statusType === 'due_soon' ? 'bg-amber-50 text-amber-600' : 'bg-slate-100 text-slate-600'}`}>
                                            {statusType === 'overdue' ? 'Overdue' : statusType === 'due_soon' ? 'Due Soon' : 'Active'}
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                        {assignments.length === 0 && (filteredAssignments || []).length === 0 && (
                            <div className="py-8 text-center">
                                <p className="text-sm font-medium text-slate-500">No upcoming assignments scheduled</p>
                                <p className="text-xs text-slate-400 mt-1">Create an assignment to start tracking student progress.</p>
                            </div>
                        )}
                    </div>
                )}

                <button
                    onClick={() => {
                        navigate(isDemo ? '/teacher/demo/assignments' : '/teacher/assignments');
                        setActiveTab('assignments');
                    }}
                    className="w-full mt-4 py-2.5 text-sm font-semibold text-teal-600 hover:text-teal-700 bg-teal-50 hover:bg-teal-100 rounded-xl transition-colors"
                >
                    View all assignments
                </button>
            </DashboardCard>
        </section>
    );
}
