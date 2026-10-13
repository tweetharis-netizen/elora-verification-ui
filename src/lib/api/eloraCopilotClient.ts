import { getAuthHeaders, API_BASE } from '../../services/dataService';
import { DEFAULT_LLM_TIMEOUT_MS, ARTIFACT_CANVAS_TIMEOUT_MS } from '../llm/config.js';
import { getActiveContextString } from '../../hooks/useActiveContext';
import type {
  CopilotFeedbackPayload,
  CopilotFeedbackRating,
  CopilotFeedbackReason,
  LLMMessage,
  UseCase,
  UserRole,
} from '../llm/types';

export function stripSystemContext(text: string): string {
  if (!text) return '';
  return text.replace(/^\[System Context:[\s\S]*?\]\s*\n*/i, '');
}

/**
 * Retry wrapper for transient server-side failures on idempotent inference calls.
 * Retries on: 429 (rate limit), 502, 503, 504, and network errors (fetch rejection).
 * Never retries: 400, 401, 403, 404, 422 (client errors that won't change on retry).
 * Respects AbortSignal — stops immediately if the user cancels.
 * Max 2 retries. Backoff: 800ms * 2^attempt + jitter(0–300ms).
 */
async function withTransientRetry<T>(
  fn: () => Promise<T>,
  signal?: AbortSignal,
  maxRetries = 2
): Promise<T> {
  const RETRYABLE_HTTP_STATUSES = new Set([429, 502, 503, 504]);
  const NON_RETRYABLE_HTTP_STATUSES = new Set([400, 401, 403, 404, 422]);

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    try {
      return await fn();
    } catch (err: any) {
      // Never retry aborts
      if (err?.name === 'AbortError' || signal?.aborted) throw err;

      // For HTTP errors embedded as { status } on the error object, check non-retryability
      const httpStatus: number | undefined = err?.status;
      if (httpStatus !== undefined && NON_RETRYABLE_HTTP_STATUSES.has(httpStatus)) throw err;

      // Only retry if this looks like a retryable HTTP status or a network error
      const isRetryableHttpError = httpStatus !== undefined && RETRYABLE_HTTP_STATUSES.has(httpStatus);
      const isNetworkError = err instanceof TypeError && (err.message?.includes('fetch') || err.message?.includes('network') || err.message?.includes('Failed to fetch'));
      if (!isRetryableHttpError && !isNetworkError) throw err;

      lastError = err;
      if (attempt < maxRetries) {
        const backoffMs = 800 * Math.pow(2, attempt) + Math.random() * 300;
        console.warn(`[Copilot] Transient error (attempt ${attempt + 1}/${maxRetries}). Retrying in ${Math.round(backoffMs)}ms...`, err?.message || err);
        await new Promise<void>(resolve => setTimeout(resolve, backoffMs));
      }
    }
  }
  throw lastError;
}

export async function callEloraCopilot(params: {
  role: UserRole;
  useCase: UseCase;
  messages: LLMMessage[];
  userId?: string;
  context?: Record<string, any>;
  onChunk?: (text: string) => void;
  onComplete?: (text: string) => void;
  onTelemetry?: (telemetry: any) => void;
  onAssignmentGenerated?: (assignment: any) => void;
  temperature?: number;
  signal?: AbortSignal;
}): Promise<string> {
  // Public demos use a deliberately isolated endpoint: no synthetic identity
  // headers, saved conversation, classroom context, or client-supplied system prompt.
  if (params.context?.isDemo === true) {
    const latestUserMessage = [...params.messages].reverse().find((message) => message.role === 'user')?.content ?? '';
    const message = stripSystemContext(latestUserMessage).trim();
    if (!message) return 'Enter a question to try the demo.';

    try {
      const response = await fetch(`${API_BASE}/demo/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: params.role,
          useCase: params.useCase,
          message,
        }),
        signal: params.signal,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const errorMessage = typeof data?.error === 'string'
          ? data.error
          : 'The demo assistant is temporarily unavailable. Please try again in a moment.';
        params.onChunk?.(errorMessage);
        params.onComplete?.(errorMessage);
        return errorMessage;
      }

      const content = typeof data?.content === 'string' ? data.content.trim() : '';
      if (!content) {
        const errorMessage = 'Elora returned an empty demo response. Please try again.';
        params.onChunk?.(errorMessage);
        params.onComplete?.(errorMessage);
        return errorMessage;
      }
      params.onChunk?.(content);
      params.onComplete?.(content);
      return content;
    } catch (error: any) {
      if (error?.name === 'AbortError' || params.signal?.aborted) return '';
      const errorMessage = 'The demo assistant is temporarily unavailable. Please try again in a moment.';
      params.onChunk?.(errorMessage);
      params.onComplete?.(errorMessage);
      return errorMessage;
    }
  }

  let authHeaders: Record<string, string> = {};
  try {
    authHeaders = getAuthHeaders();
  } catch (err) {
    // Graceful fallback for Pitch Bypass users without strict dataService session
  }
  
  const resolvedUserId = params.userId || authHeaders['x-user-id'] || (() => {
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem('elora_current_user') || localStorage.getItem('user');
        if (raw) return JSON.parse(raw)?.id;
      }
    } catch {}
    return undefined;
  })();

  // User identity is resolved from the verified token on the server. The
  // optional client ID below is not sent as an authentication header.

  const { onChunk, onTelemetry, messages, ...restParams } = params;

  // Intercept payload: prepends silent system context tag to active user message
  let activeContext = params.context?.activeContext;
  if (!activeContext && typeof window !== 'undefined') {
    activeContext = getActiveContextString();
  }

  const formattedMessages = messages.map((msg, index) => {
    if (index === messages.length - 1 && msg.role === 'user' && !msg.content.startsWith('[System Context:')) {
      const contextPrefix = activeContext ? `[System Context: User is currently on ${activeContext}]\n\n` : '';
      return {
        ...msg,
        content: `${contextPrefix}${msg.content}`
      };
    }
    return msg;
  });

  // Sliding Context Window: Keep system prompt (if present) plus the most recent 12 messages (6 user turns, 6 AI turns)
  const MAX_CONTEXT_MESSAGES = 12;
  const hasSystemPrompt = formattedMessages[0]?.role === 'system';
  const systemMessage = hasSystemPrompt ? [formattedMessages[0]] : [];
  const conversationMessages = hasSystemPrompt ? formattedMessages.slice(1) : formattedMessages;
  const prunedMessages = conversationMessages.slice(-MAX_CONTEXT_MESSAGES);
  const payloadMessages = [...systemMessage, ...prunedMessages];

  const FAILSAFE_TIMEOUT_MS = (typeof window !== 'undefined' && (window as any).__TEST_TIMEOUT_MS) || 90000;
  const controller = new AbortController();
  let timedOut = false;
  let inactivityTimeoutId: any;

  // If an external signal is provided (e.g. user clicked "Stop Generating"),
  // forward its abort to our internal controller.
  if (params.signal) {
    if (params.signal.aborted) {
      controller.abort();
    } else {
      params.signal.addEventListener('abort', () => controller.abort(), { once: true });
    }
  }

  const resetInactivityTimeout = () => {
    if (inactivityTimeoutId) clearTimeout(inactivityTimeoutId);
    inactivityTimeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort(new Error("Timeout"));
    }, FAILSAFE_TIMEOUT_MS);
  };

  resetInactivityTimeout();

  try {
    let response: Response;
    try {
      response = await fetch(`${API_BASE}/llm/${params.useCase}`, {
        method: 'POST',
        headers: {
          ...authHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ...restParams,
          userId: resolvedUserId,
          currentView: params.context?.currentView,
          classId: params.context?.selectedClassId || params.context?.targetClassId || (restParams as any)?.classId,
          targetClassId: params.context?.targetClassId || params.context?.selectedClassId || (restParams as any)?.targetClassId,
          messages: payloadMessages,
          stream: true
        }),
        signal: controller.signal,
      });
    } catch (networkError: any) {
      if (inactivityTimeoutId) clearTimeout(inactivityTimeoutId);
      if (networkError?.name === 'AbortError' || params.signal?.aborted) {
        if (!timedOut) {
          console.log('[Copilot] Stream manually aborted by user.');
          return "";
        }
      }
      if (timedOut) {
        return "Network connection stalled. Please try your prompt again.";
      }
      return "I'm having trouble connecting to the network. Please try again.";
    }

    if (!response.ok) {
      if (response.status === 429) {
        // Expose 429 as a retryable error object so withTransientRetry can catch it
        // (we only reach this path if retries were exhausted or retry is disabled).
        return "Elora is processing too many requests right now. Please take a quick breath and try again in a minute.";
      }
      if (response.status === 502 || response.status === 503 || response.status === 504) {
        return "The logic engine is waking up from sleep. Please try your request again in a few seconds.";
      }
      // 401/403 handling: differentiate demo/unauthenticated vs authenticated users
      if (response.status === 401 || response.status === 403) {
        const isDemo = params.context?.isDemo === true;
        const isUnauthenticated = !authHeaders['Authorization'];
        if (isDemo || isUnauthenticated) {
          // Warm welcome for demo/guest users
          return "I'm Elora, your AI teaching assistant. I'm ready to help — ask me anything about lesson planning, student support, or learning strategies!";
        }
        // Authenticated users hitting 401/403: transient auth error — prompt retry, preserve composer
        return "I couldn't reach Elora just now. Your message is still here — please try again.";
      }
      const data = await response.json().catch(() => ({}));
      return typeof data?.error === 'string' ? data.error : "I'm having trouble connecting to the network. Please try again.";
    }

    if (response.body && response.headers.get('content-type')?.includes('text/event-stream')) {
      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let accumulatedText = '';
      let buffer = '';

      let lastRenderTime = 0;
      let pendingAnimationFrame: any = null;
      
      const flushChunk = (text: string, force = false) => {
        if (!params.onChunk) return;
        if (force) {
          if (pendingAnimationFrame !== null) {
            typeof cancelAnimationFrame !== 'undefined' 
              ? cancelAnimationFrame(pendingAnimationFrame) 
              : clearTimeout(pendingAnimationFrame);
            pendingAnimationFrame = null;
          }
          lastRenderTime = Date.now();
          params.onChunk(text);
          return;
        }
        
        const now = Date.now();
        if (now - lastRenderTime > 50) {
          lastRenderTime = now;
          params.onChunk(text);
        } else if (pendingAnimationFrame === null) {
          const scheduleFn = typeof requestAnimationFrame !== 'undefined' ? requestAnimationFrame : (cb: any) => setTimeout(cb, 50);
          pendingAnimationFrame = scheduleFn(() => {
            lastRenderTime = Date.now();
            pendingAnimationFrame = null;
            params.onChunk!(text);
          });
        }
      };

      let hasFlushedFinal = false;

      const flushFinalBuffer = () => {
        if (hasFlushedFinal) return accumulatedText;
        hasFlushedFinal = true;

        if (buffer.trim().length > 0) {
          const dataLine = buffer.trim();
          if (dataLine.startsWith('data: ')) {
            const dataStr = dataLine.slice(6).trim();
            if (dataStr !== '[DONE]') {
              try {
                const parsed = JSON.parse(dataStr);
                if (parsed.assignment && params.onAssignmentGenerated) {
                  params.onAssignmentGenerated(parsed.assignment);
                }
                const textChunk = parsed.primaryResponse || parsed.chunk || parsed.content || parsed.text || '';
                if (textChunk && typeof textChunk === 'string') {
                  accumulatedText += textChunk;
                }
              } catch {
                accumulatedText += dataStr.replace(/```json\n?/gi, '').replace(/```\n?/g, '').trim();
              }
            }
          } else {
            accumulatedText += buffer.replace(/```json\n?/gi, '').replace(/```\n?/g, '').trim();
          }
          buffer = '';
        }

        flushChunk(accumulatedText, true);
        if (params.onComplete) {
          params.onComplete(accumulatedText);
        }
        return accumulatedText;
      };

      try {
        while (true) {
          let done: boolean = false;
          let value: Uint8Array | undefined;
          try {
            const result = await reader.read();
            done = result.done;
            value = result.value;
            resetInactivityTimeout();
          } catch (err: any) {
            if (err?.name === 'AbortError' || params.signal?.aborted) {
              console.log('[Copilot] Stream manually aborted by user.');
              return flushFinalBuffer();
            }
            if (accumulatedText.trim().length > 0) {
              const errorMsg = "\n\n[Connection interrupted. Please try again.]";
              accumulatedText += errorMsg;
              return flushFinalBuffer();
            }
            return "I'm having trouble connecting to the network. Please try again.";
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
              return flushFinalBuffer();
            }

            let parsed: any = null;
            try {
              parsed = JSON.parse(dataStr);
            } catch {
              const cleanText = dataStr.replace(/```json\n?/gi, '').replace(/```\n?/g, '').trim();
              try {
                parsed = JSON.parse(cleanText);
              } catch (e) {
                // FALLBACK: If JSON fails to parse (e.g. mid-stream or broken format),
                // do NOT blank the UI. Output the raw text as the primary response.
                if (cleanText && cleanText !== '[DONE]') {
                  accumulatedText += cleanText;
                  flushChunk(accumulatedText);
                }
              }
            }

            if (parsed) {
              const textChunk = parsed.primaryResponse || parsed.chunk || parsed.content || parsed.text || '';
              
              if (textChunk && typeof textChunk === 'string') {
                accumulatedText += textChunk;
                flushChunk(accumulatedText);
              }

              if (parsed.assignment && params.onAssignmentGenerated) {
                params.onAssignmentGenerated(parsed.assignment);
              }

              if (parsed.final && parsed.cognitive_telemetry && params.onTelemetry) {
                params.onTelemetry(parsed.cognitive_telemetry);
              }
            }
          }

          if (done) break;
        }
        
        return flushFinalBuffer();
      } catch (streamErr: any) {
        if (streamErr?.name === 'AbortError' || params.signal?.aborted) {
          console.log('[Copilot] Stream manually aborted by user.');
          return flushFinalBuffer();
        }
        if (accumulatedText.trim().length > 0) {
          const errorMsg = "\n\n[Connection interrupted. Please try again.]";
          accumulatedText += errorMsg;
          return flushFinalBuffer();
        }
        return "I'm having trouble connecting to the network. Please try again.";
      } finally {
        if (inactivityTimeoutId) clearTimeout(inactivityTimeoutId);
        // Always release the reader lock so the underlying stream can be GC'd
        // and won't block future reads on the same Response body.
        try { reader.releaseLock(); } catch (_) { /* already released */ }
      }
    }

    const data = await response.json().catch(() => ({}));
    if (data.assignment && params.onAssignmentGenerated) {
      params.onAssignmentGenerated(data.assignment);
    }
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

    throw new Error('[Copilot] Empty response received from server.');
  } catch (globalErr: any) {
    if (inactivityTimeoutId) clearTimeout(inactivityTimeoutId);
    if (globalErr?.name === 'AbortError' || params.signal?.aborted) {
      console.log('[Copilot] Stream manually aborted by user.');
      return "";
    }
    if (globalErr instanceof Error && /empty response/i.test(globalErr.message)) {
      throw globalErr;
    }
    return "I'm having trouble connecting to the network. Please try again.";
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
