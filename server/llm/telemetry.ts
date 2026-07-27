/**
 * Server-side AI Telemetry & Observability (Rolling 100-request buffer).
 * Tracks request timestamp, useCase, providerUsed, TTFT (ms), totalLatency (ms), status.
 */

export interface AiTelemetryEntry {
  timestamp: string;
  useCase: string;
  providerUsed: string;
  ttftMs: number | null;
  totalLatencyMs: number;
  status: 'success' | 'fallback' | 'error';
}

const MAX_BUFFER_SIZE = 100;
const telemetryBuffer: AiTelemetryEntry[] = [];

export function recordAiTelemetry(entry: Omit<AiTelemetryEntry, 'timestamp'> & { timestamp?: string }): AiTelemetryEntry {
  const fullEntry: AiTelemetryEntry = {
    timestamp: entry.timestamp || new Date().toISOString(),
    useCase: entry.useCase,
    providerUsed: entry.providerUsed,
    ttftMs: entry.ttftMs ?? null,
    totalLatencyMs: entry.totalLatencyMs,
    status: entry.status,
  };

  telemetryBuffer.push(fullEntry);
  if (telemetryBuffer.length > MAX_BUFFER_SIZE) {
    telemetryBuffer.shift();
  }

  return fullEntry;
}

export function getAiTelemetryStats() {
  const total = telemetryBuffer.length;
  const successCount = telemetryBuffer.filter((e) => e.status === 'success').length;
  const fallbackCount = telemetryBuffer.filter((e) => e.status === 'fallback').length;
  const errorCount = telemetryBuffer.filter((e) => e.status === 'error').length;

  const totalLatencies = telemetryBuffer.map((e) => e.totalLatencyMs);
  const avgTotalLatencyMs = total > 0 ? Math.round(totalLatencies.reduce((a, b) => a + b, 0) / total) : 0;

  const ttftList = telemetryBuffer.map((e) => e.ttftMs).filter((t): t is number => typeof t === 'number');
  const avgTtftMs = ttftList.length > 0 ? Math.round(ttftList.reduce((a, b) => a + b, 0) / ttftList.length) : null;

  return {
    totalRequests: total,
    successCount,
    fallbackCount,
    errorCount,
    avgTotalLatencyMs,
    avgTtftMs,
    recentLogs: [...telemetryBuffer].reverse(),
  };
}
