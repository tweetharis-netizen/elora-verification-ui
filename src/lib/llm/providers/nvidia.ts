import type { LLMResponse, ProviderCallArgs } from '../types.js';

const NVIDIA_DEFAULT_BASE_URL = 'https://integrate.api.nvidia.com/v1';

const readNvidiaKey = (): string => {
  const apiKey = process.env.NVIDIA_API_KEY;
  if (!apiKey) {
    throw new Error('[nvidia] API key missing, skipping provider');
  }
  return apiKey.trim();
};

const getNvidiaUrl = (): string => {
  let baseUrl = process.env.NVIDIA_BASE_URL || NVIDIA_DEFAULT_BASE_URL;

  // Strip markdown link brackets if accidentally passed (e.g., [url](url))
  if (baseUrl.includes('[')) {
    const match = baseUrl.match(/\((https?:\/\/[^)]+)\)/) || baseUrl.match(/https?:\/\/[^\s\]]+/);
    if (match) baseUrl = match[1] || match[0];
  }

  // Strip trailing /chat/completions if already present
  baseUrl = baseUrl.replace(/\/chat\/completions\/?$/, '').replace(/\/+$/, '');

  return `${baseUrl}/chat/completions`;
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

export async function callNvidia(args: ProviderCallArgs): Promise<LLMResponse> {
  // Failsafe: throw immediately if key is missing so the router bypasses this provider cleanly
  const apiKey = readNvidiaKey();
  const isStreaming = !!args.onChunk;
  const url = getNvidiaUrl();

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: args.model,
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
  } catch (networkError) {
    throw new Error(`[nvidia] Network error: ${networkError instanceof Error ? networkError.message : String(networkError)}`);
  }

  if (!response.ok) {
    const errorPayload = await response.text().catch(() => `HTTP ${response.status}`);
    console.error(`[nvidia] Raw response status on failure: ${response.status} (${response.statusText})`, {
      status: response.status,
      statusText: response.statusText,
      url,
      model: args.model,
      errorPayload,
    });
    if (response.status === 401 || response.status === 403) {
      throw new Error(`[nvidia] Authentication failed (${response.status}): ${errorPayload}`);
    }
    if (response.status === 429) {
      throw new Error(`[nvidia] Rate limit exceeded (429): ${errorPayload}`);
    }
    if (response.status >= 500) {
      throw new Error(`[nvidia] Server error (${response.status}): ${errorPayload}`);
    }
    throw new Error(`[nvidia] Request failed (${response.status}): ${errorPayload}`);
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
          const line = buffer.slice(0, newlineIndex);
          buffer = buffer.slice(newlineIndex + 1);
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith('data: ')) continue;
          if (trimmed === 'data: [DONE]') break;

          try {
            const data = JSON.parse(trimmed.slice(6));
            const delta = data?.choices?.[0]?.delta?.content || data?.choices?.[0]?.text || '';
            if (delta && typeof delta === 'string') {
              accumulatedContent += delta;
              args.onChunk?.(delta);
            }
          } catch (_e) {
            // Ignore non-JSON SSE lines safely
          }
        }
        if (done) break;
      }
    } finally {
      reader.releaseLock();
    }

    if (!accumulatedContent.trim()) {
      throw new Error('[nvidia] Empty streaming response content: Provider returned 0 tokens');
    }

    return {
      content: accumulatedContent,
      raw: { streamed: true },
    };
  }

  const data = await response.json();
  const content = readOpenAIContent(data);

  if (!content) {
    throw new Error('[nvidia] Empty response content');
  }

  return {
    content,
    raw: data,
  };
}
