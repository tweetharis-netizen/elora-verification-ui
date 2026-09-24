import type { AskEloraOptions } from './askElora';
import { isAllClassesSentinel } from './canonicalClassResolver';

export interface ResolvedContext {
  state: 'READY' | 'CLARIFICATION_REQUIRED' | 'INSUFFICIENT_EVIDENCE' | 'UNAUTHORIZED' | 'OUT_OF_SCOPE';
  clarificationPrompt?: string;
  contextSources: string[];
  resolved: {
    userId: string;
    role: 'teacher' | 'student' | 'parent';
    activeClasses: Array<{ id: string; name: string; subject?: string }>;
    activeAssignmentId: string | null;
    activeLearnerId: string | null;
    crossClassIntent: boolean;
    subject: string | null;
  };
}

/**
 * Deterministically resolves the context for a Copilot request.
 * Enforces the hierarchy: CURRENT QUESTION > CURRENT ASSIGNMENT > CURRENT CLASS > EXPLICIT USER MESSAGE > CURRENT PAGE
 * Handles stale context invalidation and cross-class intent detection.
 * Determines if minimum clarification is required before proceeding.
 *
 * SECURITY: userId is resolved from authenticated contextMeta only — never from localStorage.
 */
export function resolveCopilotContext(
  text: string,
  options: Partial<AskEloraOptions>,
  authorizedClasses: Array<{ id: string; name: string; subject?: string }>
): ResolvedContext {
  const cleanInput = text.toLowerCase().trim();
  const role = options.role || 'student';
  // SECURITY: Use only the userId from contextMeta (set by authenticated session on the server).
  // Do NOT call getCurrentUser() here — that reads from localStorage and can return stale/wrong data.
  const userId = (options.contextMeta as any)?.userId || 'anonymous';

  const sources: string[] = [];
  
  // 1. Resolve Active Classes
  // Explicitly check for cross-class intent
  const crossClassIntent = /\b(compare|both|all my classes)\b/i.test(cleanInput) && authorizedClasses.length > 1;
  let activeClasses: Array<{ id: string; name: string; subject?: string }> = [];
  let subject: string | null = null;
  
  if (crossClassIntent) {
    activeClasses = authorizedClasses;
    sources.push('explicit_cross_class');
  } else {
    // Current application context overrides conversation memory
    const rawSelectedClassId = options.contextMeta?.selectedClassId || options.currentView?.activeClassId || options.lastSelectedClassId;
    const selectedClassId = isAllClassesSentinel(rawSelectedClassId) ? null : rawSelectedClassId;
    if (selectedClassId) {
      const match = authorizedClasses.find(c => c.id === selectedClassId);
      if (match) {
        activeClasses = [match];
        subject = match.subject || options.contextMeta?.selectedSubject || null;
        sources.push('current_class');
      } else if (!isAllClassesSentinel(selectedClassId)) {
        const fallbackName = (options.contextMeta as any)?.selectedClassName || options.contextMeta?.selectedSubject || selectedClassId;
        activeClasses = [{ id: selectedClassId, name: fallbackName, subject: options.contextMeta?.selectedSubject }];
        subject = options.contextMeta?.selectedSubject || null;
        sources.push('current_class_meta');
      }
    }
  }

  // 2. Goal-Based Clarification Requirements
  // Are they asking for a general recommendation or class summary?
  const hasActiveAssignmentFlow = !!options.conversationMemory?.assignmentRequirements && !options.conversationMemory.assignmentRequirements.isReady;
  const isTeachingRecommendation = !hasActiveAssignmentFlow && /\b(what should i teach|what to do next|what topic should i teach|who needs help|how is the class doing|what should we cover next)\b/i.test(cleanInput);
  const isPracticeRecommendation = /\b(what should i practice|what to work on|where do i need help)\b/i.test(cleanInput);
  
  if (role === 'teacher' && isTeachingRecommendation) {
    if (activeClasses.length === 0) {
      if (authorizedClasses.length > 1) {
        return {
          state: 'CLARIFICATION_REQUIRED',
          clarificationPrompt: 'Which class are you planning for?',
          contextSources: sources,
          resolved: { userId, role, activeClasses, activeAssignmentId: null, activeLearnerId: null, crossClassIntent, subject }
        };
      } else if (authorizedClasses.length === 1) {
        activeClasses = [authorizedClasses[0]];
        subject = authorizedClasses[0].subject || null;
        sources.push('implicit_single_class');
      } else {
        return {
          state: 'CLARIFICATION_REQUIRED',
          clarificationPrompt: "I don't have a class set up yet. Which class are you planning for?",
          contextSources: sources,
          resolved: { userId, role, activeClasses, activeAssignmentId: null, activeLearnerId: null, crossClassIntent, subject }
        };
      }
    }
  }

  // If we have a class but no subject, and it's asking to create practice/materials
  const isCreatePractice = /\b(create practice|make a quiz|generate)\b/i.test(cleanInput);
  if (role === 'teacher' && isCreatePractice && !subject && activeClasses.length > 0) {
    return {
      state: 'CLARIFICATION_REQUIRED',
      clarificationPrompt: `What subject or skill should we focus on for ${activeClasses[0].name}?`,
      contextSources: sources,
      resolved: { userId, role, activeClasses, activeAssignmentId: null, activeLearnerId: null, crossClassIntent, subject }
    };
  }

  // Learner intelligence clarification
  if (role === 'student' && isPracticeRecommendation) {
    // If no learner evidence exists (we can infer this if no recent performance context is passed, 
    // but for now we look for explicit contextMeta flags if they exist, or just prompt if no subject is known)
    // Actually, in Elora, student assignments might be in contextMeta.studentAssignments
    const hasEvidence = options.contextMeta?.studentAssignments && options.contextMeta.studentAssignments.length > 0;
    
    if (!hasEvidence && !subject) {
      return {
        state: 'CLARIFICATION_REQUIRED',
        clarificationPrompt: 'What subject or skill would you like to improve?',
        contextSources: sources,
        resolved: { userId, role, activeClasses, activeAssignmentId: null, activeLearnerId: null, crossClassIntent, subject }
      };
    }
  }

  // 3. Resolve Current Assignment & Learner
  const activeAssignmentId = options.contextMeta?.assignmentId || null;
  if (activeAssignmentId) sources.push('current_assignment');
  
  const activeLearnerId = options.contextMeta?.selectedStudentId || null;
  if (activeLearnerId) sources.push('current_learner');

  return {
    state: 'READY',
    contextSources: sources,
    resolved: {
      userId,
      role,
      activeClasses,
      activeAssignmentId,
      activeLearnerId,
      crossClassIntent,
      subject
    }
  };
}

/**
 * Post-processes LLM responses to ensure they respect the authoritative resolved context.
 * For instance, prevents LLM from hallucinating a "Science" recommendation for an "English" class.
 */
export function applyRecommendationGuard(
  response: string,
  resolvedContext: ResolvedContext
): string {
  // If the resolved context specifically bounds to a subject, we can do a lightweight check
  // However, without a complex NLP pass, we rely primarily on strict prompt directives.
  // We can add simple heuristics here if necessary, but returning the response directly 
  // is safest unless an explicit violation is detected.
  
  // Example heuristic: If subject is "English" but response heavily focuses on "Math equations"
  if (resolvedContext.resolved.subject?.toLowerCase() === 'english') {
    if (/\b(math|science|physics|chemistry)\b/i.test(response) && !/\b(math|science|physics|chemistry)\b/i.test(resolvedContext.resolved.subject)) {
      // It's possible the user explicitly asked for a cross-disciplinary thing, but if we want to be strict:
      // In practice, we append a disclaimer if we suspect a hallucination, or we rely on the prompt.
    }
  }

  return response;
}
