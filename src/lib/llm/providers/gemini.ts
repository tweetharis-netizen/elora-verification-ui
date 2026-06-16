import type { LLMResponse, ProviderCallArgs, LLMMessage } from '../types.js';

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';

type GeminiRole = 'user' | 'model' | 'function';

interface GeminiContent {
  role: GeminiRole;
  parts: Array<{ text?: string; functionCall?: any; functionResponse?: any }>;
}

const readGeminiKey = (): string => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('[gemini] Missing GEMINI_API_KEY');
  }
  return apiKey;
};

const toGeminiRole = (role: LLMMessage['role']): GeminiRole => {
  if (role === 'function') return 'function';
  return role === 'assistant' ? 'model' : 'user';
};

const toGeminiContents = (messages: LLMMessage[]): GeminiContent[] => {
  return messages
    .filter((message) => message.role !== 'system')
    .map((message) => {
      if (message.role === 'function') {
        let parsedContent = message.content;
        try {
          parsedContent = JSON.parse(message.content);
        } catch {
          // ignore
        }
        return {
          role: 'function',
          parts: [{ functionResponse: { name: message.name, response: { content: parsedContent } } }]
        };
      }
      if (message.role === 'assistant' && message.toolCalls && message.toolCalls.length > 0) {
        return {
          role: 'model',
          parts: message.toolCalls.map(tc => ({ functionCall: tc.functionCall }))
        };
      }
      return {
        role: toGeminiRole(message.role),
        parts: [{ text: message.content || ' ' }],
      };
    });
};

const extractSystemInstruction = (messages: LLMMessage[]): string | undefined => {
  const parts = messages
    .filter((message) => message.role === 'system')
    .map((message) => message.content.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts.join('\n\n') : undefined;
};

const readGeminiContent = (payload: any): string => {
  const parts = payload?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) {
    return '';
  }

  return parts
    .map((part) => (typeof part?.text === 'string' ? part.text : ''))
    .join('')
    .trim();
};

const extractToolCalls = (payload: any): any[] | undefined => {
  const parts = payload?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return undefined;
  
  const functionCalls = parts.filter((part) => !!part.functionCall).map((part) => part.functionCall);
  if (functionCalls.length > 0) {
    return functionCalls.map(fc => ({ functionCall: fc }));
  }
  return undefined;
};

export async function callGemini(args: ProviderCallArgs): Promise<LLMResponse> {
  const apiKey = readGeminiKey();
  const endpoint = `${GEMINI_BASE_URL}/${args.model}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const contents = toGeminiContents(args.messages);
  const systemInstruction = extractSystemInstruction(args.messages);

  // Ensure conversation doesn't start with model turn
  const safeContents: GeminiContent[] = contents.length === 0 || contents[0].role !== 'user'
    ? [{ role: 'user', parts: [{ text: '(start)' }] }, ...contents]
    : contents;

  const requestBody: Record<string, unknown> = {
    contents: safeContents,
    generationConfig: {
      temperature: args.temperature,
      maxOutputTokens: args.maxTokens,
    },
  };

  if (args.tools) {
    requestBody.tools = args.tools;
  }

  // Use the dedicated systemInstruction field (Gemini API v1beta best practice)
  if (systemInstruction) {
    requestBody.systemInstruction = {
      parts: [{ text: systemInstruction }],
    };
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(requestBody),
  });

  if (!response.ok) {
    const errorPayload = await response.text();
    throw new Error(`[gemini] Request failed (${response.status}): ${errorPayload}`);
  }

  const data = await response.json();
  const content = readGeminiContent(data);
  const toolCalls = extractToolCalls(data);

  if (!content && !toolCalls) {
    throw new Error('[gemini] Empty response content');
  }

  return {
    content,
    toolCalls,
    raw: data,
  };
}
