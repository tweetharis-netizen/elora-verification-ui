import type { LLMResponse, ProviderCallArgs } from '../types.js';

export const PLUGSKY_DEFAULT_BASE_URL = 'https://api.plugsky.com/v1';
export const PLUGSKY_DEFAULT_MODEL = 'plugsky-pro';

const readPlugskyKey = (): string => {
  const apiKey =
    process.env.PLUGSKY_API_KEY ||
    process.env.ELORA_PLUGSKY_API_KEY ||
    process.env.ELORA_LLM_API_KEY ||
    process.env.ELORA_LLM_PLUGSKY_API_KEY;

  if (!apiKey || !apiKey.trim()) {
    throw new Error('[plugsky] Missing PLUGSKY_API_KEY');
  }
  return apiKey.trim();
};

export const getPlugskyUrl = (): string => {
  let baseUrl = process.env.PLUGSKY_BASE_URL || PLUGSKY_DEFAULT_BASE_URL;

  // Defensively strip markdown link brackets if accidentally passed (e.g. [url](url))
  if (baseUrl.includes('[')) {
    const match = baseUrl.match(/\((https?:\/\/[^)]+)\)/) || baseUrl.match(/https?:\/\/[^\s\]]+/);
    if (match) baseUrl = match[1] || match[0];
  }

  // Strip trailing /chat/completions if already present, and remove trailing slashes
  baseUrl = baseUrl.replace(/\/chat\/completions\/?$/, '').replace(/\/+$/, '');

  return `${baseUrl}/chat/completions`;
};

export const normalizePlugskyModel = (modelInput?: string): string => {
  const envModel = process.env.PLUGSKY_MODEL || process.env.ELORA_PLUGSKY_MODEL;
  if (modelInput && modelInput.trim().length > 0 && modelInput !== 'default') {
    return modelInput.trim();
  }
  if (envModel && envModel.trim().length > 0) {
    return envModel.trim();
  }
  return PLUGSKY_DEFAULT_MODEL;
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

export async function callPlugsky(args: ProviderCallArgs): Promise<LLMResponse> {
  const apiKey = readPlugskyKey();
  const isStreaming = Boolean(args.onChunk);
  const url = getPlugskyUrl();
  const model = normalizePlugskyModel(args.model);

  const requestBody: Record<string, unknown> = {
    model,
    messages: args.messages.map((message) => ({
      role: message.role,
      content: message.content,
    })),
    temperature: args.temperature ?? 0.6,
    top_p: args.topP,
    max_tokens: Math.max(args.maxTokens ?? 4096, 1024),
    stream: isStreaming,
  };

  if (args.responseMimeType === 'application/json') {
    requestBody.response_format = { type: 'json_object' };
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(requestBody),
    });
  } catch (networkError) {
    throw new Error(`[plugsky] Network error: ${networkError instanceof Error ? networkError.message : String(networkError)}`);
  }

  if (!response.ok) {
    const errorBody = await response.text().catch(() => `HTTP ${response.status}`);
    
    // Tag quota / rate limit errors for immediate smart fallback failover
    if (
      response.status === 429 ||
      /rate.?limit|quota|too many requests|resource_exhausted/i.test(errorBody)
    ) {
      const err = new Error(`[plugsky] Rate limit hit (${response.status}): ${errorBody}`);
      err.name = 'LLMQuotaExceededError';
      throw err;
    }

    if (
      response.status === 404 ||
      response.status === 400 ||
      /model.?not.?found|does.?not.?exist|unsupported.?model/i.test(errorBody)
    ) {
      const err = new Error(`[plugsky] Model unavailable (${response.status}): ${errorBody}`);
      err.name = 'LLMQuotaExceededError';
      throw err;
    }

    throw new Error(`[plugsky] Request failed (${response.status}): ${errorBody}`);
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

        let newlineIndex: number;
        while ((newlineIndex = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, newlineIndex).trim();
          buffer = buffer.slice(newlineIndex + 1);

          if (!line || !line.startsWith('data: ')) continue;
          if (line === 'data: [DONE]') break;

          try {
            const data = JSON.parse(line.slice(6));
            const delta = data?.choices?.[0]?.delta?.content || data?.choices?.[0]?.text;
            if (delta && typeof delta === 'string') {
              accumulatedContent += delta;
              args.onChunk?.(delta);
            }
          } catch (_e) {
            // Safely ignore partial JSON frames in SSE stream
          }
        }

        if (done) break;
      }
    } finally {
      reader.releaseLock();
    }

    if (!accumulatedContent.trim()) {
      throw new Error('[plugsky] Empty streaming response content');
    }

    return {
      content: accumulatedContent,
      provider: 'plugsky',
      model,
      raw: { streamed: true },
    };
  }

  const data = await response.json();
  const content = readOpenAIContent(data);

  if (!content) {
    throw new Error('[plugsky] Empty response content');
  }

  return {
    content,
    provider: 'plugsky',
    model,
    raw: data,
  };
}
