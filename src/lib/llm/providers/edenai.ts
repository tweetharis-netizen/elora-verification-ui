import type { LLMResponse, ProviderCallArgs } from '../types.js';

export const EDENAI_DEFAULT_BASE_URL = 'https://api.edenai.run/v3';
export const EDENAI_DEFAULT_MODEL = 'google/gemma-2-9b-it';
export const EDENAI_DEFAULT_PROVIDER = 'google';

export const readEdenAiKey = (): string => {
  const apiKey =
    process.env.EDENAI_API_KEY ||
    process.env.ELORA_EDENAI_API_KEY ||
    process.env.ELORA_LLM_API_KEY ||
    process.env.ELORA_LLM_EDENAI_API_KEY;

  if (!apiKey || !apiKey.trim()) {
    throw new Error('[edenai] Missing EDENAI_API_KEY');
  }
  return apiKey.trim();
};

export const getEdenAiUrl = (): string => {
  let baseUrl = process.env.EDENAI_BASE_URL || EDENAI_DEFAULT_BASE_URL;

  // Defensively strip markdown link brackets if accidentally passed (e.g. [url](url))
  if (baseUrl.includes('[')) {
    const match = baseUrl.match(/\((https?:\/\/[^)]+)\)/) || baseUrl.match(/https?:\/\/[^\s\]]+/);
    if (match) baseUrl = match[1] || match[0];
  }

  // Strip trailing /chat/completions if already present, and remove trailing slashes
  baseUrl = baseUrl.replace(/\/chat\/completions\/?$/, '').replace(/\/+$/, '');

  return `${baseUrl}/chat/completions`;
};

export const normalizeEdenAiModelAndProvider = (
  modelInput?: string,
): { model: string; provider: string; modelName: string } => {
  const envModel = process.env.EDENAI_MODEL?.trim() || process.env.ELORA_EDENAI_MODEL?.trim();
  const envProvider = process.env.EDENAI_PROVIDER?.trim() || process.env.ELORA_EDENAI_PROVIDER?.trim();

  let targetModel = EDENAI_DEFAULT_MODEL;

  if (modelInput && modelInput.trim().length > 0 && modelInput !== 'default') {
    targetModel = modelInput.trim();
  } else if (envModel && envModel.length > 0) {
    targetModel = envModel;
  }

  let subProvider = EDENAI_DEFAULT_PROVIDER;
  let modelName = targetModel;

  if (targetModel.includes('/')) {
    const parts = targetModel.split('/');
    subProvider = parts[0].trim() || EDENAI_DEFAULT_PROVIDER;
    modelName = parts.slice(1).join('/').trim();
  } else if (envProvider && envProvider.length > 0) {
    subProvider = envProvider;
    targetModel = `${subProvider}/${modelName}`;
  } else {
    targetModel = `${subProvider}/${modelName}`;
  }

  return {
    model: targetModel,
    provider: subProvider,
    modelName,
  };
};

export const readEdenAiContent = (payload: any, subProvider?: string): string => {
  // 1. Standard OpenAI-compatible format: choices[0].message.content
  const openAiContent = payload?.choices?.[0]?.message?.content;
  if (typeof openAiContent === 'string' && openAiContent.trim().length > 0) {
    return openAiContent.trim();
  }
  if (Array.isArray(openAiContent)) {
    const combined = openAiContent
      .map((part) => (typeof part?.text === 'string' ? part.text : ''))
      .join('')
      .trim();
    if (combined) return combined;
  }

  // 2. Eden AI aggregator provider map format
  if (subProvider && payload?.[subProvider]) {
    const providerData = payload[subProvider];
    if (providerData.status === 'fail') {
      const errorMsg = providerData.error?.message || providerData.error || 'Provider execution failed';
      const err = new Error(`[edenai] Aggregator sub-provider '${subProvider}' failed: ${errorMsg}`);
      err.name = 'LLMQuotaExceededError';
      throw err;
    }
    if (typeof providerData.generated_text === 'string' && providerData.generated_text.trim().length > 0) {
      return providerData.generated_text.trim();
    }
    if (Array.isArray(providerData.message) && providerData.message.length > 0) {
      const msgContent = providerData.message[0]?.content;
      if (typeof msgContent === 'string' && msgContent.trim().length > 0) {
        return msgContent.trim();
      }
    }
  }

  // 3. Fallback generic fields
  if (typeof payload?.generated_text === 'string' && payload.generated_text.trim().length > 0) {
    return payload.generated_text.trim();
  }

  return '';
};

export async function callEdenAi(args: ProviderCallArgs): Promise<LLMResponse> {
  const apiKey = readEdenAiKey();
  const isStreaming = Boolean(args.onChunk);
  const url = getEdenAiUrl();
  const { model, provider: subProvider, modelName } = normalizeEdenAiModelAndProvider(args.model);

  // Eden AI aggregator payload: format standard messages, specify target provider and sub-provider settings
  const requestBody: Record<string, unknown> = {
    model,
    providers: subProvider,
    messages: args.messages.map((message) => ({
      role: message.role,
      content: message.content,
    })),
    temperature: args.temperature ?? 0.6,
    top_p: args.topP,
    max_tokens: Math.max(args.maxTokens ?? 4096, 1024),
    stream: isStreaming,
    settings: {
      [subProvider]: modelName,
    },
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
    throw new Error(`[edenai] Network error: ${networkError instanceof Error ? networkError.message : String(networkError)}`);
  }

  if (!response.ok) {
    const errorBody = await response.text().catch(() => `HTTP ${response.status}`);

    // Tag quota / rate limit errors for immediate smart fallback failover
    if (
      response.status === 429 ||
      /rate.?limit|quota|too many requests|resource_exhausted|credit/i.test(errorBody)
    ) {
      const err = new Error(`[edenai] Rate limit hit (${response.status}): ${errorBody}`);
      err.name = 'LLMQuotaExceededError';
      throw err;
    }

    if (
      response.status === 404 ||
      response.status === 400 ||
      /model.?not.?found|does.?not.?exist|unsupported.?model|provider.?not.?found/i.test(errorBody)
    ) {
      const err = new Error(`[edenai] Model/provider unavailable (${response.status}): ${errorBody}`);
      err.name = 'LLMQuotaExceededError';
      throw err;
    }

    throw new Error(`[edenai] Request failed (${response.status}): ${errorBody}`);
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

        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith(':')) continue;

          if (trimmed.startsWith('data:')) {
            const dataStr = trimmed.slice(5).trim();
            if (dataStr === '[DONE]') {
              continue;
            }

            try {
              const parsed = JSON.parse(dataStr);
              let deltaContent = '';

              if (parsed?.choices?.[0]?.delta?.content) {
                deltaContent = parsed.choices[0].delta.content;
              } else if (typeof parsed?.choices?.[0]?.text === 'string') {
                deltaContent = parsed.choices[0].text;
              } else if (parsed?.[subProvider]?.generated_text) {
                deltaContent = parsed[subProvider].generated_text;
              }

              if (deltaContent) {
                accumulatedContent += deltaContent;
                if (args.onChunk) {
                  args.onChunk(deltaContent);
                }
              }
            } catch {
              // Ignore non-JSON keepalive or fragmented data lines
            }
          }
        }

        if (done) break;
      }
    } finally {
      reader.releaseLock();
    }

    if (!accumulatedContent.trim()) {
      throw new Error('[edenai] Empty response stream');
    }

    return {
      content: accumulatedContent.trim(),
      provider: 'edenai',
      model,
      raw: { streamed: true, model, provider: subProvider },
    };
  }

  const data = await response.json();
  const content = readEdenAiContent(data, subProvider);

  if (!content) {
    throw new Error('[edenai] Empty response content');
  }

  return {
    content,
    provider: 'edenai',
    model,
    raw: data,
  };
}
