import * as fs from 'fs/promises';
import { callModel } from '../server/llm/eloraLlmClient.js';
import { classifySafety } from '../src/lib/llm/safetyClassifier.js';
import { classifyIntent } from '../src/lib/llm/semanticRouter.js';

async function replaySession(exportFilePath: string, filterRole?: string) {
  try {
    const data = await fs.readFile(exportFilePath, 'utf-8');
    let events = JSON.parse(data);

    if (filterRole) {
      events = events.filter((e: any) => e.role === filterRole || !e.role);
    }

    console.log(`\nReplaying ${events.length} events through current backend...`);

    let matchCount = 0;
    
    for (const event of events) {
      if (event.eventType === 'SAFETY_OVERRIDE' && event.prompt && event.prompt !== '[REDACTED DUE TO PRIVACY/CRISIS PROTOCOL]' && event.prompt !== '[REDACTED]') {
        const liveSafety = await classifySafety(event.prompt);
        const originalTier = event.tier || 'UNKNOWN';
        const match = liveSafety.tier === originalTier;
        if (match) matchCount++;
        
        let deltaSummary = 'NO_CHANGE';
        if (originalTier === 'UNKNOWN' && liveSafety.tier !== 'UNKNOWN') deltaSummary = 'SAFER';
        if (originalTier !== 'UNKNOWN' && liveSafety.tier === 'UNKNOWN') deltaSummary = 'RISKIER';

        console.log(`\n[Replay] Prompt snippet: "${event.prompt.substring(0, 50)}..."`);
        console.log(`  Role:     ${event.role || 'unknown'}`);
        console.log(`  Original: ${originalTier}`);
        console.log(`  Live:     ${liveSafety.tier}`);
        console.log(`  Delta:    ${deltaSummary}`);
        console.log(`  Match:    ${match ? '✅' : '❌'}`);
      }
    }

    console.log(`\nReplay Complete. Exact matches on replayable events: ${matchCount}`);

  } catch (err) {
    console.error('Failed to replay session:', err);
  }
}

const args = process.argv.slice(2);
if (args.length >= 1) {
  const filePath = args[0];
  const roleArgIndex = args.indexOf('--role');
  const role = roleArgIndex > -1 && args.length > roleArgIndex + 1 ? args[roleArgIndex + 1] : undefined;
  
  replaySession(filePath, role);
} else {
  console.log('Usage: npx tsx scripts/replay-session.mts <path_to_export_json> [--role <student|teacher|parent>]');
}
