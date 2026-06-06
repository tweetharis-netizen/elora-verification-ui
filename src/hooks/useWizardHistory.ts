import { useRef, useCallback } from 'react';

export type WizardHistoryStep = 'BASICS' | 'OBJECTIVES' | 'TASKS' | 'MISSION' | 'REVIEW';
export type WizardHistoryActionType =
  | 'objectives'
  | 'tasks'
  | 'support_variant'
  | 'challenge_variant'
  | 'mission'
  | 'review';

export type WizardHistoryOutcome = 'accepted' | 'discarded' | 'clarified';

export type WizardDiscardReason = 'too_long' | 'wrong_format' | 'not_relevant' | 'other';

interface WizardHistoryEntry {
  step: WizardHistoryStep;
  actionType: WizardHistoryActionType;
  outcome: WizardHistoryOutcome;
  reason?: WizardDiscardReason;
  clarificationText?: string;
  timestamp: number;
}

const READABLE_ACTION: Record<WizardHistoryActionType, string> = {
  objectives: 'objectives',
  tasks: 'tasks',
  support_variant: 'support variant',
  challenge_variant: 'challenge variant',
  mission: 'mission narrative',
  review: 'review notes',
};

const READABLE_REASON: Record<WizardDiscardReason, string> = {
  too_long: 'too long',
  wrong_format: 'wrong format',
  not_relevant: 'not relevant',
  other: '',
};

/**
 * Lightweight session history tracker for wizard interactions.
 *
 * Stores up to `maxEntries` interactions in a ref (no re-render triggered).
 * Provides a compressed summary string for injection into Copilot prompts.
 *
 * @param maxEntries Maximum number of history entries to retain (default 20).
 */
export function useWizardHistory(maxEntries = 20) {
  const historyRef = useRef<WizardHistoryEntry[]>([]);

  const recordAccept = useCallback(
    (step: WizardHistoryStep, actionType: WizardHistoryActionType) => {
      const entry: WizardHistoryEntry = {
        step,
        actionType,
        outcome: 'accepted',
        timestamp: Date.now(),
      };
      historyRef.current = [
        ...historyRef.current.slice(-(maxEntries - 1)),
        entry,
      ];
    },
    [maxEntries],
  );

  const recordDiscard = useCallback(
    (
      step: WizardHistoryStep,
      actionType: WizardHistoryActionType,
      reason: WizardDiscardReason = 'other',
    ) => {
      const entry: WizardHistoryEntry = {
        step,
        actionType,
        outcome: 'discarded',
        reason,
        timestamp: Date.now(),
      };
      historyRef.current = [
        ...historyRef.current.slice(-(maxEntries - 1)),
        entry,
      ];
    },
    [maxEntries],
  );

  const recordClarification = useCallback(
    (
      step: WizardHistoryStep,
      actionType: WizardHistoryActionType,
      clarificationText: string,
    ) => {
      const entry: WizardHistoryEntry = {
        step,
        actionType,
        outcome: 'clarified',
        clarificationText,
        timestamp: Date.now(),
      };
      historyRef.current = [
        ...historyRef.current.slice(-(maxEntries - 1)),
        entry,
      ];
    },
    [maxEntries],
  );

  /**
   * Returns a compressed string array suitable for injection into the LLM prompt.
   * Recent entries first; maximum 8 entries returned.
   */
  const getHistorySummary = useCallback((): string[] => {
    const entries = historyRef.current.slice(-8);
    return entries.map((e) => {
      const action = READABLE_ACTION[e.actionType];
      if (e.outcome === 'accepted') {
        return `Accepted ${action}`;
      } else if (e.outcome === 'clarified') {
        return `Clarified context: ${e.clarificationText}`;
      }
      const reasonText = e.reason && e.reason !== 'other'
        ? ` (${READABLE_REASON[e.reason]})`
        : '';
      return `Discarded ${action}${reasonText}`;
    });
  }, []);

  /** Raw entries for tests and debugging. */
  const getEntries = useCallback((): readonly WizardHistoryEntry[] => {
    return historyRef.current;
  }, []);

  /** Infers preferences from history, e.g., prefersShortTasks if user frequently discards for too_long. */
  const getHistoryPreferences = useCallback(() => {
    const preferences = {
      prefersShortTasks: false,
      prefersSupport: false,
    };
    const tooLongDiscards = historyRef.current.filter(e => e.actionType === 'tasks' && e.reason === 'too_long').length;
    if (tooLongDiscards >= 1) { // Just 1 is enough for session-scoped simplicity
      preferences.prefersShortTasks = true;
    }
    const challengeDiscards = historyRef.current.filter(e => e.actionType === 'challenge_variant' && e.outcome === 'discarded').length;
    if (challengeDiscards >= 1) {
      preferences.prefersSupport = true;
    }
    return preferences;
  }, []);

  return { recordAccept, recordDiscard, recordClarification, getHistorySummary, getEntries, getHistoryPreferences };
}
