import { ResolvedContext } from './copilotContextBroker';
import { CopilotConversationMemory } from './copilotConversationMemory';
import type { AskEloraOptions } from './askElora';

export interface CopilotDecision {
  goal: string | null;
  activeEntityId: string | null;
  evidenceLevel: 'known' | 'likely' | 'unknown';
  clarificationNeeded: string | null;
  nextAction: string | null;
}

const GENERAL_KNOWLEDGE_PATTERN = /^(what is|how do|explain|who is|when did|why does|what are|define)\b/i;
const SPECIFIC_CONTEXT_PATTERN = /\b(my class|my assignment|my homework|this question|this student|question \d+|my grades)\b/i;

export function evaluateCopilotDecision(
  text: string,
  resolvedContext: ResolvedContext,
  memory: CopilotConversationMemory | null,
  options: Partial<AskEloraOptions>
): CopilotDecision {
  const cleanInput = text.toLowerCase().trim();

  // 1. Goal Lock & Entity Resolution
  let activeGoal = memory?.activeGoal || null;
  let activeEntityId = memory?.activeEntityId || null;

  // Detect explicit goal/entity switches
  const questionMatch = cleanInput.match(/\b(question\s*\d+)\b/i);
  if (questionMatch) {
    activeEntityId = questionMatch[1].toLowerCase();
    activeGoal = 'work on question';
  } else if (cleanInput.match(/\b(fix|rewrite|change|update)\b/i) && activeEntityId) {
    // Keep existing entity if we are just issuing a command (e.g. "Can you make the wording clearer?")
  } else if (cleanInput.match(/\b(actually let's work on|switch to)\b/i)) {
     // User explicitly switching but not to a specific question regex
     activeGoal = 'switched context';
     activeEntityId = null;
  } else if (cleanInput.match(/\b(help me fix)\b/i) && activeEntityId) {
    // Retain existing activeEntityId
  }

  // 2. Evidence Awareness
  let evidenceLevel: 'known' | 'likely' | 'unknown' = 'unknown';
  
  if (resolvedContext.resolved.role === 'student') {
    const assignments = options.contextMeta?.studentAssignments || [];
    if (assignments.length > 0) {
      evidenceLevel = 'known';
    } else if (resolvedContext.resolved.subject) {
      evidenceLevel = 'likely';
    }
  } else if (resolvedContext.resolved.role === 'teacher') {
    if (resolvedContext.resolved.activeClasses.length > 0) {
      evidenceLevel = 'known';
    }
  }

  // 3. Clarification Discipline
  let clarificationNeeded: string | null = null;
  
  // Keep simple questions simple
  const isGeneralQuestion = GENERAL_KNOWLEDGE_PATTERN.test(cleanInput) && !SPECIFIC_CONTEXT_PATTERN.test(cleanInput);
  const hasActiveAssignmentFlow = !!memory?.assignmentRequirements && !memory.assignmentRequirements.isReady;

  if (resolvedContext.state === 'CLARIFICATION_REQUIRED' && !isGeneralQuestion && !hasActiveAssignmentFlow) {
    clarificationNeeded = resolvedContext.clarificationPrompt || null;
  }

  // 4. One-step Next Action
  let nextAction: string | null = null;
  if (cleanInput.match(/\b(ambiguous|unclear|fix|rewrite|clearer)\b/i) && activeEntityId) {
    nextAction = `rewrite ${activeEntityId}`;
  } else if (cleanInput.match(/\b(grammar|spelling)\b/i) && evidenceLevel === 'known') {
    nextAction = 'review grammar mistakes';
  } else if (cleanInput.match(/\b(recommend|practice)\b/i) && evidenceLevel === 'known') {
    nextAction = 'generate practice exercise';
  }

  return {
    goal: activeGoal,
    activeEntityId,
    evidenceLevel,
    clarificationNeeded,
    nextAction
  };
}
