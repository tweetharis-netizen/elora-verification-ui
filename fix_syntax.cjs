const fs = require('fs');
const file = 'c:/Users/tweet/elora(new)/elora-verification-ui/src/pages/TeacherDashboardPage.tsx';
let content = fs.readFileSync(file, 'utf8');

const regex = /<button\s*<\/div>\s*<\/div>\s*<\/aside>\s*\)}\s*<section>/m;

if (regex.test(content)) {
    content = content.replace(regex, '<section>');
    fs.writeFileSync(file, content, 'utf8');
    console.log('Fixed syntax by removing the dangling block!');
} else {
    console.log('Could not find the exact string match.');
}
