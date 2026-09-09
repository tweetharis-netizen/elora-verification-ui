export type LLMRole = 'system' | 'user' | 'assistant' | 'function';

export interface LLMMessage {
  role: LLMRole;
  content: string;
  name?: string; // For function role
  toolCalls?: any[]; // For assistant role with tools
}

export type UserRole = 'teacher' | 'student' | 'parent';
export type CopilotRole = 'student' | 'teacher' | 'parent';
export type EloraRole = UserRole;

export type EloraSkillId =
  | 'elora-teacher-pedagogy'
  | 'elora-student-socratic-tutor'
  | 'elora-parent-plain-language'
  | 'elora-teacher-assignment-planner'
  | 'elora-teacher-differentiation'
  | 'elora-teacher-mission-builder'
  | 'elora-teacher-adaptive-copilot'
  | 'elora-teacher-objectives-refiner'
  | 'elora-teacher-tasks-time-aware'
  | 'elora-teacher-mission-grounded'
  | 'elora-teacher-review-coach';

export interface EloraSkillConfig {
  id: EloraSkillId;
  roles: EloraRole[];
  useCases: string[];
  path: string;
}

export type EloraSkillRegistry = EloraSkillConfig[];

export interface CopilotFileAttachment {
  id: string;
  name: string;
  type: 'pdf' | 'image' | 'doc' | 'text' | 'other';
  sizeBytes: number;
  label?: string;
}

export interface CopilotMessagePayload {
  role: CopilotRole;
  text: string;
  useCase?: UseCase;
  isHomework?: boolean;
  linkedAssignmentId?: string | null;
  referenceMentions?: ReferenceMention[];
  fileAttachments?: CopilotFileAttachment[];
}

export type UseCase =
  | 'teacher_chat'
  | 'teacher_planning'
  | 'teacher_unit_planner'
  | 'teacher_data_triage'
  | 'teacher_wizard_copilot'
  | 'student_chat'
  | 'student_study_help'
  | 'student_study_mode'
  | 'parent_chat'
  | 'parent_support_mode'
  | 'grading_feedback'
  | 'content_generation'
  | 'generate_artifact'
  | 'interactive_canvas'
  | 'artifact_canvas'
  | 'rag_query'
  | 'assignment_studio'
  // Large-context analysis: routes to Moonshot AI moonshot-v1-200k / kimi-k3
  | 'large_context_analysis';

export type ProviderName = 'openrouter' | 'groq' | 'gemini' | 'cohere' | 'mock' | 'cerebras' | 'sambanova' | 'nvidia' | 'deepseek' | 'zai' | 'moonshot' | 'plugsky' | 'edenai';

export type AssignmentMode = 'hybrid' | 'gamified' | 'questions' | 'standard';

export type ReferenceMentionType = 'question' | 'assignment' | 'resource' | 'studentWork' | 'class' | 'student' | 'unknown';

export interface ReferenceMention {
  raw: string;
  type: ReferenceMentionType;
  value: string;
  label?: string;
  /** Structured entity ID (e.g. classId, assignmentId) from the authorized UI context. Used server-side for resolution. Never derived from free-text user input. */
  entityId?: string;
}

export interface LLMResponse {
  content: string;
  raw?: unknown;
  provider?: ProviderName;
  model?: string;
  usedFallback?: boolean;
  reviewUsed?: boolean;
  reviewOutcome?: 'ok' | 'edited' | 'fallback' | 'error';
  reviewRemarks?: string;
  toolCalls?: any[];
}

export interface UseCaseConfig {
  provider: ProviderName;
  model: string;
  maxTokens?: number;
  temperature?: number;
  topP?: number;
}

export interface ProviderCallArgs {
  model: string;
  messages: LLMMessage[];
  maxTokens?: number;
  temperature?: number;
  topP?: number;
  thinkingBudget?: number;
  tools?: any[];
  onChunk?: (chunk: string) => void;
  responseMimeType?: string;
  useCase?: UseCase;
}

export interface UserProfile {
  level?: string;
  subjects?: string[];
}

export interface StudentMemory {
  userId: string;
  level?: string;
  subjects?: string[];
  lastTopics?: string[];
  lastUpdatedAt: string;
}

export interface UserPreferenceSignals {
  userId: string;
  role: UserRole;
  tooLongCount: number;
  notMyLevelCount: number;
  notAccurateCount: number;
  lastUpdatedAt: string;
}

export type CopilotFeedbackRating = 'up' | 'down';

export type CopilotFeedbackReason =
  | 'not_accurate'
  | 'too_long'
  | 'not_my_level'
  | 'other'
  | 'helpful';

export interface CopilotFeedbackPayload {
  userId?: string;
  role: UserRole;
  useCase: string;
  skillIds?: string[];
  messageId: string;
  threadId?: string;
  rating: CopilotFeedbackRating;
  reason?: CopilotFeedbackReason;
  comment?: string;
  source?: string;
  entryPoint?: string;
  isDemo?: boolean;
  createdAt: string;
}

export interface StudentCopilotConversation {
  id: string;
  studentId: string;
  classId?: string | null;
  subject?: string | null;
  weekKey?: string | null;
  title?: string | null;
  threadType?: 'weekly_subject' | 'checkpoint' | 'free_study';
  summary?: string | null;
  createdAt?: string;
  updatedAt?: string;
  lastMessageAt?: string | null;
}

export interface StudentCopilotConversationMessage {
  id: string;
  conversationId: string;
  role: LLMRole;
  content: string;
  intent?: string | null;
  source?: string | null;
  metadata?: Record<string, unknown> | null;
  createdAt?: string;
}

export interface CopilotPreferences {
  explanationLength: 'short' | 'normal' | 'detailed';
  tone: 'neutral' | 'encouraging';
  showStepLabels: boolean; // e.g. Given/Goal/Plan/Check
}

export interface UserSettings {
  role: UserRole;
  displayName?: string;
  preferredTheme?: 'system' | 'light' | 'dark';
  copilotPreferences: CopilotPreferences;
}

export type SourceSnippetType = 'file' | 'question' | 'assignment' | 'resource';

export interface SourceSnippet {
  id: string; // file id, question id, or resource id
  label: string; // human friendly short name
  type: SourceSnippetType;
  snippet?: string; // optional short preview or extracted text
}

export interface Citation {
  sourceId: string;
  label?: string;
  pageNumber?: number;
  snippet?: string;
  boundingBox?: { x: number; y: number; w: number; h: number };
}

export interface HomeAction {
  timeframe: string;  // e.g., "Tonight", "This week", "Next week"
  duration: string;   // e.g., "5 minutes", "10 minutes"
  action: string;     // Specific, conversational action
}

export type StudentQuestionMode = 'exploratory' | 'details' | 'dig_deeper' | 'wrap_up' | 'firmness';

export interface MentionedAssignment {
  id: string;
  title?: string;
  questions?: string[];
  options?: any[];
  correctAnswers?: any[];
  answerKey?: any[];
  [key: string]: any;
}

import type { AuthoritativeTimeContext, TimeOfDay } from '../timeContext.js';
export type { AuthoritativeTimeContext, TimeOfDay };

export type CopilotContextMeta = {
  isDemo?: boolean;
  isEphemeral?: boolean;
  dashboardSource?: string;
  skillIds?: string[];
  roleContextId?: string;
  roleContextLabel?: string;
  selectedClassId?: string;
  selectedClassName?: string;
  selectedClassDescription?: string | null;
  studentsCount?: number | null;
  selectedStudentId?: string | null;
  selectedStudentName?: string;
  selectedChildId?: string | null;
  selectedChildName?: string;
  selectedSubject?: string | null;
  displayName?: string;
  recentTopic?: string;
  studentAssignments?: any[];
  childAssignments?: any[];
  childClasses?: any[];
  classInsights?: {
    role: 'teacher' | 'student' | 'parent';
    classes: Array<{
      classId: string;
      name: string;
      avgScore?: number;
      missingCount?: number;
      isWeakest?: boolean;
    }>;
  };
  supportStyle?: string;
  mentionedAssignment?: MentionedAssignment | null;
  /** Structured mentions selected from the @mention UI. Each has an authorized entityId. */
  referenceMentions?: ReferenceMention[];
  timeContext?: AuthoritativeTimeContext;
  assignmentId?: string;
  assignmentMode?: string;
  /** Full list of authorized classes for this role (teacher's classes or student's enrolled classes). Used to answer "what classes do I have?" */
  allClasses?: Array<{ id: string; name: string; subject?: string; description?: string }>;
  /** Full list of authorized students (teacher context). */
  allStudents?: Array<{ id: string; name: string }>;
  role?: 'teacher' | 'student' | 'parent';
};

export interface CopilotContextSummary {
  role: 'student' | 'teacher' | 'parent';
  activeAssignmentId?: string | null;
  activeQuestionId?: string | null;
  sourceSnippets: SourceSnippet[];
  studentQuestionMode?: StudentQuestionMode | null;
}

export type ArtifactKind = 'study_guide' | 'lesson_plan' | 'rubric' | 'parent_report';

export interface CopilotArtifact {
  id: string;
  kind: ArtifactKind;
  title: string;
  summary: string;
  content: string; // markdown or structured text
}

// Guardian Agent stubs for audit logging (future: full implementation)
export interface GuardianAuditEvent {
  id: string;
  role: 'student' | 'teacher' | 'parent';
  timestamp: string;
  interactionId?: string;
  category: 'safety' | 'privacy' | 'escalation';
  message: string;
}

export type CopilotStyle = 'balanced' | 'more_creative' | 'more_precise';

import type { FallbackReason } from './SAFE_FALLBACK_LIBRARY.js';

export type SystemSafeState = 'normal' | 'degraded' | 'recovery' | 'locked_down' | 'crisis_safe';

/**
 * A strict backend snapshot payload.
 * 🚨 CRITICAL RULE: No raw user input, prompt text, or generative completions 
 * can ever be placed in this snapshot. It is strictly for enums, scores, and versions.
 */
export type InternalStateSnapshot = {
  safeState: SystemSafeState;
  fallbackReason: FallbackReason | null;
  trustScore: number | null;
  budgetState?: 'healthy' | 'constrained';
  versionInfo?: string;
  notes?: string; // If used, must be generic (e.g. "budget soft limit hit")
};
