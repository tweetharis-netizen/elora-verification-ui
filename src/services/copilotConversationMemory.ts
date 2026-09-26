/**
 * src/services/copilotConversationMemory.ts
 *
 * Lightweight, in-memory multi-turn conversation memory for Copilot.
 * Tracks:
 *   - Most recent accepted/applied action summary & targeted question IDs
 *   - Most recent rejected proposal summary
 *   - Pending proposal summary
 *   - Recent response modes (for loop detection and context awareness)
 *
 * Guarantees:
 *   - Pure functional updates (immutable)
 *   - Zero side-effects, no database/localStorage coupling
 *   - Safe for React refs and serialization into prompts
 */

import type { AssignmentEditHistoryEntry } from './copilotAssignmentTypes';
import type { ReviewFinding, StructuredReviewResult } from './copilotAssignmentReviewEngine';
import type { AssignmentRequirementsState } from './copilotAssignmentRequirements';

export type ResponseMode =
  | 'ACTION'
  | 'ANALYSIS'
  | 'CHAT'
  | 'CLARIFICATION'
  | 'EXPLANATION'
  | 'UNDO'
  | 'CORRECTION';

export type ConversationTaskState =
  | 'NO_ACTIVE_TASK'
  | 'ACTIVE_ASSIGNMENT_TASK'
  | 'PAUSED_ASSIGNMENT_TASK'
  | 'OTHER_TASK';

export interface CopilotConversationMemory {
  lastAppliedSummary: string | null;
  lastAppliedTargetIds: string[];
  lastAppliedAction: AssignmentEditHistoryEntry | null;
  lastRejectedSummary: string | null;
  pendingProposalSummary: string | null;
  recentResponseModes: ResponseMode[];
  lastReviewResult?: StructuredReviewResult | null;
  lastReviewFindings?: ReviewFinding[];
  activeGoal?: string | null;
  activeEntityId?: string | null;
  lastGeneratedAssignmentId?: string | null;
  lastGeneratedAssignmentTitle?: string | null;
  assignmentRequirements?: AssignmentRequirementsState | null;
  taskState?: ConversationTaskState;
  activeTaskType?: string | null;
  pausedAssignmentRequirements?: AssignmentRequirementsState | null;
}

/**
 * Creates empty initial conversation memory.
 */
export function createInitialConversationMemory(): CopilotConversationMemory {
  return {
    lastAppliedSummary: null,
    lastAppliedTargetIds: [],
    lastAppliedAction: null,
    lastRejectedSummary: null,
    pendingProposalSummary: null,
    recentResponseModes: [],
    lastReviewResult: null,
    lastReviewFindings: [],
    activeGoal: null,
    activeEntityId: null,
    lastGeneratedAssignmentId: null,
    lastGeneratedAssignmentTitle: null,
    assignmentRequirements: null,
    taskState: 'NO_ACTIVE_TASK',
    activeTaskType: null,
    pausedAssignmentRequirements: null,
  };
}

/**
 * Pure function: records updated assignment requirements in memory.
 */
export function updateMemoryOnRequirementsChange(
  memory: CopilotConversationMemory,
  requirements: AssignmentRequirementsState | null
): CopilotConversationMemory {
  const isPending = !!requirements && !requirements.isReady;
  const nextTaskState: ConversationTaskState = isPending
    ? (memory.taskState === 'PAUSED_ASSIGNMENT_TASK' ? 'PAUSED_ASSIGNMENT_TASK' : 'ACTIVE_ASSIGNMENT_TASK')
    : (requirements?.isReady ? 'ACTIVE_ASSIGNMENT_TASK' : 'NO_ACTIVE_TASK');

  return {
    ...memory,
    assignmentRequirements: requirements,
    taskState: nextTaskState,
    activeTaskType: isPending || requirements?.isReady ? 'ASSIGNMENT_GENERATION' : null,
  };
}

/**
 * Pure function: pauses active assignment generation without destroying state.
 */
export function pauseAssignmentTask(
  memory: CopilotConversationMemory
): CopilotConversationMemory {
  const currentReqs = memory.assignmentRequirements || memory.pausedAssignmentRequirements || null;
  return {
    ...memory,
    taskState: 'PAUSED_ASSIGNMENT_TASK',
    pausedAssignmentRequirements: currentReqs ? { ...currentReqs } : null,
  };
}

/**
 * Pure function: resumes paused assignment generation task.
 */
export function resumeAssignmentTask(
  memory: CopilotConversationMemory
): CopilotConversationMemory {
  const restored = memory.pausedAssignmentRequirements || memory.assignmentRequirements || null;
  return {
    ...memory,
    taskState: 'ACTIVE_ASSIGNMENT_TASK',
    activeTaskType: 'ASSIGNMENT_GENERATION',
    assignmentRequirements: restored ? { ...restored } : null,
  };
}

/**
 * Pure function: transitions to a different task without mutating paused assignment state.
 */
export function startOtherTask(
  memory: CopilotConversationMemory,
  taskType: string
): CopilotConversationMemory {
  const currentReqs = memory.assignmentRequirements || memory.pausedAssignmentRequirements || null;
  return {
    ...memory,
    taskState: 'OTHER_TASK',
    activeTaskType: taskType,
    activeGoal: taskType,
    pausedAssignmentRequirements: currentReqs ? { ...currentReqs } : null,
  };
}

/**
 * Pure function: clears active task state.
 */
export function clearActiveTask(
  memory: CopilotConversationMemory
): CopilotConversationMemory {
  return {
    ...memory,
    taskState: 'NO_ACTIVE_TASK',
    activeTaskType: null,
    assignmentRequirements: null,
    pausedAssignmentRequirements: null,
  };
}

/**
 * Pure function: records a newly generated assignment into memory.
 */
export function updateMemoryOnAssignmentGenerated(
  memory: CopilotConversationMemory,
  assignmentId: string,
  assignmentTitle: string
): CopilotConversationMemory {
  return {
    ...memory,
    lastGeneratedAssignmentId: assignmentId,
    lastGeneratedAssignmentTitle: assignmentTitle,
    activeEntityId: assignmentId,
    lastAppliedSummary: `Generated assignment: ${assignmentTitle}`,
    recentResponseModes: ['ACTION', ...(memory.recentResponseModes || []).slice(0, 4)],
  };
}

/**
 * Pure function: records an applied proposal/action into memory.
 */
export function updateMemoryOnApply(
  memory: CopilotConversationMemory,
  entry: AssignmentEditHistoryEntry
): CopilotConversationMemory {
  const targetIds: string[] = [];
  if (entry && entry.actions && Array.isArray(entry.actions)) {
    for (const act of entry.actions) {
      if (act && typeof act === 'object') {
        if ('questionId' in act && act.questionId) {
          targetIds.push(String(act.questionId));
        }
        if ('questionIds' in act && Array.isArray(act.questionIds)) {
          for (const qid of act.questionIds) {
            if (qid) targetIds.push(String(qid));
          }
        }
      }
    }
  }

  const recent: ResponseMode[] = [
    'ACTION',
    ...(memory.recentResponseModes || []).slice(0, 4),
  ];

  return {
    ...memory,
    lastAppliedSummary: entry.summary || 'Modified assignment',
    lastAppliedTargetIds: Array.from(new Set(targetIds)),
    lastAppliedAction: entry,
    pendingProposalSummary: null,
    recentResponseModes: recent,
  };
}

/**
 * Pure function: records a rejected proposal into memory.
 */
export function updateMemoryOnReject(
  memory: CopilotConversationMemory,
  summary?: string
): CopilotConversationMemory {
  const recent: ResponseMode[] = [
    'CLARIFICATION',
    ...(memory.recentResponseModes || []).slice(0, 4),
  ];

  return {
    ...memory,
    lastRejectedSummary: summary || memory.pendingProposalSummary || 'Previous proposal was declined',
    pendingProposalSummary: null,
    recentResponseModes: recent,
  };
}

/**
 * Pure function: tracks current pending proposal.
 */
export function updateMemoryOnPendingProposal(
  memory: CopilotConversationMemory,
  summary: string | null
): CopilotConversationMemory {
  return {
    ...memory,
    pendingProposalSummary: summary,
  };
}

/**
 * Pure function: records structured review results into memory.
 */
export function updateMemoryOnReview(
  memory: CopilotConversationMemory,
  review: StructuredReviewResult
): CopilotConversationMemory {
  const recent: ResponseMode[] = [
    'ANALYSIS',
    ...(memory.recentResponseModes || []).slice(0, 4),
  ];

  return {
    ...memory,
    lastReviewResult: review,
    lastReviewFindings: Array.isArray(review.issues) ? [...review.issues] : [],
    recentResponseModes: recent,
  };
}

/**
 * Pure function: records a response mode into recent history.
 */
export function updateMemoryOnResponseMode(
  memory: CopilotConversationMemory,
  mode: ResponseMode
): CopilotConversationMemory {
  return {
    ...memory,
    recentResponseModes: [mode, ...(memory.recentResponseModes || []).slice(0, 4)],
  };
}

/**
 * Pure function: records an explicit goal/entity change.
 */
export function updateMemoryOnGoalChange(
  memory: CopilotConversationMemory,
  goal: string | null,
  entityId: string | null
): CopilotConversationMemory {
  return {
    ...memory,
    activeGoal: goal,
    activeEntityId: entityId,
  };
}

/**
 * Creates an immutable clone snapshot of memory.
 */
export function getMemorySnapshot(
  memory: CopilotConversationMemory
): CopilotConversationMemory {
  return {
    ...memory,
    lastAppliedTargetIds: [...memory.lastAppliedTargetIds],
    recentResponseModes: [...memory.recentResponseModes],
    lastReviewFindings: memory.lastReviewFindings ? [...memory.lastReviewFindings] : [],
    activeGoal: memory.activeGoal,
    activeEntityId: memory.activeEntityId,
  };
}

/**
 * Serializes memory into a compact 2-5 line text hint for LLM prompts.
 */
export function buildMemoryContextHint(memory?: CopilotConversationMemory | null): string | null {
  if (!memory) return null;
  const lines: string[] = [];

  if (memory.lastAppliedSummary) {
    lines.push(`- Last applied modification: "${memory.lastAppliedSummary}"`);
    if (memory.lastAppliedTargetIds.length > 0) {
      lines.push(`- Last targeted question IDs: [${memory.lastAppliedTargetIds.join(', ')}]`);
    }
  }

  if (memory.lastRejectedSummary) {
    lines.push(`- Last rejected proposal: "${memory.lastRejectedSummary}" (teacher declined this)`);
  }

  if (memory.lastReviewFindings && memory.lastReviewFindings.length > 0) {
    const findingSummaries = memory.lastReviewFindings.slice(0, 3).map((f, idx) => `[Issue ${idx + 1}] ${f.title}`).join('; ');
    lines.push(`- Active review findings (${memory.lastReviewFindings.length} detected): ${findingSummaries}`);
  }

  if (memory.activeGoal) {
    const targetStr = memory.activeEntityId ? ` (Target: ${memory.activeEntityId})` : '';
    lines.push(`- Active goal context: "${memory.activeGoal}"${targetStr}`);
  }

  if (lines.length === 0) return null;

  return `=== RECENT CONVERSATION MEMORY ===\n${lines.join('\n')}`;
}
