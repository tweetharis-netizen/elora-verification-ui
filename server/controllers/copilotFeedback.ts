import type { Response } from 'express';
import { logCopilotFeedback } from '../../src/lib/llm/hooks.js';
import type {
  CopilotFeedbackPayload,
  CopilotFeedbackRating,
  CopilotFeedbackReason,
  UserRole,
} from '../../src/lib/llm/types.js';
import { updateUserPreferenceSignals } from '../../src/server/memory/copilotPreferenceStore.js';
import type { AuthRequest } from '../middleware/auth.js';
import { recordCopilotFeedback } from '../metrics/copilotMetricsStore.js';
import { supabase } from '../supabase.js';

const USER_ROLES: UserRole[] = ['teacher', 'student', 'parent'];
const VALID_REASONS: CopilotFeedbackReason[] = ['not_accurate', 'too_long', 'not_my_level', 'other', 'helpful'];
const DEMO_USER_IDS = new Set(['teacher_1', 'student_1', 'parent_1']);

const normalize = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

const isUserRole = (value: string): value is UserRole => {
  return USER_ROLES.includes(value as UserRole);
};

const isRating = (value: string): value is CopilotFeedbackRating => {
  return value === 'up' || value === 'down';
};

const normalizeReason = (value: unknown): CopilotFeedbackReason | undefined => {
  const normalized = normalize(value);
  if (!normalized) return undefined;
  if (VALID_REASONS.includes(normalized as CopilotFeedbackReason)) {
    return normalized as CopilotFeedbackReason;
  }
  return 'other';
};

const normalizeComment = (value: unknown): string | undefined => {
  const normalized = normalize(value);
  if (!normalized) return undefined;
  return normalized.slice(0, 500);
};

const normalizeSource = (value: unknown): string | undefined => {
  const normalized = normalize(value);
  if (!normalized) return undefined;
  return normalized.slice(0, 80);
};

export const submitCopilotFeedbackHandler = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const authUserId = req.user?.id;
    const authRole = req.user?.role;

    if (!authUserId) {
      res.status(401).json({ ok: false, error: 'Authentication required.' });
      return;
    }

    if (!isUserRole(authRole)) {
      res.status(400).json({ ok: false, error: 'Invalid role.' });
      return;
    }

    const useCase = normalize(req.body?.useCase);
    const messageId = normalize(req.body?.messageId);
    const threadId = normalize(req.body?.threadId) || undefined;
    const ratingRaw = normalize(req.body?.rating);

    if (!useCase) {
      res.status(400).json({ ok: false, error: 'useCase is required.' });
      return;
    }

    if (!messageId) {
      res.status(400).json({ ok: false, error: 'messageId is required.' });
      return;
    }

    if (!isRating(ratingRaw)) {
      res.status(400).json({ ok: false, error: "rating must be 'up' or 'down'." });
      return;
    }

    const feedback: CopilotFeedbackPayload = {
      userId: authUserId,
      role: authRole,
      useCase,
      messageId,
      threadId,
      rating: ratingRaw,
      reason: normalizeReason(req.body?.reason),
      comment: normalizeComment(req.body?.comment),
      source: normalizeSource(req.body?.source),
      entryPoint: normalizeSource(req.body?.entryPoint),
      isDemo: DEMO_USER_IDS.has(authUserId),
      createdAt: new Date().toISOString(),
    };

    logCopilotFeedback(feedback);
    recordCopilotFeedback({
      role: feedback.role,
      useCase: feedback.useCase,
      rating: feedback.rating,
      reason: feedback.reason,
      source: feedback.source,
      isDemo: feedback.isDemo,
      createdAt: feedback.createdAt,
    });
    updateUserPreferenceSignals({
      userId: feedback.userId,
      role: feedback.role,
      reason: feedback.reason,
      createdAt: feedback.createdAt,
    });

    res.status(201).json({ ok: true });
  } catch (error) {
    console.error('[copilot-feedback] submit failed', error);
    res.status(500).json({ ok: false, error: 'Unable to submit feedback right now.' });
  }
};

export const postCopilotMessageHandler = async (req: AuthRequest, res: Response): Promise<void> => {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.OPENAI_API_KEY || process.env.API_KEY;
  if (!apiKey) {
    console.warn("[MemoryVault] Skipping: API key missing on server.");
    res.status(200).json({
      success: false,
      message: "AI service is currently offline (API Key missing). Running in manual mode."
    });
    return;
  }

  try {
    const { input, metadata } = req.body;
    const authUserId = req.user?.id;
    const authRole = req.user?.role;

    if (!authUserId || !authRole) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (!input) {
      res.status(400).json({ error: 'input is required' });
      return;
    }

    let openAiRes;
    try {
      openAiRes = await fetch('https://api.openai.com/v1/embeddings', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          input,
          model: 'text-embedding-ada-002'
        })
      });
    } catch (networkError) {
      console.warn("[MemoryVault] OpenAI fetch failed", networkError);
      res.status(200).json({
        success: false,
        message: "AI service is currently offline (API Key missing). Running in manual mode."
      });
      return;
    }

    if (!openAiRes.ok) {
       res.status(200).json({
         success: false,
         message: "AI service is currently offline (API Key missing). Running in manual mode."
       });
       return;
    }

    const data = await openAiRes.json();
    const embedding = data.data?.[0]?.embedding;

    if (!embedding || embedding.length !== 1536) {
      res.status(200).json({
        success: false,
        message: "AI service is currently offline (API Key missing). Running in manual mode."
      });
      return;
    }

    try {
      const { error } = await supabase
          .from('cognitive_memory')
          .insert({
              user_id: authUserId,
              role: authRole,
              content: input,
              embedding,
              metadata: metadata || {}
          });

      if (error) {
          if (error.code === 'PGRST204' || (error as any).status === 400 || error.message?.includes('metadata')) {
               await supabase.from('cognitive_memory').insert({
                  user_id: authUserId,
                  role: authRole,
                  content: input,
                  embedding
              });
          }
      }
    } catch (dbError) {
      console.warn("[MemoryVault] Supabase insert failed", dbError);
      res.status(200).json({
        success: false,
        message: "AI service is currently offline (API Key missing). Running in manual mode."
      });
      return;
    }

    res.status(200).json({ success: true });
  } catch (err: any) {
    console.error('[copilot-message] backend error', err);
    res.status(200).json({
      success: false,
      message: "AI service is currently offline (API Key missing). Running in manual mode."
    });
  }
};

export const postCopilotRetrieveHandler = async (req: AuthRequest, res: Response): Promise<void> => {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.OPENAI_API_KEY || process.env.API_KEY;
  if (!apiKey) {
    console.warn("[MemoryVault] Skipping: API Key is missing on server.");
    res.status(200).json({
      success: false,
      message: "AI service is currently offline (API Key missing). Running in manual mode.",
      memories: []
    });
    return;
  }

  try {
    const { input } = req.body;
    const authUserId = req.user?.id;

    if (!authUserId) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (!input) {
      res.status(400).json({ error: 'input is required' });
      return;
    }

    let openAiRes;
    try {
      openAiRes = await fetch('https://api.openai.com/v1/embeddings', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          input,
          model: 'text-embedding-ada-002'
        })
      });
    } catch (networkError) {
      console.warn("[MemoryVault] OpenAI fetch failed", networkError);
      res.status(200).json({
        success: false,
        message: "AI service is currently offline (API Key missing). Running in manual mode.",
        memories: []
      });
      return;
    }

    if (!openAiRes.ok) {
       res.status(200).json({
         success: false,
         message: "AI service is currently offline (API Key missing). Running in manual mode.",
         memories: []
       });
       return;
    }

    const data = await openAiRes.json();
    const query_embedding = data.data?.[0]?.embedding;

    if (!query_embedding || query_embedding.length !== 1536) {
      res.status(200).json({
        success: false,
        message: "AI service is currently offline (API Key missing). Running in manual mode.",
        memories: []
      });
      return;
    }

    let matchedData;
    let error;
    try {
      const result = await supabase.rpc('match_cognitive_memory', {
          query_embedding,
          match_threshold: 0.78,
          match_count: 3,
          p_user_id: authUserId
      });
      matchedData = result.data;
      error = result.error;
    } catch (dbError) {
      console.warn("[MemoryVault] Supabase RPC failed", dbError);
      res.status(200).json({
        success: false,
        message: "AI service is currently offline (API Key missing). Running in manual mode.",
        memories: []
      });
      return;
    }

    if (error) {
        console.warn('[MemoryVault] Error retrieving cognitive memory:', error.message);
        res.status(200).json({
          success: false,
          message: "AI service is currently offline (API Key missing). Running in manual mode.",
          memories: []
        });
        return;
    }

    const memories = (matchedData || []).map((item: any) => ({
        content: item.content,
        metadata: item.metadata || {}
    }));

    res.status(200).json({ success: true, memories });
  } catch (err: any) {
    console.error('[copilot-retrieve] backend error', err);
    res.status(200).json({
      success: false,
      message: "AI service is currently offline (API Key missing). Running in manual mode.",
      memories: []
    });
  }
};
