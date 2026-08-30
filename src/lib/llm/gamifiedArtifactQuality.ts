/**
 * src/lib/llm/gamifiedArtifactQuality.ts
 *
 * PRODUCTION-GRADE GAMIFIED ARTIFACT QUALITY PIPELINE
 *
 * Framework-independent, deterministic quality validation and repair system
 * for gamified educational assignment artifacts in ELORA.
 *
 * Validation Layers:
 * - Layer A: Document Structure (15 pts)
 * - Layer B: Gameplay & Interactivity Completeness (20 pts)
 * - Layer C: Educational Integration (20 pts)
 * - Layer D: Anti-Vibecoding Visual Quality (5 pts)
 * - Layer E: Readability & Responsive Design (15 pts Readability + 10 pts Responsive)
 * - Layer F: Accessibility & Usability (10 pts)
 * - Layer G: Technical Safety (5 pts)
 *
 * Also integrates the Game Design Evaluator (separate module):
 * - Layer H: Game Design Quality (separate 0-100 score, blockers merged into validity)
 */

import { evaluateGameDesign, type GameDesignReport } from './gamifiedGameDesignEvaluator';
export type { GameDesignReport, GameDesignMetrics, GameplayLogicMetrics, ConsequenceType } from './gamifiedGameDesignEvaluator';

export type QualityCategory =
  | 'structure'
  | 'gameplay'
  | 'readability'
  | 'accessibility'
  | 'visual_quality'
  | 'responsive_design'
  | 'technical'
  | 'educational_integration';

export type QualitySeverity = 'blocking' | 'warning';

export interface QualityIssue {
  id: string;
  severity: QualitySeverity;
  category: QualityCategory;
  message: string;
  evidence?: string;
  recommendation: string;
}

export interface ArtifactQualityMetrics {
  // Structure & Technical
  htmlLength: number;
  hasDoctype: boolean;
  hasHtmlTag: boolean;
  hasHeadTag: boolean;
  hasBodyTag: boolean;
  hasScriptTag: boolean;
  hasCanvasTag: boolean;
  hasViewportMeta: boolean;
  isTruncated: boolean;

  // Gameplay & Interaction
  hasEventListeners: boolean;
  hasKeyboardControls: boolean;
  hasPointerControls: boolean;
  hasTouchControls: boolean;
  hasGameLoop: boolean;
  hasStateMachine: boolean;
  hasStartScreen: boolean;
  hasRestartOrReplay: boolean;
  hasScoreTracking: boolean;
  hasTelemetryBridge: boolean;

  // Educational Integration
  educationalIntegrationConfidence: number; // 0.0 to 1.0 (heuristic)
  hasEducationalKeywords: boolean;
  hasEvaluationLogic: boolean;
  hasFeedbackMechanism: boolean;

  // Visual & Anti-Vibecoding counts
  backdropFilterCount: number;
  blurCount: number;
  boxShadowCount: number;
  textShadowCount: number;
  gradientCount: number;
  borderRadiusCount: number;
  neonColorCount: number;
  emojiCount: number;
  fixedPositionCount: number;
  highZIndexCount: number;

  // Readability & Responsive
  hasSmallFontSize: boolean;
  minDetectedFontSize?: number;
  hasLowContrastOrOpacity: boolean;
  hasResponsiveUnitsOrQueries: boolean;
  hasResizeHandling: boolean;

  // Category scores (0-100 normalized)
  categoryScores: {
    structure: number;
    gameplay: number;
    educational_integration: number;
    readability: number;
    accessibility: number;
    responsive_design: number;
    visual_quality: number;
    technical: number;
  };
}

export interface GamifiedArtifactValidationContext {
  learningObjective?: string;
  subject?: string;
  targetClass?: string;
  level?: string;
  assignmentDescription?: string;
  assignmentMode?: string;
  topic?: string;
}

export interface GamifiedArtifactQualityReport {
  valid: boolean;
  score: number; // 0-100
  blockingIssues: QualityIssue[];
  warnings: QualityIssue[];
  passedChecks: string[];
  metrics: ArtifactQualityMetrics;
  repairPrompt?: string;
  /** Game design evaluation result (separate 0-100 score). Blockers from this report are merged into valid. */
  gameDesignReport?: GameDesignReport;
}

export interface GamifiedArtifactQualityTelemetry {
  type: 'gamified_artifact_quality';
  initialScore: number;
  finalScore: number;
  repairUsed: boolean;
  blockingIssueCount: number;
  warningCount: number;
  durationMs: number;
  passedChecksCount: number;
  issues: string[];
  attempt: number;
}

// ── WEIGHTS & THRESHOLDS ──────────────────────────────────────────────────────

export const QUALITY_WEIGHTS = {
  structure: 15,
  gameplay: 20,
  educational_integration: 20,
  readability: 15,
  accessibility: 10,
  responsive_design: 10,
  visual_quality: 5,
  technical: 5,
} as const;

export const QUALITY_THRESHOLD_EXCELLENT = 90;
export const QUALITY_THRESHOLD_GOOD = 80;
export const QUALITY_THRESHOLD_ACCEPTABLE = 70;
export const QUALITY_THRESHOLD_WEAK = 60;
export const QUALITY_THRESHOLD_REPAIR = 60;
export const MAX_AUTOMATIC_REPAIR_ATTEMPTS = 1;

// ── STOP WORDS FOR KEYWORD EXTRACTION ─────────────────────────────────────────
const COMMON_STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'has', 'he',
  'in', 'is', 'it', 'its', 'of', 'on', 'or', 'that', 'the', 'to', 'was', 'were',
  'will', 'with', 'the', 'this', 'our', 'your', 'about', 'practice', 'general',
  'assignment', 'student', 'class', 'learn', 'lesson', 'objective', 'targeting'
]);

/**
 * Extracts distinct educational concept keywords from the context with stemming.
 */
function extractEducationalKeywords(context?: GamifiedArtifactValidationContext): string[] {
  if (!context) return [];
  const textPool = [
    context.learningObjective || '',
    context.topic || '',
    context.subject || '',
    context.assignmentDescription || '',
  ].join(' ').toLowerCase();

  const rawTokens = textPool.match(/[a-z0-9_-]{3,}/g) || [];
  const uniqueKeywords = new Set<string>();

  for (const token of rawTokens) {
    if (!COMMON_STOP_WORDS.has(token)) {
      uniqueKeywords.add(token);
      // Add common singular/plural stems
      if (token.endsWith('s') && token.length > 4) {
        uniqueKeywords.add(token.slice(0, -1));
      }
      if (token.endsWith('ing') && token.length > 5) {
        uniqueKeywords.add(token.slice(0, -3));
      }
      if (token.endsWith('tion') && token.length > 6) {
        uniqueKeywords.add(token.slice(0, -4));
      }
    }
  }

  return Array.from(uniqueKeywords);
}

/**
 * Counts non-overlapping occurrences of a regex pattern in text.
 */
function countMatches(text: string, regex: RegExp): number {
  const matches = text.match(regex);
  return matches ? matches.length : 0;
}

/**
 * Strips script tags from HTML to inspect DOM structure and CSS separately.
 */
function extractScripts(html: string): string[] {
  const scriptRegex = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
  const scripts: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = scriptRegex.exec(html)) !== null) {
    if (match[1]) scripts.push(match[1]);
  }
  return scripts;
}

/**
 * Extracts inline <style> blocks and style="" attributes.
 */
function extractStyles(html: string): string {
  let styles = '';
  const styleTagRegex = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  let tagMatch: RegExpExecArray | null;
  while ((tagMatch = styleTagRegex.exec(html)) !== null) {
    if (tagMatch[1]) styles += ' ' + tagMatch[1];
  }

  const inlineStyleRegex = /\bstyle\s*=\s*["']([^"']*)["']/gi;
  let attrMatch: RegExpExecArray | null;
  while ((attrMatch = inlineStyleRegex.exec(html)) !== null) {
    if (attrMatch[1]) styles += ' ' + attrMatch[1];
  }

  return styles;
}

/**
 * Counts emojis in text.
 */
function countEmojis(text: string): number {
  const emojiRegex = /[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F600}-\u{1F64F}\u{1F680}-\u{1F6FF}]/gu;
  const matches = text.match(emojiRegex);
  return matches ? matches.length : 0;
}

/**
 * Deterministically validates a gamified educational game HTML artifact.
 *
 * @param html Complete self-contained HTML artifact string
 * @param context Optional pedagogical context (learning objective, subject, etc.)
 * @returns Comprehensive GamifiedArtifactQualityReport with score, issues, and metrics
 */
export function validateGamifiedArtifact(
  html: string,
  context?: GamifiedArtifactValidationContext
): GamifiedArtifactQualityReport {
  const blockingIssues: QualityIssue[] = [];
  const warnings: QualityIssue[] = [];
  const passedChecks: string[] = [];

  const rawHtml = (html || '').trim();
  const lowerHtml = rawHtml.toLowerCase();
  const scripts = extractScripts(rawHtml);
  const scriptContent = scripts.join('\n');
  const lowerScript = scriptContent.toLowerCase();
  const styles = extractStyles(rawHtml);
  const lowerStyles = styles.toLowerCase();

  // ══════════════════════════════════════════════════════════════════════════
  // LAYER A: DOCUMENT STRUCTURE (15 points max)
  // ══════════════════════════════════════════════════════════════════════════
  let structureScore = 100;

  const hasDoctype = /<!doctype\s+html/i.test(rawHtml);
  const hasHtmlTag = /<html\b[^>]*>/i.test(rawHtml);
  const hasHeadTag = /<head\b[^>]*>/i.test(rawHtml);
  const hasBodyTag = /<body\b[^>]*>/i.test(rawHtml);
  const hasScriptTag = /<script\b[^>]*>/i.test(rawHtml);
  const hasCanvasTag = /<canvas\b[^>]*>/i.test(rawHtml);
  const hasViewportMeta = /<meta\b[^>]*name=["']viewport["'][^>]*>/i.test(rawHtml);

  // Check truncation
  const openScriptCount = countMatches(rawHtml, /<script\b/gi);
  const closeScriptCount = countMatches(rawHtml, /<\/script>/gi);
  const openHtmlCount = countMatches(rawHtml, /<html\b/gi);
  const closeHtmlCount = countMatches(rawHtml, /<\/html>/gi);
  const isTruncated =
    (openScriptCount > 0 && openScriptCount > closeScriptCount) ||
    (openHtmlCount > 0 && openHtmlCount > closeHtmlCount && !rawHtml.endsWith('</html>')) ||
    rawHtml.endsWith('```') ||
    rawHtml.endsWith('`');

  // Check empty / too short
  if (!rawHtml || rawHtml.length === 0) {
    blockingIssues.push({
      id: 'STRUCT_EMPTY_HTML',
      severity: 'blocking',
      category: 'structure',
      message: 'Generated artifact is completely empty.',
      recommendation: 'Generate a complete, self-contained HTML document enclosed in an ```artifact block.'
    });
    structureScore = 0;
  } else if (rawHtml.length < 250) {
    blockingIssues.push({
      id: 'STRUCT_TOO_SHORT',
      severity: 'blocking',
      category: 'structure',
      message: `Generated artifact is too short (${rawHtml.length} characters) for an interactive game.`,
      evidence: rawHtml.slice(0, 100),
      recommendation: 'Provide full executable game code with complete DOM structure and interactive script logic.'
    });
    structureScore = Math.min(structureScore, 10);
  } else {
    passedChecks.push('STRUCT_REASONABLE_LENGTH');
  }

  // Check missing body
  if (!hasBodyTag && rawHtml.length > 0) {
    blockingIssues.push({
      id: 'STRUCT_MISSING_BODY',
      severity: 'blocking',
      category: 'structure',
      message: 'HTML artifact is missing a <body> container.',
      recommendation: 'Enclose the visual game interface and elements inside a valid <body> tag.'
    });
    structureScore -= 40;
  } else {
    passedChecks.push('STRUCT_BODY_PRESENT');
  }

  // Check missing script
  if (!hasScriptTag && rawHtml.length > 0) {
    blockingIssues.push({
      id: 'STRUCT_MISSING_SCRIPT',
      severity: 'blocking',
      category: 'structure',
      message: 'Artifact contains no <script> tag for game logic and interactivity.',
      recommendation: 'Include complete game state management, event listeners, and logic inside a <script> tag.'
    });
    structureScore -= 50;
  } else {
    passedChecks.push('STRUCT_SCRIPT_PRESENT');
  }

  // Check truncation
  if (isTruncated) {
    blockingIssues.push({
      id: 'STRUCT_TRUNCATED_HTML',
      severity: 'blocking',
      category: 'structure',
      message: 'Artifact appears to be truncated or incomplete (unclosed script or HTML tags).',
      recommendation: 'Ensure the entire HTML document is fully closed with matching </script> and </html> tags.'
    });
    structureScore -= 50;
  } else if (rawHtml.length >= 250) {
    passedChecks.push('STRUCT_BALANCED_TAGS');
  }

  // Check empty body
  if (hasBodyTag && /<body\b[^>]*>\s*<\/body>/i.test(rawHtml)) {
    blockingIssues.push({
      id: 'STRUCT_EMPTY_BODY',
      severity: 'blocking',
      category: 'structure',
      message: 'HTML <body> container is completely empty.',
      recommendation: 'Place the canvas or interactive game elements inside the <body>.'
    });
    structureScore -= 40;
  }

  // Non-blocking structure warnings
  if (!hasDoctype && rawHtml.length > 0) {
    warnings.push({
      id: 'STRUCT_MISSING_DOCTYPE',
      severity: 'warning',
      category: 'structure',
      message: 'HTML artifact is missing <!DOCTYPE html> declaration.',
      recommendation: 'Start the document with <!DOCTYPE html> to ensure standard rendering mode.'
    });
    structureScore -= 10;
  } else if (hasDoctype) {
    passedChecks.push('STRUCT_DOCTYPE_PRESENT');
  }

  if (!hasViewportMeta && rawHtml.length > 0) {
    warnings.push({
      id: 'STRUCT_MISSING_VIEWPORT',
      severity: 'warning',
      category: 'structure',
      message: 'Missing responsive viewport meta tag in <head>.',
      recommendation: 'Add <meta name="viewport" content="width=device-width, initial-scale=1.0"> to <head>.'
    });
    structureScore -= 10;
  } else if (hasViewportMeta) {
    passedChecks.push('STRUCT_VIEWPORT_PRESENT');
  }

  structureScore = Math.max(0, Math.min(100, structureScore));

  // ══════════════════════════════════════════════════════════════════════════
  // LAYER B: GAMEPLAY & INTERACTIVITY (20 points max)
  // ══════════════════════════════════════════════════════════════════════════
  let gameplayScore = 100;

  // Interaction hooks detection
  const hasAddEventListener = /addeventlistener/i.test(lowerScript);
  const hasInlineEvents = /on(?:click|pointerdown|pointerup|keydown|keyup|touchstart|touchend|mousedown|mouseup)\s*=/i.test(rawHtml);
  const hasKeyboardHooks = /(?:keydown|keyup|keycode|e\.key|event\.key|arrowup|arrowdown|arrowleft|arrowright|space|keyw|keya|keys|keyd)\b/i.test(lowerScript);
  const hasPointerHooks = /(?:pointerdown|pointerup|pointermove|setpointercapture|mousedown|mouseup|mousemove)\b/i.test(lowerScript);
  const hasTouchHooks = /(?:touchstart|touchend|touchmove)\b/i.test(lowerScript);
  const hasButtons = /<button\b/i.test(rawHtml) || /role=["']button["']/i.test(rawHtml);
  const hasEventListeners = hasAddEventListener || hasInlineEvents;
  const hasPointerControls = hasPointerHooks || hasButtons || hasInlineEvents;
  const hasTouchControls = hasTouchHooks || hasPointerHooks || hasButtons;
  const hasKeyboardControls = hasKeyboardHooks;

  // Loop & state detection
  const hasRAF = /requestanimationframe/i.test(lowerScript);
  const hasSetInterval = /setinterval/i.test(lowerScript);
  const hasGameLoop = hasRAF || hasSetInterval || /function\s+(?:draw|update|gameloop|loop|tick)\b/i.test(lowerScript);
  const hasStateMachine = /(?:gamestate|state\s*=|state\s*:|const\s+state\b|currentstate|stage|round|phase)\b/i.test(lowerScript);
  const hasScoreTracking = /(?:score|points|streak|correctcount|stars|accuracy)\b/i.test(lowerScript);
  const hasTelemetryBridge = /emiteloratelemetry|postmessage\s*\(\s*\{\s*type\s*:\s*['"]elora_telemetry['"]/i.test(lowerScript);

  // 6 Lifecycle state heuristics
  const hasStartScreen = /(?:start|play|menu|intro|instructions|title|startbtn|startgame)\b/i.test(lowerHtml);
  const hasFeedbackMechanism = /(?:correct|wrong|feedback|combo|streak|try again|nice job|well done|excellent|scoreval|statusmsg)\b/i.test(lowerScript);
  const hasProgressAdvancement = /(?:score\s*\+\=|score\+\+|points\s*\+\=|level\+\+|nextquestion|nextlevel|advancestage|streak\+\+)\b/i.test(lowerScript);
  const hasEndState = /(?:gameover|game\s*over|win|complete|victory|finished|finalscore|summary|iscomplete)\b/i.test(lowerScript);
  const hasRestartOrReplay = /(?:resetgame|restart|playagain|play\s*again|try\s*again|reset\(\)|initgame|replay)\b/i.test(lowerScript);

  // Blocking gameplay checks
  if (!hasEventListeners && !hasGameLoop && !hasCanvasTag && rawHtml.length >= 250) {
    blockingIssues.push({
      id: 'GAMEPLAY_NO_INTERACTION',
      severity: 'blocking',
      category: 'gameplay',
      message: 'Artifact appears to be a static document with no detectable interaction or gameplay loop.',
      recommendation: 'Implement active user input handlers (pointer/touch/keyboard) and an interactive game state loop.'
    });
    gameplayScore = 0;
  } else {
    passedChecks.push('GAMEPLAY_INTERACTION_PRESENT');
  }

  // Lifecycle warnings
  if (!hasRestartOrReplay && rawHtml.length >= 250) {
    warnings.push({
      id: 'GAMEPLAY_NO_RESTART',
      severity: 'warning',
      category: 'gameplay',
      message: 'No restart / play-again capability detected for when the game finishes.',
      recommendation: 'Add a restartGame() function and a "Play Again" button on the game over / completion screen.'
    });
    gameplayScore -= 20;
  } else if (hasRestartOrReplay) {
    passedChecks.push('GAMEPLAY_RESTART_CAPABILITY');
  }

  if (!hasStartScreen && rawHtml.length >= 250) {
    warnings.push({
      id: 'GAMEPLAY_NO_START_STATE',
      severity: 'warning',
      category: 'gameplay',
      message: 'No clear start or onboarding screen detected (< 5-second onboarding).',
      recommendation: 'Include a clean Start overlay with game title, one-sentence objective, and a prominent Start button.'
    });
    gameplayScore -= 15;
  } else if (hasStartScreen) {
    passedChecks.push('GAMEPLAY_START_STATE');
  }

  if (!hasEndState && rawHtml.length >= 250) {
    warnings.push({
      id: 'GAMEPLAY_NO_END_STATE',
      severity: 'warning',
      category: 'gameplay',
      message: 'No clear game-over or completion summary state detected.',
      recommendation: 'Define a completion state showing final score, summary feedback, and restart options.'
    });
    gameplayScore -= 15;
  } else if (hasEndState) {
    passedChecks.push('GAMEPLAY_END_STATE');
  }

  if (!hasScoreTracking && rawHtml.length >= 250) {
    warnings.push({
      id: 'GAMEPLAY_NO_SCORE_TRACKING',
      severity: 'warning',
      category: 'gameplay',
      message: 'No score or progress metric tracking detected in game logic.',
      recommendation: 'Track student progress with a score, correct count, or mastery streak.'
    });
    gameplayScore -= 15;
  } else if (hasScoreTracking) {
    passedChecks.push('GAMEPLAY_SCORE_TRACKING');
  }

  if (!hasTelemetryBridge && rawHtml.length >= 250) {
    warnings.push({
      id: 'GAMEPLAY_NO_TELEMETRY_BRIDGE',
      severity: 'warning',
      category: 'gameplay',
      message: 'Missing emitEloraTelemetry bridge function for platform assessment sync.',
      recommendation: 'Inject function emitEloraTelemetry(score, maxScore, isComplete, customEventName) and call it on milestones.'
    });
    gameplayScore -= 10;
  } else if (hasTelemetryBridge) {
    passedChecks.push('GAMEPLAY_TELEMETRY_BRIDGE');
  }

  gameplayScore = Math.max(0, Math.min(100, gameplayScore));

  // ══════════════════════════════════════════════════════════════════════════
  // LAYER C: EDUCATIONAL INTEGRATION (20 points max)
  // ══════════════════════════════════════════════════════════════════════════
  let educationalScore = 100;
  const educationalKeywords = extractEducationalKeywords(context);

  let matchedKeywordCount = 0;
  for (const kw of educationalKeywords) {
    if (lowerScript.includes(kw) || lowerHtml.includes(kw)) {
      matchedKeywordCount++;
    }
  }

  const hasEducationalKeywords = educationalKeywords.length > 0 ? matchedKeywordCount > 0 : true;

  // Evaluation logic heuristics
  const hasEvaluationLogic = /(?:checkanswer|eval|validate|iscorrect|correctanswer|solution|targetvalue|match|expected|answer\s*===|ans\s*===|val\s*===|selectedslices\s*===|slices\s*===)\b/i.test(lowerScript);
  const hasQuestionOrProblemData = /(?:problems|questions|challenges|cards|items|levels|vocab|equations|data|target|fraction)\s*[:=]\s*\[/i.test(lowerScript);
  const hasEducationalProgression = hasProgressAdvancement || hasEvaluationLogic || hasQuestionOrProblemData || hasFeedbackMechanism;

  // Compute confidence score
  let educationalConfidence = 0.5;
  if (hasEvaluationLogic && (hasProgressAdvancement || hasQuestionOrProblemData)) {
    educationalConfidence = 0.85;
    if (hasEducationalKeywords && matchedKeywordCount >= 1) {
      educationalConfidence = 0.95;
    }
  } else if (hasEvaluationLogic || (hasQuestionOrProblemData && hasProgressAdvancement)) {
    educationalConfidence = 0.75;
  } else if (hasQuestionOrProblemData) {
    educationalConfidence = 0.60;
  } else {
    // Check if educational text is only in static HTML paragraphs
    const staticTextHasKeywords = educationalKeywords.some((kw) => lowerHtml.includes(kw));
    const scriptHasKeywords = educationalKeywords.some((kw) => lowerScript.includes(kw));
    if (staticTextHasKeywords && !scriptHasKeywords && !hasEvaluationLogic) {
      educationalConfidence = 0.25;
    } else {
      educationalConfidence = 0.40;
    }
  }

  // Detect disconnected generic arcade pattern
  const isGenericArcade = /(?:spaceship|asteroid|paddle|pong|flappy|runner|jump|dodge)\b/i.test(lowerScript);
  if (isGenericArcade && educationalConfidence < 0.5 && rawHtml.length >= 250) {
    warnings.push({
      id: 'EDU_DISCONNECTED_MECHANIC',
      severity: 'warning',
      category: 'educational_integration',
      message: 'Game appears to be a generic arcade game without direct educational mechanic integration.',
      recommendation: 'Make solving or applying the educational concept directly drive the core gameplay action and progression.'
    });
    educationalScore -= 40;
  } else if (educationalConfidence >= 0.7) {
    passedChecks.push('EDU_INTEGRATED_MECHANIC');
  }

  if (educationalConfidence < 0.35 && rawHtml.length >= 250) {
    warnings.push({
      id: 'EDU_STATIC_TEXT_ONLY',
      severity: 'warning',
      category: 'educational_integration',
      message: 'Educational content appears to be static text rather than influencing game logic or progression.',
      recommendation: 'Integrate educational problem data and answer evaluation directly into the state machine and score.'
    });
    educationalScore -= 30;
  }

  if (!hasEvaluationLogic && !hasQuestionOrProblemData && rawHtml.length >= 250) {
    warnings.push({
      id: 'EDU_NO_EVALUATION_LOGIC',
      severity: 'warning',
      category: 'educational_integration',
      message: 'No answer evaluation or challenge validation logic detected in JavaScript.',
      recommendation: 'Add evaluation functions that verify correctness and trigger progression feedback.'
    });
    educationalScore -= 20;
  } else if (hasEvaluationLogic || hasQuestionOrProblemData) {
    passedChecks.push('EDU_EVALUATION_LOGIC');
  }

  // If artifact is completely static with no interaction, zero out educational integration score
  if (!hasEventListeners && !hasGameLoop && !hasCanvasTag) {
    educationalScore = Math.min(educationalScore, 20);
    educationalConfidence = Math.min(educationalConfidence, 0.2);
  }

  educationalScore = Math.max(0, Math.min(100, educationalScore));

  // ══════════════════════════════════════════════════════════════════════════
  // LAYER D: ANTI-VIBECODING VISUAL QUALITY (5 points max)
  // ══════════════════════════════════════════════════════════════════════════
  let visualScore = 100;

  const backdropFilterCount = countMatches(rawHtml, /backdrop-(?:filter|blur)/gi);
  const blurCount = countMatches(rawHtml, /(?:blur\(|filter:\s*blur|backdrop-blur)/gi);
  const boxShadowCount = countMatches(rawHtml, /(?:box-shadow\s*:|shadow-(?:sm|md|lg|xl|2xl|inner))/gi);
  
  // Count text-shadow declarations and multi-glow comma values
  const textShadowMatches = rawHtml.match(/text-shadow\s*:\s*([^;]+);?/gi) || [];
  let textShadowGlowCount = textShadowMatches.length;
  for (const m of textShadowMatches) {
    const commas = (m.match(/,/g) || []).length;
    if (commas > 1) {
      textShadowGlowCount += commas;
    }
  }

  const gradientCount = countMatches(rawHtml, /(?:linear-gradient|radial-gradient|conic-gradient|bg-gradient-)/gi);
  const borderRadiusCount = countMatches(rawHtml, /(?:border-radius\s*:|rounded-(?:sm|md|lg|xl|2xl|3xl|full)|rounded\b)/gi);
  const neonColorCount = countMatches(rawHtml, /(?:#00ff|#ff00|#39ff14|#00ffff|#ff00ff|text-cyan-400|text-fuchsia-400|text-pink-500|text-emerald-400|shadow-cyan|shadow-emerald)/gi);
  const emojiCount = countEmojis(rawHtml);
  const fixedPositionCount = countMatches(rawHtml, /position\s*:\s*fixed|fixed\b/gi);
  const highZIndexCount = countMatches(rawHtml, /z-(?:[2-9][0-9]|100)\b|z-index\s*:\s*(?:[5-9][0-9]|[1-9][0-9]{2,})/gi);

  if (backdropFilterCount > 5 || blurCount > 6) {
    warnings.push({
      id: 'VISUAL_EXCESSIVE_GLASSMORPHISM',
      severity: 'warning',
      category: 'visual_quality',
      message: `Excessive glassmorphism/blur detected (${backdropFilterCount} backdrop filters, ${blurCount} blurs).`,
      recommendation: 'Restrain glassmorphism to at most 1-2 focused panels. Use clean solid surfaces with subtle borders.'
    });
    visualScore -= 25;
  } else {
    passedChecks.push('VISUAL_RESTRAINED_GLASSMORPHISM');
  }

  if (textShadowGlowCount > 3 || (boxShadowCount > 6 && textShadowGlowCount > 1)) {
    warnings.push({
      id: 'VISUAL_EXCESSIVE_GLOW',
      severity: 'warning',
      category: 'visual_quality',
      message: `Excessive glow/shadow effects detected (${textShadowGlowCount} text shadow glow layers, ${boxShadowCount} box shadows).`,
      recommendation: 'Remove decorative text shadows and restrict glowing box shadows to active feedback moments.'
    });
    visualScore -= 25;
  } else {
    passedChecks.push('VISUAL_RESTRAINED_GLOW');
  }

  if (borderRadiusCount > 12) {
    warnings.push({
      id: 'VISUAL_CARD_OVERLOAD',
      severity: 'warning',
      category: 'visual_quality',
      message: `Excessive rounded card containers detected (${borderRadiusCount} border-radius declarations).`,
      recommendation: 'Simplify layout hierarchy; avoid nesting cards inside cards across the game screen.'
    });
    visualScore -= 20;
  } else {
    passedChecks.push('VISUAL_BALANCED_CARDS');
  }

  if (gradientCount >= 5) {
    warnings.push({
      id: 'VISUAL_GRADIENT_OVERLOAD',
      severity: 'warning',
      category: 'visual_quality',
      message: `Excessive gradients detected (${gradientCount} gradient declarations).`,
      recommendation: 'Use a cohesive, restrained palette with 1 primary background treatment.'
    });
    visualScore -= 15;
  }

  if (emojiCount > 10) {
    warnings.push({
      id: 'VISUAL_EMOJI_OVERLOAD',
      severity: 'warning',
      category: 'visual_quality',
      message: `Excessive emoji density detected (${emojiCount} emojis in interface).`,
      recommendation: 'Use crisp typography and purposeful SVGs or canvas shapes instead of excessive emojis.'
    });
    visualScore -= 15;
  }

  visualScore = Math.max(0, Math.min(100, visualScore));

  // ══════════════════════════════════════════════════════════════════════════
  // LAYER E: READABILITY & RESPONSIVE DESIGN (15 pts Readability + 10 pts Responsive)
  // ══════════════════════════════════════════════════════════════════════════
  let readabilityScore = 100;
  let responsiveScore = 100;

  // Readability checks
  const smallFontMatch = rawHtml.match(/font-size\s*:\s*([1-9]|1[0-3])px/i);
  const tailwindSmallFont = /\btext-(?:xs|\[(?:[1-9]|1[0-3])px\])\b/i.test(rawHtml);
  const hasSmallFontSize = !!smallFontMatch || tailwindSmallFont;
  let minDetectedFontSize: number | undefined;
  if (smallFontMatch && smallFontMatch[1]) {
    minDetectedFontSize = parseInt(smallFontMatch[1], 10);
  }

  const lowOpacityMatch = /opacity\s*:\s*0\.(?:[0-3][0-9]*|40*)\b/i.test(lowerHtml) || /rgba\s*\([^)]*,\s*0\.(?:[0-3][0-9]*|40*)\s*\)/i.test(lowerHtml);
  const tailwindLowOpacity = /\b(?:text-[a-z]+-[0-9]+\/(?:10|20|30|40)|opacity-[1-4]0)\b/i.test(rawHtml);
  const hasLowContrastOrOpacity = lowOpacityMatch || tailwindLowOpacity;

  if (hasSmallFontSize) {
    warnings.push({
      id: 'READABILITY_TINY_FONT',
      severity: 'warning',
      category: 'readability',
      message: `Tiny font size detected (${minDetectedFontSize ? minDetectedFontSize + 'px' : 'text-xs'}). Minimum body text size is 16px.`,
      recommendation: 'Set instructional text to >= 16px, prompts to >= 20px, and challenges to >= 24px.'
    });
    readabilityScore -= 35;
  } else {
    passedChecks.push('READABILITY_APPROPRIATE_FONT_SIZE');
  }

  if (hasLowContrastOrOpacity) {
    warnings.push({
      id: 'READABILITY_LOW_CONTRAST_OPACITY',
      severity: 'warning',
      category: 'readability',
      message: 'Very low opacity or low contrast text styling detected.',
      recommendation: 'Ensure high contrast for all instructions, prompts, and HUD text (avoid opacity < 0.5 on text).'
    });
    readabilityScore -= 30;
  } else {
    passedChecks.push('READABILITY_HIGH_CONTRAST');
  }

  const excessiveUppercase = countMatches(rawHtml, /text-transform\s*:\s*uppercase|\buppercase\b/gi) > 4;
  if (excessiveUppercase) {
    warnings.push({
      id: 'READABILITY_EXCESSIVE_UPPERCASE',
      severity: 'warning',
      category: 'readability',
      message: 'Excessive uppercase text transformation detected.',
      recommendation: 'Use sentence case or title case for readability in gameplay and instructions.'
    });
    readabilityScore -= 15;
  }

  readabilityScore = Math.max(0, Math.min(100, readabilityScore));

  // Responsive design checks
  const hasResponsiveUnits = /(?:vw|vh|rem|clamp\(|calc\(|%)/i.test(lowerStyles) || /\b(?:w-full|h-full|max-w-|aspect-video|flex|grid)\b/i.test(rawHtml);
  const hasMediaQueries = /@media\b/i.test(lowerStyles) || /@media\b/i.test(lowerHtml);
  const hasResizeListener = /addEventListener\s*\(\s*['"]resize['"]/i.test(lowerScript) || /window\.onresize/i.test(lowerScript);
  const hasResizeObserver = /resizeobserver/i.test(lowerScript);
  const hasResizeHandling = hasResizeListener || hasResizeObserver;
  const hasResponsiveUnitsOrQueries = hasResponsiveUnits || hasMediaQueries;

  if (hasCanvasTag && !hasResizeHandling && rawHtml.length >= 250) {
    warnings.push({
      id: 'RESPONSIVE_MISSING_RESIZE_HANDLER',
      severity: 'warning',
      category: 'responsive_design',
      message: 'Canvas game is missing a dynamic resize event listener (window.addEventListener("resize", ...)).',
      recommendation: 'Dynamically scale the canvas to fill container dimensions on resize instead of hardcoding pixel sizes.'
    });
    responsiveScore -= 35;
  } else if (hasResizeHandling) {
    passedChecks.push('RESPONSIVE_RESIZE_HANDLING');
  }

  if (!hasViewportMeta && rawHtml.length >= 250) {
    responsiveScore -= 25;
  }

  if (!hasResponsiveUnitsOrQueries && rawHtml.length >= 250) {
    warnings.push({
      id: 'RESPONSIVE_FIXED_LAYOUT',
      severity: 'warning',
      category: 'responsive_design',
      message: 'Layout relies heavily on fixed dimensions without flexible responsive units or media queries.',
      recommendation: 'Use fluid units (%, vw, vh, rem, flex) to ensure compatibility from 320px mobile to 1280px+ desktop.'
    });
    responsiveScore -= 25;
  } else {
    passedChecks.push('RESPONSIVE_FLUID_UNITS');
  }

  responsiveScore = Math.max(0, Math.min(100, responsiveScore));

  // ══════════════════════════════════════════════════════════════════════════
  // LAYER F: ACCESSIBILITY & USABILITY (10 points max)
  // ══════════════════════════════════════════════════════════════════════════
  let accessibilityScore = 100;

  // Interaction accessibility
  const hasKeyboardOrPointer = hasKeyboardControls || hasPointerControls || hasTouchControls;
  if (!hasKeyboardOrPointer && rawHtml.length >= 250) {
    warnings.push({
      id: 'A11Y_NO_INPUT_MECHANISM',
      severity: 'warning',
      category: 'accessibility',
      message: 'No clear keyboard, mouse, or touch input mechanisms detected.',
      recommendation: 'Support clear pointer/touch events or display on-screen keyboard control hints.'
    });
    accessibilityScore -= 40;
  } else {
    passedChecks.push('A11Y_INPUT_SUPPORT');
  }

  // Check empty button tags
  const emptyButtonMatch = /<button\b[^>]*>\s*<\/button>/i.test(rawHtml);
  if (emptyButtonMatch) {
    warnings.push({
      id: 'A11Y_EMPTY_BUTTON_LABELS',
      severity: 'warning',
      category: 'accessibility',
      message: 'Interactive button found with empty text content and no aria-label.',
      recommendation: 'Provide clear, descriptive text labels or aria-label attributes on all buttons.'
    });
    accessibilityScore -= 20;
  } else {
    passedChecks.push('A11Y_BUTTON_LABELS');
  }

  // Pointer events none trap check (HUD without pointer-events-auto)
  const hasPointerEventsNone = /pointer-events\s*:\s*none|pointer-events-none/i.test(rawHtml);
  const hasPointerEventsAuto = /pointer-events\s*:\s*auto|pointer-events-auto/i.test(rawHtml);
  if (hasPointerEventsNone && !hasPointerEventsAuto && !hasCanvasTag) {
    warnings.push({
      id: 'A11Y_CLICK_BLOCKING',
      severity: 'warning',
      category: 'accessibility',
      message: 'pointer-events: none is applied without pointer-events: auto on interactive child buttons.',
      recommendation: 'Add pointer-events: auto to interactive buttons and sliders inside a pointer-events: none HUD.'
    });
    accessibilityScore -= 20;
  }

  // If artifact is non-interactive fake game, penalize accessibility
  if (!hasEventListeners && !hasGameLoop && !hasCanvasTag) {
    accessibilityScore = Math.min(accessibilityScore, 30);
  }

  accessibilityScore = Math.max(0, Math.min(100, accessibilityScore));

  // ══════════════════════════════════════════════════════════════════════════
  // LAYER G: TECHNICAL SAFETY (5 points max)
  // ══════════════════════════════════════════════════════════════════════════
  let technicalScore = 100;

  // Infinite loop detection: while(true) or while(1) or for(;;) without break
  const whileTrueMatches = scriptContent.match(/while\s*\(\s*(?:true|1)\s*\)\s*\{([^}]*)\}/gi);
  if (whileTrueMatches) {
    for (const loopBlock of whileTrueMatches) {
      if (!/\bbreak\b|\breturn\b|\bthrow\b/i.test(loopBlock)) {
        blockingIssues.push({
          id: 'TECH_INFINITE_LOOP',
          severity: 'blocking',
          category: 'technical',
          message: 'Suspicious synchronous infinite loop detected (while(true) without break or return).',
          evidence: loopBlock.slice(0, 80),
          recommendation: 'Use requestAnimationFrame for continuous loops and avoid blocking while/for loops.'
        });
        technicalScore = 0;
        break;
      }
    }
  }

  const forEmptyMatches = scriptContent.match(/for\s*\(\s*;\s*;\s*\)\s*\{([^}]*)\}/gi);
  if (forEmptyMatches) {
    for (const loopBlock of forEmptyMatches) {
      if (!/\bbreak\b|\breturn\b|\bthrow\b/i.test(loopBlock)) {
        blockingIssues.push({
          id: 'TECH_INFINITE_LOOP',
          severity: 'blocking',
          category: 'technical',
          message: 'Suspicious synchronous infinite loop detected (for(;;) without break or return).',
          evidence: loopBlock.slice(0, 80),
          recommendation: 'Use requestAnimationFrame for animation and avoid blocking loops.'
        });
        technicalScore = 0;
        break;
      }
    }
  }

  if (technicalScore > 0) {
    passedChecks.push('TECH_NO_INFINITE_LOOPS');
  }

  // Destructive document.body.innerHTML wipe in animation loop
  const bodyInnerHtmlInRaf = /requestanimationframe[\s\S]{0,100}document\.body\.innerhtml\s*=/i.test(lowerScript);
  if (bodyInnerHtmlInRaf) {
    warnings.push({
      id: 'TECH_UNSAFE_BODY_WIPE',
      severity: 'warning',
      category: 'technical',
      message: 'document.body.innerHTML is being repeatedly overwritten inside or alongside requestAnimationFrame.',
      recommendation: 'Update specific DOM elements by ID or render onto <canvas> rather than wiping document.body.'
    });
    technicalScore -= 30;
  } else {
    passedChecks.push('TECH_SAFE_DOM_MUTATION');
  }

  // Syntax risk
  if (openScriptCount !== closeScriptCount) {
    blockingIssues.push({
      id: 'TECH_SYNTAX_RISK',
      severity: 'blocking',
      category: 'technical',
      message: 'Unbalanced script tags detected in artifact code.',
      recommendation: 'Ensure all <script> tags have corresponding closing </script> tags.'
    });
    technicalScore = 0;
  }

  technicalScore = Math.max(0, Math.min(100, technicalScore));

  // ══════════════════════════════════════════════════════════════════════════
  // OVERALL WEIGHTED QUALITY SCORE CALCULATION
  // ══════════════════════════════════════════════════════════════════════════
  let weightedScore =
    (structureScore * QUALITY_WEIGHTS.structure +
      gameplayScore * QUALITY_WEIGHTS.gameplay +
      educationalScore * QUALITY_WEIGHTS.educational_integration +
      readabilityScore * QUALITY_WEIGHTS.readability +
      accessibilityScore * QUALITY_WEIGHTS.accessibility +
      responsiveScore * QUALITY_WEIGHTS.responsive_design +
      visualScore * QUALITY_WEIGHTS.visual_quality +
      technicalScore * QUALITY_WEIGHTS.technical) /
    100;

  // Penalize score when blocking issues are present
  if (blockingIssues.length > 0) {
    weightedScore = Math.min(weightedScore, 50);
  }

  const finalScore = Math.round(Math.max(0, Math.min(100, weightedScore)));

  // ── LAYER H: GAME DESIGN EVALUATION ─────────────────────────────────────
  // Runs the deterministic game design evaluator (separate from structural/technical checks).
  // This catches: mechanic clarity, feedback loop, win condition, cognitive load, etc.
  // Blockers from game design are merged into the validity decision.
  const gameDesignReport = evaluateGameDesign(rawHtml, context);
  const hasGameDesignBlockers = gameDesignReport.blockers.length > 0;

  // Critical rule: A high numeric score CANNOT override blocking issues (including game design)
  const valid =
    blockingIssues.length === 0 &&
    !hasGameDesignBlockers &&
    finalScore >= QUALITY_THRESHOLD_REPAIR;

  const metrics: ArtifactQualityMetrics = {
    htmlLength: rawHtml.length,
    hasDoctype,
    hasHtmlTag,
    hasHeadTag,
    hasBodyTag,
    hasScriptTag,
    hasCanvasTag,
    hasViewportMeta,
    isTruncated,
    hasEventListeners,
    hasKeyboardControls,
    hasPointerControls,
    hasTouchControls,
    hasGameLoop,
    hasStateMachine,
    hasStartScreen,
    hasRestartOrReplay,
    hasScoreTracking,
    hasTelemetryBridge,
    educationalIntegrationConfidence: educationalConfidence,
    hasEducationalKeywords,
    hasEvaluationLogic,
    hasFeedbackMechanism,
    backdropFilterCount,
    blurCount,
    boxShadowCount,
    textShadowCount: textShadowGlowCount,
    gradientCount,
    borderRadiusCount,
    neonColorCount,
    emojiCount,
    fixedPositionCount,
    highZIndexCount,
    hasSmallFontSize,
    minDetectedFontSize,
    hasLowContrastOrOpacity,
    hasResponsiveUnitsOrQueries,
    hasResizeHandling,
    categoryScores: {
      structure: structureScore,
      gameplay: gameplayScore,
      educational_integration: educationalScore,
      readability: readabilityScore,
      accessibility: accessibilityScore,
      responsive_design: responsiveScore,
      visual_quality: visualScore,
      technical: technicalScore,
    }
  };

  const report: GamifiedArtifactQualityReport = {
    valid,
    score: finalScore,
    blockingIssues,
    warnings,
    passedChecks,
    metrics,
    gameDesignReport,
  };

  if (!valid) {
    report.repairPrompt = buildArtifactRepairPrompt(rawHtml, report, context);
  }

  return report;
}

/**
 * Builds a deterministic, actionable repair prompt when artifact validation fails.
 *
 * @param originalHtml The generated artifact HTML that failed validation
 * @param qualityReport The quality report with exact blocking issues and warnings
 * @param generationContext Context with learning objective and constraints to preserve
 * @returns Structured repair prompt
 */
export function buildArtifactRepairPrompt(
  originalHtml: string,
  qualityReport: GamifiedArtifactQualityReport,
  generationContext?: GamifiedArtifactValidationContext
): string {
  const allIssues = [
    ...qualityReport.blockingIssues.map((issue) => ({ ...issue, prefix: '[BLOCKING]' })),
    ...qualityReport.warnings.map((issue) => ({ ...issue, prefix: '[WARNING]' })),
  ];

  // Format structural/technical issues in ISSUE/FIX style for clarity.
  const issueBullets = allIssues.length > 0
    ? allIssues
        .map(
          (issue, index) =>
            `${index + 1}. ISSUE: ${issue.prefix} [${issue.id}] ${issue.message}\n   FIX: ${issue.recommendation}`
        )
        .join('\n\n')
    : '1. ISSUE: [BLOCKING] Ensure a complete, interactive, self-contained educational game is produced.\n   FIX: Implement a full HTML5 game with event listeners, game state machine, and educational mechanic.';

  // Format game design issues (if any) in the same ISSUE/FIX style.
  const gd = qualityReport.gameDesignReport;
  const gameDesignBullets: string[] = [];
  if (gd) {
    const gdIssues = [
      ...gd.blockers.map((i) => ({ ...i, prefix: '[BLOCKING]' })),
      ...gd.issues.map((i) => ({ ...i, prefix: '[DESIGN ISSUE]' })),
    ];
    for (const issue of gdIssues) {
      gameDesignBullets.push(`ISSUE: ${issue.prefix} [${issue.id}] ${issue.message}\n   FIX: ${issue.recommendation}`);
    }
  }
  const gameDesignSection = gameDesignBullets.length > 0
    ? `\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\nGAME DESIGN FIXES:\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n${gameDesignBullets.join('\n\n')}\n`
    : '';

  const contextItems = [
    generationContext?.targetClass ? `Target Class: "${generationContext.targetClass}"` : '',
    generationContext?.learningObjective ? `Learning Objective: "${generationContext.learningObjective}"` : '',
    generationContext?.subject ? `Subject: "${generationContext.subject}"` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return `Your generated educational game artifact failed the automated quality contract (Quality Score: ${qualityReport.score}/100, Game Design Score: ${gd?.score ?? 'N/A'}/100, Valid: false).

You MUST return a COMPLETE, fully functional replacement HTML artifact enclosed inside a single \`\`\`artifact code block.

Repair principle: "The simplest change that fixes the issue is preferred."

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
PRESERVE (DO NOT CHANGE THESE):
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
${contextItems || '- The original educational learning objective.'}
- The existing working core mechanic (if one exists and functions correctly).
- Functioning gameplay logic and educational interactions.
- Valid responsiveness and accessibility.
- The learning objective as the core interaction mechanic.
- Single self-contained HTML document starting with <!DOCTYPE html>.
- emitEloraTelemetry(score, maxScore, isComplete, customEventName).
- 3 explicit states: START → PLAYING → GAMEOVER/COMPLETE with RESTART.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
ONLY CHANGE:
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Fix ONLY the specific issues identified below. Do not touch anything else.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
REQUIRED FIXES:
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
${issueBullets}${gameDesignSection}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
DO NOT:
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
- DO NOT rewrite the entire game or replace the core mechanic without necessity.
- DO NOT add unrelated features, extra screens, or unnecessary HUD elements.
- DO NOT combine multiple unrelated interaction systems (focus on ONE dominant mechanic).
- DO NOT add pre-game character/difficulty selection or multi-step tutorials.
- DO NOT add: shops | currencies | XP systems | coin counters | gem systems | badge systems | streak counters | achievement systems | inventories.
- DO NOT turn the artifact into a multi-panel dashboard.
- DO NOT make failure harsh or unrecoverable (allow retry and provide helpful feedback).
- DO NOT add excessive neon glow, glassmorphism, or heavy backdrop blur to mask gameplay problems.
- DO NOT make the game more complex than necessary to fix the issues.
- DO NOT add more complexity than the simplest change that solves the problem.
- DO NOT output conversational commentary or explanations before or after the code block.

OUTPUT ONLY:
\`\`\`artifact
<!DOCTYPE html>
<html lang="en">
<!-- Complete repaired game HTML -->
</html>
\`\`\``;
}
