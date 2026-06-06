const fs = require('fs');
const filepath = 'c:/Users/tweet/elora(new)/elora-verification-ui/src/pages/TeacherDashboardPage.tsx';
let content = fs.readFileSync(filepath, 'utf8');

const regex = /\.some\(\(value\) => value\.toLowerCase\(\)\.includes\(normalizedReviewSearch\)\);/g;
content = content.replace(regex, `.some((value) => String(value || '').toLowerCase().includes(normalizedReviewSearch));`);

fs.writeFileSync(filepath, content, 'utf8');
console.log('Fixed undefined error in TeacherDashboardPage filter');
