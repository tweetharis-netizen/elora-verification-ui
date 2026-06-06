const fs = require('fs');
const filepath = 'c:/Users/tweet/elora(new)/elora-verification-ui/src/components/assignments/AssignmentFilterBar.tsx';
let content = fs.readFileSync(filepath, 'utf8');

// Replace standard #7C3AED with #68507b
content = content.replace(/#7C3AED/g, '#68507b');
// Also replace rgba variants if I used hex in rgba(124,58,237,...)
// #68507b is rgb(104,80,123)
content = content.replace(/rgba\(124,58,237,/g, 'rgba(104,80,123,');

fs.writeFileSync(filepath, content, 'utf8');
console.log('Patched colors in AssignmentFilterBar.tsx');
