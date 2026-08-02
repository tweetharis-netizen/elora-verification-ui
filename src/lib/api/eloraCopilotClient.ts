import { getAuthHeaders, API_BASE } from '../../services/dataService';
import { DEFAULT_LLM_TIMEOUT_MS, ARTIFACT_CANVAS_TIMEOUT_MS } from '../llm/config.js';
import type {
  CopilotFeedbackPayload,
  CopilotFeedbackRating,
  CopilotFeedbackReason,
  LLMMessage,
  UseCase,
  UserRole,
} from '../llm/types';

export async function callEloraCopilot(params: {
  role: UserRole;
  useCase: UseCase;
  messages: LLMMessage[];
  userId?: string;
  context?: Record<string, any>;
  onChunk?: (text: string) => void;
  onComplete?: (text: string) => void;
  onTelemetry?: (telemetry: any) => void;
  temperature?: number;
}): Promise<string> {
  let authHeaders: Record<string, string> = {};
  try {
    authHeaders = getAuthHeaders();
  } catch (err) {
    // Graceful fallback for Pitch Bypass users without strict dataService session
  }
  
  // Find Supabase token if not already in headers
  if (!authHeaders['Authorization'] && typeof localStorage !== 'undefined') {
    let fallbackToken = localStorage.getItem('token') || localStorage.getItem('auth_token');
    if (!fallbackToken) {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('sb-') && key.endsWith('-auth-token')) {
          try {
            const val = JSON.parse(localStorage.getItem(key) || '{}');
            fallbackToken = val?.access_token;
            break;
          } catch (e) {}
        }
      }
    }
    if (fallbackToken) {
      authHeaders['Authorization'] = `Bearer ${fallbackToken}`;
    }
  }

  const { onChunk, onTelemetry, messages, ...restParams } = params;

  const MAX_HISTORY = 10;
  const payloadMessages = messages.length > MAX_HISTORY 
    ? [messages[0], ...messages.slice(-(MAX_HISTORY - 1))] 
    : messages;

  const FAILSAFE_TIMEOUT_MS = 90000;
  const controller = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, FAILSAFE_TIMEOUT_MS);

  try {
    let response: Response;
    try {
      response = await fetch(`${API_BASE}/llm/${params.useCase}`, {
        method: 'POST',
        headers: {
          ...authHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ...restParams, messages: payloadMessages, stream: true }),
        signal: controller.signal,
      });
    } catch (networkError: any) {
      if (timedOut) {
        throw new Error("Network disconnected. Please try your prompt again.");
      }
      const isAbort = networkError?.name === 'AbortError' || networkError?.name === 'CanceledError' || networkError?.message === 'Aborted' || networkError?.message?.includes('AbortError');
      if (isAbort) {
        throw new DOMException('Aborted', 'AbortError');
      }
      throw new Error("I'm having trouble connecting to the network. Please try again.");
    }

    if (!response.ok) {
      if (response.status === 429) {
        throw new Error("Elora is processing too many requests right now. Please take a quick breath and try again in a minute.");
      }
      if (response.status === 502 || response.status === 503 || response.status === 504) {
        throw new Error("The logic engine is waking up from sleep. Please try your request again in a few seconds.");
      }
      // In demo/unauthenticated mode, a 401 or 403 means the backend requires auth.
      // Return a graceful demo fallback instead of throwing — prevents the infinite "..." hang.
      if (response.status === 401 || response.status === 403) {
        const isDemo = params.context?.isDemo === true;
        if (isDemo || !authHeaders['Authorization']) {
          return "I'm Elora, your AI teaching assistant. I'm ready to help — ask me anything about lesson planning, student support, or learning strategies!";
        }
      }
      const data = await response.json().catch(() => ({}));
      const message = typeof data?.error === 'string' ? data.error : "I'm having trouble connecting to the network. Please try again.";
      throw new Error(message);
    }

    if (response.body && response.headers.get('content-type')?.includes('text/event-stream')) {
      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let accumulatedText = '';
      let buffer = '';

      try {
        while (true) {
          let done: boolean = false;
          let value: Uint8Array | undefined;
          try {
            const result = await reader.read();
            done = result.done;
            value = result.value;
          } catch (err: any) {
            if (timedOut) {
              throw new Error("Network disconnected. Please try your prompt again.");
            }
            const isErrAbort = err?.name === 'AbortError' || err?.name === 'CanceledError' || err?.message === 'Aborted' || err?.message?.includes('AbortError');
            if (isErrAbort) throw new DOMException('Aborted', 'AbortError');
            throw err;
          }

          if (done) {
            buffer += decoder.decode();
          } else if (value) {
            buffer += decoder.decode(value, { stream: true });
          }

          // Split on single newlines so a JSON payload split across two TCP
          // chunks is carried forward in `buffer` instead of being silently dropped.
          const lines = buffer.split('\n');
          if (!done) {
            buffer = lines.pop() ?? '';
          } else {
            buffer = '';
          }

          for (const line of lines) {
            const trimmed = line.trim();
            // Only process SSE data lines — skip status/event/comment lines
            // (e.g. "event: VERIFYING_SOURCES") which are not text content.
            if (!trimmed.startsWith('data: ')) continue;
            const dataStr = trimmed.slice(6).trim();
            
            if (dataStr === '[DONE]') {
              return accumulatedText;
            }

            let cleanText = dataStr.replace(/```json\n?/gi, '').replace(/```\n?/g, '').trim();

            try {
              const parsed = JSON.parse(cleanText);
              const textChunk = parsed.primaryResponse || parsed.chunk || parsed.content || parsed.text || '';
              
              if (textChunk && typeof textChunk === 'string') {
                accumulatedText += textChunk;
                if (params.onChunk) {
                  params.onChunk(accumulatedText);
                }
              }

              if (parsed.final && parsed.cognitive_telemetry && params.onTelemetry) {
                params.onTelemetry(parsed.cognitive_telemetry);
              }
            } catch (e) {
              // FALLBACK: If JSON fails to parse (e.g. mid-stream or broken format),
              // do NOT blank the UI. Output the raw text as the primary response.
              if (cleanText && cleanText !== '[DONE]') {
                accumulatedText += cleanText;
                if (params.onChunk) {
                  params.onChunk(accumulatedText);
                }
              }
            }
          }

          if (done) break;
        }
        
        if (params.onComplete) {
          params.onComplete(accumulatedText);
        }
        return accumulatedText;
      } catch (streamErr: any) {
        if (timedOut || streamErr?.message === "Network disconnected. Please try your prompt again.") {
          throw new Error("Network disconnected. Please try your prompt again.");
        }
        const isStreamAbort = streamErr?.name === 'AbortError' || streamErr?.name === 'CanceledError' || streamErr?.message === 'Aborted' || streamErr?.message?.includes('AbortError');
        if (isStreamAbort) throw new DOMException('Aborted', 'AbortError');
        if (accumulatedText.trim().length > 0) {
          const errorMsg = "\n\n[Connection interrupted. Please try again.]";
          accumulatedText += errorMsg;
          if (params.onChunk) {
            params.onChunk(accumulatedText);
          }
          if (params.onComplete) {
            params.onComplete(accumulatedText);
          }
          return accumulatedText;
        }
        throw streamErr;
      } finally {
        // Always release the reader lock so the underlying stream can be GC'd
        // and won't block future reads on the same Response body.
        try { reader.releaseLock(); } catch (_) { /* already released */ }
      }
    }

    const data = await response.json().catch(() => ({}));
    if (data.cognitive_telemetry && params.onTelemetry) {
      params.onTelemetry(data.cognitive_telemetry);
    }

    const normalizedContent = typeof data?.content === 'string' ? data.content.trim() : '';
    if (normalizedContent) {
      if (params.onComplete) {
        params.onComplete(normalizedContent);
      }
      return normalizedContent;
    }

    // Backward compatibility: older deployments returned { text }.
    const legacyText = typeof data?.text === 'string' ? data.text.trim() : '';
    if (legacyText) {
      if (params.onComplete) {
        params.onComplete(legacyText);
      }
      return legacyText;
    }

    if (!normalizedContent && !legacyText) {
      throw new Error('Elora Copilot returned an empty response.');
    }

    return normalizedContent;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function sendCopilotFeedback(payload: {
  role: UserRole;
  useCase: string;
  messageId: string;
  threadId?: string;
  rating: CopilotFeedbackRating;
  reason?: CopilotFeedbackReason;
  comment?: string;
  source?: string;
}): Promise<void> {
  try {
    const authHeaders = getAuthHeaders();
    const response = await fetch(`${API_BASE}/copilot/feedback`, {
      method: 'POST',
      headers: {
        ...authHeaders,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      console.error('Failed to send copilot feedback', response.status);
    }
  } catch (error) {
    // Fire-and-forget UX: never block users from continuing the conversation.
    console.error('Failed to send copilot feedback', error);
  }
}

export async function checkServerLlmStatus(): Promise<{ hasKeys: boolean; status: string; providers?: string[] }> {
  const fetchStatus = async () => {
    try {
      const response = await fetch(`${API_BASE}/llm/status`, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
      });
      if (response.ok) {
        const data = await response.json();
        return {
          hasKeys: data.hasKeys === true,
          status: data.status || 'online',
          providers: data.providers || [],
        };
      }
    } catch (err) {
      // If backend cannot be reached or fails, default gracefully
    }
    return { hasKeys: false, status: 'offline', providers: [] };
  };

  let result = await fetchStatus();
  if (!result.hasKeys) {
    // Render cold-start soft retry after a 600ms backoff
    await new Promise((resolve) => setTimeout(resolve, 600));
    result = await fetchStatus();
  }
  return result;
}

export async function apiDeleteThread(threadId: string): Promise<void> {
  const authHeaders = getAuthHeaders();
  const response = await fetch(`${API_BASE}/teacher/copilot/${threadId}`, {
    method: 'DELETE',
    headers: {
      ...authHeaders,
      'Content-Type': 'application/json',
    }
  });
  if (!response.ok) {
    throw new Error('Failed to delete thread');
  }
}
