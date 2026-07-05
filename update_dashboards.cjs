const fs = require('fs');

function processFile(filepath) {
    try {
        let content = fs.readFileSync(filepath, 'utf-8');
        
        // Replace fallbackName
        content = content.replace(
            /const fallbackName = currentUser\?\.preferredName \?\? currentUser\?\.name \?\? '([^']+)'\s*;/g,
            "const fallbackName = isDemo ? 'Guest' : (currentUser?.preferredName ?? currentUser?.name ?? '$1');"
        );

        // Remove the React.useEffect that calls login('teacher_1', ...) or similar
        content = content.replace(
            /\/\/ Ensure demo user is "logged in"[\s\S]*?}, \[isDemo, currentUser, login\]\);\s*/g,
            ""
        );

        fs.writeFileSync(filepath, content, 'utf-8');
        console.log("Processed " + filepath);
    } catch (e) {
        console.log("Failed " + filepath, e);
    }
}

processFile('src/pages/TeacherDashboardPage.tsx');
processFile('src/pages/StudentDashboardPage.tsx');
processFile('src/pages/ParentDashboardPage.tsx');
