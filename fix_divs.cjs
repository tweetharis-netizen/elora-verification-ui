const fs = require('fs');
const file = 'c:/Users/tweet/elora(new)/elora-verification-ui/src/pages/TeacherDashboardPage.tsx';
let content = fs.readFileSync(file, 'utf8');

const targetStr = '<div className="grid grid-cols-1 gap-6 items-start">';
const replacementStr = `                                            </div>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 gap-6 items-start">`;

if (content.includes(targetStr)) {
    content = content.replace(targetStr, replacementStr);
    fs.writeFileSync(file, content, 'utf8');
    console.log('Fixed missing header divs!');
} else {
    console.log('Could not find grid container');
}
