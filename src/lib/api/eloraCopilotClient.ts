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
  onChunk?: (text: string) => void;
  onTelemetry?: (telemetry: any) => void;
}): Promise<string> {
  let authHeaders: Record<string, string> = {};
  try {
    authHeaders = getAuthHeaders();
  } catch (err) {
    // Graceful fallback for Pitch Bypass users without strict dataService session
  }
  
  // Find Supabase token if not already in headers
  if (!authHeaders['Authorization']) {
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
    } else {
      throw new Error('Authentication missing');
    }
  }

  const { onChunk, onTelemetry, messages, ...restParams } = params;

  const demoScopeLock: LLMMessage = {
    role: 'system',
    content: "DEMO SCOPE LOCK: You are operating in a live demonstration environment. You MUST NOT invent, hallucinate, or bring in random external data. Restrict your knowledge and responses STRICTLY to the context of the current assignment and the specific user's query."
  };

  const finalMessages = [demoScopeLock, ...messages];

  let response: Response;
  try {
    response = await fetch(`${API_BASE}/llm/${params.useCase}`, {
      method: 'POST',
      headers: {
        ...authHeaders,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ...restParams, messages: finalMessages, stream: true }),
    });
  } catch (networkError) {
    throw new Error("I'm having trouble connecting to the network. Please try again.");
  }

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const message = typeof data?.error === 'string' ? data.error : "I'm having trouble connecting to the network. Please try again.";
    throw new Error(message);
  }

  if (response.body) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let accumulatedText = '';
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split('\n\n');
      buffer = parts.pop() || '';

      for (const part of parts) {
        if (!part.startsWith('data: ')) continue;
        const dataStr = part.slice(6).trim();
        
        if (dataStr === '[DONE]') {
          return accumulatedText;
        }

        try {
          const parsed = JSON.parse(dataStr);
          const textChunk = parsed.chunk || parsed.content || parsed.text || '';
          
          if (textChunk && typeof textChunk === 'string') {
            accumulatedText += textChunk;
            if (params.onChunk) {
              params.onChunk(textChunk);
            }
          }

          if (parsed.final && parsed.cognitive_telemetry && params.onTelemetry) {
            params.onTelemetry(parsed.cognitive_telemetry);
          }
        } catch (e) {
          // ignore parsing error for chunk
        }
      }
    }
    
    return accumulatedText;
  }

  const data = await response.json().catch(() => ({}));
  if (data.cognitive_telemetry && params.onTelemetry) {
    params.onTelemetry(data.cognitive_telemetry);
  }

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
