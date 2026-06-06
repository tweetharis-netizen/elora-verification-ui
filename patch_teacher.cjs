const fs = require('fs');
const filepath = 'c:/Users/tweet/elora(new)/elora-verification-ui/src/pages/TeacherDashboardPage.tsx';
let content = fs.readFileSync(filepath, 'utf8');

content = content.replace(
    "import { AssignmentRowBase } from '../components/assignments/AssignmentRowBase';",
    "import { AssignmentRowBase } from '../components/assignments/AssignmentRowBase';\nimport { AssignmentFilterBar, StatusFilterOption, TypeFilterOption } from '../components/assignments/AssignmentFilterBar';"
);

content = content.replace(
    "const [reviewStatusFilter, setReviewStatusFilter] = useState('all');",
    "const [reviewStatusFilter, setReviewStatusFilter] = useState<StatusFilterOption>('all');\n    const [reviewTypeFilter, setReviewTypeFilter] = useState<TypeFilterOption>('all');"
);
content = content.replace(
    "const [reviewClassFilter, setReviewClassFilter] = useState('all');",
    "const [reviewClassFilter, setReviewClassFilter] = useState<string | null>(null);"
);
content = content.replace(
    "const [reviewLifecycleFilter, setReviewLifecycleFilter] = useState<'all' | 'active' | 'attention' | 'closed'>('all');",
    ""
);

const oldLogic = `    const filteredReviewItems = React.useMemo(() => {
        return reviewItems.filter((item) => {
            const statusMatch = reviewStatusFilter === 'all' || item.status === reviewStatusFilter;
            const classMatch = reviewClassFilter === 'all' || item.className === reviewClassFilter;
            const searchMatch = normalizedReviewSearch === '' || [
                item.title,
                item.className,
                item.topic,
                item.statusLabel,
                item.type,
                new Date(item.dueDate).toLocaleDateString(),
            ].some((value) => value.toLowerCase().includes(normalizedReviewSearch));
            let lifecycleMatch = true;
            if (reviewLifecycleFilter === 'active') {
                lifecycleMatch = item.status !== 'completed';
            } else if (reviewLifecycleFilter === 'attention') {
                lifecycleMatch = item.status === 'overdue' || item.needsAttention;
            } else if (reviewLifecycleFilter === 'closed') {
                lifecycleMatch = item.status === 'completed';
            }

            return statusMatch && classMatch && lifecycleMatch && searchMatch;
        });
    }, [normalizedReviewSearch, reviewItems, reviewClassFilter, reviewLifecycleFilter, reviewStatusFilter]);`;

const newLogic = `    const filteredReviewItems = React.useMemo(() => {
        return reviewItems.filter((item) => {
            const classMatch = !reviewClassFilter || item.className === reviewClassFilter;
            const searchMatch = normalizedReviewSearch === '' || [
                item.title,
                item.className,
                item.topic,
                item.statusLabel,
                item.type,
                new Date(item.dueDate).toLocaleDateString(),
            ].some((value) => value.toLowerCase().includes(normalizedReviewSearch));
            
            const statusLower = String(item.status || '').toLowerCase();
            const isCompleted = statusLower === 'completed';
            const isOverdue = statusLower === 'overdue' || item.needsAttention;
            const dueDate = item.dueDate ? new Date(item.dueDate).getTime() : Number.POSITIVE_INFINITY;
            const isDueSoon = dueDate <= Date.now() + (48 * 60 * 60 * 1000) && !isCompleted && !isOverdue;

            let statusMatch = true;
            if (reviewStatusFilter === 'completed') statusMatch = isCompleted;
            else if (reviewStatusFilter === 'overdue') statusMatch = isOverdue;
            else if (reviewStatusFilter === 'due_soon') statusMatch = isDueSoon;

            const isMission = item.type === 'mission';
            let typeMatch = true;
            if (reviewTypeFilter === 'mission') typeMatch = isMission;
            else if (reviewTypeFilter === 'standard') typeMatch = !isMission;

            return statusMatch && classMatch && typeMatch && searchMatch;
        });
    }, [normalizedReviewSearch, reviewItems, reviewClassFilter, reviewStatusFilter, reviewTypeFilter]);`;

content = content.replace(oldLogic, newLogic);

// Replace the top filter pill-bar
const topFilterRegex = /\{\!isDemo && \(\s*<div className="rounded-xl border border-\[\#E2E8F0\] bg-white p-2 shadow-none">[\s\S]*?<\/div>\s*\)\}/;
content = content.replace(topFilterRegex, `{!isDemo && (
                                                        <div className="w-full">
                                                            <AssignmentFilterBar
                                                                classes={reviewClasses}
                                                                activeClass={reviewClassFilter}
                                                                onClassChange={setReviewClassFilter}
                                                                activeStatus={reviewStatusFilter}
                                                                onStatusChange={setReviewStatusFilter}
                                                                activeType={reviewTypeFilter}
                                                                onTypeChange={setReviewTypeFilter}
                                                            />
                                                        </div>
                                                    )}`);

// Replace the old filter string 
content = content.replace(
    /\{reviewLifecycleFilter === 'all' \? 'All assignments' : reviewLifecycleFilter === 'active' \? 'Active assignments' : reviewLifecycleFilter === 'attention' \? 'Priority queue' : 'Closed assignments'\}/,
    "{reviewStatusFilter === 'all' ? 'All assignments' : reviewStatusFilter === 'due_soon' ? 'Due soon' : reviewStatusFilter === 'overdue' ? 'Priority queue' : 'Closed assignments'}"
);

fs.writeFileSync(filepath, content, 'utf8');
console.log('Patched TeacherDashboardPage.tsx');
