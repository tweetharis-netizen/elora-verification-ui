/**
 * src/services/copilotAssignmentProposalService.ts
 *
 * Proposal creation service for Phase B & C Copilot Assignment Editing.
 * Safely generates an immutable before/after AssignmentEditProposal by executing
 * validated actions exclusively through the pure AssignmentActionEngine.
 *
 * Guarantees:
 * 1. Deep immutability of the current assignment ("before").
 * 2. Pure state transformation using applyAssignmentActions().
 * 3. Atomic rollback: Any failing action produces no proposal and leaves state untouched.
 * 4. Zero persistence: Does not call database, localStorage, or network APIs.
 * 5. Preserves OCC revisions, assignment ID, and teacher authorization.
 */

import type { CanonicalAssignmentRecord } from '../types/assignmentTypes';
import type { AssignmentState } from './assignmentActionTypes';
import { applyAssignmentActions } from './assignmentActionEngine';
import { computeActionPreviewMetrics } from './copilotActionPreviewService';
import type {
  CopilotAssignmentEditResponse,
  AssignmentEditProposal,
  AssignmentEditProposalResult,
} from './copilotAssignmentTypes';

/**
 * Creates a structured AssignmentEditProposal containing immutable before & after snapshots.
 */
export function createAssignmentEditProposal(
  currentAssignment: CanonicalAssignmentRecord | AssignmentState,
  editResponse: CopilotAssignmentEditResponse,
  options?: { assignmentRevision?: number }
): AssignmentEditProposalResult {
  if (currentAssignment == null || typeof currentAssignment !== 'object') {
    return {
      success: false,
      error: {
        code: 'INVALID_ASSIGNMENT',
        message: 'Current assignment must be a valid non-null object.',
      },
    };
  }

  if (
    editResponse == null ||
    typeof editResponse !== 'object' ||
    editResponse.mode !== 'ASSIGNMENT_EDIT' ||
    !Array.isArray(editResponse.actions) ||
    editResponse.actions.length === 0
  ) {
    return {
      success: false,
      error: {
        code: 'INVALID_EDIT_RESPONSE',
        message: 'A valid CopilotAssignmentEditResponse with non-empty actions is required.',
      },
    };
  }

  // 1. Create an immutable deep clone snapshot for "before"
  const beforeSnapshot: AssignmentState = JSON.parse(JSON.stringify(currentAssignment));

  // 2. Apply all actions sequentially through the pure AssignmentActionEngine
  const engineResult = applyAssignmentActions<AssignmentState>(beforeSnapshot, editResponse.actions);

  if (engineResult.success === false) {
    return {
      success: false,
      error: {
        code: engineResult.error.code,
        message: engineResult.error.message,
      },
    };
  }

  // 3. Ensure identity and ownership invariants strictly match
  const afterSnapshot = engineResult.assignment;
  afterSnapshot.id = currentAssignment.id;
  afterSnapshot.revision = currentAssignment.revision;
  afterSnapshot.teacherId = (currentAssignment as any).teacherId;
  afterSnapshot.teacher_id = (currentAssignment as any).teacher_id;
  afterSnapshot.createdAt = currentAssignment.createdAt;
  afterSnapshot.updatedAt = currentAssignment.updatedAt;

  // 4. Compute preview diff metrics
  const previewMetrics = computeActionPreviewMetrics(
    editResponse.actions,
    currentAssignment.questions as any
  );

  // 5. Construct unique proposal object
  const proposalId = `prop_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

  const revisionAtCreation = typeof options?.assignmentRevision === 'number'
    ? options.assignmentRevision
    : (typeof currentAssignment.revision === 'number'
        ? currentAssignment.revision
        : ((currentAssignment as any).assignmentRevision ?? 0));

  const proposal: AssignmentEditProposal = {
    id: proposalId,
    createdAt: Date.now(),
    summary: editResponse.summary,
    actions: editResponse.actions,
    before: beforeSnapshot as unknown as CanonicalAssignmentRecord,
    after: afterSnapshot as unknown as CanonicalAssignmentRecord,
    status: 'pending',
    requiresHighImpactConfirmation: Boolean(editResponse.requiresHighImpactConfirmation),
    previewMetrics,
    assignmentRevisionAtCreation: revisionAtCreation,
  };

  return {
    success: true,
    proposal,
  };
}
