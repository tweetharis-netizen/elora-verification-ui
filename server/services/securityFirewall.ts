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

import type { TokenClassificationPipeline } from '@xenova/transformers';

// ── Types ─────────────────────────────────────────────────────────────────────

/** Subset of the entity object returned by the Xenova NER pipeline. */
interface NEREntity {
  entity: string;
  score: number;
  start: number;
  end: number;
  word: string;
}

// ── Pattern constants ─────────────────────────────────────────────────────────

const EMAIL_PATTERN = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const PHONE_PATTERN = /\b(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b/g;
const SSN_PATTERN   = /\b\d{3}-\d{2}-\d{4}\b/g;

const NER_MODEL     = 'Xenova/bert-base-NER';
const NER_THRESHOLD = 0.85;

// ── Firewall class ────────────────────────────────────────────────────────────

export class LocalPrivacyFirewall {
  private nerClassifier: TokenClassificationPipeline | null = null;
  private initialized   = false;
  /** True once a load attempt has permanently failed (prevents retry storms). */
  private initFailed    = false;

  /**
   * Lazily loads the local ONNX NER model.
   * Marks `initFailed` on any error so the class degrades gracefully.
   */
  async init(): Promise<void> {
    if (this.initialized || this.initFailed) return;

    if (process.env.DISABLE_NER === 'true' || process.env.LOW_MEMORY === 'true') {
      this.initFailed = true;
      console.log('[privacy-firewall] NER model skipped via environment setting — running in regex-only mode.');
      return;
    }

    try {
      // Dynamic import keeps the heavy dependency out of the module-load path.
      const { pipeline } = await import('@xenova/transformers');
      this.nerClassifier = await pipeline('token-classification', NER_MODEL) as TokenClassificationPipeline;
      this.initialized = true;
    } catch (error) {
      this.initFailed = true;
      console.warn(
        '[privacy-firewall] NER model failed to load — running in regex-only mode.',
        error instanceof Error ? error.message : String(error),
      );
    }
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
    if (!this.nerClassifier) return text;

    const raw = await this.nerClassifier(text);
    // The pipeline may return a flat array or an array-of-arrays; normalise.
    const entities: NEREntity[] = (Array.isArray(raw[0]) ? raw.flat() : raw) as NEREntity[];

    // Sort descending by start index so splice-by-offset is safe.
    const sorted = [...entities].sort((a, b) => b.start - a.start);

    let result = text;
    for (const entity of sorted) {
      if (entity.score >= NER_THRESHOLD) {
        const tag = `[${entity.entity}_REDACTED]`;
        result = result.slice(0, entity.start) + tag + result.slice(entity.end);
      }
    }
    return result;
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
    if (this.initialized && this.nerClassifier) {
      try {
        filtered = await this.applyNERRedaction(filtered);
      } catch (error) {
        console.warn(
          '[privacy-firewall] NER inference failed — regex-redacted output returned.',
          error instanceof Error ? error.message : String(error),
        );
      }
    }

    return filtered;
  }
}

// Singleton — shared across all requests in a long-running Node process.
export const privacyFirewall = new LocalPrivacyFirewall();
