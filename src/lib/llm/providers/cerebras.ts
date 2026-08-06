import type { LLMResponse, ProviderCallArgs } from '../types.js';

const CEREBRAS_URL = 'https://api.cerebras.ai/v1/chat/completions';

const readCerebrasKey = (): string => {
  const apiKey =
    process.env.CEREBRAS_API_KEY ||
    process.env.ELORA_CEREBRAS_API_KEY ||
    process.env.ELORA_LLM_API_KEY;
  if (!apiKey) {
    throw new Error('[cerebras] Missing CEREBRAS_API_KEY');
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

const normalizeCerebrasModel = (modelInput?: string): string => {
  const envModel = process.env.CEREBRAS_MODEL || process.env.ELORA_CEREBRAS_MODEL;
  const input = modelInput || envModel || 'llama-3.3-70b';
  const clean = input.trim();
  const lower = clean.toLowerCase();
  if (lower === 'llama-3.1-8b' || lower === 'llama3.1-8b' || lower === '8b') return 'llama3.1-8b';
  if (lower.includes('8b')) return 'llama3.1-8b';
  if (lower.includes('3.3') || lower.includes('llama-3.3') || lower.includes('70b') || lower.includes('3.1-70b') || lower === 'llama3.1-70b') return 'llama-3.3-70b';
  return clean || 'llama-3.3-70b';
};

export async function callCerebras(args: ProviderCallArgs): Promise<LLMResponse> {
  const apiKey = readCerebrasKey();
  const isStreaming = !!args.onChunk;
  const model = normalizeCerebrasModel(args.model);

  const response = await fetch(CEREBRAS_URL, {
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
      max_tokens: Math.max(args.maxTokens ?? 4096, 4096),
      stream: isStreaming,
    }),
  });

  if (!response.ok) {
    const errorPayload = await response.text();
    if (
      response.status === 404 ||
      response.status === 400 ||
      errorPayload.includes('model_not_found') ||
      errorPayload.includes('does_not_exist') ||
      errorPayload.includes('decommissioned') ||
      errorPayload.includes('unauthorized')
    ) {
       const err = new Error(`[cerebras] Model not found or unavailable (${response.status}): ${errorPayload}`);
       err.name = 'LLMQuotaExceededError';
       throw err;
    }
    throw new Error(`[cerebras] Request failed (${response.status}): ${errorPayload}`);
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
      throw new Error('[cerebras] Empty streaming response content');
    }

    return {
      content: accumulatedContent,
      raw: { streamed: true },
    };
  }

  const data = await response.json();
  const content = readOpenAIContent(data);

  if (!content) {
    throw new Error('[cerebras] Empty response content');
  }

  return {
    content,
    raw: data,
  };
}
