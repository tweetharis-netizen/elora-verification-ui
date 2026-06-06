const fs = require('fs');
const file = 'c:/Users/tweet/elora(new)/elora-verification-ui/src/pages/TeacherDashboardPage.tsx';
let content = fs.readFileSync(file, 'utf8');

const replacement = `<div className="grid grid-cols-1 gap-6 items-start">
                                        <section>`;

const regex = /\)\}\s*<section>/;
if (regex.test(content)) {
    content = content.replace(regex, ')}\n\n                                        ' + replacement);
    fs.writeFileSync(file, content, 'utf8');
    console.log('Fixed the DOM tree!');
} else {
    console.log('Regex did not match.');
}
