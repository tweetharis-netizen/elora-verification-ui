const fs = require('fs');
let code = fs.readFileSync('src/pages/StudentDashboardPage.tsx', 'utf8');

code = code.replace(
  /weeklyRank: isDemo \? studentData\?\.rank \|\| 'Bronze 1' : 'N\/A',/,
  "weeklyRank: isDemo ? demoStudentData.rank : 'Bronze 1',"
);

fs.writeFileSync('src/pages/StudentDashboardPage.tsx', code);
console.log('done');
