import { EloraTelemetry } from '../metrics/telemetry.js';
import { ROLE_BUDGET_LIMITS } from '../../src/lib/llm/config.js';
import type { UserRole } from '../../src/lib/llm/types.js';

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
  | 'prism-quest-generator';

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
};

type EloraLlmProvider = 'openai' | 'openrouter' | 'gemini' | 'mock';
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

const REQUEST_TIMEOUT_MS = 18000;

const AGENT_DEFAULTS: Record<EloraAgentName, AgentModelDefaults> = {
  'assignment-objectives': {
    temperature: 0.5,
    maxTokens: 512,
  },
  'assignment-tasks': {
    temperature: 0.45,
    maxTokens: 700,
  },
  'assignment-quality': {
    temperature: 0.3,
    maxTokens: 450,
  },
  'wizard-copilot': {
    temperature: 0.35,
    maxTokens: 1400,
  },
  'semantic-router': {
    temperature: 0.1,
    maxTokens: 150,
  },
  'daily-synthesis': {
    temperature: 0.2,
    maxTokens: 800,
  },
  'teacher-intervention': {
    temperature: 0.7,
    maxTokens: 300,
  },
  'prism-quest-generator': {
    temperature: 0.6,
    maxTokens: 1500,
  },
};

const normalizeProvider = (): string => (process.env.ELORA_LLM_PROVIDER || '').trim().toLowerCase();

const toRealProvider = (value: string): RealEloraLlmProvider | undefined => {
  if (value === 'openai') return 'openai';
  if (value === 'openrouter') return 'openrouter';
  if (value === 'gemini') return 'gemini';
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

const resolveApiKey = (provider: RealEloraLlmProvider): string => {
  const common = process.env.ELORA_LLM_API_KEY?.trim();
  if (common) return common;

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

  return (
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.ELORA_GEMINI_API_KEY?.trim() ||
    process.env.ELORA_LLM_GEMINI_API_KEY?.trim() ||
    ''
  );
};

const resolveOpenAiCompatibleBaseUrl = (provider: 'openai' | 'openrouter'): string => {
  const customBaseUrl = process.env.ELORA_LLM_BASE_URL?.trim();
  if (customBaseUrl) return customBaseUrl;

  return provider === 'openrouter' ? 'https://openrouter.ai/api/v1' : 'https://api.openai.com/v1';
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

const callOpenAiCompatible = async ({
  provider,
  model,
  apiKey,
  messages,
  temperature,
  maxTokens,
}: {
  provider: 'openai' | 'openrouter';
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
        messages,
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
}: {
  model: string;
  apiKey: string;
  messages: Array<{ role: EloraMessageRole; content: string }>;
  temperature: number;
  maxTokens: number;
}): Promise<string> => {
  const baseUrl = resolveGeminiBaseUrl();
  const endpoint = `${baseUrl.replace(/\/$/, '')}/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const systemText = messages
    .filter((message) => message.role === 'system')
    .map((message) => message.content.trim())
    .filter(Boolean)
    .join('\n\n');

  const userTurns = messages
    .filter((message) => message.role !== 'system')
    .map((message) => ({
      role: message.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: message.content }],
    }));

  const contents = systemText
    ? [{ role: 'user', parts: [{ text: `System instruction:\n${systemText}` }] }, ...userTurns]
    : userTurns;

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

  return '{}';
};

export async function callModel(options: EloraLlmCallOptions): Promise<string> {
  const maxAttempts = (options.retries ?? 1) + 1;
  let lastError: unknown;
  const startTime = Date.now();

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
        // Wait before retry
        await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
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
  if (!rawProvider || rawProvider === 'mock') {
    return callMock({ agentName: options.agentName });
  }

  const provider = toRealProvider(rawProvider);
  if (!provider) {
    console.warn('[elora-llm-client] unknown provider, using mock', {
      provider: rawProvider,
      agentName: options.agentName,
    });
    return callMock({ agentName: options.agentName });
  }

  const model = resolveModel({ agentName: options.agentName, complexity: options.complexity });
  const apiKey = resolveApiKey(provider);
  const missing: string[] = [];
  if (!apiKey) missing.push('apiKey');
  if (!model) missing.push('model');

  if (missing.length > 0) {
    console.warn('[elora-llm-client] missing provider config, using mock', {
      provider,
      agentName: options.agentName,
      missing,
    });
    return callMock({ agentName: options.agentName });
  }

  try {
    if (provider === 'gemini') {
      return await callGemini({ model, apiKey, messages, temperature, maxTokens });
    }

    return await callOpenAiCompatible({ provider, model, apiKey, messages, temperature, maxTokens });
  } catch (error) {
    if (error instanceof EloraLlmClientError) {
      console.error('[elora-llm-client] provider call failed', {
        provider,
        agentName: options.agentName,
        code: error.code,
        message: error.message,
      });
      throw error;
    }

    console.error('[elora-llm-client] unexpected provider error', {
      provider,
      agentName: options.agentName,
      message: error instanceof Error ? error.message : String(error),
    });
    throw new EloraLlmClientError(`[${provider}] unexpected provider error`, 'PROVIDER');
  }
}

export async function* streamModelResponse(
  prompt: string,
  options: Partial<EloraLlmCallOptions> & { systemInstruction?: string } = {}
): AsyncGenerator<string, void, unknown> {
  const agentName = options.agentName || 'wizard-copilot';
  const defaults = AGENT_DEFAULTS[agentName];
  const temperature = options.temperature ?? defaults.temperature;
  const maxTokens = options.maxTokens ?? defaults.maxTokens;
  const rawProvider = normalizeProvider();

  if (!rawProvider || rawProvider === 'mock') {
    const mockOutput = callMock({ agentName });
    const chunks = mockOutput.match(/.{1,4}/g) || [mockOutput];
    for (const chunk of chunks) {
      await new Promise((resolve) => setTimeout(resolve, 30));
      yield chunk;
    }
    return;
  }

  const provider = toRealProvider(rawProvider);
  if (!provider) {
    const mockOutput = callMock({ agentName });
    const chunks = mockOutput.match(/.{1,4}/g) || [mockOutput];
    for (const chunk of chunks) {
      await new Promise((resolve) => setTimeout(resolve, 30));
      yield chunk;
    }
    return;
  }

  const model = resolveModel({ agentName, complexity: options.complexity });
  const apiKey = resolveApiKey(provider);

  if (!apiKey || !model) {
    const mockOutput = callMock({ agentName });
    const chunks = mockOutput.match(/.{1,4}/g) || [mockOutput];
    for (const chunk of chunks) {
      await new Promise((resolve) => setTimeout(resolve, 30));
      yield chunk;
    }
    return;
  }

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
      const sysMsgIndex = messages.findIndex(m => m.role === 'system');
      if (sysMsgIndex >= 0) {
        messages[sysMsgIndex].content = classContextStr + '\n\n' + messages[sysMsgIndex].content;
      } else {
        messages.unshift({ role: 'system' as const, content: classContextStr });
      }
    }
  }

  messages.push({ role: 'user' as const, content: prompt });

  try {
    if (provider === 'gemini') {
      const baseUrl = resolveGeminiBaseUrl();
      const endpoint = `${baseUrl.replace(/\/$/, '')}/${model}:streamGenerateContent?key=${encodeURIComponent(apiKey)}`;

      const systemText = messages
        .filter((message) => message.role === 'system')
        .map((message) => message.content.trim())
        .filter(Boolean)
        .join('\n\n');

      const userTurns = messages
        .filter((message) => message.role !== 'system')
        .map((message) => ({
          role: message.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: message.content }],
        }));

      const contents = systemText
        ? [{ role: 'user', parts: [{ text: `System instruction:\n${systemText}` }] }, ...userTurns]
        : userTurns;

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents,
          generationConfig: {
            temperature,
            maxOutputTokens: maxTokens,
          },
        }),
      });

      if (!response.ok) {
        throw new Error(`[gemini] stream request failed (${response.status})`);
      }

      const reader = response.body;
      if (!reader) return;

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
    } else {
      // OpenAI / OpenRouter streaming
      const baseUrl = resolveOpenAiCompatibleBaseUrl(provider);
      const response = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages,
          temperature,
          max_tokens: maxTokens,
          stream: true,
        }),
      });

      if (!response.ok) {
        throw new Error(`[${provider}] stream request failed (${response.status})`);
      }

      const reader = response.body;
      if (!reader) return;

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
              yield token;
            }
          } catch {
            // Ignore incomplete JSON
          }
        }
      }
    }
  } catch (error) {
    console.error(`[elora-llm-client] streaming failed, falling back to mock`, error);
    const mockOutput = callMock({ agentName });
    const chunks = mockOutput.match(/.{1,4}/g) || [mockOutput];
    for (const chunk of chunks) {
      await new Promise((resolve) => setTimeout(resolve, 30));
      yield chunk;
    }
  }
}
