const fs = require('fs');

let content = fs.readFileSync('src/App.tsx', 'utf-8');

// Remove isDemo={true} and isDemoMode={true}
content = content.replace(/ isDemo={true}/g, '');
content = content.replace(/ isDemoMode={true}/g, '');

fs.writeFileSync('src/App.tsx', content, 'utf-8');
console.log("Updated App.tsx");
