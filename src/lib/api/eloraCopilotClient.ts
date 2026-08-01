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
  signal?: AbortSignal;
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

  const { onChunk, onTelemetry, messages, signal, ...restParams } = params;

  const MAX_HISTORY = 10;
  const payloadMessages = messages.length > MAX_HISTORY 
    ? [messages[0], ...messages.slice(-(MAX_HISTORY - 1))] 
    : messages;

  let response: Response;
  const isArtifactTask = params.useCase === 'artifact_canvas' || params.useCase === 'interactive_canvas' || params.useCase === 'generate_artifact';
  // const timeoutMs = isArtifactTask ? ARTIFACT_CANVAS_TIMEOUT_MS : DEFAULT_LLM_TIMEOUT_MS;
  // const controller = new AbortController();
  // const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  
  // if (signal) {
  //   if (signal.aborted) {
  //     throw new DOMException('Aborted', 'AbortError');
  //   }
  //   signal.addEventListener('abort', () => controller.abort(), { once: true });
  // }

  try {
    response = await fetch(`${API_BASE}/llm/${params.useCase}`, {
      method: 'POST',
      headers: {
        ...authHeaders,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ...restParams, messages: payloadMessages, stream: true })
      // signal: controller.signal // STRIPPED
    });
  } catch (networkError: any) {
    const isAbort = networkError?.name === 'AbortError' || networkError?.name === 'CanceledError' || networkError?.message === 'Aborted' || networkError?.message?.includes('AbortError') || signal?.aborted;
    if (isAbort) {
      console.warn('[eloraCopilotClient] Ignored forced AbortError in network fetch');
      return '';
    }
    throw new Error("I'm having trouble connecting to the network. Please try again.");
  } finally {
    // clearTimeout(timeoutId);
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
          // 45-second per-chunk deadline prevents the stream from hanging
          // indefinitely if the LLM generator stalls mid-response.
          const CHUNK_TIMEOUT_MS = 45_000;
          const result = await Promise.race([
            reader.read(),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('CHUNK_TIMEOUT')), CHUNK_TIMEOUT_MS)
            ),
          ]) as ReadableStreamReadResult<Uint8Array>;
          done = result.done;
          value = result.value;
        } catch (err: any) {
          const isErrAbort = err?.name === 'AbortError' || err?.name === 'CanceledError' || err?.message === 'Aborted' || err?.message?.includes('AbortError') || signal?.aborted;
          if (isErrAbort) {
            console.warn('[eloraCopilotClient] Ignored forced AbortError in chunk read');
            break; // fail silently
          }
          if (err?.message === 'CHUNK_TIMEOUT') {
            reader.cancel();
            throw new Error('Elora took too long to respond. The connection timed out. Please try again.');
          }
          throw new Error('Sorry, I hit a snag. Please try again.');
        }

        // Decode the incoming byte chunk and add to buffer.
        // On stream end, flush the TextDecoder's internal state.
        if (done) {
          buffer += decoder.decode();
        } else if (value) {
          buffer += decoder.decode(value, { stream: true });
        }

        // Split into complete SSE lines. Pop the last element back into the
        // buffer — it might be an incomplete line cut off by a TCP boundary.
        const lines = buffer.split('\n');
        if (!done) {
          buffer = lines.pop() ?? '';
        } else {
          buffer = '';
        }

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || trimmed === 'data: [DONE]') continue;

          let delta = '';
          if (trimmed.startsWith('data: ')) {
            const payload = trimmed.substring(6);
            try {
              const parsed = JSON.parse(payload);
              delta = parsed.chunk || parsed.text || parsed.content || parsed.delta || '';
              
              if (parsed.final && parsed.cognitive_telemetry && params.onTelemetry) {
                params.onTelemetry(parsed.cognitive_telemetry);
              }
            } catch (e) {
              // If JSON parse fails, assume the backend sent raw text during failover
              delta = payload;
            }
          } else {
            // Not starting with data: ? It's raw TCP text chunking.
            delta = trimmed;
          }

          // Filter out stray literal markers
          if (delta === '[DONE]') continue;

          accumulatedText += delta;

          if (params.onChunk) {
            params.onChunk(accumulatedText);
          }
        }

        if (done) break;
      }

      // Fire the final complete string to the UI exactly once.
      if (params.onComplete) {
        params.onComplete(accumulatedText);
      }
      return accumulatedText;
    } catch (streamErr: any) {
      const isStreamAbort = streamErr?.name === 'AbortError' || streamErr?.name === 'CanceledError' || streamErr?.message === 'Aborted' || streamErr?.message?.includes('AbortError') || signal?.aborted;
      if (isStreamAbort) {
        console.warn('[eloraCopilotClient] Ignored forced AbortError in stream catch');
        return accumulatedText;
      }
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
      reader.releaseLock();
    }
  }

  const data = await response.json().catch(() => ({}));
  if (data.cognitive_telemetry && params.onTelemetry) {
    params.onTelemetry(data.cognitive_telemetry);
  }

  const normalizedContent = typeof data?.content === 'string' ? data.content.trim() : '';
  const legacyText = typeof data?.text === 'string' ? data.text.trim() : '';
  const finalText = normalizedContent || legacyText;

  if (finalText) {
    if (params.onComplete) {
      params.onComplete(finalText);
    }
    return finalText;
  }

  if (!normalizedContent && !legacyText) {
    throw new Error('Elora Copilot returned an empty response.');
  }

  if (params.onComplete) {
    params.onComplete(normalizedContent);
  }
  return normalizedContent;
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
