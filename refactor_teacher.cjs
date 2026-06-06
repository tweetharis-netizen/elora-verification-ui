const fs = require('fs');

const filepath = 'c:/Users/tweet/elora(new)/elora-verification-ui/src/pages/TeacherDashboardPage.tsx';
let content = fs.readFileSync(filepath, 'utf8');

// Find the start of the block
const startTag = '{(isDemo ? filteredReviewItems : prioritizedReviewItems).map((item) => {';
const startIndex = content.indexOf(startTag);

if (startIndex === -1) {
    console.error("Could not find map block start.");
    process.exit(1);
}

// Find the end by balancing braces
let braceCount = 0;
let endIndex = -1;

for (let i = startIndex; i < content.length; i++) {
    if (content[i] === '{') braceCount++;
    else if (content[i] === '}') {
        braceCount--;
        if (braceCount === 0) {
            endIndex = i;
            break;
        }
    }
}

if (endIndex === -1) {
    console.error("Could not find map block end.");
    process.exit(1);
}

const replacement = `
                                                    {(() => {
                                                        const renderAssignment = (item: any) => {
                                                            const totalCount = Math.max(item.totalCount || 0, 0);
                                                            const submittedCount = Math.min(Math.max(item.submittedCount || 0, 0), totalCount || 0);
                                                            const submissionPercent = totalCount > 0 ? Math.round((submittedCount / totalCount) * 100) : 0;
                                                            const avgScore = item.averageScore != null ? \`\${item.averageScore}%\` : '--';

                                                            const handleViewDetails = () => {
                                                                if (item.type === 'assignment') {
                                                                    handleViewAssignment(item.id);
                                                                } else {
                                                                    setSelectedItem({
                                                                        name: item.title,
                                                                        class: item.className,
                                                                        tag: item.topic,
                                                                        status: item.statusLabel,
                                                                    });
                                                                }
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
                                                                    key={\`\${item.type}-\${item.id}\`}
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
                                                                        value1: \`\${submittedCount}/\${totalCount}\`,
                                                                        label2: 'Pending',
                                                                        value2: \`\${totalCount - submittedCount}\`,
                                                                        label3: 'Avg Score',
                                                                        value3: avgScore
                                                                    }}
                                                                    progressPercent={submissionPercent}
                                                                    onClick={handleViewDetails}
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
                                                                        <h3 className="text-[13px] font-bold uppercase tracking-[0.15em] text-teal-700 border-b border-slate-100 pb-2 flex items-center gap-2">
                                                                            <FileText size={16} /> Active Assignments
                                                                        </h3>
                                                                        <div className="space-y-3">{activeItems.map(renderAssignment)}</div>
                                                                    </div>
                                                                )}
                                                                {completedItems.length > 0 && (
                                                                    <div className="space-y-4">
                                                                        <h3 className="text-[13px] font-bold uppercase tracking-[0.15em] text-emerald-600 border-b border-slate-100 pb-2 flex items-center gap-2">
                                                                            <CheckCircle2 size={16} /> Completed
                                                                        </h3>
                                                                        <div className="space-y-3">{completedItems.map(renderAssignment)}</div>
                                                                    </div>
                                                                )}
                                                                {currentItems.length === 0 && (
                                                                    <div className="py-12 text-center border-2 border-dashed border-slate-200 rounded-2xl bg-slate-50 flex flex-col items-center justify-center space-y-3">
                                                                        <FileText size={48} className="text-slate-300" />
                                                                        <h3 className="text-lg font-bold text-slate-700">No assignments found</h3>
                                                                        <p className="text-sm text-slate-500 max-w-sm mx-auto">
                                                                            There are no assignments matching your current filter criteria.
                                                                        </p>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        );
                                                    })()}
`;

const newContent = content.substring(0, startIndex) + replacement.trim() + content.substring(endIndex + 1);

fs.writeFileSync(filepath, newContent, 'utf8');
console.log('Teacher Dashboard assignment mapping refactored!');
