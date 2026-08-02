import type { LLMResponse, ProviderCallArgs } from '../types.js';

const ZAI_URL = 'https://api.z.ai/api/paas/v4/chat/completions';

const readZaiKey = (): string => {
  const apiKey =
    process.env.ZAI_API_KEY ||
    process.env.ELORA_ZAI_API_KEY ||
    process.env.ELORA_LLM_API_KEY;
  if (!apiKey) {
    throw new Error('[zai] Missing ZAI_API_KEY');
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

const normalizeZaiModel = (modelInput?: string): string => {
  if (!modelInput) return 'glm-5.2';
  const clean = modelInput.trim().toLowerCase();
  if (clean.includes('flash') || clean.includes('4.7')) return 'glm-4.7-flash';
  return 'glm-5.2';
};

export async function callZai(args: ProviderCallArgs): Promise<LLMResponse> {
  const apiKey = readZaiKey();
  const isStreaming = !!args.onChunk;
  const model = normalizeZaiModel(args.model);

  const response = await fetch(ZAI_URL, {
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
      temperature: args.temperature,
      top_p: args.topP,
      max_tokens: args.maxTokens,
      stream: isStreaming,
    }),
  });

  if (!response.ok) {
    const errorPayload = await response.text();
    if (response.status === 404 || errorPayload.includes('model_not_found')) {
       const err = new Error(`[zai] Model not found (${response.status}): ${errorPayload}`);
       err.name = 'LLMQuotaExceededError';
       throw err;
    }
    throw new Error(`[zai] Request failed (${response.status}): ${errorPayload}`);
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
      throw new Error('[zai] Empty streaming response content');
    }

    return {
      content: accumulatedContent,
      raw: { streamed: true },
    };
  }

  const data = await response.json();
  const content = readOpenAIContent(data);

  if (!content) {
    throw new Error('[zai] Empty response content');
  }

  return {
    content,
    raw: data,
  };
}
