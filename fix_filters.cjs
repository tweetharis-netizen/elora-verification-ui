const fs = require('fs');

// 1. Update AssignmentFilterBar.tsx
let file1 = 'c:/Users/tweet/elora(new)/elora-verification-ui/src/components/assignments/AssignmentFilterBar.tsx';
let content1 = fs.readFileSync(file1, 'utf8');

content1 = content1.replace('export interface AssignmentFilterBarProps {', 'export interface AssignmentFilterBarProps {\n    accentColor?: string;');
content1 = content1.replace('onTypeChange\n}: AssignmentFilterBarProps', 'onTypeChange,\n    accentColor = "text-[#68507b]"\n}: AssignmentFilterBarProps');
content1 = content1.replace('<SlidersHorizontal size={18} className="text-[#68507b]" />', '<SlidersHorizontal size={18} className={accentColor} />');

fs.writeFileSync(file1, content1, 'utf8');
console.log('AssignmentFilterBar updated!');

// 2. Update TeacherDashboardPage.tsx
let file2 = 'c:/Users/tweet/elora(new)/elora-verification-ui/src/pages/TeacherDashboardPage.tsx';
let content2 = fs.readFileSync(file2, 'utf8');

// Pass the accentColor prop
content2 = content2.replace(
    '<AssignmentFilterBar\n                                        classes={myClasses}',
    '<AssignmentFilterBar\n                                        accentColor="text-[#2D6A6A]"\n                                        classes={myClasses}'
);

// Remove the old filter <aside id="assignment-filters-panel" ...
const asideRegex = /<aside id="assignment-filters-panel"[^>]*>[\s\S]*?<\/aside>/;
if (asideRegex.test(content2)) {
    content2 = content2.replace(asideRegex, '');
    console.log('Removed old aside filter block.');
} else {
    console.log('Old aside filter block not found using regex.');
}

fs.writeFileSync(file2, content2, 'utf8');
console.log('TeacherDashboardPage updated!');
