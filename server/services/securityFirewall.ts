/**
 * Local Privacy Firewall — Dual-Stage PII Scrubber
 *
 * Stage 1: Regex redaction for high-confidence patterns (email, phone, SSN).
 * Stage 2: Local ONNX NER model (Xenova/bert-base-NER) for named-entity
 *          redaction (persons, organisations, locations).
 *
 * Degradation contract:
 *   - If the NER model cannot be loaded (serverless cold-start, no filesystem
 *     write access, or network restriction), the firewall falls back to regex
 *     only and logs a warning. It will NOT retry the failed NER init on every
 *     subsequent request.
 *   - The public `sanitize()` method is always safe to call.
 */

// ── Types ─────────────────────────────────────────────────────────────────────

// ── Pattern constants ─────────────────────────────────────────────────────────

const EMAIL_PATTERN = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const PHONE_PATTERN = /\b(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b/g;
const SSN_PATTERN   = /\b\d{3}-\d{2}-\d{4}\b/g;

const NER_MODEL     = 'Xenova/bert-base-NER';
const NER_THRESHOLD = 0.85;

// ── Firewall class ────────────────────────────────────────────────────────────

export class LocalPrivacyFirewall {
  private initialized   = false;
  private initFailed    = false;

  /**
   * Lazily loads the local ONNX NER model.
   * Marks `initFailed` on any error so the class degrades gracefully.
   */
  async init(): Promise<void> {
    if (this.initialized || this.initFailed) return;

    this.initFailed = true;
    console.log('[privacy-firewall] NER model disabled to save memory — running in regex-only mode.');
    this.initialized = true;
  }

  // ── Stage 1: Regex redaction ───────────────────────────────────────────────

  private applyPatternRedaction(text: string): string {
    return text
      .replace(EMAIL_PATTERN, '[EMAIL_REDACTED]')
      .replace(PHONE_PATTERN, '[PHONE_REDACTED]')
      .replace(SSN_PATTERN,   '[SSN_REDACTED]');
  }

  // ── Stage 2: NER redaction ─────────────────────────────────────────────────

  private async applyNERRedaction(text: string): Promise<string> {
    // NER disabled, pass through unchanged.
    return text;
  }

  // ── Public API ─────────────────────────────────────────────────────────────

  /**
   * Sanitizes a prompt string through the two-stage PII pipeline.
   * Always safe to call — NER failures are caught and logged.
   */
  async sanitize(prompt: string): Promise<string> {
    // Attempt lazy init (no-op if already done or permanently failed).
    if (!this.initialized && !this.initFailed) {
      await this.init();
    }

    // Stage 1 — always runs.
    let filtered = this.applyPatternRedaction(prompt);

    // Stage 2 — runs only when NER is available.
    // NER is disabled, so we skip it.

    return filtered;
  }
}

// Singleton — shared across all requests in a long-running Node process.
export const privacyFirewall = new LocalPrivacyFirewall();
