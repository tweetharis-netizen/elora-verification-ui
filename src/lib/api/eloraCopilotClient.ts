import { getAuthHeaders, API_BASE } from '../../services/dataService';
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
  onChunk?: (chunk: string) => void;
}): Promise<string> {
  const authHeaders = getAuthHeaders();
  const isStreaming = !!params.onChunk;

  const response = await fetch(`${API_BASE}/llm/${params.useCase}`, {
    method: 'POST',
    headers: {
      ...authHeaders,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ ...params, stream: isStreaming }),
  });

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const message = typeof data?.error === 'string' ? data.error : 'Elora Copilot request failed.';
    throw new Error(message);
  }

  if (isStreaming && response.body) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let accumulatedContent = '';
    let buffer = '';

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n\n');
        
        // Keep the last incomplete chunk in the buffer
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmedLine = line.trim();
          if (trimmedLine.startsWith('data: ')) {
            const dataStr = trimmedLine.slice(6);
            if (dataStr === '[DONE]') {
              return accumulatedContent;
            }
            try {
              const parsed = JSON.parse(dataStr);
              if (parsed.error) {
                throw new Error(parsed.error);
              }
              const chunk = parsed.text || parsed.chunk;
              if (chunk) {
                accumulatedContent += chunk;
                params.onChunk?.(chunk);
              }
              if (typeof parsed.content === 'string') {
                accumulatedContent = parsed.content;
              }
            } catch (e) {
              console.error("Stream parse error:", e);
              throw e;
            }
          }
        }
      }
    } catch (error) {
      console.warn('Streaming failed', error);
      throw error;
    } finally {
      reader.releaseLock();
    }
    return accumulatedContent;
  }

  const data = await response.json().catch(() => ({}));

  const normalizedContent = typeof data?.content === 'string' ? data.content.trim() : '';
  if (normalizedContent) {
    return normalizedContent;
  }

  // Backward compatibility: older deployments returned { text }.
  const legacyText = typeof data?.text === 'string' ? data.text.trim() : '';
  if (legacyText) {
    return legacyText;
  }

  if (!normalizedContent && !legacyText) {
    throw new Error('Elora Copilot returned an empty response.');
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
