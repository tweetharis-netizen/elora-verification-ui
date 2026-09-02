/**
 * src/services/copilotHistoryService.ts
 *
 * Local History & Undo Stack Management for Copilot Assignment Edits.
 * Manages immutable before/after snapshots of applied proposals to allow
 * immediate, lossless local undo operations.
 *
 * Invariants:
 * 1. Deep immutability: Snapshots are cloned to protect against later mutations.
 * 2. Pure state transformations: All operations return new history arrays.
 * 3. Does NOT bypass OCC or persistence: Restored states preserve existing revision metadata.
 * 4. Configurable max history depth to prevent unbounded memory growth.
 */

import type { AssignmentAction, AssignmentState } from './assignmentActionTypes';
import type { CanonicalAssignmentRecord } from '../types/assignmentTypes';
import type { AssignmentEditHistoryEntry } from './copilotAssignmentTypes';

export const DEFAULT_MAX_HISTORY_DEPTH = 20;

/**
 * Creates an immutable history entry capturing the state before and after an applied proposal.
 */
export function createHistoryEntry(payload: {
  summary: string;
  actions: AssignmentAction[];
  before: CanonicalAssignmentRecord | AssignmentState;
  after: CanonicalAssignmentRecord | AssignmentState;
}): AssignmentEditHistoryEntry {
  const id = `hist_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

  return {
    id,
    timestamp: Date.now(),
    summary: payload.summary,
    actions: JSON.parse(JSON.stringify(payload.actions || [])),
    beforeSnapshot: JSON.parse(JSON.stringify(payload.before)),
    afterSnapshot: JSON.parse(JSON.stringify(payload.after)),
  };
}

/**
 * Pushes a new history entry onto the stack (pure array operation).
 */
export function pushHistory(
  history: AssignmentEditHistoryEntry[],
  entry: AssignmentEditHistoryEntry,
  maxDepth = DEFAULT_MAX_HISTORY_DEPTH
): AssignmentEditHistoryEntry[] {
  const next = [...(history || []), entry];
  if (next.length > maxDepth) {
    return next.slice(next.length - maxDepth);
  }
  return next;
}

/**
 * Pops the most recent entry from the history stack.
 */
export function popHistory(
  history: AssignmentEditHistoryEntry[]
): {
  updatedHistory: AssignmentEditHistoryEntry[];
  entryToUndo: AssignmentEditHistoryEntry | null;
} {
  if (!Array.isArray(history) || history.length === 0) {
    return { updatedHistory: [], entryToUndo: null };
  }

  const updatedHistory = history.slice(0, history.length - 1);
  const entryToUndo = history[history.length - 1];

  return {
    updatedHistory,
    entryToUndo: entryToUndo || null,
  };
}

/**
 * Checks if there are entries available to undo.
 */
export function canUndo(history: AssignmentEditHistoryEntry[]): boolean {
  return Array.isArray(history) && history.length > 0;
}

/**
 * Retrieves the most recent history entry without removing it.
 */
export function getLatestHistoryEntry(
  history: AssignmentEditHistoryEntry[]
): AssignmentEditHistoryEntry | null {
  if (!Array.isArray(history) || history.length === 0) {
    return null;
  }
  return history[history.length - 1] || null;
}
