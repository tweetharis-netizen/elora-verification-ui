/**
 * scripts/test-gamified-artifact-quality.mts
 *
 * Deterministic quality pipeline test suite for ELORA gamified assignments.
 *
 * Validates:
 * 1. High-quality interactive educational game (valid, high score, 0 blocking issues)
 * 2. Static HTML page pretending to be a game (invalid, gameplay blocking issue)
 * 3. Generic arcade game with educational text only in instructions (educational integration warning)
 * 4. Extreme vibecoded UI (visual quality warnings for blur, neon, gradients, card overload)
 * 5. Tiny unreadable text (readability warnings)
 * 6. Missing restart / completion state (gameplay completeness warnings)
 * 7. Responsive mobile-friendly game (responsive checks pass)
 * 8. Unsafe infinite loop (technical blocking issue)
 * 9. Canvas game with keyboard controls (interaction checks pass)
 * 10. Touch interaction only with large controls (does not falsely fail keyboard check)
 * 11. Malformed / truncated HTML (structure blocking issue)
 * 12. Repair prompt generation (contains issue IDs, recommendations, preserve constraints, artifact-only mandate)
 *
 * Run:
 *   npx tsx scripts/test-gamified-artifact-quality.mts
 */

import {
  validateGamifiedArtifact,
  buildArtifactRepairPrompt,
  QUALITY_WEIGHTS,
  QUALITY_THRESHOLD_REPAIR,
  MAX_AUTOMATIC_REPAIR_ATTEMPTS,
  type GamifiedArtifactValidationContext,
} from '../src/lib/llm/gamifiedArtifactQuality.js';

const PASS = '\x1b[32m✓\x1b[0m';
const FAIL = '\x1b[31m✗\x1b[0m';

let passed = 0;
let failed = 0;

function testAssert(condition: boolean, description: string, detail?: string) {
  if (condition) {
    console.log(`  ${PASS} ${description}`);
    passed++;
  } else {
    console.error(`  ${FAIL} ${description}${detail ? `\n      → ${detail}` : ''}`);
    failed++;
  }
}

console.log('\n🎮 =======================================================');
console.log('   GAMIFIED ARTIFACT QUALITY PIPELINE DETERMINISTIC TESTS');
console.log('=======================================================\n');

// ── TEST 1: HIGH-QUALITY INTERACTIVE EDUCATIONAL GAME ─────────────────────────
console.log('📋 Test 1: High-Quality Interactive Educational Game');

const highQualityGame = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Fraction Slicer Game</title>
  <style>
    body { margin: 0; background: #0f172a; color: #f1f5f9; font-family: system-ui, sans-serif; font-size: 16px; overflow: hidden; }
    canvas { display: block; width: 100vw; height: 100vh; }
    #hud { position: absolute; top: 16px; left: 16px; right: 16px; display: flex; justify-content: space-between; pointer-events: none; }
    .hud-panel { background: rgba(15, 23, 42, 0.85); border: 1px solid rgba(255, 255, 255, 0.1); border-radius: 12px; padding: 10px 16px; }
    .btn { pointer-events: auto; background: #0d9488; color: white; padding: 12px 24px; border: none; border-radius: 8px; font-size: 18px; font-weight: bold; cursor: pointer; }
    .btn:hover { background: #0f766e; }
  </style>
</head>
<body>
  <div id="hud">
    <div class="hud-panel">
      <span style="font-size: 20px; font-weight: bold;">Score: <span id="scoreVal">0</span></span>
    </div>
    <div class="hud-panel">
      <span style="font-size: 20px; font-weight: bold;">Target: <span id="targetFraction">1/2</span></span>
    </div>
  </div>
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

    function resize() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    }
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
      }
    }

    function resetGame() {
      score = 0;
      currentProblemIndex = 0;
      gameState = STATE.PLAYING;
      emitEloraTelemetry(0, 30, false, 'GAME_RESTART');
    }

    canvas.addEventListener('pointerdown', (e) => {
      if (gameState === STATE.START) {
        resetGame();
      } else if (gameState === STATE.PLAYING) {
        checkAnswer(1);
      } else if (gameState === STATE.GAMEOVER) {
        resetGame();
      }
    });

    function gameLoop() {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      if (gameState === STATE.START) {
        ctx.fillStyle = '#10b981';
        ctx.font = 'bold 32px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText('Fraction Slicer: Match the Target Fraction!', canvas.width / 2, canvas.height / 2 - 40);
        ctx.font = '20px system-ui';
        ctx.fillStyle = '#94a3b8';
        ctx.fillText('Tap anywhere to Start Playing', canvas.width / 2, canvas.height / 2 + 20);
      } else if (gameState === STATE.PLAYING) {
        ctx.fillStyle = '#ffffff';
        ctx.font = '28px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText('Solve: ' + problems[currentProblemIndex].target, canvas.width / 2, 100);
      } else if (gameState === STATE.GAMEOVER) {
        ctx.fillStyle = '#10b981';
        ctx.font = 'bold 36px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText('Complete! Final Score: ' + score, canvas.width / 2, canvas.height / 2 - 30);
        ctx.font = '20px system-ui';
        ctx.fillStyle = '#f1f5f9';
        ctx.fillText('Tap to Play Again', canvas.width / 2, canvas.height / 2 + 30);
      }
      requestAnimationFrame(gameLoop);
    }
    gameLoop();
  </script>
</body>
</html>`;

const report1 = validateGamifiedArtifact(highQualityGame, {
  learningObjective: 'Understanding equivalent fractions',
  subject: 'Mathematics',
  targetClass: 'Primary 4 Math'
});

testAssert(report1.valid === true, 'High-quality game: report.valid is true');
testAssert(report1.score >= 85, `High-quality game: score is high (${report1.score}/100)`);
testAssert(report1.blockingIssues.length === 0, 'High-quality game: 0 blocking issues');
testAssert(report1.metrics.educationalIntegrationConfidence >= 0.8, 'High-quality game: high educational integration confidence');
testAssert(report1.metrics.hasTelemetryBridge === true, 'High-quality game: telemetry bridge detected');

// ── TEST 2: STATIC HTML PAGE PRETENDING TO BE A GAME ───────────────────────────
console.log('\n📋 Test 2: Static HTML Page Pretending to Be a Game');

const staticFakeGame = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Photosynthesis Game</title>
  <style>body { font-family: sans-serif; padding: 20px; }</style>
</head>
<body>
  <h1>Photosynthesis Adventure</h1>
  <p>In this game you will learn about sunlight and chlorophyll.</p>
  <div class="card">
    <h2>Question 1</h2>
    <p>What gives plants their green color?</p>
    <ul>
      <li>Chlorophyll</li>
      <li>Water</li>
      <li>Carbon Dioxide</li>
    </ul>
  </div>
  <script>
    console.log("Welcome to photosynthesis lesson.");
  </script>
</body>
</html>`;

const report2 = validateGamifiedArtifact(staticFakeGame, {
  learningObjective: 'Photosynthesis in plants',
  subject: 'Science'
});

testAssert(report2.valid === false, 'Static fake game: report.valid is false');
testAssert(
  report2.blockingIssues.some((issue) => issue.id === 'GAMEPLAY_NO_INTERACTION'),
  'Static fake game: contains GAMEPLAY_NO_INTERACTION blocking issue'
);
testAssert(report2.score < QUALITY_THRESHOLD_REPAIR, `Static fake game: score is below repair threshold (${report2.score})`);

// ── TEST 3: GENERIC ARCADE GAME WITH DISCONNECTED TEXT ────────────────────────
console.log('\n📋 Test 3: Generic Arcade Game with Disconnected Educational Text');

const disconnectedGame = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Space Shooter</title>
  <style>body { margin: 0; background: #000; overflow: hidden; }</style>
</head>
<body>
  <div style="position: absolute; top: 10px; left: 10px; color: white;">
    <h1>Space Shooter: Photosynthesis Edition</h1>
    <p>Remember that plants need sunlight to grow!</p>
  </div>
  <canvas id="c"></canvas>
  <script>
    const canvas = document.getElementById('c');
    const ctx = canvas.getContext('2d');
    let shipX = 200;
    let asteroids = [];
    let score = 0;
    window.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') shipX -= 10;
      if (e.key === 'ArrowRight') shipX += 10;
    });
    function loop() {
      ctx.clearRect(0, 0, 400, 400);
      ctx.fillStyle = 'red';
      ctx.fillRect(shipX, 350, 20, 20);
      requestAnimationFrame(loop);
    }
    loop();
  </script>
</body>
</html>`;

const report3 = validateGamifiedArtifact(disconnectedGame, {
  learningObjective: 'Photosynthesis light reactions',
  subject: 'Biology'
});

testAssert(
  report3.warnings.some((w) => w.id === 'EDU_DISCONNECTED_MECHANIC' || w.id === 'EDU_STATIC_TEXT_ONLY'),
  'Disconnected arcade game: flags EDU_DISCONNECTED_MECHANIC or EDU_STATIC_TEXT_ONLY warning'
);
testAssert(report3.metrics.educationalIntegrationConfidence < 0.5, 'Disconnected arcade game: low educational confidence');

// ── TEST 4: EXTREME VIBECODED UI ──────────────────────────────────────────────
console.log('\n📋 Test 4: Extreme Vibecoded UI Heuristics');

const extremeVibecodedHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Neon Cyberpunk Math</title>
  <style>
    body { background: #0f172a; text-shadow: 0 0 10px #00ffff, 0 0 20px #ff00ff, 0 0 30px #39ff14, 0 0 40px #00ffff; }
    .card1 { backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px); border-radius: 24px; box-shadow: 0 0 25px #00ffff, 0 0 50px #ff00ff; background: linear-gradient(135deg, #ff007f, #00ffff); }
    .card2 { backdrop-filter: blur(20px); border-radius: 20px; box-shadow: 0 0 20px #39ff14; background: radial-gradient(circle, #00ff66, #ff007f); }
    .card3 { backdrop-filter: blur(12px); border-radius: 18px; box-shadow: 0 0 15px #00ffff; background: linear-gradient(90deg, #39ff14, #00ffff); }
    .card4 { backdrop-filter: blur(14px); border-radius: 16px; box-shadow: 0 0 30px #ff00ff; background: linear-gradient(45deg, #ff007f, #39ff14); }
    .card5 { backdrop-filter: blur(18px); border-radius: 22px; box-shadow: 0 0 40px #00ffff; background: conic-gradient(#00ffff, #ff00ff, #39ff14); }
    .card6 { backdrop-filter: blur(10px); border-radius: 15px; box-shadow: 0 0 35px #ff00ff; background: linear-gradient(180deg, #ff00ff, #00ff66); }
    .card7 { border-radius: 12px; box-shadow: 0 0 10px #00ffff; }
    .card8 { border-radius: 14px; box-shadow: 0 0 15px #39ff14; }
    .card9 { border-radius: 16px; box-shadow: 0 0 20px #ff00ff; }
    .card10 { border-radius: 18px; box-shadow: 0 0 25px #00ffff; }
    .card11 { border-radius: 20px; box-shadow: 0 0 30px #ff007f; }
    .card12 { border-radius: 22px; box-shadow: 0 0 35px #39ff14; }
    .card13 { border-radius: 24px; box-shadow: 0 0 40px #00ffff; }
  </style>
</head>
<body>
  <div class="card1">🚀 🎮 💎 🌟 🔥 ⚡ 🎯 🏆 👑 💫 🌈 ✨ Math Challenge!</div>
  <canvas id="c"></canvas>
  <script>
    const canvas = document.getElementById('c');
    const ctx = canvas.getContext('2d');
    let state = 'playing';
    window.addEventListener('resize', () => {});
    canvas.addEventListener('pointerdown', () => {});
    function loop() { requestAnimationFrame(loop); }
    loop();
  </script>
</body>
</html>`;

const report4 = validateGamifiedArtifact(extremeVibecodedHtml, {
  learningObjective: 'Algebraic terms',
  subject: 'Math'
});

testAssert(
  report4.warnings.some((w) => w.id === 'VISUAL_EXCESSIVE_GLASSMORPHISM'),
  'Extreme vibecoded UI: detects VISUAL_EXCESSIVE_GLASSMORPHISM'
);
testAssert(
  report4.warnings.some((w) => w.id === 'VISUAL_EXCESSIVE_GLOW'),
  'Extreme vibecoded UI: detects VISUAL_EXCESSIVE_GLOW'
);
testAssert(
  report4.warnings.some((w) => w.id === 'VISUAL_CARD_OVERLOAD'),
  'Extreme vibecoded UI: detects VISUAL_CARD_OVERLOAD'
);
testAssert(
  report4.warnings.some((w) => w.id === 'VISUAL_GRADIENT_OVERLOAD'),
  'Extreme vibecoded UI: detects VISUAL_GRADIENT_OVERLOAD'
);
testAssert(
  report4.warnings.some((w) => w.id === 'VISUAL_EMOJI_OVERLOAD'),
  'Extreme vibecoded UI: detects VISUAL_EMOJI_OVERLOAD'
);

// ── TEST 5: TINY UNREADABLE TEXT ──────────────────────────────────────────────
console.log('\n📋 Test 5: Readability Validation (Tiny Font & Low Opacity)');

const tinyTextHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Tiny Text Game</title>
  <style>
    p { font-size: 10px; opacity: 0.25; }
    .instructions { font-size: 11px; }
  </style>
</head>
<body>
  <p class="instructions">Important instructions: Solve the equation to advance.</p>
  <canvas id="c"></canvas>
  <script>
    const canvas = document.getElementById('c');
    const ctx = canvas.getContext('2d');
    window.addEventListener('resize', () => {});
    canvas.addEventListener('click', () => {});
    function loop() { requestAnimationFrame(loop); }
    loop();
  </script>
</body>
</html>`;

const report5 = validateGamifiedArtifact(tinyTextHtml, {
  learningObjective: 'Linear equations',
  subject: 'Math'
});

testAssert(
  report5.warnings.some((w) => w.id === 'READABILITY_TINY_FONT'),
  'Tiny text game: flags READABILITY_TINY_FONT warning'
);
testAssert(
  report5.warnings.some((w) => w.id === 'READABILITY_LOW_CONTRAST_OPACITY'),
  'Tiny text game: flags READABILITY_LOW_CONTRAST_OPACITY warning'
);

// ── TEST 6: MISSING RESTART / COMPLETION STATE ─────────────────────────────────
console.log('\n📋 Test 6: Missing Restart & Completion State');

const missingRestartGame = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>No Restart Game</title>
  <style>body { margin: 0; background: #1e293b; }</style>
</head>
<body>
  <canvas id="c"></canvas>
  <script>
    const canvas = document.getElementById('c');
    const ctx = canvas.getContext('2d');
    window.addEventListener('resize', () => {});
    canvas.addEventListener('pointerdown', () => {});
    function loop() { requestAnimationFrame(loop); }
    loop();
  </script>
</body>
</html>`;

const report6 = validateGamifiedArtifact(missingRestartGame, {
  learningObjective: 'Vocabulary matching',
  subject: 'English'
});

testAssert(
  report6.warnings.some((w) => w.id === 'GAMEPLAY_NO_RESTART'),
  'No restart game: flags GAMEPLAY_NO_RESTART warning'
);
testAssert(
  report6.warnings.some((w) => w.id === 'GAMEPLAY_NO_END_STATE'),
  'No restart game: flags GAMEPLAY_NO_END_STATE warning'
);

// ── TEST 7: RESPONSIVE MOBILE-FRIENDLY GAME ───────────────────────────────────
console.log('\n📋 Test 7: Responsive Mobile-Friendly Game');

const responsiveGame = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Responsive Math Matrix</title>
  <style>
    body { margin: 0; width: 100vw; height: 100vh; overflow: hidden; }
    canvas { width: 100%; height: 100%; }
    @media (max-width: 600px) {
      body { font-size: 14px; }
    }
  </style>
</head>
<body>
  <canvas id="c"></canvas>
  <script>
    const canvas = document.getElementById('c');
    const ctx = canvas.getContext('2d');
    function resize() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    }
    window.addEventListener('resize', resize);
    resize();
    canvas.addEventListener('pointerdown', () => {});
    function loop() { requestAnimationFrame(loop); }
    loop();
  </script>
</body>
</html>`;

const report7 = validateGamifiedArtifact(responsiveGame, {
  learningObjective: 'Coordinate planes',
  subject: 'Math'
});

testAssert(report7.metrics.hasViewportMeta === true, 'Responsive game: viewport meta detected');
testAssert(report7.metrics.hasResizeHandling === true, 'Responsive game: resize event handling detected');
testAssert(report7.metrics.hasResponsiveUnitsOrQueries === true, 'Responsive game: responsive units detected');
testAssert(
  !report7.warnings.some((w) => w.id === 'RESPONSIVE_MISSING_RESIZE_HANDLER'),
  'Responsive game: no missing resize handler warning'
);

// ── TEST 8: UNSAFE INFINITE LOOP (TECHNICAL BLOCKING ISSUE) ───────────────────
console.log('\n📋 Test 8: Unsafe Infinite Loop Detection');

const infiniteLoopHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Buggy Loop Game</title>
</head>
<body>
  <canvas id="c"></canvas>
  <script>
    const canvas = document.getElementById('c');
    let x = 0;
    while (true) {
      x++;
    }
  </script>
</body>
</html>`;

const report8 = validateGamifiedArtifact(infiniteLoopHtml);

testAssert(report8.valid === false, 'Infinite loop game: report.valid is false');
testAssert(
  report8.blockingIssues.some((issue) => issue.id === 'TECH_INFINITE_LOOP'),
  'Infinite loop game: flags TECH_INFINITE_LOOP blocking issue'
);

// ── TEST 9: CANVAS GAME WITH KEYBOARD CONTROLS ────────────────────────────────
console.log('\n📋 Test 9: Canvas Game with Keyboard Controls');

const keyboardGameHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Keyboard Navigator</title>
</head>
<body>
  <canvas id="c"></canvas>
  <script>
    const canvas = document.getElementById('c');
    const ctx = canvas.getContext('2d');
    window.addEventListener('resize', () => {});
    window.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'Space') {
        e.preventDefault();
      }
    });
    function loop() { requestAnimationFrame(loop); }
    loop();
  </script>
</body>
</html>`;

const report9 = validateGamifiedArtifact(keyboardGameHtml);

testAssert(report9.metrics.hasKeyboardControls === true, 'Keyboard game: hasKeyboardControls is true');
testAssert(report9.passedChecks.includes('A11Y_INPUT_SUPPORT'), 'Keyboard game: passes A11Y_INPUT_SUPPORT');

// ── TEST 10: TOUCH-ONLY GAME WITH LARGE CONTROLS ──────────────────────────────
console.log('\n📋 Test 10: Touch-Only Interaction with Large Buttons');

const touchGameHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Touch Bubble Popper</title>
  <style>
    .bubble-btn { min-width: 64px; min-height: 64px; font-size: 20px; }
  </style>
</head>
<body>
  <button class="bubble-btn" id="btn1">12</button>
  <button class="bubble-btn" id="btn2">24</button>
  <script>
    const btn1 = document.getElementById('btn1');
    btn1.addEventListener('pointerdown', (e) => {
      e.preventDefault();
    });
  </script>
</body>
</html>`;

const report10 = validateGamifiedArtifact(touchGameHtml);

testAssert(report10.metrics.hasPointerControls === true, 'Touch game: pointer/touch controls detected');
testAssert(
  !report10.blockingIssues.some((i) => i.id === 'GAMEPLAY_NO_INTERACTION'),
  'Touch game: does not fail keyboard requirement'
);

// ── TEST 11: MALFORMED / TRUNCATED HTML ────────────────────────────────────────
console.log('\n📋 Test 11: Malformed / Truncated HTML');

const truncatedHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <title>Incomplete Game</title>
</head>
<body>
  <canvas id="c"></canvas>
  <script>
    const canvas = document.getElementById('c');
    let x = 10;
`;

const report11 = validateGamifiedArtifact(truncatedHtml);

testAssert(report11.valid === false, 'Truncated HTML: report.valid is false');
testAssert(
  report11.blockingIssues.some((issue) => issue.id === 'STRUCT_TRUNCATED_HTML' || issue.id === 'TECH_SYNTAX_RISK'),
  'Truncated HTML: flags STRUCT_TRUNCATED_HTML or TECH_SYNTAX_RISK blocking issue'
);

// ── TEST 12: REPAIR PROMPT GENERATION ─────────────────────────────────────────
console.log('\n📋 Test 12: Repair Prompt Generation');

const contextForRepair: GamifiedArtifactValidationContext = {
  learningObjective: 'Balancing chemical equations',
  subject: 'Chemistry',
  targetClass: 'Sec 3 Chemistry'
};

const repairPrompt = buildArtifactRepairPrompt(staticFakeGame, report2, contextForRepair);

testAssert(repairPrompt.includes('GAMEPLAY_NO_INTERACTION'), 'Repair prompt includes exact issue ID GAMEPLAY_NO_INTERACTION');
testAssert(repairPrompt.includes('Balancing chemical equations'), 'Repair prompt preserves learning objective');
testAssert(repairPrompt.includes('Sec 3 Chemistry'), 'Repair prompt preserves target class');
testAssert(repairPrompt.includes('```artifact'), 'Repair prompt mandates output inside ```artifact code fence');
testAssert(repairPrompt.includes('DO NOT:'), 'Repair prompt specifies anti-cliché constraints');

// ── SUMMARY ───────────────────────────────────────────────────────────────────
console.log(`\n${'─'.repeat(55)}`);
console.log(`Artifact Quality test suite: ${passed} passed, ${failed} failed`);
console.log(`${'─'.repeat(55)}\n`);

if (failed > 0) {
  process.exit(1);
}
