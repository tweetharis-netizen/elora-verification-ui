import { readFileSync } from 'fs';
import { join } from 'path';

const ROOT = process.cwd();

console.log('🧪 Testing Phase 8.1 Context-Aware Student Copilot Integration');

const deepFocusCode = readFileSync(join(ROOT, 'src/components/assignments/DeepFocusAssignmentView.tsx'), 'utf-8').replace(/\r\n/g, '\n');

// 1. Verify that STUDENT'S RECENT CHOICE is present in prompt logic
if (!deepFocusCode.includes("STUDENT'S RECENT CHOICE:")) {
  throw new Error('FAILED: DeepFocusAssignmentView.tsx missing "STUDENT\'S RECENT CHOICE:" context string');
}
console.log('  ✓ Verified STUDENT\'S RECENT CHOICE context template is present');

// 2. Verify that STATUS: Incorrect is present
if (!deepFocusCode.includes('STATUS:\nIncorrect')) {
  throw new Error('FAILED: DeepFocusAssignmentView.tsx missing "STATUS: Incorrect"');
}
console.log('  ✓ Verified STATUS: Incorrect condition is present');

// 3. Verify that Socratic instruction targeting misconception is present
if (!deepFocusCode.includes('Address this specific misconception Socratically without revealing the correct answer.')) {
  throw new Error('FAILED: DeepFocusAssignmentView.tsx missing Socratic misconception instruction');
}
console.log('  ✓ Verified Socratic misconception instruction is present');

// 4. Verify that student message and prompt are passed to askElora
if (!deepFocusCode.includes("message: socraticPrompt") || !deepFocusCode.includes("useCase: 'student_chat'")) {
  throw new Error('FAILED: DeepFocusAssignmentView.tsx missing socraticPrompt passing to askElora');
}
console.log('  ✓ Verified socraticPrompt is passed to askElora with role student');

console.log('\n✨ All Phase 8.1 Context-Aware Student Copilot checks PASSED cleanly!');
