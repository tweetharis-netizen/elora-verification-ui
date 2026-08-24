import type { LLMResponse, ProviderCallArgs, LLMMessage } from '../types.js';
import { TOOL_REGISTRY_SCHEMAS, executeTool } from '../tools.js';

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';

export class LLMQuotaExceededError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LLMQuotaExceededError';
  }
}

type GeminiRole = 'user' | 'model' | 'function';

interface GeminiContent {
  role: GeminiRole;
  parts: Array<{ text?: string; functionCall?: any; functionResponse?: any }>;
}

const readGeminiKey = (): string => {
  const apiKey =
    process.env.GEMINI_API_KEY ||
    process.env.ELORA_GEMINI_API_KEY ||
    process.env.ELORA_LLM_API_KEY ||
    process.env.ELORA_LLM_GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('[gemini] Missing GEMINI_API_KEY');
  }
  return apiKey.trim();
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

const normalizeGeminiTools = (toolsInput: any[]): any[] => {
  const declarations: any[] = [];

  for (const item of toolsInput) {
    if (!item) continue;
    if (Array.isArray(item.functionDeclarations)) {
      declarations.push(...item.functionDeclarations);
    } else if (item.type === 'function' && item.function) {
      declarations.push({
        name: item.function.name,
        description: item.function.description,
        parameters: item.function.parameters,
      });
    } else if (item.name) {
      declarations.push({
        name: item.name,
        description: item.description,
        parameters: item.parameters,
      });
    }
  }

  return declarations.length > 0 ? [{ functionDeclarations: declarations }] : [];
};

export async function callGemini(args: ProviderCallArgs): Promise<LLMResponse> {
  const apiKey = readGeminiKey();
  const isStreaming = !!args.onChunk;

  let tools: any[] | undefined = undefined;
  if (args.tools && Array.isArray(args.tools) && args.tools.length > 0) {
    const normalized = normalizeGeminiTools(args.tools);
    if (normalized.length > 0) {
      tools = normalized;
    }
  }

  let currentMessages = [...args.messages];
  let iteration = 0;
  const maxIterations = 3;
  const allToolCalls: any[] = [];

  while (iteration < maxIterations) {
    iteration++;
    const endpoint = isStreaming 
      ? `${GEMINI_BASE_URL}/${args.model}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`
      : `${GEMINI_BASE_URL}/${args.model}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const contents = toGeminiContents(currentMessages);
    const systemInstruction = extractSystemInstruction(currentMessages);

    // Ensure conversation doesn't start with model turn
    const safeContents: GeminiContent[] = contents.length === 0 || contents[0].role !== 'user'
      ? [{ role: 'user', parts: [{ text: '(start)' }] }, ...contents]
      : contents;

    const isJsonRequested = args.responseMimeType === 'application/json';
    const hasTools = !isJsonRequested && Array.isArray(tools) && tools.length > 0;

    const requestBody: Record<string, unknown> = {
      contents: safeContents,
      ...(hasTools ? {
        tools: tools,
        toolConfig: {
          functionCallingConfig: {
            mode: 'AUTO'
          }
        }
      } : {}),
      generationConfig: {
        temperature: args.temperature ?? 0.6,
        topP: args.topP,
        maxOutputTokens: Math.max(args.maxTokens ?? 4096, 4096),
        ...(isJsonRequested && { responseMimeType: "application/json" }),
        ...(args.thinkingBudget !== undefined && { 
          thinkingConfig: {
            thinkingBudget: args.thinkingBudget
          }
        })
      },
    };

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
      const lowerPayload = errorPayload.toLowerCase();
      if (
        response.status === 429 ||
        lowerPayload.includes('quotafailure') ||
        lowerPayload.includes('resource_exhausted') ||
        lowerPayload.includes('rate-limits') ||
        lowerPayload.includes('rate limit') ||
        lowerPayload.includes('quota') ||
        lowerPayload.includes('quotametric')
      ) {
        throw new LLMQuotaExceededError(`[gemini] Quota/Rate-limit exceeded: ${errorPayload}`);
      }
      throw new Error(`[gemini] Request failed (${response.status}): ${errorPayload}`);
    }

    if (isStreaming && response.body) {
      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let accumulatedContent = "";
      let buffer = "";
      let toolCallDetected: any = null;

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
                  const parts = data?.candidates?.[0]?.content?.parts;
                  if (parts && parts[0]) {
                     if (parts[0].functionCall) {
                        toolCallDetected = parts[0].functionCall;
                        break;
                     }
                     if (parts[0].text) {
                        accumulatedContent += parts[0].text;
                        args.onChunk?.(parts[0].text);
                     }
                  }
               } catch (e) {
                  // Ignore partial JSON
               }
            }
          }
          if (toolCallDetected || done) break;
        }
      } finally {
        reader.releaseLock();
      }

      if (toolCallDetected) {
         allToolCalls.push({ functionCall: toolCallDetected });
         const toolResponse = await executeTool(toolCallDetected.name, toolCallDetected.args || {});
         currentMessages.push({ role: 'assistant', content: '', toolCalls: [{ functionCall: toolCallDetected }] });
         currentMessages.push({ role: 'function', name: toolCallDetected.name, content: JSON.stringify(toolResponse) });
         continue;
      }

      return {
        content: accumulatedContent,
        toolCalls: allToolCalls,
        raw: {},
      };
    }

    const data = await response.json();
    const content = readGeminiContent(data);
    const toolCalls = extractToolCalls(data);

    if (toolCalls && toolCalls.length > 0) {
       const tc = toolCalls[0].functionCall;
       allToolCalls.push({ functionCall: tc });
       const toolResponse = await executeTool(tc.name, tc.args || {});
       currentMessages.push({ role: 'assistant', content: '', toolCalls: [{ functionCall: tc }] });
       currentMessages.push({ role: 'function', name: tc.name, content: JSON.stringify(toolResponse) });
       continue;
    }

    if (!content && (!toolCalls || toolCalls.length === 0)) {
      throw new Error('[gemini] Empty response content');
    }

    return {
      content,
      toolCalls: allToolCalls.length > 0 ? allToolCalls : toolCalls,
      raw: data,
    };
  }

  throw new Error('[gemini] Max iterations reached during tool execution');
}
