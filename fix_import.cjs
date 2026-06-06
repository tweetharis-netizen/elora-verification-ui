const fs = require('fs');
const file = 'c:/Users/tweet/elora(new)/elora-verification-ui/src/pages/TeacherDashboardPage.tsx';
let content = fs.readFileSync(file, 'utf8');

content = content.replace("import { motion } from 'motion/react';\n", "");

fs.writeFileSync(file, content, 'utf8');
console.log("Fixed duplicate motion import in TeacherDashboardPage.");
