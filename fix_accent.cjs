const fs = require('fs');
const file = 'c:/Users/tweet/elora(new)/elora-verification-ui/src/pages/TeacherDashboardPage.tsx';
let content = fs.readFileSync(file, 'utf8');

const targetStr = '<AssignmentFilterBar\\n                                                                classes={reviewClasses}';

// Also handle the case where it's multiline spaces instead of \\n
content = content.replace(/<AssignmentFilterBar\s+classes=\{reviewClasses\}/g, '<AssignmentFilterBar\n                                                                accentColor="text-[#28536B]"\n                                                                classes={reviewClasses}');

fs.writeFileSync(file, content, 'utf8');
console.log('Fixed accentColor');
