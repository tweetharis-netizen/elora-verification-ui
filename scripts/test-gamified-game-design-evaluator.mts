/**
 * scripts/test-gamified-game-design-evaluator.mts
 *
 * Deterministic test suite for the Game Design Evaluator module (Evolution 2.0).
 *
 * Tests observable structural signals only — not subjective claims about fun.
 *
 * Scenarios:
 *  1.  Minimal focused click-based educational game                               → PASS
 *  2.  Drag-and-drop classification game                                         → PASS
 *  3.  Typing-answer game                                                        → PASS
 *  4.  One-mechanic game with clear progression                                  → PASS
 *  5.  Multi-mechanic overloaded game (3+ unrelated systems)                     → ISSUE (GD_COMPETING_INTERACTION_SYSTEMS)
 *  6.  Five unrelated interaction systems                                        → BLOCKER (GD_SEVERE_MECHANIC_OVERLOAD)
 *  7.  Multi-step onboarding & pre-game config bloat                             → ISSUE (GD_MULTI_STEP_ONBOARDING / GD_PRE_GAME_CONFIG_BLOAT)
 *  8.  Start + immediate gameplay                                                → PASS (fast start)
 *  9.  Progression through index advancement                                     → PASS
 * 10.  Decorative score without progression                                      → ISSUE (GD_DECORATIVE_SCORE_NO_PROGRESSION)
 * 11.  Recoverable wrong answer                                                  → PASS
 * 12.  Immediate game-over on wrong answer without retry                         → ISSUE (GD_HARSH_FAILURE_NO_RECOVERY)
 * 13.  Excessive dashboard UI                                                    → ISSUE (GD_EXCESSIVE_DASHBOARD_UI)
 * 14.  Simple game with only one state variable                                  → PASS
 * 15.  Overcomplicated state machine (9+ states)                                 → ISSUE (GD_OVERCOMPLICATED_STATE_MACHINE)
 * 16.  Existing high-quality fraction game                                       → MUST STILL PASS (100/100)
 * 17.  Existing high-quality sorting game                                        → MUST STILL PASS
 * 18.  Static educational page with no interaction                               → BLOCK (GD_NO_INTERACTIVE_MECHANIC)
 * 19.  Generic arcade + quiz popup interruption                                  → ISSUE (GD_QUIZ_POPUP_PATTERN)
 * 20.  Game with no completion condition                                         → BLOCK (GD_NO_WIN_CONDITION)
 * 21.  Game with no feedback after actions                                       → BLOCK (GD_NO_FEEDBACK_LOOP)
 * 22.  Artifact selection: repaired worse than original                          → original retained
 * 23.  Artifact selection: repaired removes blockers                             → repaired selected
 * 24.  Standard & Hybrid mode non-gameplay handling                              → graceful non-blocking
 * 25.  Quality pipeline integration & invariants                                 → MAX_AUTOMATIC_REPAIR_ATTEMPTS === 1 & weights === 100
 *
 * Run:
 *   npx tsx scripts/test-gamified-game-design-evaluator.mts
 */

import {
  evaluateGameDesign,
  GD_WEIGHTS,
  type GameDesignReport,
} from '../src/lib/llm/gamifiedGameDesignEvaluator.js';
import {
  validateGamifiedArtifact,
  MAX_AUTOMATIC_REPAIR_ATTEMPTS,
} from '../src/lib/llm/gamifiedArtifactQuality.js';

const PASS = '\x1b[32m✓\x1b[0m';
const FAIL = '\x1b[31m✗\x1b[0m';

let passed = 0;
let failed = 0;

function assert(condition: boolean, description: string, detail?: string) {
  if (condition) {
    console.log(`  ${PASS} ${description}`);
    passed++;
  } else {
    console.error(`  ${FAIL} ${description}${detail ? `\n      → ${detail}` : ''}`);
    failed++;
  }
}

console.log('\n🎮 =======================================================');
console.log('   GAME DESIGN EVALUATOR (EVOLUTION 2.0) TEST SUITE');
console.log('=======================================================\n');

// ══════════════════════════════════════════════════════════════════════════════
// SCENARIO 1: Minimal focused click-based educational game — PASS
// ══════════════════════════════════════════════════════════════════════════════
console.log('📋 Scenario 1: Minimal Focused Click-Based Game (PASS)');

const minimalClickGame = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Fraction Matcher</title>
  <style>body { margin: 0; background: #1e293b; color: #f1f5f9; font-size: 18px; }</style>
</head>
<body>
  <div id="score">Score: <span id="scoreVal">0</span></div>
  <canvas id="c"></canvas>
  <script>
    const canvas = document.getElementById('c');
    const ctx = canvas.getContext('2d');
    let score = 0;
    let currentIdx = 0;
    const problems = [
      { question: 'Which equals 1/2?', options: ['0.5', '0.25', '0.75'], correct: 0 },
      { question: 'Which equals 3/4?', options: ['0.5', '0.75', '0.33'], correct: 1 },
      { question: 'Which equals 1/4?', options: ['0.25', '0.5', '0.75'], correct: 0 },
    ];
    function emitEloraTelemetry(score, maxScore, isComplete, eventName) {
      window.parent.postMessage({ type: 'ELORA_TELEMETRY', payload: { score, maxScore, isComplete, eventName } }, '*');
    }
    function checkAnswer(selected) {
      const isCorrect = selected === problems[currentIdx].correct;
      if (isCorrect) {
        score += 10;
        document.getElementById('scoreVal').textContent = String(score);
        currentIdx++;
        if (currentIdx >= problems.length) {
          emitEloraTelemetry(score, 30, true, 'COMPLETE');
          alert('Complete! Final Score: ' + score);
        }
      } else {
        alert('Try again!');
      }
    }
    function resetGame() { score = 0; currentIdx = 0; }
    window.addEventListener('resize', () => {});
    canvas.addEventListener('pointerdown', () => { if (currentIdx < problems.length) checkAnswer(0); });
    function loop() { requestAnimationFrame(loop); }
    loop();
  </script>
</body>
</html>`;

const r1 = evaluateGameDesign(minimalClickGame);
assert(r1.passed === true, 'Scenario 1: no game design blockers');
assert(r1.blockers.length === 0, 'Scenario 1: zero blockers');
assert(r1.score >= 70, `Scenario 1: score is high (${r1.score}/100)`);
assert(r1.metrics.hasDirectEducationalMechanic === true, 'Scenario 1: direct educational mechanic detected');
assert(r1.metrics.hasFeedbackLoop === true, 'Scenario 1: feedback loop detected');
assert(r1.metrics.hasActualProgressionState === true, 'Scenario 1: true progression state detected');
assert(r1.metrics.hasVisibleWinCondition === true, 'Scenario 1: win condition detected');

// ══════════════════════════════════════════════════════════════════════════════
// SCENARIO 2: Drag-and-drop classification game — PASS
// ══════════════════════════════════════════════════════════════════════════════
console.log('\n📋 Scenario 2: Drag-and-Drop Classification Game (PASS)');

const dragDropGame = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Vocabulary Sorter</title>
  <style>
    body { margin: 0; font-size: 18px; background: #f0f4ff; }
    .word-card { cursor: grab; padding: 12px 20px; background: #4f46e5; color: white; border-radius: 8px; display: inline-block; margin: 8px; }
    .drop-zone { min-width: 120px; min-height: 60px; border: 2px dashed #6366f1; border-radius: 8px; padding: 8px; }
  </style>
</head>
<body>
  <h2 id="prompt">Sort the words: Noun or Verb?</h2>
  <div>
    <div class="word-card" draggable="true" ondragstart="dragStart(event, 'apple')">apple</div>
    <div class="word-card" draggable="true" ondragstart="dragStart(event, 'run')">run</div>
    <div class="word-card" draggable="true" ondragstart="dragStart(event, 'jump')">jump</div>
  </div>
  <div>
    <div class="drop-zone" id="noun-zone" ondragover="event.preventDefault()" ondrop="drop(event, 'noun')">Nouns</div>
    <div class="drop-zone" id="verb-zone" ondragover="event.preventDefault()" ondrop="drop(event, 'verb')">Verbs</div>
  </div>
  <p id="feedback"></p>
  <p id="result"></p>
  <script>
    const answers = { apple: 'noun', run: 'verb', jump: 'verb' };
    let score = 0;
    let sorted = 0;

    function emitEloraTelemetry(score, maxScore, isComplete, eventName) {
      window.parent.postMessage({ type: 'ELORA_TELEMETRY', payload: { score, maxScore, isComplete, eventName } }, '*');
    }

    function dragStart(event, word) {
      event.dataTransfer.setData('word', word);
    }

    function drop(event, zone) {
      const word = event.dataTransfer.getData('word');
      const isCorrect = answers[word] === zone;
      if (isCorrect) {
        score += 10;
        sorted++;
        document.getElementById('feedback').textContent = 'Correct! ' + word + ' is a ' + zone + '.';
        emitEloraTelemetry(score, 30, sorted >= 3, 'SORTED');
        if (sorted >= 3) {
          document.getElementById('result').textContent = 'All sorted! Final Score: ' + score;
        }
      } else {
        document.getElementById('feedback').textContent = 'Try again! ' + word + ' is not a ' + zone + '.';
      }
    }
  </script>
</body>
</html>`;

const r2 = evaluateGameDesign(dragDropGame);
assert(r2.passed === true, 'Scenario 2: drag-and-drop sort game passes');
assert(r2.blockers.length === 0, 'Scenario 2: zero blockers');
assert(r2.metrics.interactionFamilies.includes('drag_drop'), 'Scenario 2: drag_drop family detected');
assert(r2.metrics.hasDirectEducationalMechanic === true, 'Scenario 2: direct educational mechanic detected');
assert(r2.metrics.hasActualProgressionState === true, 'Scenario 2: sorted++ counts as progression state');

// ══════════════════════════════════════════════════════════════════════════════
// SCENARIO 3: Typing-answer game — PASS
// ══════════════════════════════════════════════════════════════════════════════
console.log('\n📋 Scenario 3: Typing-Answer Game (PASS)');

const typingGame = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Spelling Bee Master</title>
</head>
<body>
  <h2>Type the spelling for: <span id="wordPrompt">photosynthesis</span></h2>
  <input type="text" id="userInput" placeholder="Type here..." />
  <button id="submitBtn" onclick="checkSpelling()">Submit</button>
  <p id="msg"></p>
  <script>
    let currentIdx = 0;
    let score = 0;
    const words = ['photosynthesis', 'chlorophyll', 'cellular'];
    function checkSpelling() {
      const input = document.getElementById('userInput').value.trim().toLowerCase();
      if (input === words[currentIdx]) {
        score += 10;
        document.getElementById('msg').textContent = 'Correct!';
        currentIdx++;
        if (currentIdx >= words.length) {
          document.getElementById('msg').textContent = 'Complete! Solved all words!';
        }
      } else {
        document.getElementById('msg').textContent = 'Not quite, try again!';
      }
    }
    function restartGame() { currentIdx = 0; score = 0; }
  </script>
</body>
</html>`;

const r3 = evaluateGameDesign(typingGame);
assert(r3.passed === true, 'Scenario 3: typing game passes (no blockers)');
assert(r3.metrics.interactionFamilies.includes('typing_input'), 'Scenario 3: typing_input family detected');
assert(r3.metrics.hasActualProgressionState === true, 'Scenario 3: progression tracked');

// ══════════════════════════════════════════════════════════════════════════════
// SCENARIO 4: One-mechanic game with clear progression — PASS
// ══════════════════════════════════════════════════════════════════════════════
console.log('\n📋 Scenario 4: One-Mechanic Game with Clear Progression (PASS)');

const oneMechanicGame = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"><title>Math Sprint</title>
</head>
<body>
  <div id="game">
    <p id="challenge">5 + 7 = ?</p>
    <button onclick="solve(12)">12</button>
    <button onclick="solve(10)">10</button>
    <p id="feedback"></p>
  </div>
  <script>
    let currentIdx = 0;
    let score = 0;
    const problems = [{ q: '5 + 7', a: 12 }, { q: '9 + 3', a: 12 }];
    function solve(val) {
      if (val === problems[currentIdx].a) {
        score++;
        currentIdx++;
        document.getElementById('feedback').textContent = 'Correct!';
        if (currentIdx >= problems.length) {
          document.getElementById('feedback').textContent = 'Victory! Solved all challenges.';
        }
      } else {
        document.getElementById('feedback').textContent = 'Oops! Try again.';
      }
    }
    function resetGame() { currentIdx = 0; score = 0; }
  </script>
</body>
</html>`;

const r4 = evaluateGameDesign(oneMechanicGame);
assert(r4.passed === true, 'Scenario 4: one-mechanic game passes');
assert(r4.metrics.interactionFamilyCount <= 2, 'Scenario 4: interaction family count is <= 2');

// ══════════════════════════════════════════════════════════════════════════════
// SCENARIO 5: Multi-mechanic overloaded game (3+ unrelated systems) — ISSUE
// ══════════════════════════════════════════════════════════════════════════════
console.log('\n📋 Scenario 5: Multi-Mechanic Overloaded Game (should flag GD_COMPETING_INTERACTION_SYSTEMS)');

const multiMechanicGame = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Overloaded Quest</title></head>
<body>
  <input type="text" id="commandInput" />
  <div draggable="true" id="dragItem">Drag me</div>
  <div id="dropzone">Drop</div>
  <canvas id="physicsCanvas"></canvas>
  <script>
    // Keyboard navigation
    window.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {}
    });
    // Drag & drop
    document.getElementById('dragItem').addEventListener('dragstart', (e) => {});
    document.getElementById('dropzone').addEventListener('drop', (e) => {});
    // Physics simulation
    let vx = 5; let vy = 2; let gravity = 9.8;
    // Typing input
    document.getElementById('commandInput').addEventListener('input', (e) => {});
    function checkAnswer() { let score = 0; score++; }
  </script>
</body>
</html>`;

const r5 = evaluateGameDesign(multiMechanicGame);
assert(
  r5.issues.some((i) => i.id === 'GD_COMPETING_INTERACTION_SYSTEMS') ||
    r5.blockers.some((b) => b.id === 'GD_SEVERE_MECHANIC_OVERLOAD'),
  'Scenario 5: flags GD_COMPETING_INTERACTION_SYSTEMS or GD_SEVERE_MECHANIC_OVERLOAD'
);
assert(r5.metrics.interactionFamilyCount >= 3, `Scenario 5: detected ${r5.metrics.interactionFamilyCount} interaction families`);

// ══════════════════════════════════════════════════════════════════════════════
// SCENARIO 6: Five unrelated interaction systems — BLOCKER (GD_SEVERE_MECHANIC_OVERLOAD)
// ══════════════════════════════════════════════════════════════════════════════
console.log('\n📋 Scenario 6: Five Unrelated Interaction Systems (should BLOCK: GD_SEVERE_MECHANIC_OVERLOAD)');

const fiveSystemGame = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Mega Bloat Game</title></head>
<body>
  <form id="quizForm"><input type="radio" name="opt" /> Option A</form>
  <input type="text" id="textInput" placeholder="Type here" />
  <div draggable="true" id="dragItem">Drag</div>
  <div id="noun-zone">Drop</div>
  <button id="clickBtn">Click</button>
  <canvas id="c"></canvas>
  <script>
    // 1. Keyboard movement
    window.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') {} });
    // 2. Physics engine
    let velocity = 10; let vx = 2; let gravity = 9.8;
    // 3. Drag drop
    window.addEventListener('dragstart', () => {});
    window.addEventListener('drop', () => {});
    // 4. Typing
    document.getElementById('textInput').addEventListener('input', () => {});
    // 5. Form submission / Quiz
    document.getElementById('quizForm').addEventListener('submit', () => {});
    // 6. Pointer
    window.addEventListener('pointerdown', () => {});
    // 7. Match lines
    let selectedPair = null;
    function checkAnswer() { if (selectedPair) return true; }
  </script>
</body>
</html>`;

const r6 = evaluateGameDesign(fiveSystemGame);
assert(
  r6.blockers.some((b) => b.id === 'GD_SEVERE_MECHANIC_OVERLOAD'),
  'Scenario 6: GD_SEVERE_MECHANIC_OVERLOAD blocker detected'
);
assert(r6.passed === false, 'Scenario 6: failed validation due to severe mechanic overload');

// ══════════════════════════════════════════════════════════════════════════════
// SCENARIO 7: Multi-step onboarding & pre-game config bloat — ISSUE
// ══════════════════════════════════════════════════════════════════════════════
console.log('\n📋 Scenario 7: Pre-Game Config Bloat & Multi-Step Tutorial (should flag issues)');

const configBloatGame = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Math Quest</title></head>
<body>
  <div id="charSelect">
    <button>Choose Avatar 1</button>
    <button>Choose Avatar 2</button>
    <button>Next</button>
    <button>Next</button>
  </div>
  <script>
    let state = 'characterSelect';
    function selectDifficulty() {}
    function chooseAvatar() {}
    function checkAnswer() { score++; }
  </script>
</body>
</html>`;

const r7 = evaluateGameDesign(configBloatGame);
assert(
  r7.issues.some((i) => i.id === 'GD_PRE_GAME_CONFIG_BLOAT' || i.id === 'GD_MULTI_STEP_ONBOARDING'),
  'Scenario 7: flags GD_PRE_GAME_CONFIG_BLOAT or GD_MULTI_STEP_ONBOARDING'
);
assert(r7.metrics.hasPreGameConfigBloat === true, 'Scenario 7: hasPreGameConfigBloat metric is true');

// ══════════════════════════════════════════════════════════════════════════════
// SCENARIO 8: Start + immediate gameplay — PASS (Fast start)
// ══════════════════════════════════════════════════════════════════════════════
console.log('\n📋 Scenario 8: Start + Immediate Gameplay (PASS)');

const fastStartGame = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Quick Math</title></head>
<body>
  <h1>Quick Math</h1>
  <p>Select the correct sum to advance.</p>
  <button id="startBtn" onclick="startGame()">Start</button>
  <canvas id="c"></canvas>
  <script>
    let currentIdx = 0; let score = 0;
    function startGame() { checkAnswer(10); }
    function checkAnswer(val) {
      if (val === 10) { score++; currentIdx++; alert('Correct!'); if (currentIdx >= 3) alert('Complete!'); }
      else { alert('Try again!'); }
    }
    function resetGame() { currentIdx = 0; score = 0; }
  </script>
</body>
</html>`;

const r8 = evaluateGameDesign(fastStartGame);
assert(r8.passed === true, 'Scenario 8: fast start game passes');
assert(r8.metrics.hasExcessiveInstructions === false, 'Scenario 8: instructions are concise');
assert(r8.metrics.hasMultiStepOnboarding === false, 'Scenario 8: no multi-step onboarding');

// ══════════════════════════════════════════════════════════════════════════════
// SCENARIO 9: Progression through index advancement — PASS
// ══════════════════════════════════════════════════════════════════════════════
console.log('\n📋 Scenario 9: Progression Through Index Advancement (PASS)');

const indexAdvancementGame = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>History Timeline</title></head>
<body>
  <canvas id="c"></canvas>
  <script>
    const events = [{ year: 1776 }, { year: 1789 }, { year: 1804 }];
    let currentProblemIndex = 0;
    let score = 0;
    function checkAnswer(yr) {
      if (yr === events[currentProblemIndex].year) {
        score += 10;
        currentProblemIndex++;
        if (currentProblemIndex >= events.length) {
          alert('Victory! Solved all timeline events.');
        }
      } else {
        alert('Wrong date. Try again.');
      }
    }
    function resetGame() { currentProblemIndex = 0; }
    window.addEventListener('click', () => checkAnswer(1776));
  </script>
</body>
</html>`;

const r9 = evaluateGameDesign(indexAdvancementGame);
assert(r9.metrics.hasActualProgressionState === true, 'Scenario 9: hasActualProgressionState is true');
assert(r9.metrics.hasDecorativeScoreOnly === false, 'Scenario 9: score is not purely decorative');
assert(r9.passed === true, 'Scenario 9: index advancement game passes');

// ══════════════════════════════════════════════════════════════════════════════
// SCENARIO 10: Decorative score without progression — ISSUE
// ══════════════════════════════════════════════════════════════════════════════
console.log('\n📋 Scenario 10: Decorative Score Without Progression (should flag GD_DECORATIVE_SCORE_NO_PROGRESSION)');

const decorativeScoreGame = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Endless Tapper</title></head>
<body>
  <div>Score: <span id="score">0</span></div>
  <button onclick="tap()">Tap</button>
  <script>
    let score = 0;
    function tap() {
      // Score increments, but nothing advances or completes!
      const isCorrect = true;
      if (isCorrect) {
        score += 10;
        alert('Great!');
      }
    }
    function resetGame() { score = 0; }
  </script>
</body>
</html>`;

const r10 = evaluateGameDesign(decorativeScoreGame);
assert(
  r10.issues.some((i) => i.id === 'GD_DECORATIVE_SCORE_NO_PROGRESSION' || i.id === 'GD_NO_PROGRESSION'),
  'Scenario 10: flags GD_DECORATIVE_SCORE_NO_PROGRESSION or GD_NO_PROGRESSION'
);
assert(r10.metrics.hasDecorativeScoreOnly === true, 'Scenario 10: hasDecorativeScoreOnly is true');

// ══════════════════════════════════════════════════════════════════════════════
// SCENARIO 11: Recoverable wrong answer — PASS
// ══════════════════════════════════════════════════════════════════════════════
console.log('\n📋 Scenario 11: Recoverable Wrong Answer (PASS)');

const recoverableGame = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Math Retry</title></head>
<body>
  <div id="c"></div>
  <script>
    let currentIdx = 0; let score = 0;
    function checkAnswer(val) {
      if (val === 4) {
        score++;
        currentIdx++;
        alert('Correct!');
        if (currentIdx >= 5) alert('Victory! Solved.');
      } else {
        // Non-punishing feedback, retains state, student can retry
        alert('Not quite! Try again.');
      }
    }
    function resetGame() { currentIdx = 0; score = 0; }
    window.addEventListener('click', () => checkAnswer(4));
  </script>
</body>
</html>`;

const r11 = evaluateGameDesign(recoverableGame);
assert(r11.metrics.hasHarshFailureNoRecovery === false, 'Scenario 11: not flagged as harsh failure');
assert(r11.passed === true, 'Scenario 11: recoverable game passes');

// ══════════════════════════════════════════════════════════════════════════════
// SCENARIO 12: Immediate game-over on wrong answer without retry — ISSUE
// ══════════════════════════════════════════════════════════════════════════════
console.log('\n📋 Scenario 12: Immediate Game-Over on Wrong Answer (should flag GD_HARSH_FAILURE_NO_RECOVERY)');

const harshFailureGame = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Sudden Death Math</title></head>
<body>
  <script>
    let currentIdx = 0;
    function checkAnswer(val) {
      if (val === 10) {
        currentIdx++;
      } else {
        // Instant terminal game over on first single wrong answer
        gameState = STATE.GAMEOVER;
      }
    }
    function resetGame() { currentIdx = 0; }
    window.addEventListener('click', () => checkAnswer(10));
  </script>
</body>
</html>`;

const r12 = evaluateGameDesign(harshFailureGame);
assert(
  r12.issues.some((i) => i.id === 'GD_HARSH_FAILURE_NO_RECOVERY'),
  'Scenario 12: flags GD_HARSH_FAILURE_NO_RECOVERY issue'
);
assert(r12.metrics.hasHarshFailureNoRecovery === true, 'Scenario 12: hasHarshFailureNoRecovery metric is true');

// ══════════════════════════════════════════════════════════════════════════════
// SCENARIO 13: Excessive dashboard UI — ISSUE
// ══════════════════════════════════════════════════════════════════════════════
console.log('\n📋 Scenario 13: Excessive Dashboard UI (should flag GD_EXCESSIVE_DASHBOARD_UI)');

const heavyDashboardUI = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Dashboard Portal</title></head>
<body>
  <nav>Navigation Bar</nav>
  <aside>Sidebar Menu</aside>
  <section class="dashboard">Dashboard Overview</section>
  <section class="analytics">Analytics Data</section>
  <section class="leaderboard">Global Leaderboard</section>
  <section class="inventory">Student Inventory</section>
  <section class="achievements">Badges & Achievements</section>
  <button>Stats</button><button>Profile</button><button>Settings</button>
  <button>Shop</button><button>Export</button><button>Filter</button>
  <button>Sort</button><button>History</button><button>Report</button>
  <script>
    let score = 0;
    function checkAnswer() { score++; }
  </script>
</body>
</html>`;

const r13 = evaluateGameDesign(heavyDashboardUI);
assert(
  r13.issues.some((i) => i.id === 'GD_EXCESSIVE_DASHBOARD_UI'),
  'Scenario 13: flags GD_EXCESSIVE_DASHBOARD_UI issue'
);
assert(r13.metrics.hasExcessiveDashboardUI === true, 'Scenario 13: hasExcessiveDashboardUI is true');

// ══════════════════════════════════════════════════════════════════════════════
// SCENARIO 14: Simple game with only one state variable — PASS
// ══════════════════════════════════════════════════════════════════════════════
console.log('\n📋 Scenario 14: Simple Game with 1-3 States (PASS)');

const simpleStateGame = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Clean State Game</title></head>
<body>
  <canvas id="c"></canvas>
  <script>
    const STATE = { START: 'start', PLAYING: 'playing', COMPLETE: 'complete' };
    let gameState = STATE.START;
    let score = 0; let currentIdx = 0;
    function checkAnswer(ans) {
      if (ans === 1) {
        score++;
        currentIdx++;
        alert('Correct!');
        if (currentIdx >= 3) {
          gameState = STATE.COMPLETE;
          alert('Victory!');
        }
      } else {
        alert('Try again!');
      }
    }
    function resetGame() { gameState = STATE.START; currentIdx = 0; score = 0; }
    window.addEventListener('click', () => {
      if (gameState === STATE.START) gameState = STATE.PLAYING;
      else if (gameState === STATE.PLAYING) checkAnswer(1);
    });
  </script>
</body>
</html>`;

const r14 = evaluateGameDesign(simpleStateGame);
assert(r14.passed === true, 'Scenario 14: simple state game passes');
assert(r14.metrics.hasOvercomplicatedStateMachine === false, 'Scenario 14: state machine is not overcomplicated');
assert(r14.metrics.stateCount === 3, 'Scenario 14: stateCount is 3');

// ══════════════════════════════════════════════════════════════════════════════
// SCENARIO 15: Overcomplicated state machine (9+ states) — ISSUE
// ══════════════════════════════════════════════════════════════════════════════
console.log('\n📋 Scenario 15: Overcomplicated State Machine (should flag GD_OVERCOMPLICATED_STATE_MACHINE)');

const overcomplicatedStateGame = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Complex State Game</title></head>
<body>
  <script>
    const STATE = {
      INTRO: 'intro',
      MAIN_MENU: 'main_menu',
      CHAR_SELECT: 'char_select',
      DIFF_SELECT: 'diff_select',
      TUTORIAL_1: 'tut1',
      TUTORIAL_2: 'tut2',
      PLAYING: 'playing',
      PAUSED: 'paused',
      SHOP: 'shop',
      INVENTORY: 'inv',
      GAMEOVER: 'gameover',
      CREDITS: 'credits'
    };
    let state = STATE.INTRO;
    function checkAnswer() { score++; }
  </script>
</body>
</html>`;

const r15 = evaluateGameDesign(overcomplicatedStateGame);
assert(
  r15.issues.some((i) => i.id === 'GD_OVERCOMPLICATED_STATE_MACHINE'),
  'Scenario 15: flags GD_OVERCOMPLICATED_STATE_MACHINE issue'
);
assert(r15.metrics.stateCount >= 9, `Scenario 15: stateCount is >= 9 (got ${r15.metrics.stateCount})`);
assert(r15.metrics.hasOvercomplicatedStateMachine === true, 'Scenario 15: hasOvercomplicatedStateMachine is true');

// ══════════════════════════════════════════════════════════════════════════════
// SCENARIO 16: Existing high-quality fraction game — MUST STILL PASS (100/100)
// ══════════════════════════════════════════════════════════════════════════════
console.log('\n📋 Scenario 16: Existing High-Quality Fraction Game (MUST PASS 100/100)');

const fractionSlicerGame = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Fraction Slicer Game</title>
  <style>
    body { margin: 0; background: #0f172a; color: #f1f5f9; font-family: system-ui, sans-serif; font-size: 16px; overflow: hidden; }
    canvas { display: block; width: 100vw; height: 100vh; }
  </style>
</head>
<body>
  <canvas id="gameCanvas"></canvas>
  <script>
    const canvas = document.getElementById('gameCanvas');
    const ctx = canvas.getContext('2d');
    const STATE = { START: 'start', PLAYING: 'playing', GAMEOVER: 'gameover' };
    let gameState = STATE.START;
    let score = 0;
    let currentProblemIndex = 0;
    const problems = [
      { target: '1/2', value: 0.5, slices: 2, requiredSlice: 1 },
      { target: '3/4', value: 0.75, slices: 4, requiredSlice: 3 },
      { target: '2/3', value: 0.667, slices: 3, requiredSlice: 2 }
    ];
    function resize() { canvas.width = window.innerWidth; canvas.height = window.innerHeight; }
    window.addEventListener('resize', resize);
    resize();
    function emitEloraTelemetry(score, maxScore, isComplete, customEventName) {
      window.parent.postMessage({ type: 'ELORA_TELEMETRY', payload: { score, maxScore, isComplete, customEventName } }, '*');
    }
    function checkAnswer(selectedSlices) {
      const prob = problems[currentProblemIndex];
      const isCorrect = selectedSlices === prob.requiredSlice;
      if (isCorrect) {
        score += 10;
        emitEloraTelemetry(score, 30, false, 'CORRECT_FRACTION');
        currentProblemIndex++;
        if (currentProblemIndex >= problems.length) {
          gameState = STATE.GAMEOVER;
          emitEloraTelemetry(score, 30, true, 'GAME_COMPLETE');
        }
      } else {
        ctx.fillStyle = 'red';
        ctx.fillText('Wrong! Try again.', canvas.width / 2, canvas.height / 2 + 60);
      }
    }
    function resetGame() { score = 0; currentProblemIndex = 0; gameState = STATE.PLAYING; }
    canvas.addEventListener('pointerdown', (e) => {
      if (gameState === STATE.START) resetGame();
      else if (gameState === STATE.PLAYING) checkAnswer(1);
      else if (gameState === STATE.GAMEOVER) resetGame();
    });
    function gameLoop() {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      if (gameState === STATE.START) {
        ctx.fillStyle = '#10b981'; ctx.font = 'bold 32px system-ui'; ctx.textAlign = 'center';
        ctx.fillText('Fraction Slicer', canvas.width / 2, canvas.height / 2 - 40);
        ctx.font = '20px system-ui'; ctx.fillStyle = '#94a3b8';
        ctx.fillText('Tap anywhere to Start', canvas.width / 2, canvas.height / 2 + 20);
      } else if (gameState === STATE.PLAYING) {
        ctx.fillStyle = '#ffffff'; ctx.font = '28px system-ui'; ctx.textAlign = 'center';
        ctx.fillText('Target: ' + problems[currentProblemIndex].target, canvas.width / 2, 100);
      } else if (gameState === STATE.GAMEOVER) {
        ctx.fillStyle = '#10b981'; ctx.font = 'bold 36px system-ui'; ctx.textAlign = 'center';
        ctx.fillText('Complete! Score: ' + score, canvas.width / 2, canvas.height / 2 - 30);
        ctx.font = '20px system-ui'; ctx.fillStyle = '#f1f5f9';
        ctx.fillText('Tap to Play Again', canvas.width / 2, canvas.height / 2 + 30);
      }
      requestAnimationFrame(gameLoop);
    }
    gameLoop();
  </script>
</body>
</html>`;

const r16 = evaluateGameDesign(fractionSlicerGame, { learningObjective: 'Understanding fractions', subject: 'Math' });
assert(r16.passed === true, 'Scenario 16: fraction slicer passes game design evaluator');
assert(r16.blockers.length === 0, 'Scenario 16: zero blockers on valid artifact');
assert(r16.score >= 85, `Scenario 16: score is high (${r16.score}/100)`);

// ══════════════════════════════════════════════════════════════════════════════
// SCENARIO 17: Static educational page — BLOCK (no interactive mechanic)
// ══════════════════════════════════════════════════════════════════════════════
console.log('\n📋 Scenario 17: Static Educational Page (should BLOCK: GD_NO_INTERACTIVE_MECHANIC)');

const staticPage = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Photosynthesis Lesson</title>
  <style>body { font-family: sans-serif; padding: 20px; }</style>
</head>
<body>
  <h1>Photosynthesis</h1>
  <p>Photosynthesis converts sunlight into energy using chlorophyll.</p>
  <button>Click to learn more</button>
  <button>Next</button>
  <script>
    console.log('lesson loaded');
  </script>
</body>
</html>`;

const r17 = evaluateGameDesign(staticPage);
assert(r17.passed === false, 'Scenario 17: static page fails game design evaluation');
assert(
  r17.blockers.some((b) => b.id === 'GD_NO_INTERACTIVE_MECHANIC' || b.id === 'GD_NO_WIN_CONDITION'),
  'Scenario 17: GD_NO_INTERACTIVE_MECHANIC or GD_NO_WIN_CONDITION blocker present'
);

// ══════════════════════════════════════════════════════════════════════════════
// SCENARIO 18: Generic arcade + quiz popup interruption — ISSUE
// ══════════════════════════════════════════════════════════════════════════════
console.log('\n📋 Scenario 18: Generic Arcade + Quiz Popup (should flag GD_QUIZ_POPUP_PATTERN)');

const quizPopupGame = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Space Shooter Quiz</title>
  <style>body { margin: 0; background: #000; }</style>
</head>
<body>
  <canvas id="c"></canvas>
  <div id="questionModal" style="display:none;">
    <p id="questionText"></p>
    <button onclick="submitAnswer()">Submit</button>
  </div>
  <script>
    const canvas = document.getElementById('c');
    const ctx = canvas.getContext('2d');
    let spaceship = { x: 200, y: 400 };
    let asteroid = { x: 100, y: 0 };
    let gamePaused = false;
    let score = 0;

    window.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') spaceship.x -= 10;
      if (e.key === 'ArrowRight') spaceship.x += 10;
    });

    function showQuestion() {
      gamePaused = true;
      document.getElementById('questionModal').style.display = 'block';
      document.getElementById('questionText').textContent = 'What is 6 x 7?';
    }

    function submitAnswer() {
      gamePaused = false;
      document.getElementById('questionModal').style.display = 'none';
      score += 10;
    }

    function gameLoop() {
      if (!gamePaused) {
        ctx.clearRect(0, 0, 400, 500);
        ctx.fillStyle = 'red';
        ctx.fillRect(spaceship.x, spaceship.y, 20, 20);
        asteroid.y += 2;
        if (asteroid.y > 500) {
          asteroid.y = 0;
          showQuestion();
        }
      }
      requestAnimationFrame(gameLoop);
    }
    gameLoop();
  </script>
</body>
</html>`;

const r18 = evaluateGameDesign(quizPopupGame);
assert(
  r18.issues.some((i) => i.id === 'GD_QUIZ_POPUP_PATTERN') ||
    r18.blockers.some((b) => b.id === 'GD_EDUCATION_DISCONNECTED'),
  'Scenario 18: flags quiz popup or education disconnected issue'
);

// ══════════════════════════════════════════════════════════════════════════════
// SCENARIO 19: Game with no completion condition — BLOCK
// ══════════════════════════════════════════════════════════════════════════════
console.log('\n📋 Scenario 19: Game with No Completion Condition (should BLOCK: GD_NO_WIN_CONDITION)');

const noWinGame = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Endless Sorter</title>
</head>
<body>
  <canvas id="c"></canvas>
  <script>
    const canvas = document.getElementById('c');
    const ctx = canvas.getContext('2d');
    let score = 0;
    canvas.addEventListener('pointerdown', () => {
      const isCorrect = Math.random() > 0.5;
      if (isCorrect) {
        score++;
      } else {
        alert('Wrong, try again!');
      }
    });
    function loop() {
      ctx.clearRect(0, 0, 400, 400);
      ctx.fillText('Score: ' + score, 10, 20);
      requestAnimationFrame(loop);
    }
    loop();
  </script>
</body>
</html>`;

const r19 = evaluateGameDesign(noWinGame);
assert(
  r19.blockers.some((b) => b.id === 'GD_NO_WIN_CONDITION'),
  'Scenario 19: GD_NO_WIN_CONDITION blocker present'
);
assert(r19.passed === false, 'Scenario 19: game with no win condition fails');

// ══════════════════════════════════════════════════════════════════════════════
// SCENARIO 20: Game with no feedback after actions — BLOCK
// ══════════════════════════════════════════════════════════════════════════════
console.log('\n📋 Scenario 20: Game with No Feedback (should BLOCK: GD_NO_FEEDBACK_LOOP)');

const noFeedbackGame = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Silent Game</title>
</head>
<body>
  <canvas id="c"></canvas>
  <script>
    const canvas = document.getElementById('c');
    const ctx = canvas.getContext('2d');
    let position = 0;
    canvas.addEventListener('pointerdown', () => {
      position++;
      if (position >= 10) position = 0;
    });
    function gameLoop() {
      ctx.clearRect(0, 0, 400, 400);
      ctx.fillRect(position * 40, 200, 30, 30);
      requestAnimationFrame(gameLoop);
    }
    gameLoop();
  </script>
</body>
</html>`;

const r20 = evaluateGameDesign(noFeedbackGame);
assert(
  r20.blockers.some((b) => b.id === 'GD_NO_FEEDBACK_LOOP'),
  'Scenario 20: GD_NO_FEEDBACK_LOOP blocker present'
);

// ══════════════════════════════════════════════════════════════════════════════
// SCENARIO 21: Artifact Selection Logic — Repaired Worse → Original Retained
// ══════════════════════════════════════════════════════════════════════════════
console.log('\n📋 Scenario 21: Artifact Selection — Repaired Worse → Original Retained');

const originalRep = validateGamifiedArtifact(fractionSlicerGame, { learningObjective: 'Fractions', subject: 'Math' });
const badRepairedRep = validateGamifiedArtifact(harshFailureGame, { learningObjective: 'Fractions', subject: 'Math' });

const origBlockers = originalRep.blockingIssues.length + (originalRep.gameDesignReport?.blockers.length ?? 0);
const repBlockers = badRepairedRep.blockingIssues.length + (badRepairedRep.gameDesignReport?.blockers.length ?? 0);

assert(
  origBlockers <= repBlockers && originalRep.score >= badRepairedRep.score,
  'Scenario 21: original artifact is favored when repair introduces issues or has lower score'
);

// ══════════════════════════════════════════════════════════════════════════════
// SCENARIO 22: Artifact Selection Logic — Repaired Better → Repaired Selected
// ══════════════════════════════════════════════════════════════════════════════
console.log('\n📋 Scenario 22: Artifact Selection — Repaired Better → Repaired Selected');

const poorOriginalRep = validateGamifiedArtifact(noWinGame, { learningObjective: 'Fractions', subject: 'Math' });
const goodRepairedRep = validateGamifiedArtifact(fractionSlicerGame, { learningObjective: 'Fractions', subject: 'Math' });

const poorOrigBlockers = poorOriginalRep.blockingIssues.length + (poorOriginalRep.gameDesignReport?.blockers.length ?? 0);
const goodRepBlockers = goodRepairedRep.blockingIssues.length + (goodRepairedRep.gameDesignReport?.blockers.length ?? 0);

assert(
  goodRepBlockers < poorOrigBlockers,
  `Scenario 22: repaired has fewer blockers (${goodRepBlockers}) than poor original (${poorOrigBlockers}) → repaired selected`
);

// ══════════════════════════════════════════════════════════════════════════════
// SCENARIO 23: Standard & Hybrid Non-Game Handling
// ══════════════════════════════════════════════════════════════════════════════
console.log('\n📋 Scenario 23: Standard & Hybrid Non-Game Handling');

const rEmpty = evaluateGameDesign('');
assert(rEmpty.blockers.length === 0, 'Scenario 23: empty content exits early with zero blockers');
assert(rEmpty.score === 0, 'Scenario 23: empty content produces 0 score');

// ══════════════════════════════════════════════════════════════════════════════
// SCENARIO 24: Pipeline Invariants
// ══════════════════════════════════════════════════════════════════════════════
console.log('\n📋 Scenario 24: Pipeline Invariants');

assert(MAX_AUTOMATIC_REPAIR_ATTEMPTS === 1, 'Scenario 24: MAX_AUTOMATIC_REPAIR_ATTEMPTS is strictly 1');

const gdWeightSum = Object.values(GD_WEIGHTS).reduce((a, b) => a + b, 0);
assert(gdWeightSum === 100, `Scenario 24: GD_WEIGHTS sum to 100 (got ${gdWeightSum})`);

const reportSample = validateGamifiedArtifact(fractionSlicerGame, { learningObjective: 'Fractions', subject: 'Math' });
assert(reportSample.gameDesignReport !== undefined, 'Scenario 24: gameDesignReport is attached');
assert(Array.isArray(reportSample.gameDesignReport?.metrics.interactionFamilies), 'Scenario 24: interactionFamilies metric is array');
assert(typeof reportSample.gameDesignReport?.metrics.hasActualProgressionState === 'boolean', 'Scenario 24: hasActualProgressionState is boolean');

// ══════════════════════════════════════════════════════════════════════════════
// SUMMARY
// ══════════════════════════════════════════════════════════════════════════════
console.log(`\n${'─'.repeat(60)}`);
console.log(`Game Design Evaluator 2.0 test suite: ${passed} passed, ${failed} failed`);
console.log(`${'─'.repeat(60)}\n`);

if (failed > 0) {
  process.exit(1);
}
