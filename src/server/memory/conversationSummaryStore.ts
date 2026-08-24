import type { CopilotRole, LLMMessage, UserRole } from '../../lib/llm/types.js';
import {
  formatConversationSummary,
  parseConversationSummary,
  extractEducationalEntities,
  mergeStructuredSummaries,
  StructuredConversationSummary,
  RollingSummaryContext,
} from '../../lib/llm/conversationMemory.js';

/**
 * Thread-safe, scoped in-memory store for rolling conversation summaries.
 * Strict isolation: keyed by `${role}:${userId}:${conversationId || 'default'}:${isDemo ? 'demo' : 'auth'}`.
 */
class ConversationSummaryStore {
  private summaries = new Map<string, string>();

  private buildKey(ctx: RollingSummaryContext): string {
    const role = (ctx.role || 'student').toLowerCase();
    const userId = (ctx.userId || 'anonymous').trim();
    const convId = (ctx.conversationId || 'default').trim();
    const mode = ctx.isDemo ? 'demo' : 'auth';
    return `${role}:${userId}:${convId}:${mode}`;
  }

  public getSummary(ctx: RollingSummaryContext): string {
    try {
      const key = this.buildKey(ctx);
      return this.summaries.get(key) || '';
    } catch (err) {
      console.warn('[ConversationSummaryStore] Error retrieving summary:', err);
      return '';
    }
  }

  public setSummary(ctx: RollingSummaryContext, summary: string): void {
    try {
      const key = this.buildKey(ctx);
      if (!summary || !summary.trim()) {
        this.summaries.delete(key);
      } else {
        this.summaries.set(key, summary.trim());
      }
    } catch (err) {
      console.warn('[ConversationSummaryStore] Error storing summary:', err);
    }
  }

  public clearSummary(ctx: RollingSummaryContext): void {
    try {
      const key = this.buildKey(ctx);
      this.summaries.delete(key);
    } catch (err) {
      console.warn('[ConversationSummaryStore] Error clearing summary:', err);
    }
  }

  /**
   * Updates rolling summary incrementally incorporating newly expired turns.
   * Deterministic & safe: never throws, falls back cleanly on error.
   */
  public updateRollingSummary(
    ctx: RollingSummaryContext,
    expiredTurns: LLMMessage[]
  ): string {
    try {
      if (!expiredTurns || expiredTurns.length === 0) {
        return this.getSummary(ctx);
      }

      const prevSummaryText = this.getSummary(ctx);
      const prevStructured = parseConversationSummary(prevSummaryText);
      const newEntities = extractEducationalEntities(expiredTurns);
      const merged = mergeStructuredSummaries(prevStructured, newEntities);
      const formatted = formatConversationSummary(merged);

      this.setSummary(ctx, formatted);
      return formatted;
    } catch (err) {
      console.warn('[ConversationSummaryStore] Fail-safe update fallback triggered:', err);
      // Fail-safe: return existing summary without throwing
      return this.getSummary(ctx);
    }
  }

  /**
   * For testing & resetting store state
   */
  public reset(): void {
    this.summaries.clear();
  }
}

export const conversationSummaryStore = new ConversationSummaryStore();
