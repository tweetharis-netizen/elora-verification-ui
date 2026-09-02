/**
 * src/services/copilotActionPreviewService.ts
 *
 * Action Preview & Diff Analysis Service for Copilot Assignment Edits.
 * Inspects structured AssignmentAction[] batches and derives exact change counters,
 * affected question IDs, altered metadata keys, and human-readable summaries.
 *
 * Guarantees:
 * 1. Zero state mutation (pure computation).
 * 2. Deterministic categorization of additions, deletions, updates, replacements, and reorders.
 * 3. Identifies all affected question IDs and altered metadata keys.
 */

import type { AssignmentAction } from './assignmentActionTypes';
import type { GeneratedQuestion } from './assignmentGenerator';
import type { AssignmentActionPreviewMetrics } from './copilotAssignmentTypes';
import { describeAssignmentActions } from './assignmentActionDescriptionService';

/**
 * Computes detailed preview metrics and diff statistics for an action batch.
 */
export function computeActionPreviewMetrics(
  actions: AssignmentAction[],
  questions?: GeneratedQuestion[]
): AssignmentActionPreviewMetrics {
  if (!Array.isArray(actions) || actions.length === 0) {
    return {
      additions: 0,
      deletions: 0,
      updates: 0,
      replacements: 0,
      reorders: 0,
      totalActions: 0,
      affectedQuestionIds: [],
      metadataChanges: [],
      descriptions: [],
    };
  }

  let additions = 0;
  let deletions = 0;
  let updates = 0;
  let replacements = 0;
  let reorders = 0;

  const affectedQuestionIdsSet = new Set<string>();
  const metadataChangesSet = new Set<string>();

  for (const action of actions) {
    if (!action || typeof action !== 'object') continue;

    switch (action.type) {
      case 'ADD_QUESTION': {
        additions++;
        if (action.question && typeof action.question === 'object') {
          const qId = (action.question as any).id;
          if (typeof qId === 'string' && qId.trim().length > 0) {
            affectedQuestionIdsSet.add(qId.trim());
          }
        }
        break;
      }

      case 'UPDATE_QUESTION': {
        updates++;
        if (typeof action.questionId === 'string' && action.questionId.trim().length > 0) {
          affectedQuestionIdsSet.add(action.questionId.trim());
        }
        break;
      }

      case 'REPLACE_QUESTION': {
        replacements++;
        if (typeof action.questionId === 'string' && action.questionId.trim().length > 0) {
          affectedQuestionIdsSet.add(action.questionId.trim());
        }
        break;
      }

      case 'DELETE_QUESTION': {
        deletions++;
        if (typeof action.questionId === 'string' && action.questionId.trim().length > 0) {
          affectedQuestionIdsSet.add(action.questionId.trim());
        }
        break;
      }

      case 'REORDER_QUESTIONS': {
        reorders++;
        if (Array.isArray(action.questionIds)) {
          action.questionIds.forEach((id) => {
            if (typeof id === 'string' && id.trim().length > 0) {
              affectedQuestionIdsSet.add(id.trim());
            }
          });
        }
        break;
      }

      case 'UPDATE_ASSIGNMENT_METADATA': {
        if (action.changes && typeof action.changes === 'object') {
          Object.keys(action.changes).forEach((key) => {
            if (key) metadataChangesSet.add(key);
          });
        }
        break;
      }

      case 'UPDATE_RUBRIC': {
        metadataChangesSet.add('rubric');
        break;
      }
    }
  }

  const descriptions = describeAssignmentActions(actions, questions);

  return {
    additions,
    deletions,
    updates,
    replacements,
    reorders,
    totalActions: actions.length,
    affectedQuestionIds: Array.from(affectedQuestionIdsSet),
    metadataChanges: Array.from(metadataChangesSet),
    descriptions,
  };
}

/**
 * Returns a concise tag list summarizing the preview metrics (e.g. "+2 Questions", "-1 Question", "~1 Updated").
 */
export function getActionPreviewTags(metrics: AssignmentActionPreviewMetrics): string[] {
  const tags: string[] = [];

  if (metrics.additions > 0) {
    tags.push(`+${metrics.additions} Question${metrics.additions > 1 ? 's' : ''}`);
  }
  if (metrics.deletions > 0) {
    tags.push(`-${metrics.deletions} Question${metrics.deletions > 1 ? 's' : ''}`);
  }
  if (metrics.replacements > 0) {
    tags.push(`⇄ ${metrics.replacements} Replaced`);
  }
  if (metrics.updates > 0) {
    tags.push(`~${metrics.updates} Updated`);
  }
  if (metrics.reorders > 0) {
    tags.push('⇅ Reordered');
  }
  if (metrics.metadataChanges.length > 0) {
    tags.push('📝 Details Modified');
  }

  return tags;
}
