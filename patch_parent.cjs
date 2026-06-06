const fs = require('fs');
const filepath = 'c:/Users/tweet/elora(new)/elora-verification-ui/src/pages/ParentDashboardPage.tsx';
let content = fs.readFileSync(filepath, 'utf8');

content = content.replace(
    "import { AssignmentLifecycleTabs, AssignmentLifecycleFilter } from '../components/assignments/AssignmentLifecycleTabs';",
    "import { AssignmentFilterBar, StatusFilterOption, TypeFilterOption } from '../components/assignments/AssignmentFilterBar';"
);

content = content.replace(
    /const \[parentAssignmentStatusFilter, setParentAssignmentStatusFilter\] = useState.*?\('all'\);/,
    "const [parentAssignmentStatusFilter, setParentAssignmentStatusFilter] = useState<StatusFilterOption>('all');\n    const [parentAssignmentTypeFilter, setParentAssignmentTypeFilter] = useState<TypeFilterOption>('all');\n    const [parentAssignmentClassFilter, setParentAssignmentClassFilter] = useState<string | null>(null);"
);

const oldTabs = `                                                        <AssignmentLifecycleTabs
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
                                                        />`;

const newBar = `                                                        <div className="w-full mt-4">
                                                            <AssignmentFilterBar
                                                                classes={Array.from(new Set([...upcoming, ...recentActivity].map(a => a.subject))).sort()}
                                                                activeClass={parentAssignmentClassFilter}
                                                                onClassChange={setParentAssignmentClassFilter}
                                                                activeStatus={parentAssignmentStatusFilter}
                                                                onStatusChange={setParentAssignmentStatusFilter}
                                                                activeType={parentAssignmentTypeFilter}
                                                                onTypeChange={setParentAssignmentTypeFilter}
                                                            />
                                                        </div>`;
content = content.replace(oldTabs, newBar);

const oldLogic = `                                                                const statusLower = String(item.status || '').toLowerCase();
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

                                                                return matchesSearch && matchesLifecycle;`;

const newLogic = `                                                                const statusLower = String(item.status || '').toLowerCase();
                                                                const isOverdue = statusLower.includes('overdue') || statusLower.includes('at_risk') || statusLower.includes('at risk');
                                                                const isCompleted = item.source === 'activity';
                                                                const dueDate = item.dueDate ? new Date(item.dueDate).getTime() : Number.POSITIVE_INFINITY;
                                                                const isDueSoon = dueDate <= Date.now() + (48 * 60 * 60 * 1000) && !isCompleted && !isOverdue;
                                                                
                                                                let matchesStatus = true;
                                                                if (parentAssignmentStatusFilter === 'completed') matchesStatus = isCompleted;
                                                                else if (parentAssignmentStatusFilter === 'overdue') matchesStatus = isOverdue && !isCompleted;
                                                                else if (parentAssignmentStatusFilter === 'due_soon') matchesStatus = isDueSoon && !isCompleted;

                                                                const isMission = item.original?.missionType || item.original?.rewardXp;
                                                                let matchesType = true;
                                                                if (parentAssignmentTypeFilter === 'mission') matchesType = !!isMission;
                                                                else if (parentAssignmentTypeFilter === 'standard') matchesType = !isMission;

                                                                const matchesClass = !parentAssignmentClassFilter || item.subject === parentAssignmentClassFilter;

                                                                return matchesSearch && matchesClass && matchesStatus && matchesType;`;

content = content.replace(oldLogic, newLogic);

fs.writeFileSync(filepath, content, 'utf8');
console.log('Patched ParentDashboardPage.tsx');
