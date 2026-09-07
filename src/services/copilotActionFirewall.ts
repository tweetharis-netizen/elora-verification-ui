/**
 * src/services/copilotActionFirewall.ts
 *
 * Copilot Action Firewall V2.4.
 *
 * A narrow, deterministic validation layer that sits between the LLM's structured output
 * and the proposal generator. It ensures that actions are semantically safe, target valid
 * questions, and respect the user's requested scope.
 *
 * Responsibilities:
 * 1. Remove no-op actions (e.g., UPDATE_QUESTION with empty changes).
 * 2. Deduplicate actions targeting the same entity in the same way.
 * 3. Reject contradictory actions (e.g., updating and deleting the same question).
 * 4. Verify question targets exist in the current assignment.
 * 5. Enforce scope constraints (prevent out-of-scope modifications).
 * 6. Enforce maximum action limits.
 * 7. Enforce constraints explicitly requested by the user (e.g. preserve answers, preserve objectives).
 */

import type { AssignmentAction } from './assignmentActionTypes';
import type { GeneratedQuestion } from './assignmentGenerator';
import type { ActionFirewallResult, CopilotGoal } from './copilotAssignmentTypes';

export interface ActionFirewallInput {
  actions: AssignmentAction[];
  questions: GeneratedQuestion[];
  resolvedGoal?: CopilotGoal | null;
}

export function runActionFirewall(input: ActionFirewallInput): ActionFirewallResult {
  const { actions, questions, resolvedGoal } = input;
  
  if (!actions || actions.length === 0) {
    return { pass: true, actions: [] };
  }

  // 1. Enforce action count limit
  if (actions.length > 20) {
    return {
      pass: false,
      reason: 'Proposed too many modifications at once. Please break your request down.',
      code: 'EXCESSIVE_ACTIONS'
    };
  }

  const existingQuestionIds = new Set(questions.map((q) => q.id));
  const finalActions: AssignmentAction[] = [];
  const modifiedQuestionIds = new Set<string>();
  const deletedQuestionIds = new Set<string>();
  let metadataModified = false;

  for (let i = 0; i < actions.length; i++) {
    const action = actions[i];

    // 2. Remove No-Op Actions
    if (action.type === 'UPDATE_QUESTION') {
      if (!action.changes || Object.keys(action.changes).length === 0) {
        continue; // Skip no-op
      }
    } else if (action.type === 'UPDATE_ASSIGNMENT_METADATA') {
      if (!action.changes || Object.keys(action.changes).length === 0) {
        continue; // Skip no-op
      }
    }

    // 3. Verify target existence
    if (action.type === 'UPDATE_QUESTION' || action.type === 'REPLACE_QUESTION' || action.type === 'DELETE_QUESTION') {
      if (!action.questionId || !existingQuestionIds.has(action.questionId)) {
        return {
          pass: false,
          reason: 'I tried to modify a question that no longer exists. I haven\'t changed the assignment.',
          code: 'UNKNOWN_QUESTION_TARGET'
        };
      }
    }

    // 4. Detect contradictory actions & Deduplication logic
    if (action.type === 'DELETE_QUESTION') {
      if (modifiedQuestionIds.has(action.questionId)) {
        return {
          pass: false,
          reason: 'I tried to both update and delete the same question. Please try asking again.',
          code: 'CONTRADICTORY_ACTIONS'
        };
      }
      // Deduplicate deletes
      if (!deletedQuestionIds.has(action.questionId)) {
        deletedQuestionIds.add(action.questionId);
        finalActions.push(action);
      }
    } else if (action.type === 'UPDATE_QUESTION' || action.type === 'REPLACE_QUESTION') {
      if (deletedQuestionIds.has(action.questionId)) {
        return {
          pass: false,
          reason: 'I tried to both update and delete the same question. Please try asking again.',
          code: 'CONTRADICTORY_ACTIONS'
        };
      }
      
      // Basic deduplication: keep the *last* update/replace for a question if they are the exact same type
      // For a more robust merge, we could merge changes objects, but simple dedup is safer for now.
      const existingIdx = finalActions.findIndex(a => a.type === action.type && (a as any).questionId === action.questionId);
      if (existingIdx !== -1) {
         // Replace previous with this one
         finalActions[existingIdx] = action;
      } else {
         modifiedQuestionIds.add(action.questionId);
         finalActions.push(action);
      }
    } else if (action.type === 'UPDATE_ASSIGNMENT_METADATA' || action.type === 'UPDATE_RUBRIC') {
       metadataModified = true;
       // Deduplicate metadata updates (keep last)
       const existingIdx = finalActions.findIndex(a => a.type === action.type);
       if (existingIdx !== -1) {
          finalActions[existingIdx] = action;
       } else {
          finalActions.push(action);
       }
    } else if (action.type === 'ADD_QUESTION') {
       finalActions.push(action);
    } else if (action.type === 'REORDER_QUESTIONS') {
       // Keep last reorder
       const existingIdx = finalActions.findIndex(a => a.type === 'REORDER_QUESTIONS');
       if (existingIdx !== -1) {
          finalActions[existingIdx] = action;
       } else {
          finalActions.push(action);
       }
    }
  }

  // 5. Enforce Scope Constraints
  if (resolvedGoal) {
    if (resolvedGoal.scope === 'QUESTION' || resolvedGoal.scope === 'PREVIOUS_ACTION') {
       const allowedTargetIds = new Set(resolvedGoal.targetQuestionIds || []);
       
       // If scope is QUESTION but we modified metadata, that's a violation unless it's a side-effect
       // we explicitly permit. For now, we strictly block it if there are targeted questions.
       if (metadataModified && allowedTargetIds.size > 0) {
           // Are there also question actions? If so, the LLM overstepped.
           // Exception: Sometimes the LLM might try to update the rubric while editing a question.
           // But updating assignment title/description shouldn't happen here.
           const hasMetadataChanges = finalActions.some(a => a.type === 'UPDATE_ASSIGNMENT_METADATA');
           if (hasMetadataChanges) {
             return {
                pass: false,
                reason: 'I tried to modify assignment settings when you only asked to change specific questions. I haven\'t applied the changes.',
                code: 'INVALID_METADATA_MUTATION'
             };
           }
       }

       // Check if any targeted question action hits an unapproved ID
       if (allowedTargetIds.size > 0) {
           for (const action of finalActions) {
               if (action.type === 'UPDATE_QUESTION' || action.type === 'REPLACE_QUESTION' || action.type === 'DELETE_QUESTION') {
                   if (!allowedTargetIds.has(action.questionId)) {
                       return {
                           pass: false,
                           reason: 'I tried to modify questions outside the scope of your request. I haven\'t changed the assignment.',
                           code: 'SCOPE_VIOLATION'
                       };
                   }
               }
           }
       }
    }

    // 6. Enforce Semantic Optimization Constraints
    if (resolvedGoal.constraints && resolvedGoal.constraints.length > 0) {
      const constraintsText = resolvedGoal.constraints.join(' ').toLowerCase();
      const preserveAnswers = constraintsText.includes('answer') || constraintsText.includes('key');
      const preserveObjectives = constraintsText.includes('objective') || constraintsText.includes('topic');
      
      for (const action of finalActions) {
        if (preserveAnswers && (action.type === 'UPDATE_QUESTION' || action.type === 'REPLACE_QUESTION')) {
          const changes = action.type === 'UPDATE_QUESTION' ? action.changes : action.question;
          if (changes) {
            if ('correctAnswer' in changes || 'correctOptionIndex' in changes || 'options' in changes) {
              return {
                 pass: false,
                 reason: 'I tried to change the answers when you asked to preserve them. I haven\'t applied the changes.',
                 code: 'CONSTRAINT_VIOLATION'
              };
            }
          }
        }
        
        if (preserveObjectives) {
          if (action.type === 'DELETE_QUESTION') {
              return {
                 pass: false,
                 reason: 'I tried to delete questions when you asked to preserve objectives. I haven\'t applied the changes.',
                 code: 'CONSTRAINT_VIOLATION'
              };
          }
          if (action.type === 'UPDATE_QUESTION' || action.type === 'REPLACE_QUESTION') {
            const changes = action.type === 'UPDATE_QUESTION' ? action.changes : action.question;
            if (changes && ('learningObjective' in changes || 'topic' in changes)) {
              return {
                 pass: false,
                 reason: 'I tried to change the learning objectives when you asked to preserve them. I haven\'t applied the changes.',
                 code: 'CONSTRAINT_VIOLATION'
              };
            }
          }
        }
      }
    }
  }

  if (finalActions.length === 0) {
      return {
          pass: false,
          reason: 'I understood your request but no changes were necessary.',
          code: 'NO_OP_ACTION'
      }
  }

  return { pass: true, actions: finalActions };
}
