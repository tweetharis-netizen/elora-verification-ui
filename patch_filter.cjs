const fs = require('fs');

const filepath = 'c:/Users/tweet/elora(new)/elora-verification-ui/src/pages/TeacherDashboardPage.tsx';
let content = fs.readFileSync(filepath, 'utf8');

const regex = /const filteredReviewItems = React\.useMemo\(\(\) => \{\s*return reviewItems\.filter\(\(item\) => \{[\s\S]*?\}\);\s*\}, \[reviewItems, reviewStatusFilter, reviewClassFilter, reviewSearchQuery\]\);/;

const replacement = `const filteredReviewItems = React.useMemo(() => {
        return reviewItems.filter((item) => {
            const classMatch = reviewClassFilter === null || reviewClassFilter === 'all' || item.className === reviewClassFilter;
            const typeMatch = reviewTypeFilter === 'all' || (reviewTypeFilter === 'mission' && item.type === 'mission') || (reviewTypeFilter === 'standard' && item.type !== 'mission');
            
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
    }, [reviewItems, reviewStatusFilter, reviewTypeFilter, reviewClassFilter, reviewSearchQuery]);`;

// Since the regex might be tricky with dependency arrays (which might have changed), I'll do a string replacement on the block directly
// I'll just find the start and end of `const filteredReviewItems = React.useMemo(`
const startIndex = content.indexOf('const filteredReviewItems = React.useMemo(() => {');
if (startIndex !== -1) {
    let braceCount = 0;
    let endIndex = -1;
    for (let i = startIndex; i < content.length; i++) {
        if (content[i] === '{') braceCount++;
        else if (content[i] === '}') {
            braceCount--;
        }
        if (content[i] === ';' && braceCount === 0 && content.substring(i-2, i+1).includes(']);')) {
            endIndex = i;
            break;
        }
    }
    
    if (endIndex !== -1) {
        content = content.substring(0, startIndex) + replacement + content.substring(endIndex + 1);
        fs.writeFileSync(filepath, content, 'utf8');
        console.log("Replaced filteredReviewItems logic successfully.");
    } else {
        console.log("Could not find end of filteredReviewItems block.");
    }
} else {
    console.log("Could not find filteredReviewItems block.");
}
