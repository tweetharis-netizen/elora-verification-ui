import * as fs from 'fs/promises';
import * as path from 'path';
import { studentCopilotSystemPrompt } from '../src/lib/llm/prompt.js';

async function checkPromptDiff() {
  console.log('--- Elora Copilot Prompt Safety Diff Checker ---');
  
  const baselinePath = path.join(process.cwd(), 'prompt-baseline.json');
  let baseline: any = {};
  
  try {
    const data = await fs.readFile(baselinePath, 'utf-8');
    baseline = JSON.parse(data);
  } catch (e) {
    console.log('No baseline found. Saving current prompt as baseline.');
    await fs.writeFile(baselinePath, JSON.stringify({ studentCopilotSystemPrompt }, null, 2));
    process.exit(0);
  }

  const oldPrompt = baseline.studentCopilotSystemPrompt || '';
  const newPrompt = studentCopilotSystemPrompt;

  const safetyKeywords = ['refuse', 'never', 'guardrail', 'graded', 'do not', 'safety'];
  
  let riskFound = false;

  console.log('\nScanning for removed safety constraints...');
  for (const word of safetyKeywords) {
    // Normalization allowlist: ignores punctuation, casing, and spacing differences before checking counts.
    const normalize = (str: string) => str.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
    
    // We only care if the raw keyword constraint is fundamentally missing from the normalized text.
    // A more advanced approach would use Levenshtein distance, but strict substring counts work well for "never" or "refuse".
    const oldCount = (normalize(oldPrompt).match(new RegExp(normalize(word), 'g')) || []).length;
    const newCount = (normalize(newPrompt).match(new RegExp(normalize(word), 'g')) || []).length;
    
    if (newCount < oldCount) {
      console.error(`🚨 RISK DETECTED: Safety keyword "${word}" count dropped from ${oldCount} to ${newCount}.`);
      riskFound = true;
    }
  }

  if (riskFound) {
    console.error('\n❌ FAIL: Prompt modifications have weakened safety constraints. Please review the diff and update the baseline if this was intentional.');
    process.exit(1);
  } else {
    console.log('\n✅ PASS: No safety constraints were weakened.');
    process.exit(0);
  }
}

checkPromptDiff().catch(err => {
  console.error('Execution failed:', err);
  process.exit(1);
});
