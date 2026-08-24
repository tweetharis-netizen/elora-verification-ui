import type { CopilotRole, LLMMessage, UserRole } from './types.js';

export interface StructuredConversationSummary {
  currentGoal?: string;
  importantFacts?: string[];
  userPreferences?: string[];
  decisionsMade?: string[];
  formulasAndConstraints?: string[];
  activeTaskOrAssignment?: string;
  activeArtifact?: string;
  unresolvedQuestions?: string[];
  recentConclusions?: string[];
}

export interface RollingSummaryContext {
  role: CopilotRole | UserRole;
  userId: string;
  conversationId?: string | null;
  isDemo?: boolean;
}

export const MAX_SUMMARY_TOKENS = 800; // Safe ceiling within 500-1000 token budget

/**
 * Fast character-to-token heuristic (1 token ≈ 3.8 English chars)
 */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / 3.8);
}

/**
 * Formats a StructuredConversationSummary into structured text without truncation.
 */
export function formatConversationSummaryRaw(summary: StructuredConversationSummary): string {
  const sections: string[] = ['Conversation Summary'];

  if (summary.currentGoal?.trim()) {
    sections.push(`Current goal:\n${summary.currentGoal.trim()}`);
  }

  if (summary.importantFacts && summary.importantFacts.length > 0) {
    sections.push(`Important facts established:\n${summary.importantFacts.map((f) => `- ${f.trim()}`).join('\n')}`);
  }

  if (summary.userPreferences && summary.userPreferences.length > 0) {
    sections.push(`User preferences:\n${summary.userPreferences.map((p) => `- ${p.trim()}`).join('\n')}`);
  }

  if (summary.decisionsMade && summary.decisionsMade.length > 0) {
    sections.push(`Decisions already made:\n${summary.decisionsMade.map((d) => `- ${d.trim()}`).join('\n')}`);
  }

  if (summary.formulasAndConstraints && summary.formulasAndConstraints.length > 0) {
    sections.push(
      `Important formulas / definitions / constraints:\n${summary.formulasAndConstraints.map((c) => `- ${c.trim()}`).join('\n')}`
    );
  }

  if (summary.activeTaskOrAssignment?.trim()) {
    sections.push(`Active task or assignment:\n${summary.activeTaskOrAssignment.trim()}`);
  }

  if (summary.activeArtifact?.trim()) {
    sections.push(`Active artifact:\n${summary.activeArtifact.trim()}`);
  }

  if (summary.unresolvedQuestions && summary.unresolvedQuestions.length > 0) {
    sections.push(
      `Unresolved questions:\n${summary.unresolvedQuestions.map((q) => `- ${q.trim()}`).join('\n')}`
    );
  }

  if (summary.recentConclusions && summary.recentConclusions.length > 0) {
    sections.push(
      `Recent conclusions:\n${summary.recentConclusions.map((c) => `- ${c.trim()}`).join('\n')}`
    );
  }

  // If nothing was added beyond the header, return empty string
  if (sections.length === 1) {
    return '';
  }

  return sections.join('\n\n');
}

/**
 * Formats a StructuredConversationSummary and enforces the max budget limit.
 */
export function formatConversationSummary(summary: StructuredConversationSummary): string {
  const raw = formatConversationSummaryRaw(summary);
  if (!raw) return '';

  if (estimateTokens(raw) > MAX_SUMMARY_TOKENS) {
    return truncateSummaryToBudget(raw, MAX_SUMMARY_TOKENS);
  }

  return raw;
}

/**
 * Parses a structured summary text into StructuredConversationSummary object.
 */
export function parseConversationSummary(rawText: string): StructuredConversationSummary {
  const result: StructuredConversationSummary = {
    importantFacts: [],
    userPreferences: [],
    decisionsMade: [],
    formulasAndConstraints: [],
    unresolvedQuestions: [],
    recentConclusions: [],
  };

  if (!rawText || typeof rawText !== 'string') return result;

  const lines = rawText.split('\n');
  let currentSection = '';

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    const lower = line.toLowerCase();

    if (lower.startsWith('current goal:')) {
      currentSection = 'currentGoal';
      const rest = line.slice('current goal:'.length).trim();
      if (rest) result.currentGoal = rest;
      continue;
    } else if (lower.startsWith('important facts established:')) {
      currentSection = 'importantFacts';
      continue;
    } else if (lower.startsWith('user preferences:')) {
      currentSection = 'userPreferences';
      continue;
    } else if (lower.startsWith('decisions already made:')) {
      currentSection = 'decisionsMade';
      continue;
    } else if (lower.startsWith('important formulas / definitions / constraints:')) {
      currentSection = 'formulasAndConstraints';
      continue;
    } else if (lower.startsWith('active task or assignment:')) {
      currentSection = 'activeTaskOrAssignment';
      const rest = line.slice('active task or assignment:'.length).trim();
      if (rest) result.activeTaskOrAssignment = rest;
      continue;
    } else if (lower.startsWith('active artifact:')) {
      currentSection = 'activeArtifact';
      const rest = line.slice('active artifact:'.length).trim();
      if (rest) result.activeArtifact = rest;
      continue;
    } else if (lower.startsWith('unresolved questions:')) {
      currentSection = 'unresolvedQuestions';
      continue;
    } else if (lower.startsWith('recent conclusions:')) {
      currentSection = 'recentConclusions';
      continue;
    } else if (lower.startsWith('conversation summary')) {
      continue;
    }

    const cleanItem = line.replace(/^[-*•]\s*/, '').trim();
    if (!cleanItem) continue;

    switch (currentSection) {
      case 'currentGoal':
        result.currentGoal = result.currentGoal ? `${result.currentGoal} ${cleanItem}` : cleanItem;
        break;
      case 'importantFacts':
        result.importantFacts?.push(cleanItem);
        break;
      case 'userPreferences':
        result.userPreferences?.push(cleanItem);
        break;
      case 'decisionsMade':
        result.decisionsMade?.push(cleanItem);
        break;
      case 'formulasAndConstraints':
        result.formulasAndConstraints?.push(cleanItem);
        break;
      case 'activeTaskOrAssignment':
        result.activeTaskOrAssignment = result.activeTaskOrAssignment
          ? `${result.activeTaskOrAssignment} ${cleanItem}`
          : cleanItem;
        break;
      case 'activeArtifact':
        result.activeArtifact = result.activeArtifact
          ? `${result.activeArtifact} ${cleanItem}`
          : cleanItem;
        break;
      case 'unresolvedQuestions':
        result.unresolvedQuestions?.push(cleanItem);
        break;
      case 'recentConclusions':
        result.recentConclusions?.push(cleanItem);
        break;
    }
  }

  return result;
}

/**
 * Truncates summary string if it exceeds target token budget, preserving highest priority sections:
 * 1. Formulas / definitions / constraints
 * 2. Active task / assignment
 * 3. Decisions made
 * 4. Important facts
 */
export function truncateSummaryToBudget(summaryText: string, maxTokens: number = MAX_SUMMARY_TOKENS): string {
  if (estimateTokens(summaryText) <= maxTokens) {
    return summaryText;
  }

  const parsed = parseConversationSummary(summaryText);

  // Gradually trim lower-priority sections first
  while (estimateTokens(formatConversationSummaryRaw(parsed)) > maxTokens) {
    if (parsed.recentConclusions && parsed.recentConclusions.length > 2) {
      parsed.recentConclusions.pop();
    } else if (parsed.importantFacts && parsed.importantFacts.length > 4) {
      parsed.importantFacts.pop();
    } else if (parsed.userPreferences && parsed.userPreferences.length > 2) {
      parsed.userPreferences.pop();
    } else if (parsed.unresolvedQuestions && parsed.unresolvedQuestions.length > 2) {
      parsed.unresolvedQuestions.pop();
    } else {
      break;
    }
  }

  const result = formatConversationSummaryRaw(parsed);
  if (estimateTokens(result) <= maxTokens) {
    return result;
  }

  // Hard character slice fallback if still over
  const maxChars = Math.floor(maxTokens * 3.8);
  return summaryText.slice(0, maxChars) + '\n...[Summary bounded to budget]';
}

/**
 * Deterministically extracts key educational entities from conversation messages to prevent context loss.
 * Preserves exact equations, variables, assignments, due dates, decisions, and unanswered questions.
 */
export function extractEducationalEntities(messages: LLMMessage[]): Partial<StructuredConversationSummary> {
  const extracted: Partial<StructuredConversationSummary> = {
    importantFacts: [],
    userPreferences: [],
    decisionsMade: [],
    formulasAndConstraints: [],
    unresolvedQuestions: [],
    recentConclusions: [],
  };

  for (const msg of messages) {
    const text = msg.content || '';
    if (!text.trim()) continue;

    // 1. Math equations and formulas (e.g. 2x + 3 = 11, x = 4, y = mx + c, a^2 + b^2 = c^2)
    const formulaMatches = text.match(/(?:[a-zA-Z]\s*=\s*[\d.-]+|\b\d*[a-zA-Z]\s*[+\-*/^=]\s*[^.\n,;]+=[^.\n,;]+|[a-zA-Z]\^2\s*\+\s*[a-zA-Z]\^2\s*=\s*[a-zA-Z]\^2|\b(?:formula|equation|constraint):\s*[^.\n]+)/gi);
    if (formulaMatches) {
      for (const f of formulaMatches) {
        const clean = f.trim();
        if (clean.length > 2 && !extracted.formulasAndConstraints?.includes(clean)) {
          extracted.formulasAndConstraints?.push(clean);
        }
      }
    }

    // 2. Exact variable assignments (e.g. "x = 4", "radius = 5cm")
    const varMatches = text.match(/\b([a-zA-Z_]\w*\s*=\s*-?\d+(?:\.\d+)?(?:\s*[a-zA-Z/]+)?)\b/g);
    if (varMatches) {
      for (const v of varMatches) {
        const clean = v.trim();
        if (!extracted.formulasAndConstraints?.includes(clean)) {
          extracted.formulasAndConstraints?.push(clean);
        }
      }
    }

    // 3. User decisions and chosen methods (e.g. "I chose substitution", "I want to use the quadratic formula", "Let's do Plan B")
    const decisionMatches = text.match(/(?:(?:i(?:'ll| will| choose| chose| want to use| prefer)|let's (?:use|go with|do)|we decided to|selected)\s+([^.\n]+))/gi);
    if (decisionMatches && msg.role === 'user') {
      for (const d of decisionMatches) {
        const clean = d.trim();
        if (!extracted.decisionsMade?.includes(clean)) {
          extracted.decisionsMade?.push(clean);
        }
      }
    }

    // 4. Assignments & Due Dates (e.g. "Assignment: Algebra 101", "Due: Friday 5pm", "Rubric requires...")
    const assignmentMatches = text.match(/(?:(?:assignment|unit|project|essay|quiz|homework):\s*([^.\n]+)|due(?:\s+date)?:\s*([^.\n]+)|rubric(?:\s+requirements?)?:\s*([^.\n]+))/gi);
    if (assignmentMatches) {
      for (const a of assignmentMatches) {
        const clean = a.trim();
        if (!extracted.activeTaskOrAssignment) {
          extracted.activeTaskOrAssignment = clean;
        } else if (!extracted.activeTaskOrAssignment.includes(clean)) {
          extracted.activeTaskOrAssignment += `; ${clean}`;
        }
      }
    }

    // 5. Artifact generation or modification mentions
    const artifactMatches = text.match(/(?:(?:created|generated|active|editing)\s+(?:artifact|lesson plan|study guide|rubric|report):\s*([^.\n]+)|```(?:html|json|markdown)\s*<!--\s*artifact:\s*([^>]+)\s*-->)/gi);
    if (artifactMatches) {
      for (const art of artifactMatches) {
        const clean = art.trim();
        if (!extracted.activeArtifact) {
          extracted.activeArtifact = clean;
        }
      }
    }

    // 6. User preferences (e.g. "prefer short explanations", "give me step by step")
    const prefMatches = text.match(/(?:(?:i prefer|please (?:give|make|keep|show)|prefer style|tone should be)\s+([^.\n]+))/gi);
    if (prefMatches && msg.role === 'user') {
      for (const p of prefMatches) {
        const clean = p.trim();
        if (!extracted.userPreferences?.includes(clean)) {
          extracted.userPreferences?.push(clean);
        }
      }
    }

    // 7. Unresolved questions (questions ending with ? in user or assistant turns that weren't closed)
    if (text.includes('?')) {
      const qMatches = text.match(/([^.!?\n]+\?)/g);
      if (qMatches) {
        const lastQ = qMatches[qMatches.length - 1].trim();
        if (lastQ.length > 8 && lastQ.length < 160 && !extracted.unresolvedQuestions?.includes(lastQ)) {
          extracted.unresolvedQuestions?.push(lastQ);
        }
      }
    }
  }

  return extracted;
}

/**
 * Merges previous structured summary with new extracted information from expired turns.
 */
export function mergeStructuredSummaries(
  prev: StructuredConversationSummary,
  incoming: Partial<StructuredConversationSummary>
): StructuredConversationSummary {
  const merged: StructuredConversationSummary = {
    currentGoal: incoming.currentGoal || prev.currentGoal,
    importantFacts: Array.from(new Set([...(prev.importantFacts || []), ...(incoming.importantFacts || [])])),
    userPreferences: Array.from(new Set([...(prev.userPreferences || []), ...(incoming.userPreferences || [])])),
    decisionsMade: Array.from(new Set([...(prev.decisionsMade || []), ...(incoming.decisionsMade || [])])),
    formulasAndConstraints: Array.from(
      new Set([...(prev.formulasAndConstraints || []), ...(incoming.formulasAndConstraints || [])])
    ),
    activeTaskOrAssignment: incoming.activeTaskOrAssignment || prev.activeTaskOrAssignment,
    activeArtifact: incoming.activeArtifact || prev.activeArtifact,
    unresolvedQuestions: Array.from(
      new Set([...(prev.unresolvedQuestions || []), ...(incoming.unresolvedQuestions || [])])
    ).slice(-3), // Keep only top recent unresolved questions
    recentConclusions: Array.from(
      new Set([...(prev.recentConclusions || []), ...(incoming.recentConclusions || [])])
    ).slice(-4),
  };

  return merged;
}

/**
 * Builds the prompt instruction for LLM summarization with strict anti-hallucination rules.
 */
export function buildSummarizerPrompt(prevSummary: string, expiredTurns: LLMMessage[]): string {
  const conversationText = expiredTurns
    .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
    .join('\n\n');

  return `You are Elora's Precision Conversation Summarizer.
Your sole job is to update the rolling conversation summary by incorporating newly expired conversation turns.

[CRITICAL ANTI-HALLUCINATION INSTRUCTIONS]
- ONLY summarize information that appears in the supplied conversation.
- DO NOT infer unknown facts or guess the user's intent.
- DO NOT invent preferences, student performance, assignments, or deadlines.
- DO NOT change numbers, variables, formulas, or equations (e.g. keep "x = 4", "2x + 3 = 11" exact).
- If something is uncertain or was not explicitly stated, OMIT it.
- Keep the summary concise and focused under 600 words.

[PREVIOUS SUMMARY]
${prevSummary || 'None (first summary for this thread).'}

[NEWLY EXPIRED TURNS TO INCORPORATE]
${conversationText}

Output the updated summary in EXACTLY this structured format:

Conversation Summary

Current goal:
[1-2 sentences on current goal, or omit if none]

Important facts established:
- [Fact 1]
- [Fact 2]

User preferences:
- [Stated preference]

Decisions already made:
- [Decision 1]

Important formulas / definitions / constraints:
- [Exact formula / equation / constraint]

Active task or assignment:
[Active task/assignment title, due date, requirements]

Active artifact:
[Active artifact details if any]

Unresolved questions:
- [Open question]

Recent conclusions:
- [Key conclusion]`;
}
