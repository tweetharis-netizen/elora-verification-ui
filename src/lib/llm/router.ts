import { USE_CASE_CONFIG } from './config.js';
import { isWebResearchEnabled } from '../config/featureFlags.js';
import { logLLMUsage, updateUserMemory } from './hooks.js';
import { settingsService } from '../../services/settingsService.js';
import { buildSystemPrompt } from './prompt.js';
import { recordAiTelemetry } from './telemetry.js';
import { callCohere } from './providers/cohere.js';
import { callGemini, LLMQuotaExceededError } from './providers/gemini.js';
import { callGroq } from './providers/groq.js';
import { callOpenRouter } from './providers/openrouter.js';
import { callCerebras } from './providers/cerebras.js';
import { callSambaNova } from './providers/sambanova.js';
import { callNvidia } from './providers/nvidia.js';
import { callDeepSeek } from './providers/deepseek.js';
import { callZai } from './providers/zai.js';
import { callMoonshot } from './providers/moonshot.js';
import { callPlugsky } from './providers/plugsky.js';
import { callEdenAi } from './providers/edenai.js';
import { reviewStudentCopilotReply } from './studentReview.js';
import type { StudentCopilotReviewContext } from './studentReview.js';
import { getStudentMemory } from '../../server/memory/studentMemoryStore.js';
import { getUserPreferenceSignals } from '../../server/memory/copilotPreferenceStore.js';
import { classifyIntent } from './semanticRouter.js';
import { isGroqInCooldown, activateGroqCooldown } from './groqCooldown.js';
import { conversationSummaryStore } from '../../server/memory/conversationSummaryStore.js';
import { getRelevantTools } from './tools.js';
import type {
  LLMMessage,
  LLMResponse,
  ProviderCallArgs,
  ProviderName,
  UseCase,
  UseCaseConfig,
  StudentMemory,
  UserPreferenceSignals,
  UserProfile,
  UserRole,
} from './types.js';

export const TTFT_TIMEOUT_MS = 2000;

let geminiCooldownUntil = 0;

const callMock = async (args: ProviderCallArgs): Promise<LLMResponse> => {
  return {
    content: "This is a mock response.",
    provider: "mock",
    model: args.model
  };
};

const PROVIDER_CALLS: Record<ProviderName, (args: ProviderCallArgs) => Promise<LLMResponse>> = {
  openrouter: callOpenRouter,
  groq: callGroq,
  gemini: callGemini,
  cohere: callCohere,
  mock: callMock,
  cerebras: callCerebras,
  sambanova: callSambaNova,
  nvidia: callNvidia,
  deepseek: callDeepSeek,
  zai: callZai,
  moonshot: callMoonshot,
  plugsky: callPlugsky,
  edenai: callEdenAi,
};

const FALLBACK_CONFIG: Partial<Record<UseCase, UseCaseConfig>> = {
  teacher_chat: {
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    maxTokens: 4096,
    temperature: 0.5,
    topP: 0.85,
  },
  teacher_planning: {
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    maxTokens: 4096,
    temperature: 0.7,
    topP: 0.9,
  },
  student_chat: {
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    maxTokens: 4096,
    temperature: 0.5,
    topP: 0.85,
  },
  student_study_help: {
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    maxTokens: 4096,
    temperature: 0.5,
    topP: 0.85,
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
  student_study_mode: {
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    maxTokens: 4096,
    temperature: 0.5,
    topP: 0.85,
  },
  parent_chat: {
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    maxTokens: 4096,
    temperature: 0.5,
    topP: 0.85,
  },
  parent_support_mode: {
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    maxTokens: 4096,
    temperature: 0.5,
    topP: 0.85,
  },
  artifact_canvas: {
    provider: 'groq',
    model: 'llama-3.3-70b-versatile',
    maxTokens: 8192,
    temperature: 0.7,
    topP: 0.9,
  },
  assignment_studio: {
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    maxTokens: 8192,
    temperature: 0.2,
    topP: 0.9,
  },
  /**
   * large_context_analysis fallback chain:
   *   1. Primary  → moonshot-v1-200k  (config.ts)
   *   2. Fallback → kimi-k3           (this entry — frontier reasoning, still Moonshot)
   *   3. Final    → gemini-2.5-flash  (broad availability safety net)
   *
   * Rate-limit errors on Moonshot are classified as 'LLMQuotaExceededError'
   * by the provider, so the router will automatically cascade to this entry.
   */
  large_context_analysis: {
    provider: 'moonshot',
    model: 'kimi-k3',
    maxTokens: 8192,
    temperature: 0.2,
    topP: 0.9,
  },
};

/**
 * Secondary fallback for large_context_analysis if both Moonshot models
 * are unavailable.  Gemini is the last-resort safety net.
 */
const LARGE_CONTEXT_GEMINI_FALLBACK: UseCaseConfig = {
  provider: 'gemini',
  model: 'gemini-2.5-flash',
  maxTokens: 8192,
  temperature: 0.2,
  topP: 0.9,
};

const CRITICAL_RUNTIME_FALLBACK_USE_CASES = new Set<UseCase>([
  'teacher_unit_planner',
  'teacher_data_triage',
  'student_study_mode',
  'parent_support_mode',
]);

const USE_CASES_REQUIRING_SUGGESTIONS = new Set<UseCase>([
  'teacher_chat',
  'teacher_planning',
  'teacher_unit_planner',
  'teacher_data_triage',
  'student_chat',
  'student_study_help',
  'student_study_mode',
  'parent_chat',
  'parent_support_mode',
]);

const DEFAULT_SUGGESTIONS_BY_USE_CASE: Partial<Record<UseCase, string[]>> = {
  teacher_chat: [
    'Show me who to prioritise this week.',
    'Turn this into a 20-minute action plan for tomorrow.',
    'Draft a short parent update for priority students.',
  ],
  teacher_planning: [
    'Turn this into detailed lesson steps.',
    'Add quick differentiation for mixed-ability learners.',
    'Draft a 5-question exit ticket.',
  ],
  teacher_unit_planner: [
    'Turn week 1 into detailed lesson steps.',
    'Draft a quick quiz for topic X.',
    'Suggest differentiation ideas for each week.',
  ],
  teacher_data_triage: [
    'Turn this into a small-group intervention plan.',
    'Draft parent messages for struggling students.',
    'Prioritise interventions for the next 7 days.',
  ],
  student_chat: [
    'Ask me one practice question now.',
    'Give me a step-by-step worked example.',
    'Help me choose what to revise tonight.',
  ],
  student_study_help: [
    'Give me one easier warm-up question first.',
    'Now give me a harder follow-up question.',
    'Summarise what I should revise next.',
  ],
  student_study_mode: [
    'Ask me a harder example.',
    'Give me a mixed mini-quiz.',
    'Summarise what I have learned so far.',
  ],
  parent_chat: [
    'Draft a kind message to the teacher.',
    'Suggest a simple home routine.',
    'List two questions for the next check-in.',
  ],
  parent_support_mode: [
    'Draft a kind email to the teacher.',
    'Suggest two meeting questions.',
    'Outline a 1-week support plan at home.',
  ],
};

const TEMP_UNAVAILABLE_MESSAGE = 'Elora Copilot is temporarily unavailable. Please try again shortly.';

type ProviderErrorCategory = 'auth' | 'rate_limit' | 'server' | 'network' | 'invalid_response' | 'model_unavailable' | 'unknown';

export interface NormalizedProviderError {
  useCase: UseCase;
  provider: ProviderName;
  model: string;
  phase: 'primary' | 'fallback';
  category: ProviderErrorCategory;
  statusCode?: number;
  isKnownRuntime: boolean;
  message: string;
  raw: unknown;
}

export class LLMTemporarilyUnavailableError extends Error {
  readonly userMessage = TEMP_UNAVAILABLE_MESSAGE;
  readonly details: {
    useCase: UseCase;
    primaryError: NormalizedProviderError;
    fallbackError?: NormalizedProviderError;
  };

  constructor(details: {
    useCase: UseCase;
    primaryError: NormalizedProviderError;
    fallbackError?: NormalizedProviderError;
  }) {
    super('[llm-router] Provider temporarily unavailable');
    this.name = 'LLMTemporarilyUnavailableError';
    this.details = details;
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
};

const parseStatusCode = (message: string): number | undefined => {
  const exact = message.match(/\((\d{3})\)/);
  if (exact) {
    return Number(exact[1]);
  }

  const loose = message.match(/\b(4\d\d|5\d\d)\b/);
  if (loose) {
    return Number(loose[1]);
  }

  return undefined;
};

const SUGGESTIONS_PATTERN = /(?:^|\n+)Suggestions:\n((?:\s*[-*]\s*.+\n?)+)$/i;

const hasSuggestionsBlock = (content: string): boolean => SUGGESTIONS_PATTERN.test(content);

const normalizeResponseWhitespace = (content: string): string => {
  return content
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
};

const normalizeSuggestionsBlock = (content: string): string => {
  const normalized = normalizeResponseWhitespace(content);
  const match = normalized.match(SUGGESTIONS_PATTERN);

  if (!match) {
    return normalized;
  }

  const suggestions = match[1]
    .split('\n')
    .map((line) => line.replace(/^\s*[-*]\s*/, '').trim())
    .filter(Boolean)
    .slice(0, 3);

  if (suggestions.length === 0) {
    return normalized;
  }

  const suggestionStart = typeof match.index === 'number' ? match.index : normalized.length;
  const lead = normalized.slice(0, suggestionStart).trimEnd();

  return [lead, 'Suggestions:', ...suggestions.map((entry) => `- ${entry}`)].join('\n');
};

const stripSuggestionsBlock = (content: string): string => {
  const normalized = normalizeSuggestionsBlock(content);
  const match = normalized.match(SUGGESTIONS_PATTERN);

  if (!match) {
    return normalized;
  }

  const suggestionStart = typeof match.index === 'number' ? match.index : normalized.length;
  return normalized.slice(0, suggestionStart).trimEnd();
};

const isClarificationOnlyTurn = (content: string): boolean => {
  const lower = content.toLowerCase();
  const questionCount = (content.match(/\?/g) || []).length;
  const clarificationSignals = [
    'clarify',
    'which class',
    'which topic',
    'which subject',
    'which subject and level',
    'what specific topic',
    'need more information',
    'need some information',
    'could you share',
    'to create an effective unit plan',
    'to create a comprehensive unit plan',
    'do you want',
    'are you looking for',
    'can you tell me',
    'what you mean by',
    'can you provide more context',
    'is this for',
    'what is on your mind',
    "what's on your mind",
    'what are you most worried about',
    'what are you mainly worried about',
    'which part should we focus on',
    'which area should we focus on',
  ];

  return questionCount >= 1 && clarificationSignals.some((signal) => lower.includes(signal));
};

const appendSuggestionsBlock = ({ useCase, content }: { useCase: UseCase; content: string }): string => {
  const normalizedContent = normalizeSuggestionsBlock(content);

  if (!USE_CASES_REQUIRING_SUGGESTIONS.has(useCase)) {
    return normalizedContent;
  }

  if (isClarificationOnlyTurn(normalizedContent)) {
    return stripSuggestionsBlock(normalizedContent);
  }

  if (hasSuggestionsBlock(normalizedContent)) {
    return normalizedContent;
  }

  const suggestions =
    DEFAULT_SUGGESTIONS_BY_USE_CASE[useCase] ?? [
      'Tell me the next action to take.',
      'Give me a concise checklist for this.',
      'Adapt this for my current context.',
    ];

  const mergedContent = [
    normalizedContent,
    'Suggestions:',
    ...suggestions.slice(0, 3).map((entry) => `- ${entry}`),
  ].join('\n');

  return normalizeSuggestionsBlock(mergedContent);
};

const normalizeProviderError = ({
  error,
  useCase,
  provider,
  model,
  phase,
}: {
  error: unknown;
  useCase: UseCase;
  provider: ProviderName;
  model: string;
  phase: 'primary' | 'fallback';
}): NormalizedProviderError => {
  const message = error instanceof Error ? error.message : String(error);
  const lower = message.toLowerCase();
  const statusCode = parseStatusCode(message);

  let category: ProviderErrorCategory = 'unknown';
  if (statusCode === 401 || statusCode === 403 || /unauthorized|forbidden|missing .*api key|invalid .*api key|auth/.test(lower)) {
    category = 'auth';
  } else if ((error as any)?.name === 'LLMQuotaExceededError' || error instanceof LLMQuotaExceededError || statusCode === 429 || /rate limit|quota|too many requests|resource_exhausted/.test(lower)) {
    category = 'rate_limit';
  } else if ((statusCode !== undefined && statusCode >= 500) || /timeout|timed out|econnreset|fetch failed|network|service unavailable|bad gateway/.test(lower)) {
    category = 'server';
  } else if (statusCode === 404 || statusCode === 400 || /model not found|decommissioned|unsupported model|does not exist/.test(lower)) {
    category = 'model_unavailable';
  } else if (/empty response content|invalid response|malformed/.test(lower)) {
    category = 'invalid_response';
  }

  const isKnownRuntime = category !== 'unknown';

  return {
    useCase,
    provider,
    model,
    phase,
    category,
    statusCode,
    isKnownRuntime,
    message,
    raw: error,
  };
};

const shouldTryFallback = ({
  useCase,
  error,
}: {
  useCase: UseCase;
  error: NormalizedProviderError;
}): boolean => {
  // Rate limits, quota exhaustion, and decommissioned models should trigger an immediate failover
  if (error.category === 'rate_limit' || error.category === 'model_unavailable') {
    return true;
  }

  // If a fallback is configured, always attempt it.
  // Critical use cases should fail soft whenever possible.
  void error;
  if (CRITICAL_RUNTIME_FALLBACK_USE_CASES.has(useCase)) {
    return true;
  }

  return true;
};

const normalizeMessages = (messages: LLMMessage[]): LLMMessage[] => {
  return messages
    .filter((message) => typeof message.content === 'string' && message.content.trim().length > 0)
    .map((message) => ({
      role: message.role,
      content: message.content.trim(),
    }));
};

const TRIM_NOTICE_CONTENT =
  '[Note: Earlier conversation turns trimmed to optimize speed. Focus on the latest active task and user request.]';

// Fast character-to-token heuristic (1 token ≈ 3.8 English chars)
export function estimateTokenCount(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / 3.8);
}

export function estimateMessagesTokens(messages: Array<{ role: string; content: string }>): number {
  return messages.reduce((acc, m) => acc + estimateTokenCount(m.content || ''), 0);
}

/**
 * Sliding Window Context Trimmer:
 * Preserves all System Prompts (instructions, Arcade directives, persona prefix).
 * Safe payload ceiling of 2,500 tokens (leaving ample headroom for provider limits like Groq's 6,000 TPM limit).
 * Progressively drops older user/assistant message turns from context window until estimated total < 2,500.
 * Enforces strict user-first role alternation (user -> assistant -> user).
 * Always guarantees at least the latest user prompt and immediately preceding assistant response are preserved when possible.
 * Injects auto-summary notice when history truncation occurs.
 */
export function trimContextMessages(
  messages: LLMMessage[],
  maxHistoryMessages: number = 8,
  maxEstimatedTokens: number = 2500
): LLMMessage[] {
  const systemMsgs = messages.filter(
    (m) => m.role === 'system' && m.content !== TRIM_NOTICE_CONTENT
  );
  const nonSystemMsgs = messages.filter((m) => m.role !== 'system');

  let trimmedHistory = nonSystemMsgs.slice(-maxHistoryMessages);

  // 1. Drop messages if exceeding token limit (preserving at least 2 messages if possible)
  while (
    trimmedHistory.length > 2 &&
    estimateMessagesTokens([...systemMsgs, ...trimmedHistory]) > maxEstimatedTokens
  ) {
    trimmedHistory.shift();
  }

  // 2. Ensure trimmed history starts with a 'user' message
  while (trimmedHistory.length > 0 && trimmedHistory[0].role === 'assistant') {
    trimmedHistory.shift();
  }

  // 3. Enforce strict role alternation by merging consecutive messages with identical roles
  const alternatedHistory: LLMMessage[] = [];
  for (const msg of trimmedHistory) {
    if (alternatedHistory.length === 0) {
      alternatedHistory.push(msg);
    } else {
      const prevMsg = alternatedHistory[alternatedHistory.length - 1];
      if (prevMsg.role === msg.role) {
        alternatedHistory[alternatedHistory.length - 1] = {
          ...prevMsg,
          content: `${prevMsg.content}\n\n${msg.content}`.trim(),
        };
      } else {
        alternatedHistory.push(msg);
      }
    }
  }

  // 4. Truncate system prompt tail if combined systemPrompt + history still exceeds maxEstimatedTokens (2,500 tokens)
  const formattedSystemMsgs = systemMsgs.map((sys) => ({ ...sys }));
  while (
    formattedSystemMsgs.length > 0 &&
    estimateMessagesTokens([...formattedSystemMsgs, ...alternatedHistory]) > maxEstimatedTokens
  ) {
    const mainSys = formattedSystemMsgs[0];
    const currentTokens = estimateMessagesTokens([...formattedSystemMsgs, ...alternatedHistory]);
    const excessTokens = currentTokens - maxEstimatedTokens;
    const charsToRemove = Math.ceil(excessTokens * 3.8) + 100;
    if (mainSys.content.length > charsToRemove + 500) {
      mainSys.content = mainSys.content.slice(0, mainSys.content.length - charsToRemove) + '\n\n[System prompt trimmed to maintain safe ceiling]';
    } else {
      break;
    }
  }

  const wasTrimmed = nonSystemMsgs.length > alternatedHistory.length;

  if (wasTrimmed) {
    const noticeMsg: LLMMessage = {
      role: 'system',
      content: TRIM_NOTICE_CONTENT,
    };
    return [...formattedSystemMsgs, noticeMsg, ...alternatedHistory];
  }

  return [...formattedSystemMsgs, ...alternatedHistory];
}

const parseUserProfile = (context: Record<string, unknown> | undefined): UserProfile | undefined => {
  if (!context || !isRecord(context.userProfile)) {
    return undefined;
  }

  const profile = context.userProfile;
  const level = typeof profile.level === 'string' ? profile.level.trim() : undefined;
  const subjects = Array.isArray(profile.subjects)
    ? profile.subjects.filter((subject): subject is string => typeof subject === 'string').map((subject) => subject.trim()).filter(Boolean)
    : undefined;

  if (!level && (!subjects || subjects.length === 0)) {
    return undefined;
  }

  return {
    level,
    subjects,
  };
};

export const isGreeting = (rawMessage?: string): boolean => {
  if (!rawMessage || typeof rawMessage !== 'string') return false;
  const cleaned = rawMessage
    .replace(/[!,.?;:\-()"']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

  if (cleaned.length === 0) return false;

  const words = cleaned.split(' ').filter(Boolean);
  // If too long, it's unlikely to be a simple greeting
  if (words.length > 6) return false;

  const greetingPatterns = new Set([
    'hi',
    'hello',
    'hey',
    'yo',
    'hi there',
    'hello there',
    'how are you',
    "how's it going",
    "how is it going",
  ]);

  const candidate = cleaned;
  // Exclude messages that include clear task words
  const tasky = /\b(help|solve|question|quiz|worksheet|assignment|plan|create)\b/i;
  if (tasky.test(candidate)) return false;

  // Exact short matches or starts-with matches
  if (greetingPatterns.has(candidate)) return true;

  // also accept single-word greetings like 'hey' or 'hi'
  if (words.length <= 3 && ['hi', 'hey', 'hello', 'yo'].includes(words[0])) return true;

  // common casual forms
  if (/^h(i|ello|ey)\b/.test(candidate)) return true;

  return false;
};

export const isCapabilityQuery = (rawMessage?: string): boolean => {
  if (!rawMessage || typeof rawMessage !== 'string') return false;
  const cleaned = rawMessage
    .replace(/[!,.?;:\-()"']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

  if (cleaned.length === 0) return false;

  const words = cleaned.split(' ').filter(Boolean);
  // Capability queries should be short (max 8 words to avoid overly complex task instructions)
  if (words.length > 8) return false;

  // Match patterns that indicate a capability/meta question
  const capabilityPatterns = /\b(can you|what can|do you|how can|what are you|what do you|are you able|capabilities?|help me|what is elora|who are you)\b/i;
  if (!capabilityPatterns.test(cleaned)) return false;

  // Exclude actual task requests (even if phrased as capability asks, if there's a concrete task attached)
  const taskish = /\b(explain this|this topic|this file|this assignment|this question|solve|create quiz|create a quiz|create lesson|draft|differentiate|summarize|simplify)\b/i;
  if (taskish.test(cleaned)) return false;

  // Must be primarily asking about capability/identity, not mixing with explicit task
  return true;
};

export const isGenericHelp = (rawMessage?: string): boolean => {
  if (!rawMessage || typeof rawMessage !== 'string') return false;
  const cleaned = rawMessage
    .replace(/[!,.?;:\-()"']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

  if (cleaned.length === 0) return false;

  // Short, non-tasky help requests
  const short = cleaned.split(' ').filter(Boolean);
  if (short.length > 10) return false;

  // Explicit generic help phrases
  const helpPatterns = [
    '^help$',
    '^help me$',
    "^i'?m stuck$",
    '^i am stuck$',
    '^i need help$',
    '^stuck$',
    '^can you help\\b',
    '^need help$',
    '^not sure what to do$',
  ];

  const joined = short.join(' ');

  for (const p of helpPatterns) {
    const re = new RegExp(p, 'i');
    if (re.test(joined)) return true;
  }

  // If the message is very short and contains 'help' or 'stuck' without a clear task, treat as generic help
  if (/(\bhelp\b|\bstuck\b|\bneed help\b)/i.test(joined) && !/\b(explain|solve|create|draft|summarize|summarise|quiz|assignment|question|plan)\b/i.test(joined)) {
    return short.length <= 8;
  }

  return false;
};

const normalizeIntentText = (rawMessage?: string): string => {
  if (!rawMessage || typeof rawMessage !== 'string') return '';
  return rawMessage
    .replace(/[!,.?;:\-()"']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
};

const CAPABILITY_META_PATTERN = /\b(what can you do|what do you do|who are you|what are you|what is elora)\b/i;

export const isStudyPlanning = (rawMessage?: string): boolean => {
  const cleaned = normalizeIntentText(rawMessage);
  if (!cleaned) return false;
  if (CAPABILITY_META_PATTERN.test(cleaned)) return false;

  const words = cleaned.split(' ').filter(Boolean);
  if (words.length > 24) return false;

  const patterns = [
    /\bstudy plan\b/i,
    /\brevision plan\b/i,
    /\brevision schedule\b/i,
    /\bstudy schedule\b/i,
    /\bstudy timetable\b/i,
    /\bstudy calendar\b/i,
    /\bplan (my|our|a)?\s*(study|revision)\b/i,
    /\bschedule (my|our|a)?\s*(study|revision)\b/i,
    /\bplan for (my|the)?\s*(exam|test|quiz)\b/i,
    /\bschedule for (my|the)?\s*(exam|test|quiz)\b/i,
    /\bexam (study )?plan\b/i,
  ];

  return patterns.some((pattern) => pattern.test(cleaned));
};

export const isQuizGeneration = (rawMessage?: string): boolean => {
  const cleaned = normalizeIntentText(rawMessage);
  if (!cleaned) return false;
  if (CAPABILITY_META_PATTERN.test(cleaned)) return false;

  const words = cleaned.split(' ').filter(Boolean);
  if (words.length > 24) return false;

  const patterns = [
    /\bcreate (a )?quiz\b/i,
    /\bmake (a )?quiz\b/i,
    /\bgenerate (a )?quiz\b/i,
    /\bquiz me\b/i,
    /\btest me\b/i,
    /\bask me (a|some)? questions\b/i,
    /\bgive me (some )?(practice )?questions\b/i,
    /^(practice questions|practice quiz|mock test)\b/i,
    /\bpractice (quiz|test)\b/i,
  ];

  return patterns.some((pattern) => pattern.test(cleaned));
};

export const isReviewMyAttempt = (rawMessage?: string): boolean => {
  const cleaned = normalizeIntentText(rawMessage);
  if (!cleaned) return false;
  if (CAPABILITY_META_PATTERN.test(cleaned)) return false;

  const words = cleaned.split(' ').filter(Boolean);
  if (words.length > 40) return false;

  const attemptPatterns = [
    /\bhere('?s| is) my (answer|attempt|work|working|solution)\b/i,
    /\bhere('?s| is) what i got\b/i,
    /\bmy (answer|attempt|work|working|solution)\b/i,
    /\b(can you|could you|please) (check|review|look at) (my|this) (answer|work|attempt|solution)\b/i,
  ];

  if (attemptPatterns.some((pattern) => pattern.test(cleaned))) return true;

  if (/\bi think\b/i.test(cleaned) && /\b(because|since|so)\b/i.test(cleaned)) {
    return true;
  }

  return false;
};

export const isLessonPlanning = (rawMessage?: string): boolean => {
  const cleaned = normalizeIntentText(rawMessage);
  if (!cleaned) return false;
  if (CAPABILITY_META_PATTERN.test(cleaned)) return false;

  const words = cleaned.split(' ').filter(Boolean);
  if (words.length > 24) return false;

  const patterns = [
    /\blesson plan\b/i,
    /\bplan (a|the|my)?\s*lesson\b/i,
    /\blesson outline\b/i,
    /\bunit plan\b/i,
    /\bunit outline\b/i,
    /\bplan (a|the|my)?\s*unit\b/i,
    /\bdesign (a|an) activity\b/i,
    /\bdesign (a|the) lesson\b/i,
  ];

  return patterns.some((pattern) => pattern.test(cleaned));
};

export const isReportExplanation = (rawMessage?: string): boolean => {
  const cleaned = normalizeIntentText(rawMessage);
  if (!cleaned) return false;
  if (CAPABILITY_META_PATTERN.test(cleaned)) return false;

  const words = cleaned.split(' ').filter(Boolean);
  if (words.length > 24) return false;

  const patterns = [
    /\bexplain this report\b/i,
    /\bexplain this report card\b/i,
    /\bexplain this grade\b/i,
    /\bexplain this progress report\b/i,
    /\bhelp me understand (this|the)?\s*(report card|progress report|report|grade|grades)\b/i,
    /\bwhat does this (grade|report) mean\b/i,
    /\binterpret (this|the) report\b/i,
    /\bexplain this (iep|504)\b/i,
  ];

  return patterns.some((pattern) => pattern.test(cleaned));
};

export const shouldPrioritizeClarification = (rawMessage?: string): boolean => {
  const cleaned = normalizeIntentText(rawMessage);
  if (!cleaned) return false;

  const words = cleaned.split(' ').filter(Boolean);
  if (words.length === 0) return false;

  if (isGenericHelp(rawMessage)) {
    return true;
  }

  if (isStudyPlanning(rawMessage) && words.length <= 6 && !/\b(on|about|for|with)\b/i.test(cleaned)) {
    return true;
  }

  if (isQuizGeneration(rawMessage) && words.length <= 4 && !/\b(on|about|for|with)\b/i.test(cleaned)) {
    return true;
  }

  if (isLessonPlanning(rawMessage) && words.length <= 4 && !/\b(on|about|for|with)\b/i.test(cleaned)) {
    return true;
  }

  if (isReportExplanation(rawMessage) && words.length <= 3 && !/\b(card|report card|progress report)\b/i.test(cleaned)) {
    return true;
  }

  return words.length <= 3 && /^(plan|create|make|build|explain|review|check|draft)\b/i.test(cleaned) && !/\b(on|about|for|with|in)\b/i.test(cleaned);
};

export const shouldUseWebSearch = (params: {
  role: UserRole;
  lastUserMessage?: string;
  isHomework?: boolean;
  isFirstMessage?: boolean;
}): boolean => {
  const { role, lastUserMessage, isHomework, isFirstMessage } = params;

  // Never use web search for homework
  if (isHomework === true) return false;

  // Never use for initial greeting or capability queries
  if (isFirstMessage === true || isGreeting(lastUserMessage) || isCapabilityQuery(lastUserMessage)) {
    return false;
  }

  // Never use for clarification-only turns
  if (shouldPrioritizeClarification(lastUserMessage)) return false;

  // Never use for review/quiz contexts (homework-adjacent)
  if (isReviewMyAttempt(lastUserMessage) || isQuizGeneration(lastUserMessage)) return false;

  // Teacher: can use web search for research, planning, and pedagogical queries
  if (role === 'teacher') {
    return (
      isLessonPlanning(lastUserMessage) ||
      /\b(research|strategy|evidence|study|approach|framework|example|case study|best practice)\b/i.test(lastUserMessage || '')
    );
  }

  // Student: for broad knowledge queries (definitions, concepts, explanations)
  if (role === 'student') {
    return /\b(definition|what is|what does|mean|meaning|term|example|how does|why|concept|theory)\b/i.test(lastUserMessage || '');
  }

  // Parent: for definitions and jargon clarification
  if (role === 'parent') {
    return /\b(definition|mean|what is|what does|explain term|jargon|acronym|grade|rubric)\b/i.test(lastUserMessage || '');
  }

  return false;
};

const loadStudentMemory = ({
  role,
  userId,
}: {
  role: UserRole;
  userId?: string;
}): StudentMemory | undefined => {
  if (role !== 'student' || typeof userId !== 'string' || userId.trim().length === 0) {
    return undefined;
  }

  try {
    return getStudentMemory(userId.trim()) ?? undefined;
  } catch (error) {
    console.warn('[llm-router] student memory load failed', {
      role,
      userId,
      error: error instanceof Error ? error.message : String(error),
    });
    return undefined;
  }
};

const loadPreferenceSignals = ({
  role,
  userId,
}: {
  role: UserRole;
  userId?: string;
}): UserPreferenceSignals | undefined => {
  if (typeof userId !== 'string' || userId.trim().length === 0) {
    return undefined;
  }

  try {
    return getUserPreferenceSignals({ userId: userId.trim(), role }) ?? undefined;
  } catch (error) {
    console.warn('[llm-router] preference signal load failed', {
      role,
      userId,
      error: error instanceof Error ? error.message : String(error),
    });
    return undefined;
  }
};

export async function llmRouter({
  role,
  useCase,
  messages,
  userId,
  context,
  tools,
  onChunk,
  temperature,
  model,
  provider,
  thinkingBudget,
}: {
  role: UserRole;
  useCase: UseCase;
  messages: LLMMessage[];
  userId?: string;
  context?: Record<string, any>;
  tools?: any[];
  onChunk?: (chunk: string) => void;
  temperature?: number;
  model?: string;
  provider?: ProviderName;
  thinkingBudget?: number;
}): Promise<LLMResponse> {
  const config = USE_CASE_CONFIG[useCase];
  if (!config) {
    throw new Error(`[llm-router] Unknown useCase: ${useCase}`);
  }

  const cleanedMessages = normalizeMessages(messages);
  if (cleanedMessages.length === 0) {
    throw new Error('[llm-router] At least one message is required');
  }

  const normalizedContext = isRecord(context) ? { ...context } : {};
  const userProfile = parseUserProfile(normalizedContext);
  const studentMemory = loadStudentMemory({ role, userId });
  const preferenceSignals = loadPreferenceSignals({ role, userId });
  if (studentMemory) {
    normalizedContext.userMemory = studentMemory;
  }
  if (preferenceSignals) {
    normalizedContext.preferenceSignals = preferenceSignals;
  }
  if (!normalizedContext.rollingSummary && userId) {
    try {
      const summary = conversationSummaryStore.getSummary({
        role,
        userId: userId.trim(),
        conversationId: typeof normalizedContext.conversationId === 'string' ? normalizedContext.conversationId : null,
        isDemo: normalizedContext.isDemo === true || (normalizedContext.contextMeta as any)?.isDemo === true,
      });
      if (summary) {
        normalizedContext.rollingSummary = summary;
      }
    } catch (err) {
      // Non-blocking fail-safe
    }
  }

  const userSettings = settingsService.getSettings(role);

  // Detect greeting and capability query from the latest user message and surface to prompt builder
  try {
    const lastUser = cleanedMessages.slice().reverse().find((m) => m.role === 'user');
    const lastText = typeof lastUser?.content === 'string' ? lastUser.content : undefined;
    
    const intentClass = lastText ? await classifyIntent(lastText, useCase) : undefined;

    // Stash intentClass for FAQ cache short-circuit check below
    normalizedContext._intentClass = intentClass;

    // Only treat a turn as a greeting when it is the first message in the session
    normalizedContext.isGreeting = Boolean(normalizedContext.isFirstMessage === true && intentClass?.isGreeting);
    normalizedContext.isCapabilityQuery = Boolean(intentClass?.isCapabilityQuery);
    normalizedContext.isGenericHelp = Boolean(intentClass?.isGenericHelp);
    normalizedContext.isStudyPlanning = Boolean(intentClass?.isStudyPlanning);
    normalizedContext.isQuizGeneration = Boolean(intentClass?.isQuizGeneration);
    normalizedContext.isReviewMyAttempt = Boolean(intentClass?.isReviewMyAttempt);
    normalizedContext.isLessonPlanning = Boolean(intentClass?.isLessonPlanning);
    normalizedContext.isReportExplanation = Boolean(intentClass?.isReportExplanation);
    normalizedContext.shouldPrioritizeClarification = Boolean(intentClass?.shouldPrioritizeClarification);
    // Detect if web search could be eligible for this query (honesty: may not have live access)
    normalizedContext.shouldUseWebSearch = Boolean(
      shouldUseWebSearch({
        role,
        lastUserMessage: lastText,
        isHomework: normalizedContext.isHomework === true,
        isFirstMessage: normalizedContext.isFirstMessage === true,
      })
    );
  } catch (err) {
    // non-fatal
    normalizedContext.isGreeting = false;
    normalizedContext.isCapabilityQuery = false;
    normalizedContext.isGenericHelp = false;
    normalizedContext.isStudyPlanning = false;
    normalizedContext.isQuizGeneration = false;
    normalizedContext.isReviewMyAttempt = false;
    normalizedContext.isLessonPlanning = false;
    normalizedContext.isReportExplanation = false;
    normalizedContext.shouldPrioritizeClarification = false;
    normalizedContext.shouldUseWebSearch = false;
  }

  // 0ms FAQ cache short-circuit: if the semantic router returned a cached response,
  // skip the LLM entirely and return the pre-crafted FAQ response.
  const intentClass = normalizedContext._intentClass as import('./semanticRouter.js').SemanticIntent | undefined;
  if (intentClass?.isCached && intentClass.cachedResponse) {
    console.info('[llm-router] FAQ cache HIT — returning 0ms cached response');
    const cachedContent = appendSuggestionsBlock({ useCase, content: intentClass.cachedResponse });
    return {
      content: cachedContent,
      provider: 'mock' as ProviderName,
      model: 'faq-cache',
      usedFallback: false,
    };
  }

  // Deterministically gate tool schemas to the smallest relevant set
  const lastUserTurn = cleanedMessages.slice().reverse().find((m) => m.role === 'user');
  const lastUserText = typeof lastUserTurn?.content === 'string' ? lastUserTurn.content : undefined;
  const gatedTools = tools !== undefined
    ? tools
    : getRelevantTools({
        role,
        useCase,
        userMessage: lastUserText,
        context: normalizedContext,
        intent: intentClass,
      });
  const effectiveTools = Array.isArray(gatedTools) && gatedTools.length > 0 ? gatedTools : undefined;

  normalizedContext.ENABLE_WEB_RESEARCH = isWebResearchEnabled();

  let systemPrompt = buildSystemPrompt({
    role,
    useCase,
    userProfile,
    userMemory: studentMemory,
    preferenceSignals,
    userSettings,
    context: normalizedContext,
  });

  // Cap systemPrompt if it exceeds 8,000 characters (~2,100 tokens) to preserve core system directives and maintain safe token headroom
  if (systemPrompt.length > 8000) {
    systemPrompt = systemPrompt.slice(0, 7800) + '\n\n[Injected context truncated to preserve token ceiling]';
  }

  const fullMessages: LLMMessage[] = [{ role: 'system', content: systemPrompt }, ...cleanedMessages];

  // Quick action: analyze_sources -> add an additional system-level instruction to focus on connective tissue
  if (normalizedContext.quickAction === 'analyze_sources') {
    const analyzeInstruction = `QuickAction: Analyze Sources
You are asked to analyze up to 50 provided sources. Return three sections: Connective Tissue (themes across documents), Blind Spots (missing perspectives), and Contradiction Finder (three discussion prompts where authors disagree). Cite the source id and page where relevant. Keep each section concise with bullet points.`;
    fullMessages.unshift({ role: 'system', content: analyzeInstruction });
  }

  const getMessagesForProvider = (provider: ProviderName): LLMMessage[] => {
    return trimContextMessages(fullMessages, 8, 2500);
  };

  let activeProvider = provider || config.provider;
  let activeModel = model || config.model;

  // Dynamic provider selection if primary lacks API key in process.env
  const hasKey = (p: ProviderName): boolean => {
    if (typeof process === 'undefined' || !process.env) return true;
    if (p === 'gemini') return !!(process.env.GEMINI_API_KEY || process.env.ELORA_GEMINI_API_KEY || process.env.ELORA_LLM_API_KEY || process.env.ELORA_LLM_GEMINI_API_KEY);
    if (p === 'groq') return !isGroqInCooldown() && !!(process.env.GROQ_API_KEY || process.env.ELORA_GROQ_API_KEY || process.env.ELORA_LLM_API_KEY || process.env.ELORA_LLM_GROQ_API_KEY);
    if (p === 'plugsky') return !!(process.env.PLUGSKY_API_KEY || process.env.ELORA_PLUGSKY_API_KEY || process.env.ELORA_LLM_API_KEY || process.env.ELORA_LLM_PLUGSKY_API_KEY);
    if (p === 'edenai') return !!(process.env.EDENAI_API_KEY || process.env.ELORA_EDENAI_API_KEY || process.env.ELORA_LLM_API_KEY || process.env.ELORA_LLM_EDENAI_API_KEY);
    if (p === 'cerebras') return !!(process.env.CEREBRAS_API_KEY || process.env.ELORA_CEREBRAS_API_KEY || process.env.ELORA_LLM_API_KEY);
    if (p === 'sambanova') return !!(process.env.SAMBANOVA_API_KEY || process.env.ELORA_SAMBANOVA_API_KEY || process.env.ELORA_LLM_API_KEY);
    if (p === 'openrouter') return !!(process.env.OPENROUTER_API_KEY || process.env.ELORA_OPENROUTER_API_KEY || process.env.ELORA_LLM_API_KEY || process.env.ELORA_LLM_OPENROUTER_API_KEY || process.env.OPENAI_API_KEY);
    if (p === 'cohere') return !!(process.env.COHERE_API_KEY || process.env.ELORA_COHERE_API_KEY || process.env.ELORA_LLM_API_KEY);
    if (p === 'nvidia') return !!(process.env.NVIDIA_API_KEY);
    if (p === 'deepseek') return !!(process.env.DEEPSEEK_API_KEY || process.env.ELORA_DEEPSEEK_API_KEY || process.env.ELORA_LLM_API_KEY);
    if (p === 'zai') return !!(process.env.ZAI_API_KEY || process.env.ELORA_ZAI_API_KEY || process.env.ELORA_LLM_API_KEY);
    if (p === 'moonshot') return !!(process.env.MOONSHOT_API_KEY);
    return false;
  };

  const defaultModels: Record<ProviderName, string> = {
    gemini: 'gemini-2.5-flash',
    groq: 'llama-3.3-70b-versatile',
    plugsky: process.env.PLUGSKY_MODEL?.trim() || process.env.ELORA_PLUGSKY_MODEL?.trim() || 'plugsky-pro',
    edenai: process.env.EDENAI_MODEL?.trim() || process.env.ELORA_EDENAI_MODEL?.trim() || 'google/gemma-2-9b-it',
    cerebras: 'llama-3.3-70b',
    sambanova: 'Meta-Llama-3.3-70B-Instruct',
    openrouter: 'openai/gpt-4.1-mini',
    cohere: 'command-r-plus',
    mock: 'mock',
    nvidia: 'meta/llama-3.3-70b-instruct',
    deepseek: 'deepseek-chat',
    zai: 'glm-5.2',
    // Moonshot AI: default to kimi-k3 in general rotation;
    // large_context_analysis always overrides this to moonshot-v1-200k via config.ts
    moonshot: 'kimi-k3',
  };

  const isStandardChat = ['teacher_chat', 'student_chat', 'parent_chat'].includes(useCase);
  const isInteractiveCanvas = ['generate_artifact', 'interactive_canvas', 'content_generation', 'artifact_canvas'].includes(useCase);
  /** Large-context analysis: routed exclusively through Moonshot AI first. */
  const isLargeContextAnalysis = useCase === 'large_context_analysis';

  if (isStandardChat) {
    defaultModels.groq = 'llama-3.3-70b-versatile'; // Force Expressway model
  }

  // ── CANVAS MAX-TOKEN FLOOR GUARD ─────────────────────────────────────────────
  // Guarantee a minimum of 4096 output tokens for canvas / artifact generation
  // so that complex HTML/JS games are NEVER silently truncated mid-script.
  // config.ts already sets 8192 for these use cases; this is a belt-and-suspenders
  // defence against any future config regression.
  const CANVAS_MIN_TOKENS = 4096;
  const effectiveMaxTokens = isInteractiveCanvas
    ? Math.max(config.maxTokens ?? CANVAS_MIN_TOKENS, CANVAS_MIN_TOKENS)
    : (isStandardChat ? 1024 : config.maxTokens);

  // ── PROVIDER EXECUTION ORDER ──────────────────────────────────────────────────
  // large_context_analysis leads with Moonshot (200k window) then falls back to
  // kimi-k3 (via FALLBACK_CONFIG) and finally to gemini (LARGE_CONTEXT_GEMINI_FALLBACK).
  // All other paths follow the standard priority ordering.
  let providerExecutionOrder: ProviderName[] = ['gemini', 'groq', 'plugsky', 'edenai', 'nvidia', 'sambanova', 'cohere', 'deepseek', 'zai', 'moonshot', 'openrouter', 'cerebras'];

  if (isStandardChat) {
    providerExecutionOrder = ['gemini', 'groq', 'plugsky', 'edenai', 'nvidia', 'sambanova', 'deepseek', 'zai', 'openrouter', 'cerebras'];
  } else if (isInteractiveCanvas) {
    providerExecutionOrder = ['gemini', 'groq', 'plugsky', 'edenai', 'nvidia', 'sambanova', 'cohere', 'deepseek', 'zai', 'openrouter', 'cerebras'];
  } else if (isLargeContextAnalysis) {
    // Moonshot leads; gemini is the last-resort safety net.
    providerExecutionOrder = ['moonshot', 'gemini'];
  }

  let availableProviders = providerExecutionOrder.filter(hasKey);

  if (isStandardChat || !hasKey(activeProvider)) {
    if (availableProviders.length > 0) {
      activeProvider = availableProviders[0];
      activeModel = defaultModels[activeProvider];
    }
  }

  if (activeProvider === 'gemini' && Date.now() < geminiCooldownUntil) {
    console.info('[llm-router] Gemini circuit breaker is open. Routing directly to next provider.');
    const nextAvailable = availableProviders.find((p) => p !== 'gemini');
    if (nextAvailable) {
      activeProvider = nextAvailable;
      activeModel = defaultModels[nextAvailable];
    }
  }

  let usedFallback = false;
  let response: LLMResponse;

  const startTime = Date.now();
  let firstTokenReceived = false;
  let ttftMs: number | null = null;
  let ttftTimer: any = null;

  const wrappedOnChunk = onChunk
    ? (chunk: string) => {
        if (!firstTokenReceived) {
          firstTokenReceived = true;
          ttftMs = Date.now() - startTime;
          if (ttftTimer) {
            clearTimeout(ttftTimer);
            ttftTimer = null;
          }
        }
        onChunk(chunk);
      }
    : undefined;

  const assignmentMode = (normalizedContext as any)?.assignmentMode || (normalizedContext as any)?.contextMeta?.assignmentMode || 'standard';
  const isJsonAssignment = useCase === 'assignment_studio' && (assignmentMode === 'standard' || assignmentMode === 'questions');

  try {
    const providerCaller = PROVIDER_CALLS[activeProvider] || PROVIDER_CALLS[config.provider];
    const callPrimary = () =>
      providerCaller({
        model: activeModel,
        messages: getMessagesForProvider(activeProvider),
        maxTokens: effectiveMaxTokens,
        temperature: temperature !== undefined ? temperature : config.temperature,
        topP: config.topP,
        tools: effectiveTools,
        onChunk: wrappedOnChunk,
        thinkingBudget: thinkingBudget,
        useCase,
        responseMimeType: isJsonAssignment ? 'application/json' : undefined,
      });

    if (onChunk && activeProvider === 'groq') {
      response = await new Promise<LLMResponse>((resolve, reject) => {
        ttftTimer = setTimeout(() => {
          if (!firstTokenReceived) {
            reject(new Error(`[ttft_timeout] Primary provider (${activeProvider}) failed to deliver first token within ${TTFT_TIMEOUT_MS}ms`));
          }
        }, TTFT_TIMEOUT_MS);

        callPrimary()
          .then((res) => {
            if (ttftTimer) clearTimeout(ttftTimer);
            resolve(res);
          })
          .catch((err) => {
            if (ttftTimer) clearTimeout(ttftTimer);
            reject(err);
          });
      });
    } else {
      response = await callPrimary();
    }
  } catch (primaryError) {
    if (firstTokenReceived) {
      console.warn('[llm-router] Primary provider errored mid-stream after provider lock; no fallback attempted.');
      recordAiTelemetry({
        useCase,
        providerUsed: activeProvider,
        ttftMs,
        totalLatencyMs: Date.now() - startTime,
        status: 'error',
      });
      throw primaryError;
    }
    const normalizedPrimaryError = normalizeProviderError({
      error: primaryError,
      useCase,
      provider: activeProvider,
      model: activeModel,
      phase: 'primary',
    });

    let fallbackChain: { provider: ProviderName; model: string; maxTokens?: number; temperature?: number; topP?: number }[] = [];
    if (activeProvider === 'gemini' && normalizedPrimaryError.category === 'rate_limit') {
      console.warn('[llm-router] Gemini Quota Exceeded. Activating 60s Circuit Breaker.');
      geminiCooldownUntil = Date.now() + 60000;
    }

    const activeIndex = availableProviders.indexOf(activeProvider);
    if (activeIndex >= 0) {
      const remainingProviders = availableProviders.filter((p) => p !== activeProvider);
      fallbackChain = remainingProviders.map((p) => ({
        provider: p,
        model: defaultModels[p],
        // Apply the same canvas floor guard to every fallback provider so that
        // a fallback never uses a lower token budget than the primary.
        maxTokens: isInteractiveCanvas
          ? Math.max(config.maxTokens ?? CANVAS_MIN_TOKENS, CANVAS_MIN_TOKENS)
          : (isStandardChat ? 1024 : config.maxTokens),
        temperature: config.temperature,
        topP: config.topP,
      }));
    }
    
    if (fallbackChain.length === 0 && FALLBACK_CONFIG[useCase]) {
      fallbackChain.push(FALLBACK_CONFIG[useCase]!);
      // For large_context_analysis: after kimi-k3 (FALLBACK_CONFIG), add gemini as
      // the final safety net so the user always gets a response.
      if (useCase === 'large_context_analysis') {
        fallbackChain.push(LARGE_CONTEXT_GEMINI_FALLBACK);
      }
    }

    const canUseFallback =
      fallbackChain.length > 0 && shouldTryFallback({ useCase, error: normalizedPrimaryError });

    if (!canUseFallback) {
      console.error(`[llm-router] provider call failed without fallback: ${normalizedPrimaryError.message}`, normalizedPrimaryError);
      recordAiTelemetry({
        useCase,
        providerUsed: activeProvider,
        ttftMs,
        totalLatencyMs: Date.now() - startTime,
        status: 'error',
      });
      throw new LLMTemporarilyUnavailableError({
        useCase,
        primaryError: normalizedPrimaryError,
      });
    }

    console.warn(`[llm-router] Provider '${activeProvider}' failed with error: ${normalizedPrimaryError.message}. Falling back to next provider.`, {
      useCase,
      primaryProvider: activeProvider,
      fallbackChain: fallbackChain.map((f) => f.provider),
      category: normalizedPrimaryError.category,
    });

    let lastError = normalizedPrimaryError;
    let fallbackSuccess = false;

    for (const fallback of fallbackChain) {
      if (fallback.provider === 'groq') {
        const payloadLength = getMessagesForProvider(fallback.provider).reduce((acc, m) => acc + (m.content?.length || 0), 0);
        const estimatedTokens = Math.ceil(payloadLength / 4);
        if (estimatedTokens > 5000) {
          console.warn(`[llm-router] Dynamically filtering Groq from fallback chain (estimatedTokens: ${estimatedTokens} > 5000).`);
          continue;
        }
      }

      if (firstTokenReceived) {
        console.warn('[llm-router] Stream started mid-generation on previous attempt; no further fallbacks attempted.');
        break;
      }
      try {
        console.warn(`[llm-router] Trying fallback provider: ${fallback.provider}`);
        const fallbackCaller = PROVIDER_CALLS[fallback.provider];
        response = await fallbackCaller({
          model: fallback.model,
          messages: getMessagesForProvider(fallback.provider),
          maxTokens: fallback.maxTokens || config.maxTokens,
          temperature: temperature !== undefined ? temperature : (fallback.temperature || config.temperature),
          topP: fallback.topP || config.topP,
          tools: effectiveTools,
          onChunk: wrappedOnChunk,
          thinkingBudget: thinkingBudget,
          useCase,
          responseMimeType: isJsonAssignment ? 'application/json' : undefined,
        });

        activeProvider = fallback.provider;
        activeModel = fallback.model;
        usedFallback = true;
        fallbackSuccess = true;
        break;
      } catch (fallbackError) {
        const normalizedFallbackError = normalizeProviderError({
          error: fallbackError,
          useCase,
          provider: fallback.provider,
          model: fallback.model,
          phase: 'fallback',
        });

        console.warn(`[llm-router] Provider '${fallback.provider}' failed with error: ${normalizedFallbackError.message}. Falling back to next provider.`, {
          useCase,
          primaryError: normalizedPrimaryError,
          fallbackError: normalizedFallbackError,
        });

        lastError = normalizedFallbackError;
        if (firstTokenReceived) {
          console.warn('[llm-router] Fallback provider failed mid-stream after tokens delivered; stopping fallback loop.');
          break;
        }
      }
    }

    if (!fallbackSuccess) {
      console.error(`[llm-router] FATAL: All fallback providers exhausted for useCase '${useCase}'. Chain failed.`);
      recordAiTelemetry({
        useCase,
        providerUsed: lastError.provider,
        ttftMs,
        totalLatencyMs: Date.now() - startTime,
        status: 'error',
      });

      throw new LLMTemporarilyUnavailableError({
        useCase,
        primaryError: normalizedPrimaryError,
        fallbackError: lastError,
      });
    }
  }

  recordAiTelemetry({
    useCase,
    providerUsed: activeProvider,
    ttftMs,
    totalLatencyMs: Date.now() - startTime,
    status: usedFallback ? 'fallback' : 'success',
  });

  response = {
    ...response,
    content: appendSuggestionsBlock({
      useCase,
      content: response.content,
    }),
    provider: activeProvider,
    model: activeModel,
    usedFallback,
  };

  if (role === 'student') {
    const reviewContext: StudentCopilotReviewContext = {
      role,
      useCase,
      guardrails: normalizedContext.guardrails,
      conversationId: typeof normalizedContext.conversationId === 'string' ? normalizedContext.conversationId : undefined,
      usedFallback,
      isHomework: normalizedContext.isHomework === true,
    };

    const review = await reviewStudentCopilotReply({
      candidateReply: response.content,
      context: reviewContext,
      primaryProvider: response.provider,
    });

    response = {
      ...response,
      content: review.adjustedReply,
      reviewUsed: review.reviewUsed,
      reviewOutcome: review.reviewOutcome,
      reviewRemarks: review.remarks,
    };

    console.info('[student-review]', JSON.stringify({
      role: 'student',
      source: 'student_copilot',
      reviewUsed: review.reviewUsed,
      reviewOutcome: review.reviewOutcome,
      isHomework: reviewContext.isHomework,
      requireWarmup: reviewContext.guardrails?.requireWarmup === true,
      negativeSelfTalkDetected: reviewContext.guardrails?.negativeSelfTalkDetected === true,
    }));
  }

  try {
    await logLLMUsage({
      userId,
      role,
      useCase,
      source: typeof normalizedContext.source === 'string' ? normalizedContext.source : undefined,
      provider: activeProvider,
      model: activeModel,
      timestamp: new Date(),
      inputMessages: cleanedMessages,
      output: response.content,
    });
  } catch (error) {
    console.warn('[llm-router] logLLMUsage failed', {
      useCase,
      role,
      error: error instanceof Error ? error.message : String(error),
    });
  }

  try {
    await updateUserMemory({
      userId,
      role,
      useCase,
      inputMessages: cleanedMessages,
      userProfile,
    });
  } catch (error) {
    console.warn('[llm-router] updateUserMemory failed', {
      useCase,
      role,
      error: error instanceof Error ? error.message : String(error),
    });
  }

  return response;
}

export function safeParseJson<T = any>(raw: string): T {
  try {
    return JSON.parse(raw);
  } catch (e) {
    const cleaned = raw
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .replace(/,\s*([}\]])/g, '$1');
    return JSON.parse(cleaned);
  }
}
