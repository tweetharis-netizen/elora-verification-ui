const fs = require('fs');
const filepath = 'c:/Users/tweet/elora(new)/elora-verification-ui/src/pages/StudentDashboardPage.tsx';
let content = fs.readFileSync(filepath, 'utf8');

content = content.replace(
    "import { AssignmentLifecycleTabs, AssignmentLifecycleFilter } from '../components/assignments/AssignmentLifecycleTabs';",
    "import { AssignmentFilterBar, StatusFilterOption, TypeFilterOption } from '../components/assignments/AssignmentFilterBar';"
);

content = content.replace(
    /const \[reviewLifecycleFilter, setReviewLifecycleFilter\] = useState.*?\('all'\);/,
    "const [statusFilter, setStatusFilter] = useState<StatusFilterOption>('all');\n    const [typeFilter, setTypeFilter] = useState<TypeFilterOption>('all');"
);

const oldTabs = `                                                        <AssignmentLifecycleTabs
                                                            role="student"
                                                            activeFilter={reviewLifecycleFilter as AssignmentLifecycleFilter}
                                                            onFilterChange={(f) => setReviewLifecycleFilter(f)}
                                                            counts={{
                                                                all: normalisedAssignments.length,
                                                                // Active = in-progress or not-started work (not yet submitted/done, not attention)
                                                                active: normalisedAssignments.filter(a => {
                                                                    const s = String(a.status || '').toLowerCase();
                                                                    return s !== 'completed' && s !== 'success' && s !== 'submitted' && s !== 'scored' && s !== 'danger' && s !== 'at_risk' && s !== 'overdue';
                                                                }).length,
                                                                // Attention = overdue or at_risk items
                                                                attention: normalisedAssignments.filter(a => {
                                                                    const s = String(a.status || '').toLowerCase();
                                                                    return s === 'danger' || s === 'at_risk' || s === 'overdue';
                                                                }).length,
                                                                // Closed = completed, submitted, or scored items
                                                                closed: normalisedAssignments.filter(a => {
                                                                    const s = String(a.status || '').toLowerCase();
                                                                    return s === 'completed' || s === 'success' || s === 'submitted' || s === 'scored';
                                                                }).length
                                                            }}
                                                        />`;

const newBar = `                                                        <div className="w-full mt-4">
                                                            <AssignmentFilterBar
                                                                classes={Array.from(new Set(normalisedAssignments.map(a => a.className))).sort()}
                                                                activeClass={activeClassFilter}
                                                                onClassChange={setActiveClassFilter}
                                                                activeStatus={statusFilter}
                                                                onStatusChange={setStatusFilter}
                                                                activeType={typeFilter}
                                                                onTypeChange={setTypeFilter}
                                                            />
                                                        </div>`;
content = content.replace(oldTabs, newBar);

const oldLogic = `                                                                const statusLower = String(a.status || '').toLowerCase();
                                                                const isSubmitted = statusLower === 'submitted' || statusLower === 'scored';
                                                                const isCompleted = statusLower === 'completed' || statusLower === 'success';
                                                                const isAttention = statusLower === 'danger' || statusLower === 'at_risk' || statusLower === 'overdue';
                                                                let matchesLifecycle = true;
                                                                if (reviewLifecycleFilter === 'active')
                                                                    // Active: work not yet submitted, not done, not needing attention
                                                                    matchesLifecycle = !isCompleted && !isSubmitted && !isAttention;
                                                                else if (reviewLifecycleFilter === 'attention')
                                                                    // Attention: overdue or at risk
                                                                    matchesLifecycle = isAttention;
                                                                else if (reviewLifecycleFilter === 'closed')
                                                                    // Closed: submitted or fully completed
                                                                    matchesLifecycle = isCompleted || isSubmitted;

                                                                return matchesSearch && matchesClass && matchesLifecycle;`;

const newLogic = `                                                                const statusLower = String(a.status || '').toLowerCase();
                                                                const isSubmitted = statusLower === 'submitted' || statusLower === 'scored';
                                                                const isCompleted = statusLower === 'completed' || statusLower === 'success';
                                                                const isOverdue = statusLower === 'danger' || statusLower === 'at_risk' || statusLower === 'overdue';
                                                                const dueDate = a.dueDate ? new Date(a.dueDate).getTime() : Number.POSITIVE_INFINITY;
                                                                const isDueSoon = dueDate <= Date.now() + (48 * 60 * 60 * 1000) && !isCompleted && !isSubmitted && !isOverdue;
                                                                
                                                                let matchesStatus = true;
                                                                if (statusFilter === 'completed') matchesStatus = isCompleted || isSubmitted;
                                                                else if (statusFilter === 'overdue') matchesStatus = isOverdue;
                                                                else if (statusFilter === 'due_soon') matchesStatus = isDueSoon;

                                                                const isMission = a.source === 'mission' || a.type === 'mission' || (a.metrics && a.metrics.xp);
                                                                let matchesType = true;
                                                                if (typeFilter === 'mission') matchesType = isMission;
                                                                else if (typeFilter === 'standard') matchesType = !isMission;

                                                                return matchesSearch && matchesClass && matchesStatus && matchesType;`;

content = content.replace(oldLogic, newLogic);

content = content.replace(
    /\{\(searchQuery !== '' \|\| activeClassFilter \|\| reviewLifecycleFilter !== 'all'\) && \(/g,
    `{(searchQuery !== '' || activeClassFilter || statusFilter !== 'all' || typeFilter !== 'all') && (`
);

content = content.replace(
    /setReviewLifecycleFilter\('all'\);/g,
    `setStatusFilter('all');\n                                                                                    setTypeFilter('all');`
);

fs.writeFileSync(filepath, content, 'utf8');
console.log('Patched StudentDashboardPage.tsx');
