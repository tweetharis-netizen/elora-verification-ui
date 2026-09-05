/**
 * src/types/assignmentTypes.ts
 *
 * Canonical assignment record — the authoritative shape that BOTH creation
 * flows (AssignmentCreateWizard and AssignmentStudioPage) must produce when
 * publishing an assignment.
 *
 * IMPORTANT: Do NOT add database-level fields here unless they already exist
 * in the backend schema. This file is the source of truth for the frontend
 * payload shape only.
 */

/** The three supported assignment modes. */
export type AssignmentMode = 'standard' | 'hybrid' | 'gamified';

/**
 * Canonical assignment record.
 *
 * Both creation flows MUST include every required field below before calling
 * createAssignment() or writing to localStorage.elora_assignments.
 *
 * Optional fields are genuinely optional in the backend schema.
 */
export interface CanonicalAssignmentRecord {
  // ── Identity ────────────────────────────────────────────────────────────
  id: string;
  title: string;
  description: string;

  // ── Class / Subject targeting ────────────────────────────────────────────
  classId: string | null;
  class_id: string | null;          // alias expected by backend
  subjectName?: string;
  topic?: string;

  // ── Learning design ─────────────────────────────────────────────────────
  learningObjectives?: string[];
  difficulty?: string;

  // ── Mode — THE canonical discriminant ────────────────────────────────────
  /**
   * Exactly one of: 'standard' | 'hybrid' | 'gamified'
   *
   * - standard  → structured question-only assignment
   * - hybrid    → interactive artifact + reflection questions
   * - gamified  → interactive educational game artifact
   *
   * This field MUST be set by every publish path. It is used by the student
   * play route to determine which render path to use.
   */
  assignmentMode: AssignmentMode;

  // ── Content ─────────────────────────────────────────────────────────────
  /**
   * Parsed question objects (GeneratedQuestion[]).
   * Required for standard and hybrid modes.
   * May be empty for pure gamified assignments.
   */
  questions: any[];

  /**
   * Self-contained HTML5 artifact string.
   * Required for hybrid and gamified modes.
   * Null/undefined for standard mode.
   */
  artifactHtml?: string | null;

  // ── Grading / Rewards ────────────────────────────────────────────────────
  reward_xp?: number;
  reward_badge?: string;

  // ── Lifecycle ────────────────────────────────────────────────────────────
  dueDate: string | null;
  status: string;
  type?: string;
  revision?: number;
  updatedAt?: string;
  createdAt: string;
  studentId?: string | null;
}

/**
 * Metadata for tracking assignment revision / versioning.
 */
export interface AssignmentRevisionMetadata {
  id: string;
  revision: number;
  updatedAt?: string;
}

/**
 * Structured details returned when an update encounters HTTP 409 Conflict.
 */
export interface AssignmentVersionConflict {
  id: string;
  clientRevision: number;
  currentServerRevision: number;
  currentServerUpdatedAt?: string;
  serverAssignment?: any;
}

/**
 * Result of an assignment update attempt.
 */
export interface AssignmentUpdateResult {
  success: boolean;
  data?: any;
  revision?: number;
  conflict?: AssignmentVersionConflict;
}

/**
 * Payload for updating an existing teacher assignment with expected revision.
 */
export interface UpdateTeacherAssignmentPayload {
  id?: string;
  teacherId?: string;
  teacher_id?: string;
  title?: string;
  description?: string;
  dueDate?: string | null;
  due_date?: string | null;
  questions?: any[];
  rubric?: any;
  artifactHtml?: string | null;
  artifact_html?: string | null;
  assignmentMode?: AssignmentMode;
  assignment_mode?: AssignmentMode;
  status?: 'draft' | 'published';
  classId?: string | null;
  class_id?: string | null;
  targetClassId?: string | null;
  reward_xp?: number;
  reward_badge?: string;
  expectedRevision: number;
  expected_revision?: number;
}


/**
 * User action choices when resolving a 409 Conflict.
 */
export type AssignmentConflictResolutionAction =
  | 'reload_latest'
  | 'overwrite_server'
  | 'save_as_new_branch'
  | 'keep_local_draft';

/**
 * Minimum viable record for localStorage cache (offline / demo path).
 * Must always include `assignmentMode` even when backend is unreachable.
 */
export type LocalAssignmentCacheRecord = Pick<
  CanonicalAssignmentRecord,
  | 'id'
  | 'title'
  | 'assignmentMode'
  | 'questions'
  | 'dueDate'
  | 'status'
  | 'createdAt'
> &
  Partial<CanonicalAssignmentRecord>;

