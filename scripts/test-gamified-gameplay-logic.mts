/**
 * scripts/test-gamified-gameplay-logic.mts
 *
 * DETERMINISTIC GAMEPLAY CONSEQUENCE & REWARD EVALUATOR TEST SUITE
 *
 * Tests the deterministic detection of intentional gameplay loops:
 * - 1. Score rewards and progression increment on correct action
 * - 2. Meaningful recoverable consequences on incorrect action:
 *      score_penalty, lives, combo_reset, time_penalty, progress_block, state_reset
 * - 3. Detection of harsh sudden-death termination (GD_HARSH_FAILURE_NO_RECOVERY)
 * - 4. Detection of decorative reward systems (GD_DECORATIVE_REWARD_SYSTEM)
 * - 5. Detection of unrewarded progression (GD_NO_CORRECT_ACTION_REWARD)
 * - 6. Exploration preservation: simulations are not penalized for lacking score penalties
 * - 7. Full GameplayLogicMetrics schema correctness
 */

import {
  evaluateGameDesign,
  type GameDesignReport,
  type ConsequenceType,
} from '../src/lib/llm/gamifiedGameDesignEvaluator';

let passed = 0;
let failed = 0;

function assert(condition: boolean, message: string): void {
  if (condition) {
    console.log(`  ✓ ${message}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    failed++;
  }
}

console.log('\n🎮 =======================================================');
console.log('   GAMEPLAY CONSEQUENCES & REWARD EVALUATOR TEST SUITE');
console.log('=======================================================\n');

// ── SCENARIO 1: Quick Select Game with Score Increase and Progress Block ────
console.log('📋 Scenario 1: Quick Select Game with Score Increase and Natural Progress Block');
const quickSelectGame = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Quick Math Select</title></head>
<body>
  <div id="score">Score: 0</div>
  <div id="question">What is 7 x 8?</div>
  <div id="feedback"></div>
  <button onclick="handleAnswer(56)">56</button>
  <button onclick="handleAnswer(48)">48</button>
  <script>
    let score = 0;
    let currentIdx = 0;
    const questions = [{ q: '7 x 8', a: 56 }, { q: '6 x 9', a: 54 }];

    function handleAnswer(ans) {
      if (ans === questions[currentIdx].a) {
        score += 10;
        document.getElementById('feedback').innerText = "Correct! Well done!";
        currentIdx++;
        if (currentIdx >= questions.length) {
          document.getElementById('question').innerText = "Complete! Final Score: " + score;
        }
      } else {
        document.getElementById('feedback').innerText = "Not quite, try again!";
      }
    }
    function restartGame() { currentIdx = 0; score = 0; }
  </script>
</body>
</html>`;

const r1 = evaluateGameDesign(quickSelectGame);
assert(r1.passed === true, 'Scenario 1: passes with 0 blockers');
assert(r1.metrics.gameplayLogic.hasCorrectReward === true, 'Scenario 1: hasCorrectReward is true');
assert(r1.metrics.gameplayLogic.hasIncorrectFeedback === true, 'Scenario 1: hasIncorrectFeedback is true');
assert(r1.metrics.gameplayLogic.hasProgressionState === true, 'Scenario 1: hasProgressionState is true');
assert(r1.metrics.gameplayLogic.consequenceTypes.includes('progress_block'), 'Scenario 1: includes progress_block consequence');
assert(r1.metrics.gameplayLogic.gameplayLoopComplete === true, 'Scenario 1: gameplayLoopComplete is true');

// ── SCENARIO 2: Sort & Classify Game with State Reset on Wrong Drop ──────────
console.log('\n📋 Scenario 2: Sort & Classify Game with State Reset on Wrong Drop');
const sortClassifyGame = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Fraction Sorter</title></head>
<body>
  <div id="score">Score: 0</div>
  <div id="zoneA" ondrop="handleDrop('proper')" ondragover="event.preventDefault()">Proper</div>
  <div id="zoneB" ondrop="handleDrop('improper')" ondragover="event.preventDefault()">Improper</div>
  <div id="dragItem" draggable="true" ondragstart="startDrag('3/4')">3/4</div>
  <script>
    let score = 0;
    let sorted = 0;
    let draggedElement = null;

    function startDrag(val) { draggedElement = val; }

    function handleDrop(category) {
      if (category === 'proper') {
        score += 20;
        sorted++;
        draggedElement = null;
        if (sorted >= 5) {
          document.body.innerHTML = "Victory! All sorted!";
        }
      } else {
        // State reset consequence
        draggedElement = null;
        revertPosition();
      }
    }
    function revertPosition() {}
    function resetGame() { sorted = 0; score = 0; }
  </script>
</body>
</html>`;

const r2 = evaluateGameDesign(sortClassifyGame);
assert(r2.passed === true, 'Scenario 2: passes evaluation');
assert(r2.metrics.gameplayLogic.consequenceTypes.includes('state_reset'), 'Scenario 2: detects state_reset consequence');
assert(r2.metrics.gameplayLogic.hasCorrectReward === true, 'Scenario 2: detects correct action reward');

// ── SCENARIO 3: Target Challenge Game with Lives Reduction ───────────────────
console.log('\n📋 Scenario 3: Target Challenge Game with Lives Reduction');
const targetLivesGame = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Target Math</title></head>
<body>
  <div id="lives">Lives: 3</div>
  <div id="score">Score: 0</div>
  <button onclick="shootTarget(true)">Correct Target</button>
  <button onclick="shootTarget(false)">Wrong Target</button>
  <script>
    let score = 0;
    let lives = 3;
    let targetIdx = 0;

    function shootTarget(isCorrect) {
      if (isCorrect) {
        score += 15;
        targetIdx++;
        if (targetIdx >= 10) {
          document.body.innerHTML = "Victory! Solved all targets!";
        }
      } else {
        lives--;
        if (lives <= 0) {
          document.body.innerHTML = "Game Over! Try again!";
        }
      }
    }
    function resetGame() { lives = 3; score = 0; targetIdx = 0; }
  </script>
</body>
</html>`;

const r3 = evaluateGameDesign(targetLivesGame);
assert(r3.passed === true, 'Scenario 3: passes with 0 blockers');
assert(r3.metrics.gameplayLogic.consequenceTypes.includes('lives'), 'Scenario 3: detects lives reduction consequence');
assert(r3.metrics.gameplayLogic.hasRecoverableFailure === true, 'Scenario 3: hasRecoverableFailure is true');

// ── SCENARIO 4: Sequence Builder with Combo/Streak Reset ─────────────────────
console.log('\n📋 Scenario 4: Sequence Builder with Combo/Streak Reset');
const comboResetGame = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Sentence Order</title></head>
<body>
  <div id="streak">Streak: 0</div>
  <button onclick="placeWord(0)">Word 1</button>
  <button onclick="placeWord(1)">Word 2</button>
  <script>
    let streak = 0;
    let currentIdx = 0;
    function placeWord(idx) {
      if (idx === currentIdx) {
        streak++;
        currentIdx++;
        if (currentIdx >= 6) {
          document.body.innerHTML = "Complete! Great sequence!";
        }
      } else {
        streak = 0;
        alert("Oops! Streak reset!");
      }
    }
    function playAgain() { streak = 0; currentIdx = 0; }
  </script>
</body>
</html>`;

const r4 = evaluateGameDesign(comboResetGame);
assert(r4.passed === true, 'Scenario 4: passes evaluation');
assert(r4.metrics.gameplayLogic.consequenceTypes.includes('combo_reset'), 'Scenario 4: detects combo_reset consequence');

// ── SCENARIO 5: Time Penalty Game ────────────────────────────────────────────
console.log('\n📋 Scenario 5: Time Penalty Game');
const timePenaltyGame = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Speed Match</title></head>
<body>
  <div id="timer">Time: 60</div>
  <button onclick="checkMatch(true)">Match</button>
  <button onclick="checkMatch(false)">No Match</button>
  <script>
    let timeLeft = 60;
    let solved = 0;
    function checkMatch(correct) {
      if (correct) {
        solved++;
        if (solved >= 5) {
          document.body.innerHTML = "Success! Solved in time!";
        }
      } else {
        timeLeft -= 5;
      }
    }
    function restart() { timeLeft = 60; solved = 0; }
  </script>
</body>
</html>`;

const r5 = evaluateGameDesign(timePenaltyGame);
assert(r5.passed === true, 'Scenario 5: passes evaluation');
assert(r5.metrics.gameplayLogic.consequenceTypes.includes('time_penalty'), 'Scenario 5: detects time_penalty consequence');

// ── SCENARIO 6: Interactive Simulation without Score Penalties ──────────────
console.log('\n📋 Scenario 6: Interactive Simulation without Score Penalties (Exploration)');
const simulationGame = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Wave Optics Simulation</title></head>
<body>
  <div id="simContainer">
    <input type="range" id="wavelength" min="400" max="700" oninput="adjustVariable(this.value)">
    <canvas id="simCanvas"></canvas>
  </div>
  <script>
    let currentIdx = 0;
    function adjustVariable(val) {
      // Exploratory simulation - updates visual wave model
      inspectWaveParameters(val);
      if (val === "550") {
        document.body.innerHTML = "Complete! Target wavelength observed!";
      }
    }
    function inspectWaveParameters(v) {}
    function resetGame() {}
  </script>
</body>
</html>`;

const r6 = evaluateGameDesign(simulationGame);
assert(r6.passed === true, 'Scenario 6: simulation passes with 0 blockers');
assert(!r6.issues.some((i) => i.id === 'GD_NO_MEANINGFUL_INCORRECT_CONSEQUENCE'), 'Scenario 6: does NOT flag GD_NO_MEANINGFUL_INCORRECT_CONSEQUENCE on simulation');

// ── SCENARIO 7: Fatal Sudden Death Terminal Game Over without Retry ──────────
console.log('\n📋 Scenario 7: Fatal Sudden Death Terminal Game Over (BLOCKER)');
const harshDeathGame = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Sudden Death Arena</title></head>
<body>
  <button onclick="pickOption(false)">Wrong Answer</button>
  <script>
    let currentIdx = 0;
    function pickOption(isRight) {
      if (isRight) {
        currentIdx++;
      } else {
        // Fatal single mistake lockout with no lives or retry
        gameState = STATE.GAMEOVER;
      }
    }
  </script>
</body>
</html>`;

const r7 = evaluateGameDesign(harshDeathGame);
assert(r7.blockers.some((b) => b.id === 'GD_HARSH_FAILURE_NO_RECOVERY'), 'Scenario 7: flags GD_HARSH_FAILURE_NO_RECOVERY as blocker');
assert(r7.passed === false, 'Scenario 7: failed due to harsh failure blocker');

// ── SCENARIO 8: Purely Decorative Score Counter ──────────────────────────────
console.log('\n📋 Scenario 8: Purely Decorative Score Counter (Never updated in JS)');
const decorativeRewardGame = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Math Quiz</title></head>
<body>
  <div id="score">Score: 0</div>
  <div id="coins">Coins: 0</div>
  <button onclick="advanceQuestion()">Submit</button>
  <script>
    let currentIdx = 0;
    function advanceQuestion() {
      // Advances question, but score & coins are purely decorative and NEVER incremented!
      currentIdx++;
      if (currentIdx >= 5) {
        document.body.innerHTML = "Complete!";
      }
    }
    function reset() { currentIdx = 0; }
  </script>
</body>
</html>`;

const r8 = evaluateGameDesign(decorativeRewardGame);
assert(r8.issues.some((i) => i.id === 'GD_DECORATIVE_REWARD_SYSTEM'), 'Scenario 8: flags GD_DECORATIVE_REWARD_SYSTEM issue');

// ── SCENARIO 9: Progression Advancement without Reward or Feedback Signal ────
console.log('\n📋 Scenario 9: Progression Advancement without Reward or Feedback Signal');
const unrewardedProgressionGame = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Silent Stepper</title></head>
<body>
  <button onclick="stepNext()">Next</button>
  <script>
    let currentIdx = 0;
    function stepNext() {
      // Question advances silently with no score, points, or success feedback
      currentIdx++;
      if (currentIdx >= 5) {
        document.body.innerHTML = "Complete!";
      }
    }
    function resetGame() { currentIdx = 0; }
  </script>
</body>
</html>`;

const r9 = evaluateGameDesign(unrewardedProgressionGame);
assert(r9.issues.some((i) => i.id === 'GD_NO_CORRECT_ACTION_REWARD'), 'Scenario 9: flags GD_NO_CORRECT_ACTION_REWARD issue');

// ── SCENARIO 10: Evaluator Metric Structure Invariants ───────────────────────
console.log('\n📋 Scenario 10: Evaluator Metric Structure Invariants');
const r10 = evaluateGameDesign(quickSelectGame);
assert(typeof r10.metrics.gameplayLogic === 'object', 'Scenario 10: gameplayLogic metric is an object');
assert(Array.isArray(r10.metrics.gameplayLogic.consequenceTypes), 'Scenario 10: consequenceTypes is an array');
assert(typeof r10.metrics.gameplayLogic.hasCorrectReward === 'boolean', 'Scenario 10: hasCorrectReward is boolean');
assert(typeof r10.metrics.gameplayLogic.hasRecoverableFailure === 'boolean', 'Scenario 10: hasRecoverableFailure is boolean');
assert(typeof r10.metrics.gameplayLogic.gameplayLoopComplete === 'boolean', 'Scenario 10: gameplayLoopComplete is boolean');

// ── SUMMARY ──────────────────────────────────────────────────────────────────
console.log('\n────────────────────────────────────────────────────────────');
console.log(`Gameplay Consequences test suite: ${passed} passed, ${failed} failed`);
console.log('────────────────────────────────────────────────────────────\n');

if (failed > 0) {
  process.exit(1);
} else {
  process.exit(0);
}
