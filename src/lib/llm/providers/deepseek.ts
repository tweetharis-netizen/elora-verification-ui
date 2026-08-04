import type { LLMResponse, ProviderCallArgs } from '../types.js';

const DEEPSEEK_URL = 'https://api.deepseek.com/chat/completions';

const readDeepSeekKey = (): string => {
  const apiKey =
    process.env.DEEPSEEK_API_KEY ||
    process.env.ELORA_DEEPSEEK_API_KEY ||
    process.env.ELORA_LLM_API_KEY;
  if (!apiKey) {
    throw new Error('[deepseek] Missing DEEPSEEK_API_KEY');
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

const normalizeDeepSeekModel = (modelInput?: string): string => {
  if (!modelInput) return 'deepseek-chat';
  const clean = modelInput.trim().toLowerCase();
  if (clean.includes('reasoner')) return 'deepseek-reasoner';
  return 'deepseek-chat';
};

export async function callDeepSeek(args: ProviderCallArgs): Promise<LLMResponse> {
  const apiKey = readDeepSeekKey();
  const isStreaming = !!args.onChunk;
  const model = normalizeDeepSeekModel(args.model);

  const response = await fetch(DEEPSEEK_URL, {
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
    if (response.status === 404 || errorPayload.includes('model_not_found')) {
       const err = new Error(`[deepseek] Model not found (${response.status}): ${errorPayload}`);
       err.name = 'LLMQuotaExceededError';
       throw err;
    }
    throw new Error(`[deepseek] Request failed (${response.status}): ${errorPayload}`);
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
      throw new Error('[deepseek] Empty streaming response content');
    }

    return {
      content: accumulatedContent,
      raw: { streamed: true },
    };
  }

  const data = await response.json();
  const content = readOpenAIContent(data);

  if (!content) {
    throw new Error('[deepseek] Empty response content');
  }

  return {
    content,
    raw: data,
  };
}
