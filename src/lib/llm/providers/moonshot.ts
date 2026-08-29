import type { LLMResponse, ProviderCallArgs } from '../types.js';

// Moonshot AI (Kimi) — OpenAI-compatible endpoint
const MOONSHOT_URL = 'https://api.moonshot.ai/v1/chat/completions';

/**
 * Model catalogue:
 *  - kimi-k3              → frontier reasoning; best for analysis, coding, deep Q&A
 *  - kimi-k2.7-code       → optimised for code generation and review
 *  - moonshot-v1-200k     → 200 k-token context window; ideal for large-doc ingestion
 */
export const MOONSHOT_MODELS = {
  /** Frontier reasoning model */
  reasoning: 'kimi-k3',
  /** Code-optimised model */
  coding: 'kimi-k2.7-code',
  /** Massive-context ingestion model (200 k token window) */
  largeContext: 'moonshot-v1-200k',
} as const;

export type MoonshotModelId = (typeof MOONSHOT_MODELS)[keyof typeof MOONSHOT_MODELS];

const readMoonshotKey = (): string => {
  const apiKey = process.env.MOONSHOT_API_KEY;
  if (!apiKey) {
    throw new Error('[moonshot] Missing MOONSHOT_API_KEY');
  }
  return apiKey.trim();
};

const readOpenAIContent = (payload: any): string => {
  const content = payload?.choices?.[0]?.message?.content;
  if (typeof content === 'string') {
    return content.trim();
  }

  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part?.text === 'string' ? part.text : ''))
      .join('')
      .trim();
  }

  return '';
};

/**
 * Normalises an arbitrary model identifier to a valid Moonshot model name.
 * Falls back to `kimi-k3` for unknown inputs.
 */
export const normalizeMoonshotModel = (modelInput?: string): MoonshotModelId => {
  if (!modelInput) return MOONSHOT_MODELS.reasoning;
  const clean = modelInput.trim().toLowerCase();

  if (clean === 'moonshot-v1-200k' || clean.includes('200k') || clean.includes('large-context')) {
    return MOONSHOT_MODELS.largeContext;
  }
  if (clean === 'kimi-k2.7-code' || clean.includes('code')) {
    return MOONSHOT_MODELS.coding;
  }
  if (clean === 'kimi-k3' || clean.includes('k3') || clean.includes('reasoning')) {
    return MOONSHOT_MODELS.reasoning;
  }

  return MOONSHOT_MODELS.reasoning;
};

export async function callMoonshot(args: ProviderCallArgs): Promise<LLMResponse> {
  const apiKey = readMoonshotKey();
  const model = normalizeMoonshotModel(args.model);
  const isStreaming = !!args.onChunk;

  const response = await fetch(MOONSHOT_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: args.messages.map((message) => ({
        role: message.role,
        content: message.content,
      })),
      temperature: args.temperature ?? 0.6,
      top_p: args.topP,
      max_tokens: args.maxTokens ?? 4096,
      stream: isStreaming,
    }),
  });

  if (!response.ok) {
    const errorPayload = await response.text();

    // Surface rate-limit errors as LLMQuotaExceededError so the router can
    // recognise them and trigger a fallback immediately.
    if (response.status === 429 || /rate.?limit|quota|too many requests/i.test(errorPayload)) {
      const err = new Error(`[moonshot] Rate limit hit (${response.status}): ${errorPayload}`);
      err.name = 'LLMQuotaExceededError';
      throw err;
    }

    throw new Error(`[moonshot] Request failed (${response.status}): ${errorPayload}`);
  }

  if (isStreaming && response.body) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let accumulatedContent = '';
    let buffer = '';

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (value) {
          buffer += decoder.decode(value, { stream: !done });
        } else if (done) {
          buffer += decoder.decode();
        }

        if (done && buffer.trim().length > 0 && !buffer.endsWith('\n')) {
          buffer += '\n';
        }

        let newlineIndex;
        while ((newlineIndex = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, newlineIndex).trim();
          buffer = buffer.slice(newlineIndex + 1);
          if (line.startsWith('data: ') && line !== 'data: [DONE]') {
            try {
              const data = JSON.parse(line.slice(6));
              const delta = data?.choices?.[0]?.delta?.content;
              if (delta && typeof delta === 'string') {
                accumulatedContent += delta;
                args.onChunk?.(delta);
              }
            } catch (e) {
              // Ignore partial or invalid JSON
            }
          }
        }
        if (done) break;
      }
    } finally {
      reader.releaseLock();
    }

    if (!accumulatedContent) {
      throw new Error('[moonshot] Empty streaming response content');
    }

    return {
      content: accumulatedContent,
      raw: { streamed: true },
    };
  }

  const data = await response.json();
  const content = readOpenAIContent(data);

  if (!content) {
    throw new Error('[moonshot] Empty response content');
  }

  return {
    content,
    raw: data,
  };
}
