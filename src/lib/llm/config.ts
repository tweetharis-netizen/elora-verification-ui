import type { UseCase, UseCaseConfig, UserRole } from './types.js';

export const USE_CASE_VALUES: UseCase[] = [
  'teacher_chat',
  'teacher_planning',
  'teacher_unit_planner',
  'teacher_data_triage',
  'teacher_wizard_copilot',
  'student_chat',
  'student_study_help',
  'student_study_mode',
  'parent_chat',
  'parent_support_mode',
  'grading_feedback',
  'content_generation',
  'generate_artifact',
  'interactive_canvas',
  'artifact_canvas',
  'rag_query',
  'assignment_studio',
  'large_context_analysis',
];

export const isUseCase = (value: unknown): value is UseCase => {
  return typeof value === 'string' && USE_CASE_VALUES.includes(value as UseCase);
};

export const USE_CASE_CONFIG: Record<UseCase, UseCaseConfig> = {
  teacher_chat: {
    provider: 'groq',
    model: 'llama-3.3-70b-versatile',
    maxTokens: 4096,
    temperature: 0.6,
    topP: 0.85,
  },
  teacher_planning: {
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    maxTokens: 4096,
    temperature: 0.6,
    topP: 0.9,
  },
  teacher_unit_planner: {
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    maxTokens: 4096,
    temperature: 0.0,
    topP: 0.1,
  },
  teacher_data_triage: {
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    maxTokens: 4096,
    temperature: 0.0,
    topP: 0.1,
  },
  teacher_wizard_copilot: {
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    maxTokens: 4096,
    temperature: 0.6,
    topP: 0.9,
  },
  student_chat: {
    provider: 'groq',
    model: 'llama-3.3-70b-versatile',
    maxTokens: 4096,
    temperature: 0.6,
    topP: 0.85,
  },
  student_study_help: {
    provider: 'groq',
    model: 'llama-3.3-70b-versatile',
    maxTokens: 4096,
    temperature: 0.6,
    topP: 0.85,
  },
  student_study_mode: {
    provider: 'groq',
    model: 'llama-3.3-70b-versatile',
    maxTokens: 4096,
    temperature: 0.6,
    topP: 0.85,
  },
  parent_chat: {
    provider: 'groq',
    model: 'llama-3.3-70b-versatile',
    maxTokens: 4096,
    temperature: 0.6,
    topP: 0.85,
  },
  parent_support_mode: {
    provider: 'groq',
    model: 'llama-3.3-70b-versatile',
    maxTokens: 4096,
    temperature: 0.6,
    topP: 0.85,
  },
  grading_feedback: {
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    maxTokens: 4096,
    temperature: 0.2,
    topP: 0.2,
  },
  content_generation: {
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    maxTokens: 8192,
    temperature: 0.7,
    topP: 0.9,
  },
  generate_artifact: {
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    maxTokens: 8192,
    temperature: 0.7,
    topP: 0.9,
  },
  interactive_canvas: {
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    maxTokens: 8192,
    temperature: 0.7,
    topP: 0.9,
  },
  artifact_canvas: {
    provider: 'nvidia',
    model: 'meta/llama-3.3-70b-instruct',
    maxTokens: 8192,
    temperature: 0.7,
    topP: 0.9,
  },
  rag_query: {
    provider: 'cohere',
    model: 'command-r-plus',
    maxTokens: 4096,
    temperature: 0.0,
    topP: 0.1,
  },
  assignment_studio: {
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    maxTokens: 8192,
    temperature: 0.2,
    topP: 0.9,
  },
  /**
   * large_context_analysis — Moonshot AI primary route.
   * Triggered when analysing large directories, entire codebases,
   * or extensive API documentation in a single pass.
   *
   * Primary:  moonshot-v1-200k  (200 k-token context window)
   * Fallback: kimi-k3           (frontier reasoning; see FALLBACK_CONFIG in router.ts)
   */
  large_context_analysis: {
    provider: 'moonshot',
    model: 'moonshot-v1-200k',
    maxTokens: 16384,
    temperature: 0.2,
    topP: 0.9,
  },
};

export const DEFAULT_LLM_TIMEOUT_MS = 45000;
export const ARTIFACT_CANVAS_TIMEOUT_MS = 90000;

export const DEFAULT_USE_CASE_BY_ROLE: Record<UserRole, UseCase> = {
  teacher: 'teacher_chat',
  student: 'student_chat',
  parent: 'parent_chat',
};

export type CopilotVersion = {
  promptsVersion: string;
  skillsVersion: string;
  safetyVersion: string;
  ragVersion: string;
  routerVersion: string;
  modelMapVersion: string;
};

export const CURRENT_COPILOT_VERSION: CopilotVersion = {
  promptsVersion: 'v1.2',
  skillsVersion: 'v1.0',
  safetyVersion: 'v2.0',
  ragVersion: 'v1.0',
  routerVersion: 'v2.0',
  modelMapVersion: 'v1.1'
};

export const ROLE_BUDGET_LIMITS: Record<UserRole, { softLimit: number; hardLimit: number }> = {
  teacher: { softLimit: 15000, hardLimit: 20000 },
  student: { softLimit: 5000, hardLimit: 8000 },
  parent: { softLimit: 6000, hardLimit: 10000 }
};

export const COPILOT_POLICIES = {
  abuse: {
    maxViolationsBeforeLockdown: 3,
    decayRatePointsPerHour: 0.5,
    lockdownDurationMs: 1000 * 60 * 15, // 15 minutes
  },
  shadowMode: {
    sampleRate: 1.0 // 100% when enabled
  },
  router: {
    minimumConfidenceThreshold: 0.3
  }
};
