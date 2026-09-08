/**
 * src/services/copilotAssignmentFeedbackService.ts
 *
 * Assignment Feedback / Analysis Service for Copilot.
 *
 * Handles "analysis" intent resolutions from the NLU router.
 * Connects the deterministic Assignment Intelligence Engine to the Copilot chat
 * by producing a narrative response and, optionally, a structured edit proposal.
 *
 * Pipeline:
 *   1. Run analyzeAssignment() — pure, deterministic, no LLM
 *   2. Format findings into a compact analysis summary
 *   3. Call LLM to generate a teacher-friendly narrative + optional actionable proposal
 *   4. If the narrative includes structured actions, build an AssignmentEditProposal
 *   5. Return CopilotFeedbackResult
 *
 * Guarantees:
 *   - Never mutates assignment state
 *   - LLM is ONLY used for narrative generation
 *   - Any edit actions from the LLM still go through the full validation pipeline
 *   - Safe fallback on LLM error: returns narrative from the deterministic analysis only
 */

import type {
  AssignmentCopilotContext,
  CopilotFeedbackResult,
  NluIntentResolution,
} from './copilotAssignmentTypes';
import { analyzeAssignment } from './assignmentIntelligenceService';
import type { AssignmentIntelligenceReport } from './assignmentIntelligenceTypes';
import {
  reviewAssignment,
  reviewQuestion,
  type StructuredReviewResult,
  type QuestionReviewResult,
} from './copilotAssignmentReviewEngine';
import type { CopilotConversationMemory } from './copilotConversationMemory';
import { updateMemoryOnReview } from './copilotConversationMemory';
import { serializeAssignmentCopilotContext } from './assignmentCopilotContext';
import { parseCopilotAssignmentResponse } from './copilotAssignmentResponseParser';
import { resolveActionQuestionReferences } from './assignmentQuestionReferenceResolver';
import { validateCopilotAssignmentResponse } from './copilotAssignmentResponseValidator';
import { createAssignmentEditProposal } from './copilotAssignmentProposalService';
import { callEloraCopilot } from '../lib/api/eloraCopilotClient';
import type { CanonicalAssignmentRecord } from '../types/assignmentTypes';

export interface RunAssignmentFeedbackInput {
  message: string;
  context: AssignmentCopilotContext;
  analysisType: 'review' | 'find_weak' | 'check_coverage' | 'general' | 'repetition' | 'prioritize' | 'compare' | 'concept_alignment';
  /** Optional queried concept for alignment checks */
  concept?: string;
  /** Snapshot of the current assignment state for building proposals */
  currentSnapshot: CanonicalAssignmentRecord;
  targetQuestionIds?: string[];
  conversationMemory?: CopilotConversationMemory | null;
  signal?: AbortSignal;
  customLlmCaller?: (payload: { systemPrompt: string; userPrompt: string; signal?: AbortSignal }) => Promise<string>;
}

// ── Analysis Report Serializer ────────────────────────────────────────────────

function serializeIntelligenceReport(report: AssignmentIntelligenceReport): string {
  const lines: string[] = ['=== ASSIGNMENT ANALYSIS RESULTS ==='];

  lines.push(`Overall Score: ${report.overallScore}/100`);
  lines.push(`Structural Quality: ${report.dimensions.structuralQuality.score}/100`);
  lines.push(`Variety: ${report.dimensions.variety.score}/100`);
  lines.push(`Difficulty Balance: ${report.dimensions.difficultyBalance.score}/100`);
  lines.push(`Time Fit: ${report.dimensions.timeFit.score}/100`);

  if (report.findings.length > 0) {
    lines.push('\n--- Findings ---');
    for (const finding of report.findings) {
      const icon = finding.severity === 'warning' ? '🔴' : finding.severity === 'suggestion' ? '🟡' : '🟢';
      lines.push(`${icon} [${finding.analyzer}] ${finding.title}`);
      lines.push(`   ${finding.description}`);
      if (finding.affectedQuestionIds && finding.affectedQuestionIds.length > 0) {
        lines.push(`   Affects: ${finding.affectedQuestionIds.join(', ')}`);
      }
      if (finding.recommendation) {
        lines.push(`   Recommendation: ${finding.recommendation}`);
      }
    }
  } else {
    lines.push('\n✅ No significant issues found.');
  }

  return lines.join('\n');
}

// ── Feedback System Prompt ────────────────────────────────────────────────────

function buildFeedbackSystemPrompt(): string {
  return `You are Elora Assignment Copilot, reviewing an assignment and providing actionable feedback.

You have been given:
1. The current assignment context (title, questions, answers, etc.)
2. A structured analysis report from the Assignment Intelligence Engine

YOUR TASK:
Write a helpful, specific, teacher-friendly response that:
- Always references concrete evidence from the analysis report (do NOT invent weaknesses that are absent from the report)
- Opens with a clear summary: "I analyzed this assignment and found [N] areas worth improving..." (or highlights strong areas if score is high)
- Groups findings by theme: Quality & Clarity, Coverage & Alignment, Difficulty & Variety
- Names specific question numbers (e.g. "Question 2", "Question 5") rather than generic advice
- Uses clear emoji icons: 🟢 for strengths, 🟡 for suggestions, 🔴 for warnings
- Ends with 1-3 specific, concrete proposed improvements IF the analysis supports them

RESPONSE FORMAT:
You must return a JSON object in a \`\`\`json block:

{
  "narrative": "Your formatted markdown feedback message here. Use markdown with bullet points, bold text, and emojis. Mention specific question numbers.",
  "summary": "One sentence summary of the review",
  "hasProposedActions": false,
  "actions": [],
  "requiresConfirmation": true
}

If you can propose specific, safe improvements as structured actions, set "hasProposedActions": true and include them in "actions" using these types ONLY:
- UPDATE_QUESTION: { "type": "UPDATE_QUESTION", "questionId": "<existing_id>", "changes": { ... } }
- ADD_QUESTION: { "type": "ADD_QUESTION", "question": { ... } }
- DELETE_QUESTION: { "type": "DELETE_QUESTION", "questionId": "<existing_id>" }
- UPDATE_ASSIGNMENT_METADATA: { "type": "UPDATE_ASSIGNMENT_METADATA", "changes": { ... } }

CRITICAL RULES:
- NEVER modify id, revision, teacherId, userId, createdAt, updatedAt
- For UPDATE_QUESTION and DELETE_QUESTION, use the exact question ID from the context
- If no changes are appropriate, set "hasProposedActions": false and "actions": []
- Keep the narrative concise but specific — 150-300 words is ideal
- Make the tone encouraging, constructive, and evidence-grounded`;
}

function buildFeedbackUserPrompt(
  context: AssignmentCopilotContext,
  report: AssignmentIntelligenceReport,
  message: string,
  analysisType: string
): string {
  const serialized = serializeAssignmentCopilotContext(context);
  const analysisText = serializeIntelligenceReport(report);

  const focusInstruction =
    analysisType === 'find_weak'
      ? 'Focus especially on weak questions, unclear wording, and missing answers.'
      : analysisType === 'check_coverage'
      ? 'Focus especially on whether the questions cover the learning objectives and topic adequately.'
      : 'Provide a balanced review covering all dimensions.';

  return `${serialized}

${analysisText}

=== TEACHER REQUEST ===
"${message}"

${focusInstruction}

Generate your feedback response as JSON:`;
}

// ── Smart Narrative Builders ──────────────────────────────────────────────────

function buildSmartReviewNarrative(review: StructuredReviewResult): string {
  const lines: string[] = [];
  lines.push(review.summary);

  if (review.issues.length > 0) {
    lines.push('');
    review.topPriorityIssues.slice(0, 3).forEach((issue, idx) => {
      lines.push(`${idx + 1}. [${issue.priorityLevel?.toUpperCase() || 'HIGH'}] ${issue.title}.`);
    });
    lines.push('');
    lines.push('I can fix these together.');
  }

  return lines.join('\n');
}

function buildQuestionReviewNarrative(qReview: QuestionReviewResult): string {
  const lines: string[] = [];
  lines.push(`**Question ${qReview.questionNumber} Review:**`);
  if (qReview.issues.length === 0) {
    lines.push('Question looks well-structured with clear wording, distinct choices, and verified answers.');
    lines.push('No significant quality issues were detected.');
  } else {
    qReview.issues.forEach((iss, idx) => {
      lines.push(`${idx + 1}. ${iss.title} — ${iss.description}`);
    });
    if (qReview.recommendedAction) {
      lines.push(`\n**Recommended action:** ${qReview.recommendedAction}`);
    }
  }
  return lines.join('\n');
}

function buildRepetitionReviewNarrative(
  q1Id: string,
  q2Id: string,
  review: StructuredReviewResult,
  questions: any[]
): string {
  const idx1 = questions.findIndex((q) => q.id === q1Id);
  const idx2 = questions.findIndex((q) => q.id === q2Id);
  const q1Num = idx1 !== -1 ? idx1 + 1 : 1;
  const q2Num = idx2 !== -1 ? idx2 + 1 : 2;

  const rep = review.metrics.repetitionPairs.find(
    (r) => (r.q1Id === q1Id && r.q2Id === q2Id) || (r.q1Id === q2Id && r.q2Id === q1Id)
  );

  const lines: string[] = [];
  lines.push(`**Similarity Analysis (Q${q1Num} vs Q${q2Num}):**`);
  if (rep) {
    lines.push(`Questions ${q1Num} and ${q2Num} overlap heavily (${Math.round(rep.similarity * 100)}% match).`);
    lines.push(`• Evidence: ${rep.reason}`);
    lines.push(`• Recommended Action: Replace Question ${q2Num} to assess a distinct skill.`);
  } else {
    lines.push(`Questions ${q1Num} and ${q2Num} test distinct concepts with no significant repetition detected.`);
  }
  return lines.join('\n');
}

function buildPrioritizeNarrative(review: StructuredReviewResult): string {
  if (!review.highestPriorityIssue) {
    return 'I analyzed the assignment and found no critical issues. It looks ready to go!';
  }

  const lines: string[] = [];
  const top = review.highestPriorityIssue;
  
  lines.push(`**Highest Priority Issue: ${top.title}**`);
  lines.push(`• **Observation:** ${top.description}`);
  if (top.evidence) lines.push(`• **Evidence:** ${top.evidence}`);
  if (top.reason) lines.push(`• **Pedagogical Impact:** ${top.reason}`);
  if (top.recommendedAction) lines.push(`\n**Recommendation:** ${top.recommendedAction}`);

  const secondary = review.topPriorityIssues.filter(i => i.id !== top.id).slice(0, 2);
  if (secondary.length > 0) {
    lines.push('\n**Secondary Issues:**');
    secondary.forEach(iss => {
      lines.push(`• ${iss.title} (${iss.priorityLevel})`);
    });
  }

  return lines.join('\n');
}

import { compareQuestions } from './copilotAssignmentReviewEngine';

function buildCompareNarrative(q1Id: string, q2Id: string, context: AssignmentCopilotContext): string {
  const result = compareQuestions(q1Id, q2Id, context);
  if (!result) return 'Could not compare the specified questions. They may not exist in this assignment.';

  const qAIndex = context.questions.findIndex(q => q.id === q1Id) + 1;
  const qBIndex = context.questions.findIndex(q => q.id === q2Id) + 1;

  const lines: string[] = [];
  lines.push(`**Comparison: Question ${qAIndex} vs Question ${qBIndex}**`);
  lines.push('');
  
  result.differences.forEach(diff => {
    lines.push(`• ${diff}`);
  });

  lines.push('');
  lines.push(`**Conclusion:** ${result.conclusion}`);
  return lines.join('\n');
}

function buildConceptAlignmentNarrative(
  context: AssignmentCopilotContext,
  targetQuestionId?: string,
  queriedConcept?: string
): string {
  const lines: string[] = [];

  if (targetQuestionId) {
    const qIndex = context.questions.findIndex(q => q.id === targetQuestionId);
    const q = context.questions[qIndex];
    const qNum = qIndex >= 0 ? qIndex + 1 : 1;

    if (!q) return 'Could not find the specified question to analyze concept alignment.';

    const qConcept = (q as any).concept || (q as any).targetConcept;
    lines.push(`**Concept Alignment: Question ${qNum} (Q${qNum})**`);
    lines.push('');

    if (queriedConcept) {
      const isMatch = qConcept
        ? qConcept.toLowerCase().includes(queriedConcept.toLowerCase()) || queriedConcept.toLowerCase().includes(qConcept.toLowerCase())
        : (q.questionText || (q as any).question || '').toLowerCase().includes(queriedConcept.toLowerCase());

      if (isMatch) {
        lines.push(`✅ **Yes.** Question ${qNum} (Q${qNum}) directly targets **${qConcept || queriedConcept}**.`);
      } else {
        lines.push(`⚠️ Question ${qNum} (Q${qNum}) is primarily focused on **${qConcept || 'general curriculum skills'}** rather than "${queriedConcept}".`);
      }
    } else if (qConcept) {
      lines.push(`Question ${qNum} (Q${qNum}) specifically assesses **${qConcept}**.`);
    } else {
      lines.push(`Question ${qNum} (Q${qNum}) tests foundational skills, but does not carry an explicit fine-grained concept tag.`);
    }

    if ((q as any).misconception) {
      lines.push(`• **Diagnostic target:** Addresses the misconception: *"${(q as any).misconception}"*.`);
    }

    return lines.join('\n');
  }

  // Assignment-wide alignment
  lines.push('**Assignment Concept Alignment**');
  lines.push('');

  const coverage = context.conceptCoverage;
  if (coverage && coverage.covered.length > 0) {
    lines.push(`• **Covered Concepts:** ${coverage.covered.join(', ')}`);
    if (coverage.weakOrMissing.length > 0) {
      lines.push(`• **Missing or Under-represented:** ${coverage.weakOrMissing.join(', ')}`);
    }
  } else if (context.targetConcepts && context.targetConcepts.length > 0) {
    lines.push(`• **Target Concepts:** ${context.targetConcepts.join(', ')}`);
  } else {
    lines.push('• Concepts are distributed across the assignment questions based on subject objectives.');
  }

  if (queriedConcept) {
    const matchingQs = context.questions
      .map((q, i) => ({ q, num: i + 1 }))
      .filter(({ q }) => {
        const c = ((q as any).concept || (q as any).targetConcept || '').toLowerCase();
        const text = (q.questionText || (q as any).question || '').toLowerCase();
        return c.includes(queriedConcept.toLowerCase()) || text.includes(queriedConcept.toLowerCase());
      });

    lines.push('');
    if (matchingQs.length > 0) {
      lines.push(`✅ Found ${matchingQs.length} question(s) aligned with "${queriedConcept}": ${matchingQs.map(m => `Q${m.num}`).join(', ')}.`);
    } else {
      lines.push(`⚠️ None of the current questions explicitly assess "${queriedConcept}". You may want to add a question targeting it.`);
    }
  }

  return lines.join('\n');
}

function buildFallbackNarrative(report: AssignmentIntelligenceReport, review?: StructuredReviewResult): string {
  if (review) {
    return buildSmartReviewNarrative(review);
  }

  const lines: string[] = [];
  const { findings, overallScore } = report;

  if (overallScore >= 80) {
    lines.push('🟢 **This assignment looks solid overall.**\n');
  } else if (overallScore >= 60) {
    lines.push('🟡 **This assignment is decent, but has a few areas worth improving.**\n');
  } else {
    lines.push('🔴 **This assignment has some areas that need attention.**\n');
  }

  const criticalAndHigh = findings.filter(f => (f as any).priorityLevel === 'critical' || (f as any).priorityLevel === 'high');
  const others = findings.filter(f => !((f as any).priorityLevel === 'critical' || (f as any).priorityLevel === 'high'));

  if (criticalAndHigh.length > 0) {
    lines.push('**Top Priority Issues:**');
    for (const f of criticalAndHigh.slice(0, 3)) {
      lines.push(`• ${f.title}: ${f.description}`);
    }
    lines.push('');
  }

  if (others.length > 0) {
    lines.push('**Other Suggestions:**');
    for (const f of others.slice(0, 3)) {
      lines.push(`• ${f.title}: ${f.recommendation || f.description}`);
    }
    lines.push('');
  }

  if (criticalAndHigh.length === 0 && others.length === 0) {
    lines.push('✅ No significant issues detected. The assignment looks good to publish!');
  }

  return lines.join('\n');
}

// ── Main Export ───────────────────────────────────────────────────────────────

/**
 * Runs the assignment feedback pipeline: analysis → narrative → optional proposal.
 */
export async function runAssignmentFeedback(
  input: RunAssignmentFeedbackInput
): Promise<CopilotFeedbackResult> {
  const { message, context, analysisType, currentSnapshot, targetQuestionIds, signal, customLlmCaller } = input;

  // 1. Run deterministic V2.2 review engine
  const reviewResult = reviewAssignment(context);

  // 2. Check for targeted question review
  if (targetQuestionIds && targetQuestionIds.length === 1) {
    const qReview = reviewQuestion(targetQuestionIds[0], context);
    if (qReview) {
      return {
        narrativeMessage: buildQuestionReviewNarrative(qReview),
        suggestedChips: [`Fix Q${qReview.questionNumber}`, `Make Q${qReview.questionNumber} easier`, 'Review whole assignment'],
        reviewResult,
      };
    }
  }

  // 3. Check for targeted repetition query between two questions
  if (targetQuestionIds && targetQuestionIds.length === 2) {
    if (analysisType === 'repetition') {
      return {
        narrativeMessage: buildRepetitionReviewNarrative(
          targetQuestionIds[0],
          targetQuestionIds[1],
          reviewResult,
          context.questions
        ),
        suggestedChips: ['Fix the biggest problem', 'Review whole assignment', 'Make questions harder'],
        reviewResult,
      };
    }

    if (analysisType === 'compare') {
      return {
        narrativeMessage: buildCompareNarrative(targetQuestionIds[0], targetQuestionIds[1], context),
        suggestedChips: ['Fix the biggest problem', 'Review whole assignment'],
        reviewResult,
      };
    }
  }

  // 4. Check for prioritize intent
  if (analysisType === 'prioritize') {
    return {
      narrativeMessage: buildPrioritizeNarrative(reviewResult),
      suggestedChips: reviewResult.highestPriorityIssue ? ['Fix it', 'Fix everything'] : ['Review whole assignment'],
      reviewResult,
    };
  }

  // 4b. Check for concept alignment query
  if (analysisType === 'concept_alignment') {
    let targetQId = targetQuestionIds?.[0];
    if (!targetQId && message) {
      const match = message.match(/\b(?:q|question)\s*(\d+)\b/i);
      if (match) {
        const qNum = parseInt(match[1], 10);
        if (qNum >= 1 && qNum <= context.questions.length) {
          targetQId = context.questions[qNum - 1].id;
        }
      }
    }
    const narrativeMessage = buildConceptAlignmentNarrative(context, targetQId, input.concept);
    const suggestedChips = targetQId
      ? [`Make Q${context.questions.findIndex(q => q.id === targetQId) + 1} harder`, 'Add a question for the missing concept', 'Review whole assignment']
      : ['Add a question for the missing concept', 'Improve weak area', 'Review whole assignment'];
    return {
      narrativeMessage,
      suggestedChips,
      reviewResult,
    };
  }

  // 5. Run deterministic legacy intelligence analysis for prompt context
  let report: AssignmentIntelligenceReport;
  try {
    report = analyzeAssignment({
      questions: context.questions,
      title: context.title,
      description: context.description,
      subject: context.subject,
      level: context.level,
      assignmentMode: context.assignmentMode as any,
    });
  } catch (err) {
    console.warn('[FeedbackService] analyzeAssignment failed:', err);
    return {
      narrativeMessage: buildSmartReviewNarrative(reviewResult),
      suggestedChips: ['Fix the biggest problem', 'Make questions harder', 'Add explanations'],
      reviewResult,
    };
  }

  // 5. If customLlmCaller is NOT provided, return the fast deterministic review immediately
  if (!customLlmCaller) {
    const chips: string[] = [];
    if (reviewResult.highestPriorityIssue) chips.push('Fix the biggest problem');
    if (reviewResult.issues.length > 1) chips.push('Fix the second issue');
    chips.push('Make the difficulty more balanced', 'Improve the distractors');

    return {
      narrativeMessage: buildSmartReviewNarrative(reviewResult),
      suggestedChips: chips.slice(0, 4),
      reviewResult,
    };
  }

  // 6. Build LLM prompts when custom caller is provided
  const systemPrompt = buildFeedbackSystemPrompt();
  const userPrompt = buildFeedbackUserPrompt(context, report, message, analysisType);

  let rawResponse = '';
  try {
    rawResponse = await customLlmCaller({ systemPrompt, userPrompt, signal });
  } catch (err: any) {
    if (err?.name === 'AbortError' || signal?.aborted) {
      return { narrativeMessage: 'Review cancelled.', reviewResult };
    }
    console.warn('[FeedbackService] LLM call failed, using deterministic fallback:', err?.message);
    return {
      narrativeMessage: buildSmartReviewNarrative(reviewResult) || buildFallbackNarrative(report, reviewResult),
      suggestedChips: ['Fix the biggest problem', 'Add explanations', 'Fix repetitive questions'],
      reviewResult,
    };
  }

  if (signal?.aborted) return { narrativeMessage: 'Review cancelled.', reviewResult };

  // 7. Parse LLM response
  let narrative = '';
  let hasProposedActions = false;
  let suggestedChips: string[] | undefined;
  let proposal: any = undefined;

  try {
    const codeBlockMatch = rawResponse.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const jsonStr = codeBlockMatch ? codeBlockMatch[1].trim() : rawResponse;
    const firstBrace = jsonStr.indexOf('{');
    const lastBrace = jsonStr.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      const parsed = JSON.parse(jsonStr.substring(firstBrace, lastBrace + 1));
      narrative = typeof parsed.narrative === 'string' ? parsed.narrative.trim() : '';
      hasProposedActions = parsed.hasProposedActions === true && Array.isArray(parsed.actions) && parsed.actions.length > 0;

      if (hasProposedActions && Array.isArray(parsed.actions) && parsed.actions.length > 0) {
        const parseResult = parseCopilotAssignmentResponse({
          mode: 'ASSIGNMENT_EDIT',
          intent: 'ASSIGNMENT_EDIT',
          summary: parsed.summary || 'Elora suggested improvements based on the review.',
          message: parsed.summary || '',
          actions: parsed.actions,
          requiresConfirmation: true,
        });

        if (parseResult.success && parseResult.data) {
          const resolvedResult = resolveActionQuestionReferences(parseResult.data.actions, context.questions);
          if (resolvedResult.success) {
            const validationResult = validateCopilotAssignmentResponse(
              { ...parseResult.data, actions: resolvedResult.actions },
              { totalQuestionsInAssignment: context.questions.length }
            );
            if (validationResult.success) {
              const proposalResult = createAssignmentEditProposal(currentSnapshot, {
                ...validationResult.data,
                summary: parsed.summary || 'Elora suggested improvements based on the review.',
              });
              if (proposalResult.success) {
                proposal = proposalResult.proposal;
              }
            }
          }
        }
      }

      const chips: string[] = [];
      if (reviewResult.highestPriorityIssue) chips.push('Fix the biggest problem');
      if (reviewResult.issues.length > 1) chips.push('Fix the second issue');
      chips.push('Make the difficulty more balanced', 'Improve the distractors');
      suggestedChips = chips.slice(0, 4);
    }
  } catch (err) {
    console.warn('[FeedbackService] Failed to parse LLM feedback response:', err);
  }

  if (!narrative) {
    narrative = buildSmartReviewNarrative(reviewResult) || buildFallbackNarrative(report, reviewResult);
  }

  return {
    narrativeMessage: narrative,
    proposal,
    suggestedChips: suggestedChips || ['Fix the biggest problem', 'Make the difficulty more balanced', 'Improve the distractors'],
    reviewResult,
  };
}
