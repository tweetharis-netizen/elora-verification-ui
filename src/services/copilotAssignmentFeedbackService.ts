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
  analysisType: 'review' | 'find_weak' | 'check_coverage' | 'general';
  /** Snapshot of the current assignment state for building proposals */
  currentSnapshot: CanonicalAssignmentRecord;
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
- Names specific findings (mention question numbers, not just generic advice)
- Groups related issues together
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
- Make the tone encouraging, not critical`;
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

// ── Fallback Narrative ────────────────────────────────────────────────────────

function buildFallbackNarrative(report: AssignmentIntelligenceReport): string {
  const lines: string[] = [];
  const { findings, overallScore } = report;

  if (overallScore >= 80) {
    lines.push('🟢 **This assignment looks solid overall.**\n');
  } else if (overallScore >= 60) {
    lines.push('🟡 **This assignment is decent, but has a few areas worth improving.**\n');
  } else {
    lines.push('🔴 **This assignment has some areas that need attention.**\n');
  }

  const warnings = findings.filter(f => f.severity === 'warning');
  const suggestions = findings.filter(f => f.severity === 'suggestion');

  if (warnings.length > 0) {
    lines.push('**Issues to address:**');
    for (const f of warnings.slice(0, 3)) {
      lines.push(`• ${f.title}: ${f.description}`);
    }
    lines.push('');
  }

  if (suggestions.length > 0) {
    lines.push('**Suggestions:**');
    for (const f of suggestions.slice(0, 3)) {
      lines.push(`• ${f.title}: ${f.recommendation || f.description}`);
    }
    lines.push('');
  }

  if (warnings.length === 0 && suggestions.length === 0) {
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
  const { message, context, analysisType, currentSnapshot, signal, customLlmCaller } = input;

  // 1. Run deterministic analysis (no LLM, no network)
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
      narrativeMessage: "I tried to analyse your assignment but ran into an issue. Try asking me to make specific changes instead.",
      suggestedChips: ['Make questions harder', 'Add explanations', 'Fix answer keys'],
    };
  }

  // 2. Build LLM prompts
  const systemPrompt = buildFeedbackSystemPrompt();
  const userPrompt = buildFeedbackUserPrompt(context, report, message, analysisType);

  // 3. Call LLM for narrative generation
  let rawResponse = '';
  try {
    if (customLlmCaller) {
      rawResponse = await customLlmCaller({ systemPrompt, userPrompt, signal });
    } else {
      rawResponse = await callEloraCopilot({
        role: 'teacher',
        useCase: 'teacher_chat',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        signal,
      });
    }
  } catch (err: any) {
    if (err?.name === 'AbortError' || signal?.aborted) {
      return { narrativeMessage: 'Review cancelled.' };
    }
    // Fall back to deterministic narrative on LLM error
    console.warn('[FeedbackService] LLM call failed, using deterministic fallback:', err?.message);
    return {
      narrativeMessage: buildFallbackNarrative(report),
      suggestedChips: ['Make questions harder', 'Add explanations', 'Fix repetitive questions'],
    };
  }

  if (signal?.aborted) return { narrativeMessage: 'Review cancelled.' };

  // 4. Parse LLM response
  let narrative = '';
  let hasProposedActions = false;
  let suggestedChips: string[] | undefined;

  try {
    // Extract JSON from markdown code block
    const codeBlockMatch = rawResponse.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const jsonStr = codeBlockMatch ? codeBlockMatch[1].trim() : rawResponse;
    const firstBrace = jsonStr.indexOf('{');
    const lastBrace = jsonStr.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      const parsed = JSON.parse(jsonStr.substring(firstBrace, lastBrace + 1));
      narrative = typeof parsed.narrative === 'string' ? parsed.narrative.trim() : '';
      hasProposedActions = parsed.hasProposedActions === true && Array.isArray(parsed.actions) && parsed.actions.length > 0;

      // If there are proposed actions, process them through the full safety pipeline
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
                return {
                  narrativeMessage: narrative || buildFallbackNarrative(report),
                  proposal: proposalResult.proposal,
                  suggestedChips: ['Apply suggested changes', 'Tell me more', 'Add more questions'],
                };
              }
            }
          }
        }
        // If proposal pipeline failed, still return the narrative
        hasProposedActions = false;
      }

      // Build contextual chips based on findings
      const chips: string[] = [];
      const warnings = report.findings.filter(f => f.severity === 'warning');
      if (warnings.length > 0) chips.push('Fix the issues Elora found');
      if (report.dimensions.difficultyBalance.score < 70) chips.push('Balance the difficulty');
      if ((context.questionFlags?.missingExplanations ?? 0) > 0) chips.push('Add explanations to all questions');
      chips.push('Make specific changes');
      suggestedChips = chips.slice(0, 4);
    }
  } catch (err) {
    console.warn('[FeedbackService] Failed to parse LLM feedback response:', err);
  }

  if (!narrative) {
    narrative = buildFallbackNarrative(report);
  }

  return {
    narrativeMessage: narrative,
    suggestedChips: suggestedChips || ['Make questions harder', 'Add explanations', 'Tell me more'],
  };
}
