import { EloraTelemetry } from '../metrics/telemetry.js';
import { ROLE_BUDGET_LIMITS } from '../../src/lib/llm/config.js';
import type { UserRole } from '../../src/lib/llm/types.js';
import { isGroqInCooldown, activateGroqCooldown } from '../../src/lib/llm/groqCooldown.js';
import { sanitizeAndParseJson } from './jsonSanitizer.js';

export { sanitizeAndParseJson };

const sessionTokenBudgets = new Map<string, number>();

type EloraMessageRole = 'system' | 'user' | 'assistant';

export type EloraAgentName =
  | 'assignment-objectives'
  | 'assignment-tasks'
  | 'assignment-quality'
  | 'wizard-copilot'
  | 'semantic-router'
  | 'daily-synthesis'
  | 'teacher-intervention'
  | 'prism-quest-generator'
  | 'feynman-evaluator';

export type EloraLlmCallOptions = {
  agentName: EloraAgentName;
  messages: Array<{ role: EloraMessageRole; content: string }>;
  temperature?: number;
  maxTokens?: number;
  complexity?: 'fast' | 'reasoning';
  retries?: number;
  userRole?: UserRole;
  sessionId?: string;
  classId?: string;
  audioData?: { base64: string; mimeType: string };
  responseSchema?: any;
};

type EloraLlmProvider = 'openai' | 'openrouter' | 'gemini' | 'groq' | 'cerebras' | 'plugsky' | 'edenai' | 'mock';
type RealEloraLlmProvider = Exclude<EloraLlmProvider, 'mock'>;

type AgentModelDefaults = {
  temperature: number;
  maxTokens: number;
};

export class EloraLlmClientError extends Error {
  constructor(
    message: string,
    public readonly code: 'CONFIG' | 'TIMEOUT' | 'PROVIDER' | 'INVALID_RESPONSE',
  ) {
    super(message);
    this.name = 'EloraLlmClientError';
  }
}

const REQUEST_TIMEOUT_MS = 8000;
export const TTFT_TIMEOUT_MS = 2000;

const AGENT_DEFAULTS: Record<EloraAgentName, AgentModelDefaults> = {
  'assignment-objectives': {
    temperature: 0.5,
    maxTokens: 4096,
  },
  'assignment-tasks': {
    temperature: 0.45,
    maxTokens: 4096,
  },
  'assignment-quality': {
    temperature: 0.3,
    maxTokens: 4096,
  },
  'wizard-copilot': {
    temperature: 0.35,
    maxTokens: 4096,
  },
  'semantic-router': {
    temperature: 0.1,
    maxTokens: 4096,
  },
  'daily-synthesis': {
    temperature: 0.2,
    maxTokens: 4096,
  },
  'teacher-intervention': {
    temperature: 0.7,
    maxTokens: 4096,
  },
  'prism-quest-generator': {
    temperature: 0.6,
    maxTokens: 4096,
  },
  'feynman-evaluator': {
    temperature: 0.5,
    maxTokens: 4096,
  },
};

const normalizeProvider = (): string => (process.env.ELORA_LLM_PROVIDER || 'gemini').trim().toLowerCase();

const toRealProvider = (value: string): RealEloraLlmProvider | undefined => {
  if (value === 'cerebras') return 'cerebras';
  if (value === 'gemini') return 'gemini';
  if (value === 'openai') return 'openai';
  if (value === 'openrouter') return 'openrouter';
  if (value === 'groq') return 'groq';
  if (value === 'plugsky') return 'plugsky';
  if (value === 'edenai') return 'edenai';
  return undefined;
};

const readModelEnv = (keys: string[]): string | undefined => {
  for (const key of keys) {
    const value = process.env[key];
    if (typeof value === 'string' && value.trim().length > 0) {
      return value.trim();
    }
  }
  return undefined;
};

const resolveModel = ({
  agentName,
  complexity,
}: {
  agentName: EloraAgentName;
  complexity?: 'fast' | 'reasoning';
}): string | undefined => {
  if (complexity === 'fast') {
    const fastModel = readModelEnv(['ELORA_LLM_MODEL_FAST']);
    if (fastModel) return fastModel;
  }
  if (complexity === 'reasoning') {
    const reasoningModel = readModelEnv(['ELORA_LLM_MODEL_REASONING']);
    if (reasoningModel) return reasoningModel;
  }

  if (agentName === 'assignment-objectives') {
    return readModelEnv(['ELORA_LLM_MODEL_ASSIGNMENT_OBJECTIVES', 'ELORA_LLM_MODEL']);
  }

  if (agentName === 'assignment-tasks') {
    return readModelEnv(['ELORA_LLM_MODEL_ASSIGNMENT_TASKS', 'ELORA_LLM_MODEL']);
  }

  if (agentName === 'wizard-copilot') {
    return readModelEnv(['ELORA_LLM_MODEL_WIZARD_COPILOT', 'ELORA_LLM_MODEL']);
  }

  if (agentName === 'semantic-router') {
    return readModelEnv(['ELORA_LLM_MODEL_FAST', 'ELORA_LLM_MODEL']);
  }

  return readModelEnv(['ELORA_LLM_MODEL_ASSIGNMENT_QUALITY', 'ELORA_LLM_MODEL']);
};

const resolveModelForProvider = (
  provider: RealEloraLlmProvider,
  agentName: EloraAgentName,
  complexity?: 'fast' | 'reasoning',
): string => {
  const configuredModel = resolveModel({ agentName, complexity });

  if (provider === 'cerebras') {
    if (configuredModel && (configuredModel.toLowerCase().includes('llama') || configuredModel.toLowerCase().includes('cerebras'))) {
      return configuredModel;
    }
    return process.env.ELORA_CEREBRAS_MODEL?.trim() || process.env.CEREBRAS_MODEL?.trim() || 'llama-3.3-70b';
  }

  if (provider === 'gemini') {
    if (configuredModel && configuredModel.toLowerCase().includes('gemini')) {
      return configuredModel;
    }
    return process.env.ELORA_GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
  }

  if (provider === 'groq') {
    if (
      configuredModel &&
      (configuredModel.toLowerCase().includes('llama') ||
        configuredModel.toLowerCase().includes('mixtral') ||
        configuredModel.toLowerCase().includes('gemma'))
    ) {
      return configuredModel;
    }
    return (
      process.env.ELORA_GROQ_MODEL?.trim() ||
      process.env.GROQ_MODEL?.trim() ||
      'llama-3.3-70b-versatile'
    );
  }

  if (provider === 'openrouter') {
    if (configuredModel && configuredModel.includes('/')) {
      return configuredModel;
    }
    return process.env.ELORA_OPENROUTER_MODEL?.trim() || 'openai/gpt-4.1-mini';
  }

  if (provider === 'plugsky') {
    if (configuredModel) {
      return configuredModel;
    }
    return process.env.ELORA_PLUGSKY_MODEL?.trim() || process.env.PLUGSKY_MODEL?.trim() || 'plugsky-pro';
  }

  if (provider === 'edenai') {
    if (configuredModel) {
      return configuredModel;
    }
    return process.env.ELORA_EDENAI_MODEL?.trim() || process.env.EDENAI_MODEL?.trim() || 'google/gemma-2-9b-it';
  }

  if (
    configuredModel &&
    (configuredModel.toLowerCase().includes('gpt') ||
      configuredModel.toLowerCase().includes('o1') ||
      configuredModel.toLowerCase().includes('o3'))
  ) {
    return configuredModel;
  }
  return process.env.ELORA_OPENAI_MODEL?.trim() || 'gpt-4o-mini';
};

const resolveApiKey = (provider: RealEloraLlmProvider): string => {
  const common = process.env.ELORA_LLM_API_KEY?.trim();
  if (common) return common;

  if (provider === 'edenai') {
    return (
      process.env.EDENAI_API_KEY?.trim() ||
      process.env.ELORA_EDENAI_API_KEY?.trim() ||
      process.env.ELORA_LLM_EDENAI_API_KEY?.trim() ||
      ''
    );
  }

  if (provider === 'plugsky') {
    return (
      process.env.PLUGSKY_API_KEY?.trim() ||
      process.env.ELORA_PLUGSKY_API_KEY?.trim() ||
      process.env.ELORA_LLM_PLUGSKY_API_KEY?.trim() ||
      ''
    );
  }

  if (provider === 'cerebras') {
    return (
      process.env.CEREBRAS_API_KEY?.trim() ||
      process.env.ELORA_CEREBRAS_API_KEY?.trim() ||
      process.env.ELORA_LLM_CEREBRAS_API_KEY?.trim() ||
      ''
    );
  }

  if (provider === 'openai') {
    return (
      process.env.OPENAI_API_KEY?.trim() ||
      process.env.ELORA_OPENAI_API_KEY?.trim() ||
      process.env.ELORA_LLM_OPENAI_API_KEY?.trim() ||
      ''
    );
  }

  if (provider === 'openrouter') {
    return (
      process.env.OPENROUTER_API_KEY?.trim() ||
      process.env.ELORA_OPENROUTER_API_KEY?.trim() ||
      process.env.ELORA_LLM_OPENROUTER_API_KEY?.trim() ||
      ''
    );
  }

  if (provider === 'groq') {
    return (
      process.env.GROQ_API_KEY?.trim() ||
      process.env.ELORA_GROQ_API_KEY?.trim() ||
      process.env.ELORA_LLM_GROQ_API_KEY?.trim() ||
      ''
    );
  }

  return (
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.ELORA_GEMINI_API_KEY?.trim() ||
    process.env.ELORA_LLM_GEMINI_API_KEY?.trim() ||
    ''
  );
};

const resolveOpenAiCompatibleBaseUrl = (provider: 'openai' | 'openrouter' | 'groq' | 'cerebras' | 'plugsky' | 'edenai'): string => {
  const customBaseUrl = process.env.ELORA_LLM_BASE_URL?.trim();
  if (customBaseUrl) return customBaseUrl;

  if (provider === 'edenai') {
    let baseUrl = process.env.EDENAI_BASE_URL?.trim() || 'https://api.edenai.run/v3';
    if (baseUrl.includes('[')) {
      const match = baseUrl.match(/\((https?:\/\/[^)]+)\)/) || baseUrl.match(/https?:\/\/[^\s\]]+/);
      if (match) baseUrl = match[1] || match[0];
    }
    return baseUrl.replace(/\/chat\/completions\/?$/, '').replace(/\/+$/, '');
  }
  if (provider === 'plugsky') {
    let baseUrl = process.env.PLUGSKY_BASE_URL?.trim() || 'https://api.plugsky.com/v1';
    if (baseUrl.includes('[')) {
      const match = baseUrl.match(/\((https?:\/\/[^)]+)\)/) || baseUrl.match(/https?:\/\/[^\s\]]+/);
      if (match) baseUrl = match[1] || match[0];
    }
    return baseUrl.replace(/\/chat\/completions\/?$/, '').replace(/\/+$/, '');
  }
  if (provider === 'cerebras') return 'https://api.cerebras.ai/v1';
  if (provider === 'openrouter') return 'https://openrouter.ai/api/v1';
  if (provider === 'groq') return 'https://api.groq.com/openai/v1';
  return 'https://api.openai.com/v1';
};

const resolveGeminiBaseUrl = (): string => {
  return process.env.ELORA_LLM_BASE_URL?.trim() || 'https://generativelanguage.googleapis.com/v1beta/models';
};

const parseOpenAiStyleContent = (payload: unknown): string => {
  const content = (payload as any)?.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part?.text === 'string' ? part.text : ''))
      .join('')
      .trim();
  }
  return '';
};

const parseGeminiContent = (payload: unknown): string => {
  const parts = (payload as any)?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .map((part) => (typeof part?.text === 'string' ? part.text : ''))
    .join('')
    .trim();
};

const withTimeout = async (request: (signal: AbortSignal) => Promise<Response>): Promise<Response> => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await request(controller.signal);
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new EloraLlmClientError('LLM request timed out', 'TIMEOUT');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
};

export function truncateConversationHistory(
  messages: Array<{ role: EloraMessageRole; content: string }>,
  maxMessages = 7
): Array<{ role: EloraMessageRole; content: string }> {
  const MAX_TOKENS = 4000; // Strict boundary to optimize TTFT
  const CHAR_PER_TOKEN = 4;
  const MAX_CHARS = MAX_TOKENS * CHAR_PER_TOKEN;

  let sysMsgs = messages.filter((m) => m.role === 'system').map(m => {
    // Dynamic Context Pruning: Filter retrieved RAG chunks by a strict similarity threshold
    // Assuming RAG chunks might be injected with metadata like [Similarity: 0.65] or similar
    let content = m.content;
    const similarityRegex = /\[Similarity:\s*(0\.[0-9]+)\]\s*(.*?)(?=\[Similarity:|$)/gis;
    if (content.includes('[Similarity:')) {
      const chunks = Array.from(content.matchAll(similarityRegex));
      if (chunks.length > 0) {
        const threshold = 0.75; // Strict similarity threshold
        const highQualityChunks = chunks
          .filter(match => parseFloat(match[1]) >= threshold)
          .map(match => match[0]);
        
        // Reconstruct content, keeping non-RAG parts intact
        const prefix = content.split('[Similarity:')[0];
        content = prefix + highQualityChunks.join('\n');
      }
    }
    return { ...m, content };
  });

  const convMsgs = messages.filter((m) => m.role !== 'system');

  if (convMsgs.length === 0) return sysMsgs;

  let recentMsgs = convMsgs.slice(-Math.min(maxMessages, 10)).map(m => {
    let content = m.content;
    // Strip stale metadata and oversized base64 strings from historical turns
    content = content.replace(/data:[^;]+;base64,[a-zA-Z0-9+/]+={0,2}/g, '[BASE64_DATA_REDACTED]');
    return { ...m, content };
  }); // Ensure we don't grab too many
  let currentChars = sysMsgs.reduce((acc, m) => acc + (m.content?.length || 0), 0);

  // Drop older messages completely if they exceed the token boundaries
  while (recentMsgs.length > 1) {
    const otherChars = recentMsgs.reduce((acc, m) => acc + (m.content?.length || 0), 0);
    if (currentChars + otherChars <= MAX_CHARS) {
      break;
    }
    recentMsgs.shift();
  }

  // If even a single message is too long, strictly trim it
  if (recentMsgs.length === 1) {
    const allowedChars = Math.max(0, MAX_CHARS - currentChars);
    if (recentMsgs[0].content.length > allowedChars && allowedChars > 0) {
      recentMsgs[0] = { ...recentMsgs[0], content: recentMsgs[0].content.substring(0, allowedChars) };
    }
  }

  return [...sysMsgs, ...recentMsgs];
}

const trimMessagesForProvider = (
  provider: string,
  msgs: Array<{ role: EloraMessageRole; content: string }>
): Array<{ role: EloraMessageRole; content: string }> => {
  return truncateConversationHistory(msgs, 7);
};

const estimateTokenCount = (messages: Array<{ role: EloraMessageRole; content: string }>): number => {
  const totalChars = messages.reduce((acc, m) => acc + (m.content?.length || 0), 0);
  return Math.ceil(totalChars / 4);
};

const callOpenAiCompatible = async ({
  provider,
  model,
  apiKey,
  messages,
  temperature,
  maxTokens,
}: {
  provider: 'openai' | 'openrouter' | 'groq' | 'cerebras' | 'plugsky' | 'edenai';
  model: string;
  apiKey: string;
  messages: Array<{ role: EloraMessageRole; content: string }>;
  temperature: number;
  maxTokens: number;
}): Promise<string> => {
  const baseUrl = resolveOpenAiCompatibleBaseUrl(provider);

  const response = await withTimeout((signal) =>
    fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: trimMessagesForProvider(provider, messages),
        temperature,
        max_tokens: maxTokens,
      }),
    }),
  );

  if (!response.ok) {
    await response.text();
    throw new EloraLlmClientError(
      `[${provider}] request failed (${response.status})`,
      'PROVIDER',
    );
  }

  const data = await response.json();
  const content = parseOpenAiStyleContent(data);
  if (!content) {
    throw new EloraLlmClientError(`[${provider}] empty response`, 'INVALID_RESPONSE');
  }
  return content;
};

const callGemini = async ({
  model,
  apiKey,
  messages,
  temperature,
  maxTokens,
  agentName,
  audioData,
  responseSchema,
}: {
  model: string;
  apiKey: string;
  messages: Array<{ role: EloraMessageRole; content: string }>;
  temperature: number;
  maxTokens: number;
  agentName?: string;
  audioData?: { base64: string; mimeType: string };
  responseSchema?: any;
}): Promise<string> => {
  const baseUrl = resolveGeminiBaseUrl();
  const endpoint = `${baseUrl.replace(/\/$/, '')}/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const trimmedMessages = trimMessagesForProvider('gemini', messages);
  const systemText = trimmedMessages
    .filter((message) => message.role === 'system')
    .map((message) => message.content.trim())
    .filter(Boolean)
    .join('\n\n');

  const userTurns = trimmedMessages
    .filter((message) => message.role !== 'system')
    .map((message, idx, arr) => {
      const parts: any[] = [{ text: message.content }];
      if (idx === arr.length - 1 && audioData) {
        parts.push({
          inlineData: {
            data: audioData.base64,
            mimeType: audioData.mimeType,
          },
        });
      }
      return {
        role: message.role === 'assistant' ? 'model' : 'user',
        parts,
      };
    });

  const contents = systemText
    ? [{ role: 'user', parts: [{ text: `System instruction:\n${systemText}` }] }, ...userTurns]
    : userTurns;

  const isJsonRequested = !!agentName && ((agentName as string).startsWith('assignment') || (agentName as string) === 'wizard-copilot' || (agentName as string) === 'prism-quest-generator' || (agentName as string) === 'feynman-evaluator');

  const response = await withTimeout((signal) =>
    fetch(endpoint, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents,
        generationConfig: {
          temperature,
          maxOutputTokens: maxTokens,
          ...(isJsonRequested && { responseMimeType: 'application/json' }),
          ...(responseSchema && { responseSchema }),
        },
      }),
    }),
  );

  if (!response.ok) {
    throw new EloraLlmClientError(`[gemini] request failed (${response.status})`, 'PROVIDER');
  }

  const data = await response.json();
  const content = parseGeminiContent(data);
  if (!content) {
    throw new EloraLlmClientError('[gemini] empty response', 'INVALID_RESPONSE');
  }

  return content;
};

const callMock = ({ agentName }: { agentName: EloraAgentName }): string => {
  if (agentName === 'assignment-objectives') {
    return JSON.stringify([
      'Students will be able to explain key ideas from the topic using clear examples.',
      'Students will be able to compare at least two strategies and choose one that fits the task.',
      'Students will be able to solve age-appropriate problems and justify their reasoning.',
    ]);
  }

  if (agentName === 'assignment-tasks') {
    return JSON.stringify({
      tasks: [
        {
          title: 'Warm-up: What do you already know?',
          type: 'warmup',
          minutes: 8,
          instructions:
            'Think about what you already know about this topic. Write two or three sentences about what you remember and share one question you still have.',
        },
        {
          title: 'Main activity: Explore and apply',
          type: 'main',
          minutes: 20,
          instructions:
            'Work through the provided materials and complete the activity. Focus on understanding the key ideas and apply them to the examples given. Record your thinking as you go.',
        },
        {
          title: 'Extension: Go deeper',
          type: 'main',
          minutes: 12,
          instructions:
            'Choose one idea from the main activity and explain it in your own words. Can you think of a real-life example where this idea applies?',
        },
        {
          title: 'Reflection: What did you learn?',
          type: 'reflection',
          minutes: 5,
          instructions:
            'Write two to three sentences about what you learned today. What was the most surprising idea? What would you like to explore more?',
        },
      ],
    });
  }

  if (agentName === 'assignment-quality') {
    return JSON.stringify({
      feedback: [
        'Consider adding a short warm-up question to activate prior knowledge before the main activity.',
        'Make sure at least one task explicitly connects to each learning objective so students see the link.',
        'Check that student-facing instructions use plain language — avoid jargon where possible.',
        'If the total estimated time exceeds 45 minutes, consider splitting the assignment across two sessions.',
      ],
    });
  }

  if (agentName === 'wizard-copilot') {
    return JSON.stringify({
      step: 'OBJECTIVES',
      actionType: 'objectives',
      needsClarification: false,
      clarifyingQuestion: null,
      suggestions: {
        objectives: [
          { text: 'Students will be able to explain key ideas using clear examples.' },
          { text: 'Students will compare at least two strategies and justify their choice.' },
          { text: 'Students will apply learning to a real-world scenario and reflect on their process.' },
        ],
        tasks: [],
        mission: null,
        reviewNotes: [],
      },
      metadata: { adapted: false, adaptationReason: null, confidence: 'high' },
    });
  }

  if (agentName === 'semantic-router') {
    return JSON.stringify({
      intent: 'general_task',
      isGreeting: false,
      isCapabilityQuery: false,
      isGenericHelp: false,
      isStudyPlanning: false,
      isQuizGeneration: false,
      isReviewMyAttempt: false,
      isLessonPlanning: false,
      isReportExplanation: false,
      shouldPrioritizeClarification: false,
      confidence: 1.0
    });
  }

  if (agentName === 'daily-synthesis') {
    return JSON.stringify({
      summary_content: "• Review factorisation of quadratic expressions of the form ax² + bx + c by finding factors that multiply to ac and add to b.\n• Use the quadratic formula x = (-b ± √(b² - 4ac)) / 2a to solve quadratic equations in the homework guide.\n• Mr. Davis reminded the class to submit the Algebra Quiz 1 as soon as possible since it is overdue.",
      citations: [
        { id: "mat_1", title: "Algebra Factorisation Notes", type: "material" },
        { id: "mat_2", title: "Quadratic Formula Guide", type: "material" },
        { id: "post_1", title: "Revision Focus", type: "post" }
      ]
    });
  }

  if (agentName === 'teacher-intervention') {
    return JSON.stringify({
      draftContent: "Hi Jordan! I noticed you had some trouble with the recent work on Algebra – Factorisation. Don't worry at all, it's a challenging topic, and we can work through it together. Let me know if you want to drop by my office hours this week so we can review it!"
    });
  }

  if (agentName === 'prism-quest-generator') {
    return JSON.stringify({
      questions: [
        {
          prompt: "What is 2 + 2?",
          correctAnswer: "4",
          distractors: ["3", "5", "6"],
          factoid: "2 + 2 is an essential building block of arithmetic."
        }
      ]
    });
  }

  if (agentName === 'feynman-evaluator') {
    return JSON.stringify({
      feedback: "Great effort explaining this concept! You correctly identified the core idea, but there are a couple of areas where your explanation could be more precise. Specifically, you might want to revisit how the concept connects to its underlying principles. Keep practising — you're on the right track!",
      gaps: [
        "Connection between the concept and its foundational principles",
        "Precision in terminology when describing the mechanism"
      ],
      flashcards: [
        { front: "What is the foundational principle behind this concept?", back: "The concept is built on the principle of... (review your class materials for the precise definition)." },
        { front: "Explain the mechanism in your own words.", back: "The mechanism works by... (focus on cause and effect)." }
      ]
    });
  }

  return '{}';
};

export async function callModel(options: EloraLlmCallOptions): Promise<string> {
  const maxAttempts = (options.retries ?? 1) + 1;
  let lastError: unknown;
  const startTime = Date.now();

  options.messages = truncateConversationHistory(options.messages, 7);

  // Estimate input tokens (very rough approximation: 4 chars = 1 token)
  const inputChars = options.messages.reduce((acc, m) => acc + m.content.length, 0);
  const estimatedInputTokens = Math.ceil(inputChars / 4);

  let currentComplexity = options.complexity;
  let budgetKey = options.sessionId && options.userRole ? `${options.userRole}:${options.sessionId}` : null;
  
  let isBudgetConstrained = false;
  if (budgetKey && options.userRole) {
    const limits = ROLE_BUDGET_LIMITS[options.userRole];
    const currentUsage = sessionTokenBudgets.get(budgetKey) || 0;

    if (currentUsage + estimatedInputTokens > limits.hardLimit) {
      EloraTelemetry.trackBudgetEvent({ role: options.userRole, eventType: 'BudgetHardLimitReached', tokens: currentUsage });
      console.warn(`[elora-llm-client] Hard budget limit reached for ${budgetKey}. Degrading to Mock provider.`);
      return callMock({ agentName: options.agentName });
    }

    if (currentUsage + estimatedInputTokens > limits.softLimit && currentComplexity !== 'fast') {
      EloraTelemetry.trackBudgetEvent({ role: options.userRole, eventType: 'BudgetSoftLimitReached', tokens: currentUsage });
      console.warn(`[elora-llm-client] Soft budget limit reached for ${budgetKey}. Forcing fast complexity.`);
      currentComplexity = 'fast';
      isBudgetConstrained = true;
    }
  }

  const modifiedOptions = { ...options, complexity: currentComplexity };
  if (isBudgetConstrained) {
    modifiedOptions.messages = [
      { role: 'system', content: '[SYSTEM: Budget constrained. Provide extreme brevity. No elaboration.]' },
      ...modifiedOptions.messages
    ];
  }

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const result = await executeCallModel(modifiedOptions);
      
      const estimatedOutputTokens = Math.ceil(result.length / 4);
      const totalEstimated = estimatedInputTokens + estimatedOutputTokens;
      
      if (budgetKey) {
         sessionTokenBudgets.set(budgetKey, (sessionTokenBudgets.get(budgetKey) || 0) + totalEstimated);
      }

      EloraTelemetry.trackLlmCall({ 
         agentName: modifiedOptions.agentName, 
         complexity: modifiedOptions.complexity, 
         attempts: attempt, 
         success: true, 
         durationMs: Date.now() - startTime,
         provider: normalizeProvider() || 'mock',
         tokensEstimated: totalEstimated
      });
      return result;
    } catch (error) {
      lastError = error;
      const errorMessage = error instanceof Error ? error.message : String(error);
      console.warn(`[elora-llm-client] attempt ${attempt} failed:`, errorMessage);
      
      // Provider Health Fallback logic on last attempt
      if (attempt === maxAttempts && process.env.ELORA_LLM_PROVIDER !== 'mock') {
         EloraTelemetry.trackProviderFallback({
            originalProvider: normalizeProvider() || 'unknown',
            fallbackProvider: 'mock',
            reason: errorMessage
         });
         console.warn(`[elora-llm-client] Provider health critical. Falling back to mock provider for ${modifiedOptions.agentName}`);
         return callMock({ agentName: modifiedOptions.agentName });
      }

      if (attempt < maxAttempts) {
        // Wait before retry with exponential backoff
        const backoffMs = Math.pow(2, attempt) * 1000;
        await new Promise((resolve) => setTimeout(resolve, backoffMs));
      }
    }
  }
  
  EloraTelemetry.trackLlmCall({ 
     agentName: modifiedOptions.agentName, 
     complexity: modifiedOptions.complexity, 
     attempts: maxAttempts, 
     success: false, 
     durationMs: Date.now() - startTime,
     provider: normalizeProvider() || 'mock'
  });
  throw lastError;
}

async function executeCallModel(options: EloraLlmCallOptions): Promise<string> {
  const defaults = AGENT_DEFAULTS[options.agentName];

  const messages = options.messages
    .map((message) => ({ role: message.role, content: message.content.trim() }))
    .filter((message) => message.content.length > 0);

  if (options.classId) {
    const { getClassContextForAi } = await import('./contextEngine.js');
    const classContextStr = await getClassContextForAi(options.classId);
    if (classContextStr) {
      const sysMsgIndex = messages.findIndex(m => m.role === 'system');
      if (sysMsgIndex >= 0) {
        messages[sysMsgIndex].content = classContextStr + '\n\n' + messages[sysMsgIndex].content;
      } else {
        messages.unshift({ role: 'system', content: classContextStr });
      }
    }
  }

  if (messages.length === 0) {
    throw new EloraLlmClientError('No messages provided', 'CONFIG');
  }

  const temperature = options.temperature ?? defaults.temperature;
  const maxTokens = options.maxTokens ?? defaults.maxTokens;
  const rawProvider = normalizeProvider();
  if (rawProvider === 'mock') {
    return callMock({ agentName: options.agentName });
  }

  const hasCerebras = !!resolveApiKey('cerebras');
  const hasGemini = !!resolveApiKey('gemini');
  const hasGroq = !!resolveApiKey('groq');
  const hasOpenRouter = !!resolveApiKey('openrouter');
  const hasOpenAi = !!resolveApiKey('openai');
  const hasPlugsky = !!resolveApiKey('plugsky');
  const hasEdenAi = !!resolveApiKey('edenai');

  if (!hasCerebras && !hasGemini && !hasGroq && !hasOpenRouter && !hasOpenAi && !hasPlugsky && !hasEdenAi) {
    console.warn('[MOCK MODE] All AI API keys are missing. Returning offline data.');
    return callMock({ agentName: options.agentName });
  }

  const preferredProvider: RealEloraLlmProvider = (rawProvider ? toRealProvider(rawProvider) : undefined) || 'gemini';
  const estimatedTokens = estimateTokenCount(messages);

  let candidates: RealEloraLlmProvider[];
  if (estimatedTokens <= 5000) {
    candidates = ['gemini', 'groq', 'plugsky', 'edenai', preferredProvider, 'openrouter', 'openai', 'cerebras'];
  } else {
    console.info(`[elora-llm-client] Pre-flight token check: ${estimatedTokens} estimated tokens exceeds 5000 token threshold. Bypassing Groq to eliminate 413 TPM latency.`);
    candidates = ['gemini', 'plugsky', 'edenai', preferredProvider, 'openrouter', 'openai', 'cerebras'];
  }

  let providerOrder: RealEloraLlmProvider[] = Array.from(new Set<RealEloraLlmProvider>(candidates)).filter(
    (p): p is RealEloraLlmProvider => !!resolveApiKey(p) && (p !== 'groq' || !isGroqInCooldown()),
  );
  if (estimatedTokens > 5000) {
    providerOrder = providerOrder.filter(p => p !== 'groq');
  }

  if (providerOrder.length === 0) {
    console.warn('[MOCK MODE] All AI API keys are missing. Returning offline data.');
    return callMock({ agentName: options.agentName });
  }

  let lastError: unknown = null;
  for (const provider of providerOrder) {
    if (provider === 'groq' && estimatedTokens > 5000) {
      console.warn(`[elora-llm-client] Dynamically filtering Groq from fallback chain (estimatedTokens: ${estimatedTokens} > 5000).`);
      continue;
    }
    
    const providerStartTime = Date.now();
    try {
      const apiKey = resolveApiKey(provider);
      const model = resolveModelForProvider(provider, options.agentName, options.complexity);
      if (!model || !apiKey) continue;

      let result: string;
      if (provider === 'gemini') {
        result = await callGemini({ model, apiKey, messages, temperature, maxTokens, agentName: options.agentName, audioData: options.audioData, responseSchema: options.responseSchema });
      } else {
        result = await callOpenAiCompatible({
          provider: provider as 'openai' | 'openrouter' | 'groq' | 'cerebras' | 'plugsky' | 'edenai',
          model,
          apiKey,
          messages,
          temperature,
          maxTokens,
        });
      }

      EloraTelemetry.trackLatency({
        provider,
        operation: 'callModel',
        durationMs: Date.now() - providerStartTime,
        status: 'success'
      });
      return result;
    } catch (error) {
      lastError = error;
      const errorMessage = error instanceof Error ? error.message : String(error);
      
      EloraTelemetry.trackLatency({
        provider,
        operation: 'callModel',
        durationMs: Date.now() - providerStartTime,
        status: 'error'
      });

      const nextProvider = providerOrder[providerOrder.indexOf(provider) + 1] || 'mock';
      EloraTelemetry.trackRouterFallback({
        originalProvider: provider,
        fallbackProvider: nextProvider,
        reason: errorMessage
      });

      if (provider === 'groq' && (errorMessage.includes('429') || errorMessage.includes('rate_limit') || errorMessage.includes('503'))) {
        activateGroqCooldown();
      }

      console.warn(`[elora-llm-client] Provider ${provider} failed/skipped. Falling back to next provider...`, {
        agentName: options.agentName,
        error: errorMessage,
      });
    }
  }

  console.error('[elora-llm-client] All LLM providers failed:', lastError);
  return callMock({ agentName: options.agentName });
}

async function* _streamModelResponseInner(
  prompt: string,
  options: Partial<EloraLlmCallOptions> & { systemInstruction?: string } = {}
): AsyncGenerator<string, void, unknown> {
  const agentName = options.agentName || 'wizard-copilot';
  const defaults = AGENT_DEFAULTS[agentName];
  const temperature = options.temperature ?? defaults.temperature;
  const maxTokens = options.maxTokens ?? defaults.maxTokens;
  const rawProvider = normalizeProvider();

  const messages = [];
  if (options.systemInstruction) {
    messages.push({ role: 'system' as const, content: options.systemInstruction });
  } else if (options.messages) {
    messages.push(...options.messages);
  }

  if (options.classId) {
    const { getClassContextForAi } = await import('./contextEngine.js');
    const classContextStr = await getClassContextForAi(options.classId);
    if (classContextStr) {
      const sysMsgIndex = messages.findIndex((m) => m.role === 'system');
      if (sysMsgIndex >= 0) {
        messages[sysMsgIndex].content = classContextStr + '\n\n' + messages[sysMsgIndex].content;
      } else {
        messages.unshift({ role: 'system' as const, content: classContextStr });
      }
    }
  }

  messages.push({ role: 'user' as const, content: prompt });
  const optimizedMessages = truncateConversationHistory(messages, 5);

  if (rawProvider === 'mock') {
    const mockOutput = callMock({ agentName });
    const chunks = mockOutput.match(/.{1,4}/g) || [mockOutput];
    for (const chunk of chunks) {
      await new Promise((resolve) => setTimeout(resolve, 30));
      yield chunk;
    }
    return;
  }

  const hasGemini = !!resolveApiKey('gemini');
  const hasGroq = !!resolveApiKey('groq');
  const hasOpenRouter = !!resolveApiKey('openrouter');
  const hasOpenAi = !!resolveApiKey('openai');
  const hasPlugsky = !!resolveApiKey('plugsky');
  const hasEdenAi = !!resolveApiKey('edenai');

  if (!hasGemini && !hasGroq && !hasOpenRouter && !hasOpenAi && !hasPlugsky && !hasEdenAi) {
    console.warn('[MOCK MODE] All AI API keys are missing. Returning offline data.');
    const mockOutput = callMock({ agentName });
    const chunks = mockOutput.match(/.{1,4}/g) || [mockOutput];
    for (const chunk of chunks) {
      await new Promise((resolve) => setTimeout(resolve, 30));
      yield chunk;
    }
    return;
  }

  const preferredProvider: RealEloraLlmProvider = (rawProvider ? toRealProvider(rawProvider) : undefined) || 'gemini';
  const totalChars = optimizedMessages.reduce((acc, m) => acc + (m.content?.length || 0), 0);
  const estimatedTokens = Math.ceil(totalChars / 4);

  let candidates: RealEloraLlmProvider[];
  if (estimatedTokens <= 5000) {
    candidates = ['gemini', 'groq', 'plugsky', 'edenai', preferredProvider, 'openrouter', 'openai', 'cerebras'];
  } else {
    console.info(`[elora-llm-client] Pre-flight token check (stream): ${estimatedTokens} estimated tokens exceeds 5000 token threshold. Bypassing Groq to eliminate 413 TPM latency.`);
    candidates = ['gemini', 'plugsky', 'edenai', preferredProvider, 'openrouter', 'openai', 'cerebras'];
  }

  let providerOrder: RealEloraLlmProvider[] = Array.from(new Set<RealEloraLlmProvider>(candidates)).filter(
    (p): p is RealEloraLlmProvider => !!resolveApiKey(p) && (p !== 'groq' || !isGroqInCooldown()),
  );
  if (estimatedTokens > 5000) {
    providerOrder = providerOrder.filter(p => p !== 'groq');
  }

  if (providerOrder.length === 0) {
    console.warn('[MOCK MODE] All AI API keys are missing. Returning offline data.');
    const mockOutput = callMock({ agentName });
    const chunks = mockOutput.match(/.{1,4}/g) || [mockOutput];
    for (const chunk of chunks) {
      await new Promise((resolve) => setTimeout(resolve, 30));
      yield chunk;
    }
    return;
  }

  let lastError: unknown = null;
  for (const provider of providerOrder) {
    if (provider === 'groq' && estimatedTokens > 5000) {
      console.warn(`[elora-llm-client] Dynamically filtering Groq from fallback chain (estimatedTokens: ${estimatedTokens} > 5000).`);
      continue;
    }
    
    let ttftTimeout: any = null;
    let firstChunkReceived = false;
    try {
      const apiKey = resolveApiKey(provider);
      const model = resolveModelForProvider(provider, agentName, options.complexity);
      if (!model || !apiKey) continue;

      const controller = new AbortController();
      ttftTimeout = setTimeout(() => {
        if (!firstChunkReceived) {
          controller.abort(new Error(`[ttft_timeout] Provider ${provider} failed to yield first token within ${TTFT_TIMEOUT_MS}ms`));
        }
      }, TTFT_TIMEOUT_MS);

      if (provider === 'gemini') {
        const baseUrl = resolveGeminiBaseUrl();
        const endpoint = `${baseUrl.replace(/\/$/, '')}/${model}:streamGenerateContent?key=${encodeURIComponent(apiKey)}`;

        const trimmedMessages = trimMessagesForProvider('gemini', optimizedMessages);
        const systemText = trimmedMessages
          .filter((message) => message.role === 'system')
          .map((message) => message.content.trim())
          .filter(Boolean)
          .join('\n\n');

        const userTurns = trimmedMessages
          .filter((message) => message.role !== 'system')
          .map((message) => ({
            role: message.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: message.content }],
          }));

        const contents = systemText
          ? [{ role: 'user', parts: [{ text: `System instruction:\n${systemText}` }] }, ...userTurns]
          : userTurns;

        const isJsonRequested = !!agentName && ((agentName as string).startsWith('assignment') || (agentName as string) === 'wizard-copilot' || (agentName as string) === 'prism-quest-generator');

        const response = await fetch(endpoint, {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents,
            generationConfig: {
              temperature,
              maxOutputTokens: maxTokens,
              ...(isJsonRequested && { responseMimeType: 'application/json' }),
            },
          }),
        });

        if (!response.ok) {
          throw new Error(`[gemini] stream request failed (${response.status})`);
        }

        const reader = response.body;
        if (!reader) continue;

        let buffer = '';
        let braceCount = 0;
        let inString = false;
        let startIdx = -1;

        for await (const chunk of reader as any) {
          const text = chunk.toString();
          for (let i = 0; i < text.length; i++) {
            const char = text[i];
            if (char === '"' && text[i - 1] !== '\\') {
              inString = !inString;
            }
            if (!inString) {
              if (char === '{') {
                if (braceCount === 0) {
                  startIdx = buffer.length;
                }
                braceCount++;
              }
              buffer += char;
              if (char === '}') {
                braceCount--;
                if (braceCount === 0 && startIdx !== -1) {
                  const objStr = buffer.substring(startIdx);
                  try {
                    const obj = JSON.parse(objStr);
                    const token = obj?.candidates?.[0]?.content?.parts?.[0]?.text;
                    if (token) {
                      if (!firstChunkReceived) {
                        firstChunkReceived = true;
                        if (ttftTimeout) {
                          clearTimeout(ttftTimeout);
                          ttftTimeout = null;
                        }
                      }
                      yield token;
                    }
                  } catch {
                    // Ignore parse errors for incomplete JSON
                  }
                  startIdx = -1;
                }
              }
            } else {
              buffer += char;
            }
          }
        }
        return;
      } else {
        // OpenAI / OpenRouter / Groq streaming
        const baseUrl = resolveOpenAiCompatibleBaseUrl(provider);
        const response = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            messages: trimMessagesForProvider(provider, optimizedMessages),
            temperature,
            max_tokens: maxTokens,
            stream: true,
          }),
        });

        if (!response.ok) {
          throw new Error(`[${provider}] stream request failed (${response.status})`);
        }

        const reader = response.body;
        if (!reader) continue;

        let buffer = '';
        for await (const chunk of reader as any) {
          buffer += chunk.toString();
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            const cleaned = line.trim();
            if (!cleaned.startsWith('data: ')) continue;
            const dataStr = cleaned.slice(6);
            if (dataStr === '[DONE]') break;
            try {
              const parsed = JSON.parse(dataStr);
              const token = parsed?.choices?.[0]?.delta?.content;
              if (token) {
                if (!firstChunkReceived) {
                  firstChunkReceived = true;
                  if (ttftTimeout) {
                    clearTimeout(ttftTimeout);
                    ttftTimeout = null;
                  }
                }
                yield token;
              }
            } catch {
              // Ignore incomplete JSON
            }
          }
        }
        return;
      }
    } catch (error) {
      if (ttftTimeout) clearTimeout(ttftTimeout);
      if (firstChunkReceived) {
        console.warn(`[elora-llm-client] Provider ${provider} failed mid-stream. Falling back to next provider to maintain connection context.`);
      }
      lastError = error;
      const errorMessage = error instanceof Error ? error.message : String(error);
      
      const nextProvider = providerOrder[providerOrder.indexOf(provider) + 1] || 'mock';
      EloraTelemetry.trackRouterFallback({
        originalProvider: provider,
        fallbackProvider: nextProvider,
        reason: errorMessage
      });

      if (provider === 'groq' && (errorMessage.includes('429') || errorMessage.includes('rate_limit') || errorMessage.includes('503'))) {
        activateGroqCooldown();
      }

      console.warn(`[elora-llm-client] Provider ${provider} streaming failed/skipped. Falling back to next provider...`, {
        agentName,
        error: errorMessage,
      });
    } finally {
      if (ttftTimeout) clearTimeout(ttftTimeout);
    }
  }

  console.error('[elora-llm-client] streaming failed across all providers, falling back to mock', lastError);
  const mockOutput = callMock({ agentName });
  const chunks = mockOutput.match(/.{1,4}/g) || [mockOutput];
  for (const chunk of chunks) {
    await new Promise((resolve) => setTimeout(resolve, 30));
    yield chunk;
  }
}

export async function* streamModelResponse(
  prompt: string,
  options: Partial<EloraLlmCallOptions> & { systemInstruction?: string } = {}
): AsyncGenerator<string, void, unknown> {
  const innerStream = _streamModelResponseInner(prompt, options);
  const iterator = innerStream[Symbol.asyncIterator]();
  let nextPromise: Promise<IteratorResult<string>> | null = null;
  while (true) {
    if (!nextPromise) {
      nextPromise = iterator.next();
    }
    const timeoutPromise = new Promise<{ timeout: true }>(resolve => setTimeout(() => resolve({ timeout: true }), 15000));
    const result = await Promise.race([nextPromise, timeoutPromise]);
    
    if ('timeout' in result) {
      yield '\n:ping\n\n';
      continue;
    }
    
    nextPromise = null;
    const { value, done } = result;
    if (done) break;
    yield value;
  }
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

export async function callLlmRouter(options: {
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
  useCase?: string;
  userId?: string;
}): Promise<{ content: string }> {
  const content = await callModel({
    agentName: 'assignment-quality',
    messages: options.messages,
  });
  return { content };
}

