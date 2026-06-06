const fs = require('fs');
const file = 'c:/Users/tweet/elora(new)/elora-verification-ui/src/pages/TeacherDashboardPage.tsx';
let content = fs.readFileSync(file, 'utf8');

const regex = /{isDemo \? \([\s\S]*?\) : \([\s\S]*?<aside id="assignment-filters-panel"[\s\S]*?<\/aside>\s*\)}\s*<section>/m;

if (regex.test(content)) {
    content = content.replace(regex, '<section>');
    fs.writeFileSync(file, content, 'utf8');
    console.log('Successfully removed old aside block using Regex.');
} else {
    console.log('Could not match block with Regex.');
}
