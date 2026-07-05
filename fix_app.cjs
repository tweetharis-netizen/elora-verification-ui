const fs = require('fs');

let content = fs.readFileSync('src/App.tsx', 'utf-8');

// 1. Remove obsolete demo page imports
content = content.replace(/import AuthGateDemoPage.*?\n/g, "");
content = content.replace(/import SandboxPage.*?\n/g, "");
content = content.replace(/import StudentDemoPage.*?\n/g, "");
content = content.replace(/import TeacherDemoPage.*?\n/g, "");
content = content.replace(/import ParentDemoPage.*?\n/g, "");
content = content.replace(/import DemoFocusLayout.*?\n/g, "");

// 2. Fix isDemoMode -> isDemo
content = content.replace(/isDemoMode={true}/g, 'isDemo={true}');

fs.writeFileSync('src/App.tsx', content, 'utf-8');
console.log("Updated App.tsx");
