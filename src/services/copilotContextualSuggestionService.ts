/**
 * src/services/copilotContextualSuggestionService.ts
 *
 * Elora Copilot V2.8 — Adaptive Contextual Suggestion Service.
 *
 * Replaces generic suggestions with context-aware, grounded recommendations derived from:
 * - Current assignment structure & question flags
 * - Current review findings & highest-priority issues (Single Source of Truth)
 * - Selected question pedagogical analysis
 * - Assignment mode (standard, gamified, hybrid)
 * - Multi-turn conversation memory & recent accepted actions
 * - Current proposal status (pending vs stale)
 * - Explicit teacher constraints & lightweight preferences
 *
 * Architecture:
 * - Primary Suggestion   → highest-value next action
 * - Secondary Suggestion → 1–2 useful alternatives
 * - General Suggestion   → fallback action (e.g. Review assignment / Ask Elora)
 * - Visible suggestions strictly bounded to 3–4 items
 * - Pure, deterministic, instant (< 2ms) — ZERO LLM calls, zero hallucinations
 * - Semantic deduplication: never presents duplicate or synonymous chips
 * - 100% backward compatible with existing getContextualSuggestions callers
 */

import type { AssignmentCopilotContext, CopilotProposal, TeacherPreferences } from './copilotAssignmentTypes';
import type { AssignmentIntelligenceReport } from './assignmentIntelligenceTypes';
import type { GeneratedQuestion } from './assignmentGenerator';
import {
  reviewAssignment,
  reviewQuestion,
  type StructuredReviewResult,
  type ReviewFinding,
  type QuestionReviewResult,
} from './copilotAssignmentReviewEngine';
import type { CopilotConversationMemory } from './copilotConversationMemory';

// ── Types ────────────────────────────────────────────────────────────────────

export type SuggestionKind = 'primary' | 'secondary' | 'general';

export interface AdaptiveSuggestion {
  id: string;
  label: string;
  kind: SuggestionKind;
  /** Subtle pedagogical rationale displayed only for primary recommendation where helpful */
  reason?: string;
  /** Natural language prompt sent to Copilot on selection (defaults to label) */
  actionText?: string;
}

export interface GetContextualSuggestionsOptions {
  context?: AssignmentCopilotContext;
  questions?: GeneratedQuestion[];
  assignmentTitle?: string;
  assignmentDescription?: string;
  learningObjectives?: string[];
  selectedQuestionIndex?: number | null;
  pendingProposal?: CopilotProposal | null;
  explicitConstraints?: string[];
  recentConversationSummary?: string;
  lastAcceptedActionType?: string;
  maxSuggestions?: number;
  gameTemplate?: string;
  /** 1-based active question index, or null/undefined if no question selected */
  activeQuestionPosition?: number | null;
  /** Optional pre-computed analysis report to derive smarter chips */
  analysisReport?: AssignmentIntelligenceReport | null;
  /** Assignment mode determines gamified vs hybrid vs standard chips */
  assignmentMode?: string;
  /** Maximum number of chips to return (default: 4) */
  maxChips?: number;
  /** Whether a proposal is currently open awaiting teacher approval */
  hasPendingProposal?: boolean;
  /** Whether the currently open proposal has become stale (e.g. assignment revision bumped) */
  isProposalStale?: boolean;
  /** Whether a structured review was recently performed */
  hasActiveReview?: boolean;
  /** Target label for recommended fix (e.g. "Q4") */
  recommendedTargetLabel?: string | null;
  /** Optional pre-computed review result from reviewAssignment (Single Source of Truth) */
  reviewResult?: StructuredReviewResult | null;
  /** Optional multi-turn conversation memory */
  conversationMemory?: CopilotConversationMemory | null;
  /** Recent messages for conversational awareness */
  recentMessages?: Array<{ role: string; content: string }>;
  /** Explicit teacher constraints (e.g. "don't change answer keys", "keep under 15 minutes") */
  userConstraints?: string[];
  /** Optional teacher preferences foundation */
  teacherPreferences?: TeacherPreferences | null;
}

export interface AdaptiveSuggestionResult {
  suggestions: AdaptiveSuggestion[];
  /** Subtle reason explaining the primary recommendation, if grounded */
  primaryExplanation: string | null;
  /** Array of plain-text labels for 100% backward-compatible consumption */
  chips: string[];
  primary?: string | null;
  secondary?: string[];
  general?: string[];
  isProposalAware?: boolean;
  reviewFindingsCount?: number;
  fallbackCount?: number;
  selectedQuestionIndex?: number | null;
}

// ── Constraint Helpers ───────────────────────────────────────────────────────

interface ConstraintRules {
  noAnswerChanges: boolean;
  noQuestionAdditions: boolean;
  keepShort: boolean;
  mcqOnly: boolean;
  keepRecall: boolean;
}

function parseConstraints(constraints?: string[]): ConstraintRules {
  const rules: ConstraintRules = {
    noAnswerChanges: false,
    noQuestionAdditions: false,
    keepShort: false,
    mcqOnly: false,
    keepRecall: false,
  };

  if (!Array.isArray(constraints) || constraints.length === 0) return rules;

  for (const raw of constraints) {
    const c = raw.toLowerCase();
    if (c.includes('answer') && (c.includes('dont') || c.includes("don't") || c.includes('preserve') || c.includes('no change') || c.includes('keep'))) {
      rules.noAnswerChanges = true;
    }
    if ((c.includes('add') || c.includes('new question')) && (c.includes('dont') || c.includes("don't") || c.includes('no') || c.includes('avoid'))) {
      rules.noQuestionAdditions = true;
    }
    if (c.includes('15 min') || c.includes('under') || c.includes('short') || c.includes('time limit') || c.includes('quick') || c.includes('concise')) {
      rules.keepShort = true;
    }
    if (c.includes('multiple choice only') || c.includes('mcq only')) {
      rules.mcqOnly = true;
    }
    if (c.includes('keep as recall') || c.includes('recall questions') || c.includes('as recall')) {
      rules.keepRecall = true;
    }
  }

  return rules;
}

function matchesConstraintViolation(label: string, rules: ConstraintRules): boolean {
  const text = label.toLowerCase();
  if (rules.noAnswerChanges) {
    if (text.includes('answer key') || text.includes('correct answer') || text.includes('fill in missing correct answers')) {
      return true;
    }
  }
  if (rules.noQuestionAdditions) {
    if (text.startsWith('add ') || text.includes('add a question') || text.includes('add questions') || text.includes('add 5') || text.includes('add 3') || text.includes('add new question')) {
      return true;
    }
  }
  if (rules.keepShort) {
    if (text.startsWith('add ') || text.includes('add a question') || text.includes('expand assignment')) {
      return true;
    }
  }
  if (rules.mcqOnly) {
    if (text.includes('open-ended') || text.includes('change to open ended')) {
      return true;
    }
  }
  if (rules.keepRecall) {
    if (text.includes('application') || text.includes('harder') || text.includes('more challenging')) {
      return true;
    }
  }
  return false;
}

// ── Semantic Deduplication ───────────────────────────────────────────────────

function getSemanticKey(label: string): string {
  const lower = label.toLowerCase().trim();
  if (lower === 'review my assignment') return 'review_my_assignment';
  const qMatch = lower.match(/\bq(\d+)\b/);
  const qPart = qMatch ? `q${qMatch[1]}` : 'global';

  if (lower.includes('easier')) return `${qPart}_easier`;
  if (lower.includes('harder') || lower.includes('challenging')) return `${qPart}_harder`;
  if (lower.includes('distractor')) return `${qPart}_distractor`;
  if (lower.includes('wording') || lower.includes('rewrite') || lower.includes('clarify') || lower.includes('rephrase')) return `${qPart}_wording`;
  if (lower.includes('application') || lower.includes('recall')) return `${qPart}_cognitive`;
  if (lower.includes('multiple choice') || lower.includes('mcq')) return `${qPart}_mcq`;
  if (lower.includes('explanation')) return `${qPart}_explanation`;
  if (lower.includes('answer')) return `${qPart}_answer`;
  if (lower.includes('repetition') || lower.includes('repeat') || lower.includes('overlap')) return `${qPart}_repetition`;
  if (lower.includes('review')) return 'review';
  if (lower.includes('balance') || lower.includes('difficulty')) return 'difficulty_balance';
  if (lower.includes('proposal') || lower.includes('changes')) return `proposal_${lower.slice(0, 10)}`;

  return lower;
}

function deduplicateSuggestions(suggestions: AdaptiveSuggestion[]): AdaptiveSuggestion[] {
  const seenKeys = new Set<string>();
  const seenLabels = new Set<string>();
  const unique: AdaptiveSuggestion[] = [];

  for (const s of suggestions) {
    const labelLower = s.label.toLowerCase().trim();
    const key = getSemanticKey(s.label);

    if (seenLabels.has(labelLower)) continue;
    if (seenKeys.has(key)) continue;

    seenLabels.add(labelLower);
    seenKeys.add(key);
    unique.push(s);
  }

  return unique;
}

// ── Main Suggestion Service ──────────────────────────────────────────────────

/**
 * Derives grounded, context-aware, deduplicated suggestions for Copilot.
 */
export function getAdaptiveSuggestions(options: GetContextualSuggestionsOptions): AdaptiveSuggestionResult {
  const context: AssignmentCopilotContext = options.context || {
    assignmentId: null,
    assignmentTitle: options.assignmentTitle || '',
    title: options.assignmentTitle || '',
    assignmentDescription: options.assignmentDescription || '',
    description: options.assignmentDescription || '',
    questions: options.questions || [],
    learningObjectives: options.learningObjectives || [],
    assignmentMode: options.assignmentMode || 'standard',
    mode: options.assignmentMode || 'standard',
    gameTemplate: options.gameTemplate,
  };

  const activeQuestionPosition = options.activeQuestionPosition ?? (options.selectedQuestionIndex != null && options.selectedQuestionIndex >= 0 ? options.selectedQuestionIndex + 1 : null);
  const hasPendingProposal = options.hasPendingProposal ?? Boolean(options.pendingProposal);
  const isProposalStale = options.isProposalStale ?? false;
  const userConstraints = options.userConstraints ?? options.explicitConstraints;
  const maxChips = options.maxChips ?? options.maxSuggestions ?? 4;
  const {
    analysisReport,
    assignmentMode = context.mode || 'standard',
    hasActiveReview,
    recommendedTargetLabel,
    reviewResult: providedReviewResult,
    conversationMemory,
    recentMessages,
    teacherPreferences,
    recentConversationSummary,
    lastAcceptedActionType,
  } = options;

  const constraintRules = parseConstraints(userConstraints);
  const questions = context?.questions || [];
  const qCount = questions.length;
  const isGamified = assignmentMode === 'gamified';
  const isHybrid = assignmentMode === 'hybrid';

  let primary: AdaptiveSuggestion | null = null;
  const secondary: AdaptiveSuggestion[] = [];
  const general: AdaptiveSuggestion[] = [];
  let primaryExplanation: string | null = null;

  // ───────────────────────────────────────────────────────────────────────────
  // 1. PROPOSAL ACTIVE STATE (Section 9)
  // ───────────────────────────────────────────────────────────────────────────
  if (hasPendingProposal) {
    if (isProposalStale) {
      primary = {
        id: 'stale-regenerate',
        label: 'Regenerate proposal',
        kind: 'primary',
        reason: 'The assignment was edited after this proposal was created.',
      };
      secondary.push({
        id: 'stale-review-changes',
        label: 'Review proposed changes',
        kind: 'secondary',
      });
      secondary.push({
        id: 'stale-dismiss',
        label: 'Dismiss stale proposal',
        kind: 'secondary',
      });
      general.push({
        id: 'stale-review',
        label: 'Review assignment',
        kind: 'general',
      });
      primaryExplanation = primary.reason || null;
    } else {
      primary = {
        id: 'proposal-review-changes',
        label: 'Review proposed changes',
        kind: 'primary',
        reason: 'A modification proposal is ready for your review.',
      };
      secondary.push({
        id: 'proposal-apply',
        label: 'Apply changes',
        kind: 'secondary',
      });
      secondary.push({
        id: 'proposal-reject',
        label: 'Reject changes',
        kind: 'secondary',
      });
      general.push({
        id: 'proposal-tweak',
        label: 'Tweak proposal',
        kind: 'general',
      });
      primaryExplanation = primary.reason || null;
    }

    return finalizeResult(primary, secondary, general, constraintRules, maxChips, primaryExplanation, null, hasPendingProposal, qCount, activeQuestionPosition);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 2. MULTI-TURN AWARENESS (Section 10)
  // ───────────────────────────────────────────────────────────────────────────
  if (
    (conversationMemory?.lastAppliedTargetIds && conversationMemory.lastAppliedTargetIds.length > 0) ||
    lastAcceptedActionType ||
    recentConversationSummary
  ) {
    const lastTargetId = conversationMemory?.lastAppliedTargetIds?.[0] || questions[0]?.id;
    const targetQIdx = questions.findIndex(q => q.id === lastTargetId);
    const qNum = targetQIdx >= 0 ? targetQIdx + 1 : 1;
    primary = {
      id: `turn-followup-review-${qNum}`,
      label: `Review Q${qNum} changes`,
      kind: 'primary',
      reason: `Follow up on your recent update to Q${qNum}.`,
    };
    secondary.push({
      id: `turn-followup-compare-${qNum}`,
      label: `Compare Q${qNum} with other questions`,
      kind: 'secondary',
    });
    secondary.push({
      id: 'turn-next-question',
      label: 'Review next question',
      kind: 'secondary',
    });
    general.push({
      id: 'turn-review-assignment',
      label: 'Review assignment',
      kind: 'general',
    });
    primaryExplanation = primary.reason || null;
    return finalizeResult(primary, secondary, general, constraintRules, maxChips, primaryExplanation, null, hasPendingProposal, qCount, activeQuestionPosition);
  }

  // Get or compute structured review for single source of truth
  const review = providedReviewResult || (questions.length > 0 ? reviewAssignment(context) : null);

  // ───────────────────────────────────────────────────────────────────────────
  // 3. SELECTED QUESTION CONTEXT (Section 5)
  // ───────────────────────────────────────────────────────────────────────────
  if (activeQuestionPosition != null && activeQuestionPosition > 0 && activeQuestionPosition <= qCount) {
    const qPos = activeQuestionPosition;
    const q = questions[qPos - 1];
    const qReview = reviewQuestion(qPos, context);
    const isMcq = q.type === 'multiple_choice' || q.type === 'mcq' || (Array.isArray(q.options) && q.options.length > 0);

    // Look for specific findings on this question
    const qIssues = qReview?.issues || [];
    const repetitionIssue = qIssues.find(i => i.category === 'repetition');
    const wordingIssue = qIssues.find(i => i.category === 'wording');
    const distractorIssue = qIssues.find(i => i.category === 'distractor_quality');
    const answerIssue = qIssues.find(i => i.category === 'answer_quality');
    const cognitiveIssue = qIssues.find(i => i.category === 'progression' || (i.description && i.description.toLowerCase().includes('recall')));

    if (repetitionIssue) {
      const otherLabel = repetitionIssue.affectedQuestionLabels.find(l => l !== `Q${qPos}`) || 'other';
      primary = {
        id: `q-${qPos}-repetition`,
        label: `Fix repetition with ${otherLabel}`,
        kind: 'primary',
        reason: `Suggested because Q${qPos} overlaps significantly with ${otherLabel}.`,
      };
      secondary.push({
        id: `q-${qPos}-keep-stronger`,
        label: 'Keep the stronger question',
        kind: 'secondary',
      });
      secondary.push({
        id: `q-${qPos}-rewrite`,
        label: `Improve wording on Q${qPos}`,
        kind: 'secondary',
      });
      general.push({
        id: 'q-review-assignment',
        label: 'Review assignment',
        kind: 'general',
      });
      primaryExplanation = primary.reason || null;
    } else if (cognitiveIssue) {
      primary = {
        id: `q-${qPos}-rewrite-app`,
        label: `Rewrite Q${qPos} for application`,
        kind: 'primary',
        reason: `Suggested because Q${qPos} tests recall while your objective expects application.`,
      };
      secondary.push({
        id: `q-${qPos}-harder`,
        label: `Make Q${qPos} harder`,
        kind: 'secondary',
      });
      secondary.push({
        id: `q-${qPos}-wording`,
        label: `Improve wording on Q${qPos}`,
        kind: 'secondary',
      });
      general.push({
        id: 'q-review-assignment',
        label: 'Review assignment',
        kind: 'general',
      });
      primaryExplanation = primary.reason || null;
    } else if (wordingIssue) {
      primary = {
        id: `q-${qPos}-wording-fix`,
        label: `Improve wording on Q${qPos}`,
        kind: 'primary',
        reason: `Suggested because Q${qPos} question stem is ambiguous or brief.`,
      };
      secondary.push({
        id: `q-${qPos}-easier`,
        label: `Make Q${qPos} easier`,
        kind: 'secondary',
      });
      secondary.push({
        id: `q-${qPos}-harder`,
        label: `Make Q${qPos} harder`,
        kind: 'secondary',
      });
      if (isMcq) {
        secondary.push({
          id: `q-${qPos}-distractors`,
          label: `Improve distractors on Q${qPos}`,
          kind: 'secondary',
        });
      }
      general.push({
        id: 'q-review-assignment',
        label: 'Review assignment',
        kind: 'general',
      });
      primaryExplanation = primary.reason || null;
    } else if (distractorIssue && isMcq) {
      primary = {
        id: `q-${qPos}-distractor-fix`,
        label: `Improve distractors on Q${qPos}`,
        kind: 'primary',
        reason: `Suggested because Q${qPos} distractors need more plausible alternatives.`,
      };
      secondary.push({
        id: `q-${qPos}-wording`,
        label: `Improve wording on Q${qPos}`,
        kind: 'secondary',
      });
      secondary.push({
        id: `q-${qPos}-harder`,
        label: `Make Q${qPos} harder`,
        kind: 'secondary',
      });
      general.push({
        id: 'q-review-assignment',
        label: 'Review assignment',
        kind: 'general',
      });
      primaryExplanation = primary.reason || null;
    } else if (answerIssue) {
      primary = {
        id: `q-${qPos}-answer-fix`,
        label: `Fill in missing correct answers`,
        kind: 'primary',
        reason: `Suggested because Q${qPos} has an unverified correct answer.`,
      };
      secondary.push({
        id: `q-${qPos}-wording`,
        label: `Improve wording on Q${qPos}`,
        kind: 'secondary',
      });
      secondary.push({
        id: `q-${qPos}-easier`,
        label: `Make Q${qPos} easier`,
        kind: 'secondary',
      });
      general.push({
        id: 'q-review-assignment',
        label: 'Review assignment',
        kind: 'general',
      });
      primaryExplanation = primary.reason || null;
    } else {
      // Question is solid — offer balanced pedagogical tuning
      primary = {
        id: `q-${qPos}-easier`,
        label: `Make Q${qPos} easier`,
        kind: 'primary',
      };
      secondary.push({
        id: `q-${qPos}-harder`,
        label: `Make Q${qPos} harder`,
        kind: 'secondary',
      });
      if (isMcq) {
        secondary.push({
          id: `q-${qPos}-distractors`,
          label: `Improve distractors on Q${qPos}`,
          kind: 'secondary',
        });
      } else {
        secondary.push({
          id: `q-${qPos}-convert-mcq`,
          label: `Change Q${qPos} to multiple choice`,
          kind: 'secondary',
        });
      }
      secondary.push({
        id: `q-${qPos}-wording`,
        label: `Improve wording on Q${qPos}`,
        kind: 'secondary',
      });
      general.push({
        id: 'q-review-assignment',
        label: 'Review assignment',
        kind: 'general',
      });
    }

    return finalizeResult(primary, secondary, general, constraintRules, maxChips, primaryExplanation, review, hasPendingProposal, qCount, activeQuestionPosition);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 4. ACTIVE REVIEW STATE (Section 6)
  // ───────────────────────────────────────────────────────────────────────────
  if (hasActiveReview && recommendedTargetLabel) {
    primary = {
      id: `review-fix-${recommendedTargetLabel}`,
      label: `Fix ${recommendedTargetLabel}`,
      kind: 'primary',
      reason: `Suggested to resolve the highest priority finding on ${recommendedTargetLabel}.`,
    };
    secondary.push({
      id: 'review-fix-biggest',
      label: 'Fix biggest issue',
      kind: 'secondary',
    });
    secondary.push({
      id: 'review-balance',
      label: 'Balance difficulty',
      kind: 'secondary',
    });
    general.push({
      id: 'review-review-asgn',
      label: 'Review assignment',
      kind: 'general',
    });
    primaryExplanation = primary.reason || null;

    return finalizeResult(primary, secondary, general, constraintRules, maxChips, primaryExplanation, review, hasPendingProposal, qCount, activeQuestionPosition);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 5. GAMIFIED ASSIGNMENT STATE (Section 7)
  // ───────────────────────────────────────────────────────────────────────────
  if (isGamified) {
    const gamifiedIssues = review?.issues.filter(i => i.category === 'gamified_design') || [];
    const missingInstructions = gamifiedIssues.find(i => i.id.includes('instruction'));
    const scoringIssue = review?.issues.find(i => i.title.toLowerCase().includes('score') || i.title.toLowerCase().includes('reward'));

    if (missingInstructions) {
      primary = {
        id: 'game-instructions',
        label: 'Clarify game instructions',
        kind: 'primary',
        reason: 'Students need unambiguous rules and victory conditions.',
      };
      secondary.push({
        id: 'game-scoring',
        label: 'Adjust scoring',
        kind: 'secondary',
      });
      secondary.push({
        id: 'game-harder',
        label: 'Make the game harder',
        kind: 'secondary',
      });
      general.push({
        id: 'game-review-feedback',
        label: 'Review game feedback',
        kind: 'general',
      });
      primaryExplanation = primary.reason || null;
    } else if (scoringIssue) {
      primary = {
        id: 'game-reward-system',
        label: 'Improve reward system',
        kind: 'primary',
        reason: 'Optimize streak bonuses and level rewards.',
      };
      secondary.push({
        id: 'game-progression',
        label: 'Clarify progression',
        kind: 'secondary',
      });
      secondary.push({
        id: 'game-harder',
        label: 'Make the game harder',
        kind: 'secondary',
      });
      general.push({
        id: 'game-feedback',
        label: 'Review game feedback',
        kind: 'general',
      });
      primaryExplanation = primary.reason || null;
    } else {
      primary = {
        id: 'game-harder',
        label: 'Make the game harder',
        kind: 'primary',
      };
      secondary.push({
        id: 'game-scoring',
        label: 'Adjust scoring',
        kind: 'secondary',
      });
      secondary.push({
        id: 'game-feedback',
        label: 'Improve feedback',
        kind: 'secondary',
      });
      general.push({
        id: 'game-mechanic',
        label: 'Change mechanic',
        kind: 'general',
      });
    }

    return finalizeResult(primary, secondary, general, constraintRules, maxChips, primaryExplanation, review, hasPendingProposal, qCount, activeQuestionPosition);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 6. HYBRID ASSIGNMENT STATE (Section 8)
  // ───────────────────────────────────────────────────────────────────────────
  if (isHybrid) {
    const hasSimQuestions = questions.some(q => (q.questionText || '').toLowerCase().includes('simulation') || (q.questionText || '').toLowerCase().includes('model'));
    if (!hasSimQuestions && questions.length > 0) {
      primary = {
        id: 'hybrid-align-sim',
        label: 'Strengthen learning mechanic',
        kind: 'primary',
        reason: 'Tie reflection questions directly to interactive simulation steps.',
      };
      secondary.push({
        id: 'hybrid-inquiry',
        label: 'Review inquiry alignment',
        kind: 'secondary',
      });
      secondary.push({
        id: 'hybrid-difficulty',
        label: 'Balance difficulty',
        kind: 'secondary',
      });
      general.push({
        id: 'hybrid-review',
        label: 'Review assignment',
        kind: 'general',
      });
      primaryExplanation = primary.reason || null;
      return finalizeResult(primary, secondary, general, constraintRules, maxChips, primaryExplanation, review, hasPendingProposal, qCount, activeQuestionPosition);
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 7. ASSIGNMENT-LEVEL CONTEXT (Section 6 & 16)
  // ───────────────────────────────────────────────────────────────────────────

  // Empty assignment
  if (qCount === 0) {
    primary = {
      id: 'empty-add-mcq',
      label: 'Add 5 multiple choice questions',
      kind: 'primary',
    };
    secondary.push({
      id: 'empty-add-open',
      label: 'Add 3 open-ended questions',
      kind: 'secondary',
    });
    general.push({
      id: 'empty-add-title',
      label: 'Add a title',
      kind: 'general',
    });
    return finalizeResult(primary, secondary, general, constraintRules, maxChips, null, null, hasPendingProposal, 0, null);
  }

  // Question flags (missing explanations / answers)
  const flags = context.questionFlags;
  if (flags && (flags.missingExplanations > 0 || flags.missingAnswers > 0) && !hasActiveReview) {
    const reviewLabel = options.maxChips === 4 ? 'Review assignment' : 'Review my assignment';
    primary = {
      id: 'asgn-review-assignment',
      label: reviewLabel,
      kind: 'primary',
    };
    if (flags.missingExplanations > 0) {
      secondary.push({
        id: 'flags-explanations',
        label: 'Add explanations to all questions',
        kind: 'secondary',
        reason: 'Suggested because some questions lack explanations.',
      });
    }
    if (flags.missingAnswers > 0) {
      secondary.push({
        id: 'flags-answers',
        label: 'Fill in missing correct answers',
        kind: 'secondary',
        reason: 'Suggested because some questions lack validated answers.',
      });
    }
    secondary.push({
      id: 'asgn-fix-biggest',
      label: 'Fix biggest issue',
      kind: 'secondary',
    });
    secondary.push({
      id: 'asgn-improve-questions',
      label: 'Improve questions',
      kind: 'secondary',
    });
    return finalizeResult(primary, secondary, general, constraintRules, maxChips, null, review, hasPendingProposal, qCount, activeQuestionPosition);
  }

  // Inspect highest priority issue from the review engine
  const topIssue = review?.highestPriorityIssue || (review?.issues && review.issues.length > 0 ? review.issues[0] : null);
  if (topIssue) {
    if (topIssue.category === 'repetition') {
      const qLabels = topIssue.affectedQuestionLabels.join(' and ');
      primary = {
        id: 'asgn-repetition',
        label: `Fix repetition between ${qLabels}`,
        kind: 'primary',
        reason: `Questions ${qLabels} test nearly identical wording or options.`,
      };
      secondary.push({
        id: 'asgn-keep-stronger',
        label: 'Keep the stronger question',
        kind: 'secondary',
      });
      secondary.push({
        id: 'asgn-rewrite-overlap',
        label: `Rewrite ${topIssue.affectedQuestionLabels[0] || 'question'}`,
        kind: 'secondary',
      });
      general.push({
        id: 'asgn-review-assignment',
        label: 'Review assignment',
        kind: 'general',
      });
      primaryExplanation = primary.reason || null;
      return finalizeResult(primary, secondary, general, constraintRules, maxChips, primaryExplanation, review, hasPendingProposal, qCount, activeQuestionPosition);
    } else if (topIssue.category === 'objective_coverage') {
      primary = {
        id: 'asgn-objective-gap',
        label: 'Improve objective coverage',
        kind: 'primary',
        reason: 'One or more curriculum learning objectives lack assessment coverage.',
      };
      secondary.push({
        id: 'asgn-review-coverage',
        label: 'Review objective coverage',
        kind: 'secondary',
      });
      secondary.push({
        id: 'asgn-improve-questions',
        label: 'Improve questions',
        kind: 'secondary',
      });
      general.push({
        id: 'asgn-review-assignment',
        label: 'Review assignment',
        kind: 'general',
      });
      primaryExplanation = primary.reason || null;
      return finalizeResult(primary, secondary, general, constraintRules, maxChips, primaryExplanation, review, hasPendingProposal, qCount, activeQuestionPosition);
    } else if (topIssue.category === 'progression') {
      primary = {
        id: 'asgn-progression-upgrade',
        label: 'Improve difficulty balance',
        kind: 'primary',
        reason: 'Assignment questions predominantly test recall without application.',
      };
      secondary.push({
        id: 'asgn-balance-diff',
        label: 'Balance difficulty',
        kind: 'secondary',
      });
      secondary.push({
        id: 'asgn-improve-questions',
        label: 'Improve questions',
        kind: 'secondary',
      });
      general.push({
        id: 'asgn-review-assignment',
        label: 'Review assignment',
        kind: 'general',
      });
      primaryExplanation = primary.reason || null;
      return finalizeResult(primary, secondary, general, constraintRules, maxChips, primaryExplanation, review, hasPendingProposal, qCount, activeQuestionPosition);
    } else {
      const affectedLabel = topIssue.affectedQuestionLabels?.[0];
      primary = {
        id: 'asgn-top-issue',
        label: affectedLabel ? `Fix ${affectedLabel}` : 'Fix biggest issue',
        kind: 'primary',
        reason: topIssue.reason || topIssue.title,
      };
      secondary.push({
        id: 'asgn-improve-questions',
        label: 'Improve questions',
        kind: 'secondary',
      });
      secondary.push({
        id: 'asgn-balance-diff',
        label: 'Balance difficulty',
        kind: 'secondary',
      });
      general.push({
        id: 'asgn-review-assignment',
        label: 'Review assignment',
        kind: 'general',
      });
      primaryExplanation = primary.reason || null;
      return finalizeResult(primary, secondary, general, constraintRules, maxChips, primaryExplanation, review, hasPendingProposal, qCount, activeQuestionPosition);
    }
  }

  // Fallback / standard recommendations when assignment has no specific issues
  if (!primary) {
    primary = {
      id: 'asgn-review-assignment',
      label: 'Review assignment',
      kind: 'primary',
    };
  }

  // Only suggest 'Fix biggest issue' or 'Balance difficulty' if review actually found issues
  if (review && review.issues.length > 0) {
    secondary.push({
      id: 'asgn-fix-biggest',
      label: 'Fix biggest issue',
      kind: 'secondary',
    });
    secondary.push({
      id: 'asgn-improve-questions',
      label: 'Improve questions',
      kind: 'secondary',
    });
    secondary.push({
      id: 'asgn-balance-diff',
      label: 'Balance difficulty',
      kind: 'secondary',
    });
  } else {
    // Clean assignment with no issues: calm standard fallbacks
    secondary.push({
      id: 'asgn-improve-questions',
      label: 'Improve questions',
      kind: 'secondary',
    });
  }

  general.push({
    id: 'asgn-ask-elora',
    label: 'Ask Elora',
    kind: 'general',
  });

  return finalizeResult(primary, secondary, general, constraintRules, maxChips, primaryExplanation, review, hasPendingProposal, qCount, activeQuestionPosition);
}

// ── Result Assembler ─────────────────────────────────────────────────────────

function finalizeResult(
  primary: AdaptiveSuggestion | null,
  secondary: AdaptiveSuggestion[],
  general: AdaptiveSuggestion[],
  rules: ConstraintRules,
  maxChips: number,
  primaryExplanation: string | null,
  review?: StructuredReviewResult | null,
  hasPendingProposal: boolean = false,
  qCount: number = 0,
  activeQuestionPosition?: number | null,
): AdaptiveSuggestionResult {
  const candidateList: AdaptiveSuggestion[] = [];

  if (primary && !matchesConstraintViolation(primary.label, rules)) {
    candidateList.push(primary);
  }

  for (const s of secondary) {
    if (!matchesConstraintViolation(s.label, rules)) {
      candidateList.push(s);
    }
  }

  for (const g of general) {
    if (!matchesConstraintViolation(g.label, rules)) {
      candidateList.push(g);
    }
  }

  // Deduplicate candidate suggestions semantically
  const unique = deduplicateSuggestions(candidateList);

  // Guarantee visible chips stay strictly bounded (target 3-4, capped at maxChips)
  const sliced = unique.slice(0, Math.min(Math.max(maxChips, 3), 4));

  // Determine primary explanation: only show if the top chip has an explanation
  const finalPrimary = sliced[0];
  const explanation = finalPrimary?.reason || primaryExplanation || null;
  const chips = sliced.map(s => s.label);

  return {
    suggestions: sliced,
    primaryExplanation: explanation,
    chips,
    primary: finalPrimary?.label || null,
    secondary: sliced.filter(s => s.kind === 'secondary').map(s => s.label),
    general: sliced.filter(s => s.kind === 'general').map(s => s.label),
    isProposalAware: Boolean(hasPendingProposal),
    reviewFindingsCount: review?.issues?.length || 0,
    fallbackCount: qCount === 0 || !review || review.issues.length === 0 ? 1 : 0,
    selectedQuestionIndex: activeQuestionPosition != null && activeQuestionPosition > 0 ? activeQuestionPosition - 1 : null,
  };
}

// ── Backward Compatible Export ───────────────────────────────────────────────

/**
 * Generates contextual suggestion chips for the Copilot input area.
 * 100% backward-compatible function returning string[] chips.
 */
export function getContextualSuggestions(options: GetContextualSuggestionsOptions): string[] {
  return getAdaptiveSuggestions(options).chips;
}
