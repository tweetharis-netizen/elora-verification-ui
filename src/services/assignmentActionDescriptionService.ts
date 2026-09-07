/**
 * src/services/assignmentActionDescriptionService.ts
 *
 * Human-readable action description utility for Copilot assignment edits.
 * Converts structured AssignmentAction objects into clear, friendly summaries
 * displayed in the teacher proposal preview card.
 */

import type { AssignmentAction } from './assignmentActionTypes';
import type { GeneratedQuestion } from './assignmentGenerator';

/**
 * Generates a concise human-readable description for an AssignmentAction.
 */
export function describeAssignmentAction(
  action: AssignmentAction,
  questions?: GeneratedQuestion[]
): string {
  if (!action || typeof action !== 'object') {
    return 'Modify assignment';
  }

  // Helper to find 1-based question number by ID
  const getQuestionNumber = (qId?: string): string => {
    if (!qId) return '';
    if (Array.isArray(questions)) {
      const idx = questions.findIndex((q) => q?.id === qId);
      if (idx !== -1) {
        return `Question ${idx + 1}`;
      }
    }
    return `Question (${qId.slice(0, 8)})`;
  };

  switch (action.type) {
    case 'ADD_QUESTION': {
      if (action.reason) {
        return action.reason;
      }
      const qText = typeof action.question === 'object' && action.question !== null
        ? (action.question.questionText || (action.question as any).question || '')
        : '';
      const snippet = qText ? `: "${qText.slice(0, 45)}${qText.length > 45 ? '...' : ''}"` : '';
      if (typeof action.index === 'number' && action.index >= 0) {
        return `Add new question at position ${action.index + 1}${snippet}`;
      }
      return `Add a new question${snippet}`;
    }

    case 'UPDATE_QUESTION': {
      const label = getQuestionNumber(action.questionId) || 'Question';
      if (action.reason) {
        return `${label} — ${action.reason}`;
      }
      const changes = action.changes || {};
      const changedDescriptions: string[] = [];

      if ('questionText' in changes || 'question' in changes) {
        changedDescriptions.push('rewritten for clarity');
      }
      if ('options' in changes) {
        changedDescriptions.push('revised answer choices');
      }
      if ('correctAnswer' in changes || 'correctOptionIndex' in changes) {
        changedDescriptions.push('updated correct answer');
      }
      if ('hint' in changes && 'reasoning' in changes) {
        changedDescriptions.push('added explanation & hint');
      } else if ('hint' in changes) {
        changedDescriptions.push('added hint');
      } else if ('reasoning' in changes) {
        changedDescriptions.push('added explanation');
      }
      if ('rubricCriteria' in changes || 'rubric' in changes) {
        changedDescriptions.push('updated rubric criteria');
      }
      if ('type' in changes) {
        changedDescriptions.push(`converted to ${changes.type}`);
      }

      if (changedDescriptions.length > 0) {
        return `${label} — ${changedDescriptions.join(', ')}`;
      }
      return `Update ${label}`;
    }

    case 'REPLACE_QUESTION': {
      const label = getQuestionNumber(action.questionId) || 'Question';
      if (action.reason) {
        return `${label} — ${action.reason}`;
      }
      return `Replace ${label} with a new version`;
    }

    case 'DELETE_QUESTION': {
      const label = getQuestionNumber(action.questionId) || 'Question';
      if (action.reason) {
        return `${label} — ${action.reason}`;
      }
      return `Delete ${label}`;
    }

    case 'REORDER_QUESTIONS': {
      if (action.reason) {
        return action.reason;
      }
      return 'Reorder assignment questions';
    }

    case 'UPDATE_ASSIGNMENT_METADATA': {
      const changes = action.changes || {};
      const keys = Object.keys(changes);
      if (keys.length === 1 && keys[0] === 'title') {
        return `Change title to "${String(changes.title)}"`;
      }
      if (keys.length === 1 && keys[0] === 'description') {
        return `Update assignment instructions`;
      }
      if (keys.length === 1 && keys[0] === 'dueDate') {
        return `Change due date to ${String(changes.dueDate)}`;
      }
      if (keys.length === 1 && keys[0] === 'level') {
        return `Update target grade level to ${String(changes.level)}`;
      }
      return 'Update assignment details (title, description, or metadata)';
    }

    case 'UPDATE_RUBRIC': {
      return 'Update assignment grading rubric';
    }

    default: {
      return 'Apply proposed assignment modification';
    }
  }
}

/**
 * Generates an array of human-readable descriptions for a list of AssignmentActions.
 */
export function describeAssignmentActions(
  actions: AssignmentAction[],
  questions?: GeneratedQuestion[]
): string[] {
  if (!Array.isArray(actions)) {
    return [];
  }
  return actions.map((action) => describeAssignmentAction(action, questions));
}
