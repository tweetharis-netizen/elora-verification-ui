/**
 * src/lib/llm/gamifiedGameDesignEvaluator.ts
 *
 * DETERMINISTIC GAME DESIGN EVALUATOR (EVOLUTION 2.0)
 *
 * Evaluates the DESIGN QUALITY of a generated gamified educational artifact:
 * - 1. Mechanic Clarity & Interaction Families (no competing multi-mechanic clutter)
 * - 2. Time to First Meaningful Action (fast onboarding, no pre-game config bloat)
 * - 3. Visible Learning Progression (distinguish true progression from decorative score)
 * - 4. Clear Game State Model (state simplicity: 3-5 states, flag overcomplicated state machines)
 * - 5. Meaningful Failure and Recovery (non-punishing retry vs harsh instant game-over)
 * - 6. UI to Gameplay Ratio (gameplay-first vs heavy multi-panel dashboards)
 *
 * This module is COMPLEMENTARY to gamifiedArtifactQuality.ts, which covers
 * structural, technical, accessibility, readability, and visual correctness.
 *
 * Principles:
 * - No LLM calls
 * - No DOM/browser execution
 * - No screenshot analysis
 * - Pure regex/string heuristics on HTML/CSS/JS source text
 * - Conservative blockers — minimal false positives on legitimate simple games
 * - O(n) linear performance on precomputed lowercase text
 *
 * Scoring (0–100, independent of the existing quality score):
 *   Core Mechanic Clarity       20
 *   Educational Integration     20
 *   Feedback Loop               15
 *   Progression                 10
 *   Win Condition               10
 *   Failure / Recovery          10
 *   Fast First Interaction       5
 *   Simplicity / Cognitive Load 10
 *   Total:                      100
 */

// ── CONTEXT TYPE ─────────────────────────────────────────────────────────────
// A subset of GamifiedArtifactValidationContext (avoids circular imports).
export interface GameDesignContext {
  learningObjective?: string;
  subject?: string;
  topic?: string;
}

// ── RESULT TYPES ─────────────────────────────────────────────────────────────

export type GameDesignSeverity = 'critical' | 'major' | 'minor';

export interface GameDesignIssue {
  id: string;
  severity: GameDesignSeverity;
  category: string;
  message: string;
  recommendation: string;
}

export type ConsequenceType =
  | 'score_penalty'
  | 'lives'
  | 'combo_reset'
  | 'time_penalty'
  | 'progress_block'
  | 'state_reset';

export interface GameplayLogicMetrics {
  hasCorrectReward: boolean;
  hasIncorrectFeedback: boolean;
  hasIncorrectConsequence: boolean;
  hasRecoverableFailure: boolean;
  hasProgressionState: boolean;
  hasCompletionState: boolean;
  consequenceTypes: ConsequenceType[];
  gameplayLoopComplete: boolean;
}

export interface GameDesignMetrics {
  // Mechanic
  buttonCount: number;
  inputCount: number;
  distinctEventTypes: number;
  hasQuizPopupPattern: boolean;
  hasDirectEducationalMechanic: boolean;
  dominantVerbDetected: boolean;
  interactionFamilies: string[];
  interactionFamilyCount: number;
  hasCompetingInteractionSystems: boolean;
  hasSevereMechanicOverload: boolean;

  // Feedback
  hasCorrectFeedback: boolean;
  hasWrongFeedback: boolean;
  hasFeedbackLoop: boolean;

  // Progression
  hasProblemAdvancement: boolean;
  hasLevelProgression: boolean;
  hasFiniteCompletionCheck: boolean;
  hasProgressionSystem: boolean;
  hasActualProgressionState: boolean;
  hasDecorativeScoreOnly: boolean;

  // Win / Failure
  hasVisibleWinCondition: boolean;
  hasFailureRecovery: boolean;
  hasHarshFailureNoRecovery: boolean;

  // Onboarding & Fast Start
  hasExcessiveInstructions: boolean;
  hasMultiStepOnboarding: boolean;
  hasPreGameConfigBloat: boolean;

  // Cognitive load & State Simplicity
  persistentHudMetricCount: number;
  hasExcessiveButtonCount: boolean;
  decorationSystemCount: number;
  hasDecorativeRewardInflation: boolean;
  stateCount: number;
  hasOvercomplicatedStateMachine: boolean;
  hasExcessiveDashboardUI: boolean;

  // Gameplay Logic & Consequence Architecture
  gameplayLogic: GameplayLogicMetrics;
}

export interface GameDesignReport {
  score: number;           // 0–100
  passed: boolean;         // true when no blockers are present
  blockers: GameDesignIssue[];
  issues: GameDesignIssue[];
  strengths: string[];
  metrics: GameDesignMetrics;
}

// ── WEIGHTS ───────────────────────────────────────────────────────────────────
export const GD_WEIGHTS = {
  coreMechanic: 20,
  educationalIntegration: 20,
  feedbackLoop: 15,
  progression: 10,
  winCondition: 10,
  failureRecovery: 10,
  fastFirstInteraction: 5,
  cognitiveLoad: 10,
} as const;

// ── THRESHOLDS ────────────────────────────────────────────────────────────────

// Button count thresholds for cognitive load warnings.
// Rationale: a focused educational game should need ≤8 visible buttons.
// Beyond 12, the interface is likely a dashboard.
const BUTTON_WARN_THRESHOLD = 8;
const BUTTON_MAJOR_THRESHOLD = 14;

// HUD metric count: existing prompt already enforces ≤3, we warn at 5.
const HUD_METRIC_WARN_THRESHOLD = 5;

// Decoration system count: 3+ distinct reward currencies = inflation.
const DECORATION_SYSTEM_THRESHOLD = 3;

// State machine limit: 1-5 is ideal, 6-8 acceptable, 9+ is overcomplicated.
const OVERCOMPLICATED_STATE_THRESHOLD = 9;

// ── HELPERS ───────────────────────────────────────────────────────────────────

/**
 * Extracts inline `<script>` content from an HTML string.
 */
function extractScriptContent(html: string): string {
  const scriptRegex = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
  const parts: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = scriptRegex.exec(html)) !== null) {
    if (match[1]) parts.push(match[1]);
  }
  const rawCode = parts.join('\n');
  return rawCode.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
}

/**
 * Counts non-overlapping occurrences of a regex pattern.
 */
function countMatches(text: string, pattern: RegExp): number {
  const m = text.match(pattern);
  return m ? m.length : 0;
}

/**
 * Counts visible `<button` elements in HTML.
 */
function countButtons(html: string): number {
  return countMatches(html, /<button\b/gi);
}

/**
 * Counts `<input` elements (text/number entries add to mechanic complexity).
 */
function countInputs(html: string): number {
  return countMatches(html, /<input\b/gi);
}

/**
 * Detects distinct interaction families in the artifact.
 *
 * Interaction families:
 * - pointer_click: direct tap/click on canvas or buttons
 * - drag_drop: HTML5 or canvas-based drag and drop
 * - keyboard_movement: directional arrow keys or WASD navigation
 * - typing_input: text or number typing into inputs or prompt
 * - physics_movement: 2D physics engines or velocity/gravity simulations
 * - sorting_classification: bucket/zone sorting logic
 * - matching_connection: connecting pairs or matching pairs
 * - quiz_form: traditional form radio/select submission
 *
 * Principle:
 * 1 family = ideal
 * 2 compatible families = acceptable (e.g. pointer + sort)
 * 3+ unrelated families = issue (GD_COMPETING_INTERACTION_SYSTEMS)
 * 5+ unrelated families = blocker (GD_SEVERE_MECHANIC_OVERLOAD)
 */
function detectInteractionFamilies(htmlLower: string, scriptLower: string): string[] {
  const families = new Set<string>();

  // Pointer / click
  if (
    /\b(pointerdown|pointerup|mousedown|mouseup|click)\b/.test(scriptLower) ||
    /<button\b/.test(htmlLower)
  ) {
    families.add('pointer_click');
  }

  // Drag and drop
  if (
    /\b(dragstart|dragend|dragover|drop|draggable|datatransfer)\b/.test(scriptLower) ||
    /draggable=["']true["']/.test(htmlLower)
  ) {
    families.add('drag_drop');
  }

  // Keyboard movement
  if (
    /\b(arrowup|arrowdown|arrowleft|arrowright|keyw|keya|keys|keyd|keycode\s*===\s*(?:37|38|39|40))\b/.test(scriptLower)
  ) {
    families.add('keyboard_movement');
  }

  // Typing / text input
  if (
    /<input\b[^>]*type=["'](?:text|number)["']/.test(htmlLower) ||
    /<textarea\b/.test(htmlLower) ||
    /\b(prompt\(|e\.key\s*===\s*['"][a-z0-9]['"]|inputvalue|userinput)\b/.test(scriptLower)
  ) {
    families.add('typing_input');
  }

  // Physics / movement simulation
  if (
    /\b(velocity|vx\s*=|vy\s*=|gravity|applyforce|matter\.bodies|matter\.engine|matter\.world|rigidbody|cannon\.js)\b/.test(scriptLower)
  ) {
    families.add('physics_movement');
  }

  // Sorting / classification
  if (
    /\b(category\s*===|categories|bucket\s*===|buckets|zone\s*===|dropzone|classify|noun-zone|verb-zone)\b/.test(scriptLower) ||
    /\b(noun-zone|verb-zone|category-zone|drop-zone)\b/.test(htmlLower)
  ) {
    families.add('sorting_classification');
  }

  // Matching / connection
  if (
    /\b(selectedpair|matchpair|targetmatch|matchedcards|connectlines|drawline|paireditems)\b/.test(scriptLower)
  ) {
    families.add('matching_connection');
  }

  // Quiz / form submission
  if (
    /<form\b/.test(htmlLower) ||
    /<input\b[^>]*type=["']radio["']/.test(htmlLower) ||
    /\b(radiogroup|formsubmit|submitanswer|selectedoption)\b/.test(scriptLower)
  ) {
    families.add('quiz_form');
  }

  return Array.from(families);
}

/**
 * Detects the quiz-popup anti-pattern:
 * "arcade gameplay → game pauses → generic question appears → resumes"
 *
 * Signal: arcade mechanics (spaceship/asteroid/dodge/jump/paddle) co-exist
 * with a separate showQuestion / displayQuestion / nextQuestion function that
 * is NOT the primary mechanic, AND no direct evaluation of educational content
 * within the core game loop.
 */
function detectQuizPopupPattern(scriptLower: string): boolean {
  const hasArcadeMechanic =
    /\b(spaceship|asteroid|paddle|pong|flappy|runner|dodge|bullet|enemy|shoot|laser)\b/.test(scriptLower);
  const hasQuestionManager =
    /\b(showquestion|displayquestion|nextquestion|popupquestion|quizpopup|questionpopup|questionmodal|showmodal)\b/.test(scriptLower);
  const hasQuestionPauseResume =
    /\b(gamepause|pausegame|ispause|paused\s*=\s*true)\b/.test(scriptLower) &&
    /\b(question|quiz|prompt)\b/.test(scriptLower);

  return hasArcadeMechanic && (hasQuestionManager || hasQuestionPauseResume);
}

/**
 * Detects whether the educational mechanic directly drives the game state.
 */
function detectDirectEducationalMechanic(scriptLower: string): boolean {
  const hasEvaluation =
    /\b(checkanswer|validateanswer|checkspelling|iscorrect|isright|correctanswer|checkmatch|placeword|validate|verify|evaluatesolution)\b/i.test(scriptLower) ||
    /(?:selectedvalue|val|ans|input|answer|selected|zone|category|bucket|idx)\s*===|answers\[|words\[|questions\[|problems\[|cards\[/i.test(scriptLower);
  const hasProgressOnEval =
    /(?:score\s*\+=|score\+\+|points\s*\+=|currentidx\+\+|currentindex\+\+|idx\+\+|sorted\+\+|matched\+\+|solved\+\+|correct\+\+|nextquestion\(\)|advancestage\(\)|level\+\+|round\+\+|streak\+\+|streak\s*\+=)/i.test(scriptLower);
  const hasEducationalData =
    /\b(problems|questions|challenges|vocab|equations|cards|items|levels|answers|words|sequence)\s*[=:=\[]/i.test(scriptLower);

  return (hasEvaluation && hasProgressOnEval) || (hasEducationalData && hasProgressOnEval);
}

/**
 * Detects a dominant single-mechanic verb in the script.
 */
function detectDominantVerb(scriptLower: string): boolean {
  return /\b(drag|drop|sort|match|select|classify|place|sequence|build|navigate|aim|balance|arrange|connect|label|identify|type|solve)\b/.test(
    scriptLower
  );
}

/**
 * Counts distinct event handler categories used in the script.
 */
function countDistinctEventTypes(scriptLower: string): number {
  let count = 0;
  if (/\b(pointerdown|pointerup|pointermove|mousedown|mouseup|mousemove|click)\b/.test(scriptLower)) count++;
  if (/\b(keydown|keyup|keypress)\b/.test(scriptLower)) count++;
  if (/\b(touchstart|touchend|touchmove)\b/.test(scriptLower)) count++;
  if (/\b(dragstart|dragend|dragover|drop)\b/.test(scriptLower)) count++;
  if (/\b(change|input)\s*['"]/.test(scriptLower)) count++;
  return count;
}

/**
 * Counts persistent HUD metric elements.
 */
function countPersistentHudMetrics(html: string, scriptLower: string): number {
  const hudMetricKeywords = [
    /\bscore\b/,
    /\b(xp|experience)\b/,
    /\b(coins|gold|gems|diamonds)\b/,
    /\bstreak\b/,
    /\blives\b/,
    /\baccuracy\b/,
    /\btimer\b/,
    /\b(level|lvl)\b/,
    /\bmana\b/,
    /\bhealth\b/,
    /\bstars\b/,
  ];

  let count = 0;
  for (const pattern of hudMetricKeywords) {
    if (pattern.test(scriptLower) && pattern.test(html.toLowerCase())) {
      count++;
    }
  }
  return count;
}

/**
 * Counts distinct decorative reward system types present in script.
 */
function countDecorationSystems(scriptLower: string): number {
  const systems = [
    /\b(xp|experience\s*points)\b/,
    /\b(coins|gold)\b/,
    /\b(gems|diamonds|crystals)\b/,
    /\bbadges\b/,
    /\bachievements\b/,
    /\b(shop|store|inventory|purchase|unlock)\b/,
    /\b(streak)\b/,
    /\b(stars)\b/,
  ];
  return systems.filter((p) => p.test(scriptLower)).length;
}

/**
 * Estimates whether the artifact has excessive onboarding instructions.
 */
function hasExcessiveInstructionText(html: string): boolean {
  const paragraphMatches = html.match(/<p\b[^>]*>([^<]{40,})<\/p>/gi);
  return (paragraphMatches?.length ?? 0) > 3;
}

/**
 * Detects multi-step onboarding sequences.
 */
function hasMultiStepOnboarding(html: string, scriptLower: string): boolean {
  const hasNextButtons = countMatches(html, />\s*(next|continue|proceed|step \d)\s*</gi) > 1;
  const hasOnboardingSteps = /\b(step\d|onboardingstate|tutorialstate|tutorialstep|walkthroughstep)\b/.test(scriptLower);
  return hasNextButtons || hasOnboardingSteps;
}

/**
 * Detects pre-game configuration bloat (character select, difficulty select, customization screens).
 */
function detectPreGameConfigBloat(htmlLower: string, scriptLower: string): boolean {
  const hasConfigKeywords =
    /\b(characterselect|chooseavatar|selectavatar|choosedifficulty|selectdifficulty|difficultyselect|configmenu|settingsoverlay|selectcharacter|avatarselect|charselect)\b/.test(
      scriptLower
    ) ||
    /\b(select-character|choose-difficulty|select-avatar|character-picker)\b/.test(htmlLower);

  const hasConfigScreens =
    /\b(state\.charselect|state\.difficulty|state\.customize|gamestate\.config)\b/.test(scriptLower);

  return hasConfigKeywords || hasConfigScreens;
}

/**
 * Detects whether true pedagogical progression state exists.
 */
function detectActualProgressionState(scriptLower: string): boolean {
  return /(currentidx\+\+|currentindex\+\+|questionidx\+\+|problemindex\+\+|problemidx\+\+|idx\+\+|currentidx\s*\+=|currentindex\s*\+=|nextquestion\(\)|nextproblem\(\)|advancestage\(\)|advancequestion\(\)|level\+\+|level\s*\+=|stage\+\+|stage\s*\+=|round\+\+|round\s*\+=|sorted\+\+|sorted\s*\+=|matched\+\+|matched\s*\+=|solved\+\+|solved\s*\+=|completed\+\+|completed\s*\+=|remaining--|remaining\s*-=|step\+\+|step\s*\+=)/i.test(
    scriptLower
  );
}

/**
 * Detects overcomplicated state machine definitions.
 *
 * Normal: 1-5 states (e.g. START, PLAYING, GAMEOVER/COMPLETE).
 * Moderate: 6-8 states.
 * Overcomplicated: 9+ distinct named states.
 */
function detectOvercomplicatedStateMachine(scriptLower: string): { stateCount: number; isOvercomplicated: boolean } {
  // Check enum / object literal state definition: const STATE = { START: 'start', ... }
  const stateObjMatch = scriptLower.match(/const\s+(?:state|gamestate|gamestates|phase|phases|modes)\s*=\s*\{([^}]+)\}/i);
  let stateCount = 0;

  if (stateObjMatch && stateObjMatch[1]) {
    const keys = stateObjMatch[1].match(/[a-z0-9_]+\s*:/gi);
    stateCount = keys ? keys.length : 0;
  }

  // Check switch statement on state
  if (stateCount === 0) {
    const switchMatch = scriptLower.match(/switch\s*\(\s*(?:gamestate|state|gamephase|phase|mode)\s*\)\s*\{([^}]+)\}/i);
    if (switchMatch && switchMatch[1]) {
      const cases = switchMatch[1].match(/\bcase\b/gi);
      stateCount = cases ? cases.length : 0;
    }
  }

  return {
    stateCount,
    isOvercomplicated: stateCount >= OVERCOMPLICATED_STATE_THRESHOLD,
  };
}

/**
 * Detects harsh instant failure with no recovery or learning feedback.
 *
 * E.g., a single incorrect answer immediately executes terminal gameOver() or location.reload()
 * without lives counter or feedback/retry opportunity.
 */
function detectHarshFailureNoRecovery(scriptLower: string): boolean {
  // Check if wrong answer directly jumps to GAME_OVER or reload without hint or multiple lives
  const hasSingleWrongGameOver =
    /if\s*\(\s*!\s*(?:iscorrect|correct|isright)\s*\)\s*\{[^}]*(?:gamestate\s*=\s*(?:state\.)?gameover|gameover\(\)|location\.reload\(\))[^}]*\}/i.test(
      scriptLower
    ) ||
    /else\s*\{[^}]*(?:gamestate\s*=\s*(?:state\.)?gameover|gameover\(\)|location\.reload\(\))[^}]*\}/i.test(
      scriptLower
    );

  const hasRetryOrLives =
    /\b(lives\s*>|lives--|lives\s*-=|tryagain|try\s*again|hint|retry|retries|attempts|notquite)\b/i.test(scriptLower);

  return hasSingleWrongGameOver && !hasRetryOrLives;
}

/**
 * Detects excessive dashboard-like UI competing with gameplay.
 */
function detectExcessiveDashboardUI(html: string, scriptLower: string): boolean {
  const lowerHtml = html.toLowerCase();
  const dashboardKeywords = [
    /\bdashboard\b/,
    /\banalytics\b/,
    /\bleaderboard\b/,
    /\binventory\b/,
    /\bprofile\b/,
    /\buserstats\b/,
    /\bachievements\b/,
    /\bshop\b/,
    /\bstore\b/,
    /\bsettings\b/,
    /\bstat(?:s|-panel)\b/,
  ];

  let matchedKeywords = 0;
  for (const pat of dashboardKeywords) {
    if (pat.test(lowerHtml) || pat.test(scriptLower)) {
      matchedKeywords++;
    }
  }

  const sectionCount = countMatches(html, /<section\b/gi);
  const asideCount = countMatches(html, /<aside\b/gi);
  const navCount = countMatches(html, /<nav\b/gi);
  const totalContainers = sectionCount + asideCount + navCount;

  return matchedKeywords >= 3 && (totalContainers >= 3 || countButtons(html) > BUTTON_WARN_THRESHOLD);
}

/**
 * Detects specific consequence types applied on incorrect action.
 */
function detectConsequenceTypes(scriptLower: string, rawHtml: string): ConsequenceType[] {
  const consequences: ConsequenceType[] = [];

  // 1. Score penalty: score -=, score--, score = Math.max(0, score - X)
  const hasScorePenalty = /(?:score|points)\s*(?:-=|--|=\s*(?:Math\.max\(\s*0\s*,)?\s*(?:score|points)\s*-\s*\d+)/i.test(scriptLower);
  if (hasScorePenalty) consequences.push('score_penalty');

  // 2. Lives / Health reduction: lives--, lives -= 1, health -=, hearts--, attemptsRemaining--
  const hasLives = /(?:lives|health|hearts|attemptsremaining|attempts|chances)\s*(?:-=|--|=\s*(?:lives|health|hearts|attemptsremaining|attempts|chances)\s*-\s*\d+)/i.test(scriptLower);
  if (hasLives) consequences.push('lives');

  // 3. Combo / Streak reset: streak = 0, combo = 0, multiplier = 1
  const hasComboReset = /(?:streak|combo|multiplier)\s*=\s*(?:0|1)\b/i.test(scriptLower);
  if (hasComboReset) consequences.push('combo_reset');

  // 4. Time penalty: timeLeft -= 5, timer -= 10
  const hasTimePenalty = /(?:timeleft|timer|time)\s*(?:-=|=\s*(?:Math\.max\(\s*0\s*,)?\s*(?:timeleft|timer|time)\s*-\s*\d+)/i.test(scriptLower);
  if (hasTimePenalty) consequences.push('time_penalty');

  // 5. State reset: clearing selected pairs, resetting active cards, reverting position
  const hasStateReset =
    /(?:selecteditems|selected|activepair|activecard|card1|firstcard|draggedelement|currentselection)\s*=\s*(?:\[\]|null|undefined|""|false)|(?:resetcard|revertposition|unflip|returntooriginal|resetselection|clearselection|deselectall|clearpair)\s*\(/i.test(scriptLower);
  if (hasStateReset) consequences.push('state_reset');

  // 6. Progress block: incorrect answer prevents advancing (progress stays locked until corrected)
  // E.g., feedback given on error without advancing index, or canProceed = false, shake, or retry required
  const hasWrongFeedback = /\b(wrong|incorrect|tryagain|try\s*again|notquite|not\s*quite|oops|sorry|mistaken|wronganswer|iscorrect\s*=\s*false|invalid|error|miss)\b/i.test(scriptLower);
  const hasAdvancementInCorrectOnly =
    /(?:if\s*\([^)]*(?:iscorrect|correct|isright)[^)]*\)\s*\{[^}]*(?:currentidx\+\+|currentindex\+\+|idx\+\+|sorted\+\+|matched\+\+|solved\+\+|nextquestion|nextproblem)[^}]*\})/i.test(scriptLower);
  const hasExplicitBlock =
    /\b(canproceed\s*=\s*false|disabled\s*=\s*true|shake|blocked|mustcorrect|requirescorrection)\b/i.test(scriptLower);

  if ((hasWrongFeedback && (hasAdvancementInCorrectOnly || hasExplicitBlock)) || (!hasScorePenalty && !hasLives && !hasComboReset && !hasTimePenalty && !hasStateReset && hasWrongFeedback)) {
    consequences.push('progress_block');
  }

  return Array.from(new Set(consequences));
}

function buildEmptyGameplayLogic(): GameplayLogicMetrics {
  return {
    hasCorrectReward: false,
    hasIncorrectFeedback: false,
    hasIncorrectConsequence: false,
    hasRecoverableFailure: false,
    hasProgressionState: false,
    hasCompletionState: false,
    consequenceTypes: [],
    gameplayLoopComplete: false,
  };
}

// ── MAIN EVALUATOR ────────────────────────────────────────────────────────────

/**
 * Evaluates the game design quality of a generated educational artifact.
 *
 * Deterministic. No LLM calls. No DOM execution. Text-only analysis.
 *
 * @param html Complete HTML artifact string
 * @param context Optional pedagogical context (not required for evaluation)
 * @returns GameDesignReport with score, issues, blockers, strengths, and metrics
 */
export function evaluateGameDesign(
  html: string,
  _context?: GameDesignContext
): GameDesignReport {
  const blockers: GameDesignIssue[] = [];
  const issues: GameDesignIssue[] = [];
  const strengths: string[] = [];

  const rawHtml = (html || '').trim();
  const lowerHtml = rawHtml.toLowerCase();
  const scriptContent = extractScriptContent(rawHtml);
  const lowerScript = scriptContent.toLowerCase();

  // Early exit for empty/trivially short artifacts — let the structural validator handle these.
  if (rawHtml.length < 250) {
    return {
      score: 0,
      passed: false,
      blockers: [],
      issues: [],
      strengths: [],
      metrics: buildEmptyMetrics(),
    };
  }

  // ── METRIC COMPUTATION ────────────────────────────────────────────────────

  const buttonCount = countButtons(rawHtml);
  const inputCount = countInputs(rawHtml);
  const distinctEventTypes = countDistinctEventTypes(lowerScript);
  const interactionFamilies = detectInteractionFamilies(lowerHtml, lowerScript);
  const interactionFamilyCount = interactionFamilies.length;
  const hasQuizPopup = detectQuizPopupPattern(lowerScript);
  const hasDirectEduMechanic = detectDirectEducationalMechanic(lowerScript);
  const dominantVerbDetected = detectDominantVerb(lowerScript);

  const hasCompetingInteractionSystems = interactionFamilyCount >= 3;
  const hasSevereMechanicOverload = interactionFamilyCount >= 5;

  const hasScoreIncrease =
    /(?:score|points|stars|xp)\s*(?:\+=|\+\+|=\s*(?:score|points|stars|xp)\s*\+\s*\d+)|setscore\(/i.test(lowerScript);
  const hasStreakIncrease = /(?:streak|combo|multiplier)\s*(?:\+=|\+\+)/i.test(lowerScript);
  const hasRewardFeedback =
    /\b(correct|nicejob|nice\s*job|welldone|well\s*done|excellent|great|perfect|rightanswer|awesome|bravo|bingo|yay|success)\b/i.test(lowerScript);

  const isSimulation =
    /\b(simulation|simulator|variables?|slider|parameter|observe|experiment|inspect|adjust|optics|wave|physics|model)\b/i.test(lowerScript) ||
    /\b(simulation|simulator|slider|experiment)\b/i.test(lowerHtml);

  const consequenceTypes = detectConsequenceTypes(lowerScript, rawHtml);
  const hasIncorrectConsequence = consequenceTypes.length > 0;

  const hasCorrectFeedback =
    hasRewardFeedback || hasScoreIncrease || hasStreakIncrease || isSimulation;

  const hasWrongFeedback =
    /\b(wrong|incorrect|tryagain|try\s*again|notquite|not\s*quite|oops|sorry|mistaken|wronganswer|iscorrect\s*=\s*false|invalid|error|miss)\b/i.test(lowerScript) ||
    consequenceTypes.length > 0;

  const hasFeedbackLoop = hasCorrectFeedback || hasWrongFeedback || consequenceTypes.length > 0 || isSimulation;

  const hasProblemAdvancement =
    /(currentidx\+\+|currentindex\+\+|questionidx\+\+|problemindex\+\+|problemidx\+\+|nextquestion\(\)|nextproblem\(\)|idx\+\+)/i.test(lowerScript);

  const hasLevelProgression =
    /\b(nextlevel|nextround|nextstage|increasedifficulty)\b/i.test(lowerScript) ||
    /(level\+\+|level\s*\+=|round\+\+|round\s*\+=|stage\+\+|stage\s*\+=)/i.test(lowerScript);

  const hasFiniteCompletionCheck =
    /\b(currentidx\s*>=|currentindex\s*>=|idx\s*>=|sorted\s*>=|matched\s*>=|questions\.length|problems\.length|challenges\.length|items\.length|cards\.length)\b/i.test(lowerScript);

  const hasActualProgressionState = detectActualProgressionState(lowerScript);
  const hasScoreTracking = /(?:score|points|streak|correctcount|accuracy)\b/i.test(lowerScript);
  const hasDecorativeScoreOnly = hasScoreTracking && !hasActualProgressionState && !hasProblemAdvancement && !hasLevelProgression && !hasFiniteCompletionCheck;

  const hasProgressionSystem = hasProblemAdvancement || hasLevelProgression || hasFiniteCompletionCheck || hasActualProgressionState;

  const hasVisibleWinCondition =
    /\b(victory|complete|win|success|welldone|youwin|finalscore|gameover|iscomplete|allcorrect|perfect|congratulations|finished|allsorted|all\s*sorted|all\s*done|alldone|solved|well\s*done)\b/i.test(lowerScript) ||
    /\b(gameover|complete|victory|win|success|alldone|finished|solved)\b/i.test(lowerHtml);

  const hasFailureRecovery =
    /\b(resetgame|restart|playagain|play\s*again|tryagain|try\s*again|reset\(\)|initgame|replay|undo)\b/i.test(lowerScript);

  const hasHarshFailureNoRecovery = detectHarshFailureNoRecovery(lowerScript);

  const hasProgressionIncrement = hasActualProgressionState || hasProblemAdvancement || hasLevelProgression;
  const hasCorrectReward = hasScoreIncrease || hasProgressionIncrement || hasStreakIncrease || hasRewardFeedback;
  const hasIncorrectFeedback = hasWrongFeedback;
  const hasProgressionState = hasActualProgressionState || hasProblemAdvancement || hasLevelProgression || hasFiniteCompletionCheck;
  const hasCompletionState = hasVisibleWinCondition;
  const hasRecoverableFailure = hasFailureRecovery || (!hasHarshFailureNoRecovery && (hasWrongFeedback || isSimulation));

  const excessiveInstructions = hasExcessiveInstructionText(rawHtml);
  const multiStepOnboarding = hasMultiStepOnboarding(rawHtml, lowerScript);
  const hasPreGameConfigBloat = detectPreGameConfigBloat(lowerHtml, lowerScript);

  const persistentHudMetricCount = countPersistentHudMetrics(rawHtml, lowerScript);
  const hasExcessiveButtonCount = buttonCount > BUTTON_WARN_THRESHOLD;
  const decorationSystemCount = countDecorationSystems(lowerScript);
  const hasDecorativeRewardInflation = decorationSystemCount >= DECORATION_SYSTEM_THRESHOLD;

  const { stateCount, isOvercomplicated: hasOvercomplicatedStateMachine } =
    detectOvercomplicatedStateMachine(lowerScript);

  const hasExcessiveDashboardUI = detectExcessiveDashboardUI(rawHtml, lowerScript);

  // ── SECTION A: CORE MECHANIC CLARITY (20 pts) ─────────────────────────────
  let coreMechanicScore = 100;

  const hasAnyInteraction =
    /addeventlistener|onclick|onpointerdown|ontouchstart|ondragstart|ondrop|ondragover|onchange|onkeydown|onkeyup|oninput/i.test(rawHtml);

  const gameplayLoopComplete =
    hasAnyInteraction &&
    (hasCorrectReward || hasProgressionState) &&
    (hasWrongFeedback || consequenceTypes.length > 0 || isSimulation) &&
    hasCompletionState &&
    hasRecoverableFailure;

  const gameplayLogic: GameplayLogicMetrics = {
    hasCorrectReward,
    hasIncorrectFeedback,
    hasIncorrectConsequence,
    hasRecoverableFailure,
    hasProgressionState,
    hasCompletionState,
    consequenceTypes,
    gameplayLoopComplete,
  };

  if (!hasAnyInteraction) {
    blockers.push({
      id: 'GD_NO_INTERACTIVE_MECHANIC',
      severity: 'critical',
      category: 'core_mechanic',
      message: 'No identifiable interactive mechanic found. The artifact appears to be a static presentation with no player action.',
      recommendation: 'Choose one dominant player interaction verb (select, drag, sort, match, sequence) and implement it as the core game loop.',
    });
    coreMechanicScore = 0;
  } else {
    if (dominantVerbDetected) {
      strengths.push('Dominant interaction verb detected — mechanic appears focused.');
    }

    if (interactionFamilyCount === 1) {
      strengths.push('Single focused interaction family — clear mechanic clarity.');
    }

    if (hasSevereMechanicOverload) {
      blockers.push({
        id: 'GD_SEVERE_MECHANIC_OVERLOAD',
        severity: 'critical',
        category: 'core_mechanic',
        message: `Severe mechanic overload: ${interactionFamilyCount} distinct interaction systems detected (${interactionFamilies.join(', ')}). Too many competing systems create cognitive friction.`,
        recommendation: 'Refactor the game around ONE dominant player verb and interaction family. Remove extraneous controls and competing interaction paradigms.',
      });
      coreMechanicScore -= 40;
    } else if (hasCompetingInteractionSystems) {
      issues.push({
        id: 'GD_COMPETING_INTERACTION_SYSTEMS',
        severity: 'major',
        category: 'core_mechanic',
        message: `${interactionFamilyCount} distinct interaction systems detected (${interactionFamilies.join(', ')}). Multiple unrelated interaction paradigms compete for player attention.`,
        recommendation: 'Focus on 1 primary interaction family (e.g. pointer/click or drag/drop). Remove unrelated controls.',
      });
      coreMechanicScore -= 15;
    }

    if (hasQuizPopup) {
      issues.push({
        id: 'GD_QUIZ_POPUP_PATTERN',
        severity: 'major',
        category: 'core_mechanic',
        message: 'Quiz-popup interruption pattern detected: arcade gameplay pauses while an unrelated question appears, then resumes.',
        recommendation: 'Make the educational task the primary action. Instead of pausing the game for a question, let the question BE the obstacle that the player must solve to advance.',
      });
      coreMechanicScore -= 20;
    }

    if (buttonCount > BUTTON_MAJOR_THRESHOLD) {
      issues.push({
        id: 'GD_TOO_MANY_CONTROLS',
        severity: 'major',
        category: 'core_mechanic',
        message: `Excessive controls detected: ${buttonCount} button elements. Too many controls before and during gameplay create confusion.`,
        recommendation: `Reduce persistent controls to only those required for the primary interaction (target: ≤${BUTTON_WARN_THRESHOLD} visible buttons during gameplay).`,
      });
      coreMechanicScore -= 15;
    } else if (buttonCount > BUTTON_WARN_THRESHOLD) {
      issues.push({
        id: 'GD_MANY_CONTROLS',
        severity: 'minor',
        category: 'core_mechanic',
        message: `${buttonCount} button elements detected. Consider whether all are necessary for the core mechanic.`,
        recommendation: 'Remove buttons that do not directly serve the primary learning interaction.',
      });
      coreMechanicScore -= 7;
    }

    if (distinctEventTypes > 3 && !hasCompetingInteractionSystems) {
      issues.push({
        id: 'GD_COMPETING_INTERACTION_SYSTEMS',
        severity: 'minor',
        category: 'core_mechanic',
        message: `${distinctEventTypes} distinct event handler categories detected. Focus on one or two complementary interaction types.`,
        recommendation: 'Focus on one or two complementary interaction types (e.g., pointer + touch as equivalents). Remove unrelated interaction systems.',
      });
      coreMechanicScore -= 8;
    }

    if (coreMechanicScore >= 85) {
      strengths.push('Core mechanic appears clear and focused.');
    }
  }

  coreMechanicScore = Math.max(0, Math.min(100, coreMechanicScore));

  // ── SECTION B: EDUCATIONAL INTEGRATION (20 pts) ───────────────────────────
  let educationalScore = 100;

  const hasAnyEduContent =
    /\b(checkanswer|validate|checkspelling|iscorrect|isright|correctanswer|problems|questions|challenges|vocab|equations|words|word|sentence|phrase|solution|solve|solved|sorted|match|matches|matched|checkmatch|checkorder|placeword|fraction|math|formula|term|definition|target|variable|simulate|simulation|slider|parameter)\b/i.test(lowerScript) ||
    /(?:answer|input|solution|selected|category|zone|bucket|item|card|word)\s*===|answers\[|words\[|questions\[|problems\[|cards\[/i.test(lowerScript) ||
    /\b(fraction|math|science|physics|chemistry|biology|history|reading|grammar|vocabulary|words|word|sentence|order|sequence|match|solve|question|problem|equation|simulation|slider)\b/i.test(rawHtml);

  if (hasAnyInteraction && !hasAnyEduContent) {
    blockers.push({
      id: 'GD_EDUCATION_DISCONNECTED',
      severity: 'critical',
      category: 'educational_integration',
      message: 'No educational interaction connected to gameplay detected. The game appears to operate independently of the learning objective.',
      recommendation: 'The educational task must directly control player progression. Solving the educational challenge should be the primary gameplay action — not a decoration layered over a generic game.',
    });
    educationalScore = 0;
  } else if (hasAnyEduContent) {
    if (hasDirectEduMechanic) {
      strengths.push('Educational content directly drives game progression — mechanic is well-integrated.');
    } else {
      issues.push({
        id: 'GD_EDU_MECHANIC_INDIRECT',
        severity: 'minor',
        category: 'educational_integration',
        message: 'Educational content is present but may not directly control core gameplay progression.',
        recommendation: 'Ensure the educational action (answering, sorting, matching) directly determines score, movement, stage advancement, or win conditions.',
      });
      educationalScore -= 15;
    }

    if (hasQuizPopup) {
      educationalScore -= 15;
    }
  }

  educationalScore = Math.max(0, Math.min(100, educationalScore));

  // ── SECTION C: FEEDBACK LOOP (15 pts) ─────────────────────────────────────
  let feedbackScore = 100;

  if (hasAnyInteraction && !hasFeedbackLoop) {
    blockers.push({
      id: 'GD_NO_FEEDBACK_LOOP',
      severity: 'critical',
      category: 'feedback_loop',
      message: 'No feedback mechanism detected after player actions. Without feedback, students cannot learn from their choices.',
      recommendation: 'Add immediate, understandable feedback after each action: correct-answer confirmation, wrong-answer explanation, and state update (score change, progress indicator).',
    });
    feedbackScore = 0;
  } else if (hasFeedbackLoop) {
    if (!hasCorrectFeedback) {
      issues.push({
        id: 'GD_MISSING_CORRECT_FEEDBACK',
        severity: 'major',
        category: 'feedback_loop',
        message: 'No clear success/correct-answer feedback detected.',
        recommendation: 'Provide immediate positive feedback when the student answers correctly — a visible state change, score increment, or confirmation message.',
      });
      feedbackScore -= 20;
    } else {
      strengths.push('Success feedback detected — students will know when they are right.');
    }

    if (!hasWrongFeedback) {
      issues.push({
        id: 'GD_MISSING_WRONG_FEEDBACK',
        severity: 'minor',
        category: 'feedback_loop',
        message: 'No wrong-answer or mistake feedback detected.',
        recommendation: 'Add non-punishing feedback for incorrect actions — a visible indicator, brief explanation, or retry opportunity that helps the student understand what went wrong.',
      });
      feedbackScore -= 15;
    }
  }

  // Check: Correct actions advance but offer no visible reward or score
  if ((hasActualProgressionState || hasProblemAdvancement) && !hasScoreIncrease && !hasRewardFeedback && !hasStreakIncrease && hasAnyInteraction) {
    issues.push({
      id: 'GD_NO_CORRECT_ACTION_REWARD',
      severity: 'minor',
      category: 'feedback_loop',
      message: 'Correct actions advance progression but provide no visible reward, points, or positive confirmation signal.',
      recommendation: 'Provide visible positive feedback, points increment, or confirmation when a student answers correctly.',
    });
    feedbackScore -= 10;
  }

  feedbackScore = Math.max(0, Math.min(100, feedbackScore));

  // ── SECTION D: PROGRESSION (10 pts) ───────────────────────────────────────
  let progressionScore = 100;

  if (!hasProgressionSystem) {
    issues.push({
      id: 'GD_NO_PROGRESSION',
      severity: 'major',
      category: 'progression',
      message: 'No clear progression system detected. The game may feel like the same interaction repeated indefinitely without development.',
      recommendation: 'Add at least one of: problem advancement (currentIdx++), level progression, increasing difficulty, or a finite completion structure (check problems.length).',
    });
    progressionScore = 30;
  } else if (hasDecorativeScoreOnly) {
    issues.push({
      id: 'GD_DECORATIVE_SCORE_NO_PROGRESSION',
      severity: 'major',
      category: 'progression',
      message: 'Score metric is tracked but no underlying learning progression state advances the challenge set (e.g., question index, levels, solved count, or completion ratio).',
      recommendation: 'Advance through a finite set of challenges, problems, or stages (e.g., currentIndex++, sorted++, level++) so the student experiences visible progress.',
    });
    progressionScore = 40;
  } else {
    if (hasActualProgressionState || hasProblemAdvancement) {
      strengths.push('Active learning progression state detected — challenges advance with mastery.');
    } else if (hasLevelProgression) {
      strengths.push('Level or round progression detected.');
    } else if (hasFiniteCompletionCheck) {
      strengths.push('Finite challenge structure detected — game advances through a problem set.');
    }
  }

  progressionScore = Math.max(0, Math.min(100, progressionScore));

  // ── SECTION E: WIN CONDITION (10 pts) ─────────────────────────────────────
  let winConditionScore = 100;

  if (!hasVisibleWinCondition) {
    if (hasAnyInteraction) {
      blockers.push({
        id: 'GD_NO_WIN_CONDITION',
        severity: 'critical',
        category: 'win_condition',
        message: 'No identifiable completion or success condition found. The student has no way to know when they have succeeded.',
        recommendation: 'Add one explicit, understandable success state without redesigning the game. A simple "Complete!" message, final score display, or solved state is sufficient.',
      });
    }
    winConditionScore = 0;
  } else {
    strengths.push('Clear win/completion condition detected.');
  }

  winConditionScore = Math.max(0, Math.min(100, winConditionScore));

  // ── SECTION F: FAILURE AND RECOVERY (10 pts) ──────────────────────────────
  let failureRecoveryScore = 100;

  if (hasHarshFailureNoRecovery && hasAnyInteraction) {
    blockers.push({
      id: 'GD_HARSH_FAILURE_NO_RECOVERY',
      severity: 'critical',
      category: 'failure_recovery',
      message: 'Harsh failure pattern detected: a single incorrect action immediately causes terminal GAME OVER with no retry or recovery path.',
      recommendation: 'Allow students to learn from mistakes: provide corrective feedback, allow retry, or preserve ability to continue the learning journey.',
    });
    issues.push({
      id: 'GD_HARSH_FAILURE_NO_RECOVERY',
      severity: 'major',
      category: 'failure_recovery',
      message: 'Harsh failure pattern detected: incorrect answer immediately ends the game permanently or resets everything without retry or educational feedback.',
      recommendation: 'Allow students to learn from mistakes: provide corrective feedback, allow retry, or preserve ability to continue the learning journey.',
    });
    failureRecoveryScore -= 35;
  }

  if (!hasFailureRecovery && hasAnyInteraction) {
    issues.push({
      id: 'GD_NO_FAILURE_RECOVERY',
      severity: 'major',
      category: 'failure_recovery',
      message: 'No retry, restart, or correction mechanism detected. Students cannot recover from mistakes.',
      recommendation: 'Add a restart mechanism and/or allow the student to retry incorrect answers. Mistakes should be recoverable, not final.',
    });
    failureRecoveryScore = Math.min(failureRecoveryScore, 25);
  } else if (hasFailureRecovery) {
    strengths.push('Failure recovery mechanism detected — mistakes are recoverable.');
  }

  if (!hasWrongFeedback && hasAnyInteraction) {
    failureRecoveryScore = Math.min(failureRecoveryScore, 60);
  }

  // Check: Meaningful consequences for mistakes (where not an exploratory simulation)
  if (hasAnyInteraction && !hasIncorrectFeedback && consequenceTypes.length === 0 && !isSimulation) {
    issues.push({
      id: 'GD_NO_MEANINGFUL_INCORRECT_CONSEQUENCE',
      severity: 'minor',
      category: 'failure_recovery',
      message: 'Incorrect actions provide feedback but have no meaningful gameplay consequence.',
      recommendation: 'Add a recoverable consequence for incorrect actions, such as a state reset, combo reset, lives decrement, score penalty, or holding progression until corrected.',
    });
    failureRecoveryScore -= 10;
  }

  failureRecoveryScore = Math.max(0, Math.min(100, failureRecoveryScore));

  // ── SECTION G: FAST FIRST INTERACTION (5 pts) ─────────────────────────────
  let fastStartScore = 100;

  if (excessiveInstructions) {
    issues.push({
      id: 'GD_EXCESSIVE_INSTRUCTIONS',
      severity: 'minor',
      category: 'fast_first_interaction',
      message: 'Excessive instruction paragraphs detected before gameplay. Students should understand the goal within seconds.',
      recommendation: 'Replace long instruction paragraphs with a single one-sentence objective and one short action instruction (e.g., "Drag the correct fraction to the zone.").',
    });
    fastStartScore -= 40;
  }

  if (multiStepOnboarding) {
    issues.push({
      id: 'GD_MULTI_STEP_ONBOARDING',
      severity: 'minor',
      category: 'fast_first_interaction',
      message: 'Multi-step onboarding sequence detected (multiple "Next" / "Continue" buttons or tutorial steps).',
      recommendation: 'Collapse onboarding to a single start screen: Game Title, one objective sentence, one action instruction, one Start button.',
    });
    fastStartScore -= 40;
  }

  if (hasPreGameConfigBloat) {
    issues.push({
      id: 'GD_PRE_GAME_CONFIG_BLOAT',
      severity: 'minor',
      category: 'fast_first_interaction',
      message: 'Pre-game configuration menus (character select, difficulty selection, or setup menus) detected before gameplay starts.',
      recommendation: 'Remove pre-game character/difficulty selection menus. Start the core learning interaction immediately with appropriate default settings.',
    });
    fastStartScore -= 40;
  }

  if (fastStartScore === 100) {
    strengths.push('Onboarding appears concise — quick time to first interaction.');
  }

  fastStartScore = Math.max(0, Math.min(100, fastStartScore));

  // ── SECTION H: SIMPLICITY / COGNITIVE LOAD (10 pts) ──────────────────────
  let cognitiveLoadScore = 100;

  if (persistentHudMetricCount > HUD_METRIC_WARN_THRESHOLD) {
    issues.push({
      id: 'GD_OVERLOADED_HUD',
      severity: 'major',
      category: 'cognitive_load',
      message: `${persistentHudMetricCount} persistent HUD metrics detected (score, XP, coins, streak, lives, timer, etc.). A cluttered HUD competes with the learning challenge.`,
      recommendation: 'Limit persistent HUD elements to the 3 most essential (e.g., Score, Progress, Lives). Remove all others.',
    });
    cognitiveLoadScore -= 25;
  }

  if (hasDecorativeRewardInflation) {
    issues.push({
      id: 'GD_REWARD_INFLATION',
      severity: 'major',
      category: 'cognitive_load',
      message: `${decorationSystemCount} distinct decorative reward systems detected (XP, coins, gems, badges, achievements, shop, etc.). Reward inflation competes with the learning mechanic without adding educational value.`,
      recommendation: 'Remove reward systems that do not directly serve the educational mechanic. A score counter that reflects educational progress is sufficient. Avoid shops, currencies, and achievement systems unless they ARE the mechanic.',
    });
    cognitiveLoadScore -= 20;
  }

  // Check: Decorative score/reward UI that is never updated in logic
  const hasVisualRewardUi =
    /(?:id|class)=["'](?:score|points|coins|gems|stars|xp)["']|(?:score|points|coins|xp)\s*:\s*<\w+/i.test(rawHtml);
  if (hasVisualRewardUi && !hasScoreIncrease && hasAnyInteraction) {
    issues.push({
      id: 'GD_DECORATIVE_REWARD_SYSTEM',
      severity: 'major',
      category: 'cognitive_load',
      message: 'Score or reward system exists visually in the user interface but is never meaningfully updated by gameplay.',
      recommendation: 'Ensure score, points, or rewards are actively updated when the student performs correct gameplay actions, or remove decorative counters.',
    });
    cognitiveLoadScore -= 15;
  }

  if (hasOvercomplicatedStateMachine) {
    issues.push({
      id: 'GD_OVERCOMPLICATED_STATE_MACHINE',
      severity: 'major',
      category: 'cognitive_load',
      message: `Overcomplicated state model detected: ${stateCount} distinct states found. Simple educational games should use 3–5 explicit states (e.g. START → PLAYING → COMPLETE).`,
      recommendation: 'Simplify the state machine to 3–4 essential states: START, PLAYING, FEEDBACK/TRANSITION, and COMPLETE/GAMEOVER.',
    });
    cognitiveLoadScore -= 20;
  }

  if (hasExcessiveDashboardUI) {
    issues.push({
      id: 'GD_EXCESSIVE_DASHBOARD_UI',
      severity: 'major',
      category: 'cognitive_load',
      message: 'Excessive dashboard UI detected: interface contains multiple dashboard/analytics panels and complex navigation competing with core gameplay.',
      recommendation: 'Replace multi-panel dashboard layouts with a focused single-screen gameplay view prioritizing the learning challenge.',
    });
    cognitiveLoadScore -= 25;
  }

  if (buttonCount > BUTTON_MAJOR_THRESHOLD) {
    cognitiveLoadScore -= 15;
  } else if (buttonCount > BUTTON_WARN_THRESHOLD) {
    cognitiveLoadScore -= 7;
  }

  if (cognitiveLoadScore === 100) {
    strengths.push('Interface appears cognitively lean — no excessive HUD or dashboard clutter detected.');
  }

  cognitiveLoadScore = Math.max(0, Math.min(100, cognitiveLoadScore));

  // ── OVERALL SCORE ─────────────────────────────────────────────────────────
  const weightedScore =
    (coreMechanicScore * GD_WEIGHTS.coreMechanic +
      educationalScore * GD_WEIGHTS.educationalIntegration +
      feedbackScore * GD_WEIGHTS.feedbackLoop +
      progressionScore * GD_WEIGHTS.progression +
      winConditionScore * GD_WEIGHTS.winCondition +
      failureRecoveryScore * GD_WEIGHTS.failureRecovery +
      fastStartScore * GD_WEIGHTS.fastFirstInteraction +
      cognitiveLoadScore * GD_WEIGHTS.cognitiveLoad) /
    100;

  // Blockers suppress score to ≤50 (mirrors existing quality pipeline convention).
  const finalScore = blockers.length > 0
    ? Math.min(50, Math.round(Math.max(0, weightedScore)))
    : Math.round(Math.max(0, Math.min(100, weightedScore)));

  const metrics: GameDesignMetrics = {
    buttonCount,
    inputCount,
    distinctEventTypes,
    hasQuizPopupPattern: hasQuizPopup,
    hasDirectEducationalMechanic: hasDirectEduMechanic,
    dominantVerbDetected,
    interactionFamilies,
    interactionFamilyCount,
    hasCompetingInteractionSystems,
    hasSevereMechanicOverload,
    hasCorrectFeedback,
    hasWrongFeedback,
    hasFeedbackLoop,
    hasProblemAdvancement,
    hasLevelProgression,
    hasFiniteCompletionCheck,
    hasProgressionSystem,
    hasActualProgressionState,
    hasDecorativeScoreOnly,
    hasVisibleWinCondition,
    hasFailureRecovery,
    hasHarshFailureNoRecovery,
    hasExcessiveInstructions: excessiveInstructions,
    hasMultiStepOnboarding: multiStepOnboarding,
    hasPreGameConfigBloat,
    persistentHudMetricCount,
    hasExcessiveButtonCount,
    decorationSystemCount,
    hasDecorativeRewardInflation,
    stateCount,
    hasOvercomplicatedStateMachine,
    hasExcessiveDashboardUI,
    gameplayLogic,
  };

  return {
    score: finalScore,
    passed: blockers.length === 0,
    blockers,
    issues,
    strengths,
    metrics,
  };
}

/**
 * Returns a zero-valued metrics object for early-exit cases (empty HTML).
 */
function buildEmptyMetrics(): GameDesignMetrics {
  return {
    buttonCount: 0,
    inputCount: 0,
    distinctEventTypes: 0,
    hasQuizPopupPattern: false,
    hasDirectEducationalMechanic: false,
    dominantVerbDetected: false,
    interactionFamilies: [],
    interactionFamilyCount: 0,
    hasCompetingInteractionSystems: false,
    hasSevereMechanicOverload: false,
    hasCorrectFeedback: false,
    hasWrongFeedback: false,
    hasFeedbackLoop: false,
    hasProblemAdvancement: false,
    hasLevelProgression: false,
    hasFiniteCompletionCheck: false,
    hasProgressionSystem: false,
    hasActualProgressionState: false,
    hasDecorativeScoreOnly: false,
    hasVisibleWinCondition: false,
    hasFailureRecovery: false,
    hasHarshFailureNoRecovery: false,
    hasExcessiveInstructions: false,
    hasMultiStepOnboarding: false,
    hasPreGameConfigBloat: false,
    persistentHudMetricCount: 0,
    hasExcessiveButtonCount: false,
    decorationSystemCount: 0,
    hasDecorativeRewardInflation: false,
    stateCount: 0,
    hasOvercomplicatedStateMachine: false,
    hasExcessiveDashboardUI: false,
    gameplayLogic: buildEmptyGameplayLogic(),
  };
}
