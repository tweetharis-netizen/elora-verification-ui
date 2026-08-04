import type { LLMResponse, ProviderCallArgs } from '../types.js';

const SAMBANOVA_URL = 'https://api.sambanova.ai/v1/chat/completions';

const readSambaNovaKey = (): string => {
  const apiKey =
    process.env.SAMBANOVA_API_KEY ||
    process.env.ELORA_SAMBANOVA_API_KEY ||
    process.env.ELORA_LLM_API_KEY;
  if (!apiKey) {
    throw new Error('[sambanova] Missing SAMBANOVA_API_KEY');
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

export async function callSambaNova(args: ProviderCallArgs): Promise<LLMResponse> {
  const apiKey = readSambaNovaKey();
  const isStreaming = !!args.onChunk;

  const response = await fetch(SAMBANOVA_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: args.model || 'Meta-Llama-3.3-70B-Instruct',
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
    throw new Error(`[sambanova] Request failed (${response.status}): ${errorPayload}`);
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
      throw new Error('[sambanova] Empty streaming response content');
    }

    return {
      content: accumulatedContent,
      raw: { streamed: true },
    };
  }

  const data = await response.json();
  const content = readOpenAIContent(data);

  if (!content) {
    throw new Error('[sambanova] Empty response content');
  }

  return {
    content,
    raw: data,
  };
}
