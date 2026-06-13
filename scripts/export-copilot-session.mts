import * as fs from 'fs/promises';
import * as path from 'path';
import * as readline from 'readline';
import { createReadStream } from 'fs';
import { EloraTelemetry } from '../server/metrics/telemetry.js';

const TELEMETRY_FILE = path.join(process.cwd(), 'local-telemetry.log');

export async function exportSession(sessionId: string, requesterId: string) {
  console.log(`Starting export for Session ID: ${sessionId} requested by Admin: ${requesterId}`);
  
  const exportedEvents: any[] = [];
  
  try {
    const fileStream = createReadStream(TELEMETRY_FILE);
    const rl = readline.createInterface({
      input: fileStream,
      crlfDelay: Infinity
    });

    for await (const line of rl) {
      if (!line.trim()) continue;
      
      try {
        const event = JSON.parse(line);
        // In a real system, the sessionId would be attached to every log. 
        // We simulate extraction here.
        if (event.sessionId === sessionId || event.conversationId === sessionId) {
          // ENSURE SAFETY CONTENT IS REDACTED
          if (event.redactContent) {
            event.prompt = '[REDACTED DUE TO PRIVACY/CRISIS PROTOCOL]';
            event.output = '[REDACTED]';
          }
          exportedEvents.push(event);
        }
      } catch (e) {
        // Skip invalid JSON lines
      }
    }
    
    if (exportedEvents.length === 0) {
      console.log(`No events found for session: ${sessionId}`);
      return;
    }

    const exportFileName = `export_${sessionId}_${Date.now()}.json`;
    const exportPath = path.join(process.cwd(), exportFileName);
    
    await fs.writeFile(exportPath, JSON.stringify(exportedEvents, null, 2));
    
    EloraTelemetry.trackGovernanceExport({ sessionId, requesterId });
    console.log(`Governance export complete. File saved to: ${exportPath}`);

  } catch (error) {
    console.error('Failed to export session:', error);
  }
}

// CLI usage: npx tsx scripts/export-copilot-session.mts <sessionId> <adminId>
const args = process.argv.slice(2);
if (args.length >= 2) {
  exportSession(args[0], args[1]);
} else {
  console.log('Usage: npx tsx scripts/export-copilot-session.mts <sessionId> <adminId>');
}
