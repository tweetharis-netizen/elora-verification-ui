import * as fs from 'fs/promises';
import * as path from 'path';
import { CURRENT_COPILOT_VERSION } from '../../src/lib/llm/config.js';

const TELEMETRY_FILE = path.join(process.cwd(), 'local-telemetry.log');

const appendLog = async (eventType: string, data: Record<string, any>) => {
  const logEntry = JSON.stringify({
    timestamp: new Date().toISOString(),
    eventType,
    version: CURRENT_COPILOT_VERSION,
    ...data
  }) + '\n';
  
  try {
    await fs.appendFile(TELEMETRY_FILE, logEntry);
    console.log(`[TELEMETRY: ${eventType}] Logged locally.`);
  } catch (err) {
    console.error('[TELEMETRY] Failed to write log:', err);
  }
};

export const EloraTelemetry = {
  trackLlmCall(data: { agentName: string; complexity?: string; attempts: number; success: boolean; durationMs: number; provider: string; tokensEstimated?: number }) {
    void appendLog('LLM_CALL', data);
  },
  trackSafetyOverride(data: { role: string; prompt: string; tier?: string; redactContent?: boolean }) {
    // If redactContent is true (e.g. Tier 3 Crisis), ensure prompt is scrubbed before saving.
    const safeData = data.redactContent ? { ...data, prompt: '[REDACTED]' } : data;
    void appendLog('SAFETY_OVERRIDE', safeData);
  },
  trackProviderFallback(data: { originalProvider: string; fallbackProvider: string; reason: string }) {
    void appendLog('PROVIDER_FALLBACK', data);
  },
  trackAbuseEvent(data: { role: string; abuseType: string; promptSnippet?: string }) {
    void appendLog('ABUSE_DETECTED', data);
  },
  trackBudgetEvent(data: { role: string; eventType: 'BudgetSoftLimitReached' | 'BudgetHardLimitReached'; tokens: number }) {
    void appendLog('BUDGET_EVENT', data);
  },
  trackGovernanceExport(data: { sessionId: string; requesterId: string }) {
    void appendLog('GOVERNANCE_EXPORT', data);
  },
  trackRouterFallback(data: { originalProvider: string; fallbackProvider: string; reason: string; durationMs?: number }) {
    void appendLog('ROUTER_FALLBACK', data);
  },
  trackCircuitBreaker(data: { route: string; timeoutMs: number; status: 'tripped' | 'recovered' }) {
    void appendLog('CIRCUIT_BREAKER', data);
  },
  trackLatency(data: { provider: string; operation: string; durationMs: number; status: 'success' | 'error' }) {
    void appendLog('PROVIDER_LATENCY', data);
  }
};
