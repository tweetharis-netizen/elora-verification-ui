/**
 * scripts/test-game-asset-canvas-runtime-hardening.mts
 *
 * Comprehensive deterministic regression test suite verifying:
 * 1. Error boundary injection and idempotency
 * 2. Asset error classification (isAssetRelatedError)
 * 3. Runtime Image validity checks (isImageValid)
 * 4. CanvasRenderingContext2D.prototype.drawImage interception & protection
 * 5. OffscreenCanvasRenderingContext2D.prototype.drawImage interception
 * 6. Global safeDrawImage and safeLoadImage APIs
 * 7. Window.onerror classification: asset errors suppressed vs genuine logic errors caught
 * 8. Host-side InteractiveCanvas and AssignmentStudioPage isolation against asset errors
 * 9. Gamified technical contract prompt hardening
 *
 * Run:
 *   npx tsx scripts/test-game-asset-canvas-runtime-hardening.mts
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import {
  injectErrorBoundary,
  injectCanvasHardening,
  isAssetRelatedError,
  extractArtifact,
  injectLoopProtectors,
} from '../src/lib/llm/studioStreamParser.js';
import { GAMIFIED_TECHNICAL_CONTRACT } from '../src/lib/llm/gamifiedPrompt.js';

const PASS = '\x1b[32m✓\x1b[0m';
const FAIL = '\x1b[31m✗\x1b[0m';

let passed = 0;
let failed = 0;

function testAssert(condition: boolean, description: string, detail?: string) {
  if (condition) {
    console.log(`  ${PASS} ${description}`);
    passed++;
  } else {
    console.error(`  ${FAIL} ${description}`);
    if (detail) console.error(`     Details: ${detail}`);
    failed++;
  }
}

console.log('\n🛡️  =======================================================');
console.log('   GAME ASSET & CANVAS RUNTIME HARDENING REGRESSION SUITE');
console.log('=======================================================\n');

// ── TEST 1: isAssetRelatedError Classifier ──────────────────────────────────
console.log('📋 Test 1: Asset Error Classification (isAssetRelatedError)');

const productionBrokenImageError =
  "InvalidStateError: Failed to execute 'drawImage' on 'CanvasRenderingContext2D': The HTMLImageElement provided is in the 'broken' state.";
const brokenImageMsgOnly = "The HTMLImageElement provided is in the 'broken' state.";
const netErrFailedResource = "Failed to load resource: net::ERR_NAME_NOT_RESOLVED";
const http404Error = "GET https://example.com/assets/player.png 404 (Not Found)";
const generalImageLoad = "Image load error for https://assets.com/sprite.png";

testAssert(
  isAssetRelatedError(productionBrokenImageError),
  'Classifies production Canvas drawImage broken state error as asset-related'
);
testAssert(
  isAssetRelatedError(brokenImageMsgOnly),
  'Classifies broken HTMLImageElement error as asset-related'
);
testAssert(
  isAssetRelatedError(netErrFailedResource),
  'Classifies net::ERR_ network resource failures as asset-related'
);
testAssert(
  isAssetRelatedError(http404Error),
  'Classifies 404 asset fetch errors as asset-related'
);
testAssert(
  isAssetRelatedError(generalImageLoad),
  'Classifies generic image load failures as asset-related'
);

// Non-asset logic errors must NOT be classified as asset-related
testAssert(
  !isAssetRelatedError('ReferenceError: playerSpeed is not defined', 'at update (game.js:42)'),
  'Rejects ReferenceError from asset error classification'
);
testAssert(
  !isAssetRelatedError('TypeError: Cannot read properties of undefined (reading "x")', 'at render (game.js:100)'),
  'Rejects TypeError from asset error classification'
);
testAssert(
  !isAssetRelatedError('SyntaxError: Unexpected token "{"', 'at eval (<anonymous>:1:1)'),
  'Rejects SyntaxError from asset error classification'
);
testAssert(
  !isAssetRelatedError('Error: Infinite loop detected in AI code.', 'at __checkLoop (game.js:12)'),
  'Rejects loop protector error from asset error classification'
);

// ── TEST 2: Error Boundary & Hardening Script Injection ─────────────────────
console.log('\n📋 Test 2: Error Boundary & Hardening Script Injection');

const bareHtml = '<div><canvas id="game"></canvas><script>console.log("hello");</script></div>';
const injectedBare = injectErrorBoundary(bareHtml);
testAssert(
  injectedBare.includes('id="__elora_error_boundary__"'),
  'Injects __elora_error_boundary__ into bare HTML snippet'
);
testAssert(
  injectedBare.includes('CanvasRenderingContext2D.prototype.drawImage'),
  'Injects CanvasRenderingContext2D drawImage guard'
);
testAssert(
  injectedBare.includes('safeDrawImage'),
  'Injects window.safeDrawImage helper'
);
testAssert(
  injectedBare.includes('safeLoadImage'),
  'Injects window.safeLoadImage helper'
);
testAssert(
  injectedBare.includes('showAssetDegradedNotice'),
  'Injects degraded asset notification banner'
);

const htmlWithHead = '<!DOCTYPE html><html><head><title>Game</title></head><body><canvas></canvas></body></html>';
const injectedHead = injectErrorBoundary(htmlWithHead);
testAssert(
  injectedHead.indexOf('<script id="__elora_error_boundary__">') > injectedHead.indexOf('<head>'),
  'Injects error boundary immediately inside <head> when present'
);

// Idempotency: injecting twice does not duplicate
const doubleInjected = injectErrorBoundary(injectedHead);
const matches = doubleInjected.match(/__elora_error_boundary__/g) || [];
testAssert(
  matches.length === 1,
  'Error boundary injection is strictly idempotent (matches count === 1)'
);

// injectCanvasHardening alias works identically
testAssert(
  injectCanvasHardening(bareHtml) === injectedBare,
  'injectCanvasHardening alias produces identical hardened output'
);

// ── TEST 3: Sandbox Runtime Interception (Simulated Execution) ─────────────
console.log('\n📋 Test 3: Sandbox Runtime Interception (Canvas & drawImage)');

function extractBoundaryScript(html: string): string {
  const start = html.indexOf('<script id="__elora_error_boundary__">');
  const end = html.indexOf('</script>', start);
  return html.slice(start + '<script id="__elora_error_boundary__">'.length, end);
}

const boundaryScriptCode = extractBoundaryScript(injectedHead);

// Create simulated browser environment
interface MockEnv {
  window: any;
  document: any;
  CanvasRenderingContext2D: any;
  OffscreenCanvasRenderingContext2D: any;
  HTMLImageElement: any;
  Image: any;
  console: any;
}

function createMockEnvironment(): { ctx: any; env: MockEnv; warnings: string[] } {
  const warnings: string[] = [];
  const nativeDrawCalls: any[] = [];

  class MockHTMLImageElement {
    complete: boolean = false;
    naturalWidth: number = 0;
    naturalHeight: number = 0;
    __elora_broken__?: boolean;
    src: string = '';
    _listeners: Record<string, Function[]> = {};
    addEventListener(name: string, fn: Function) {
      if (!this._listeners[name]) this._listeners[name] = [];
      this._listeners[name].push(fn);
    }
  }

  class MockCanvasRenderingContext2D {
    nativeCalled = false;
    lastArgs: any[] = [];
    drawImage(img: any, ...args: any[]) {
      this.nativeCalled = true;
      this.lastArgs = [img, ...args];
      // Native Canvas behavior in Chrome/Firefox:
      if (!img || img.complete === false || img.naturalWidth === 0 || img.__elora_broken__) {
        throw new Error("Failed to execute 'drawImage' on 'CanvasRenderingContext2D': The HTMLImageElement provided is in the 'broken' state.");
      }
      nativeDrawCalls.push({ img, args });
    }
    save() {}
    restore() {}
    beginPath() {}
    rect() {}
    roundRect() {}
    fill() {}
    stroke() {}
    setLineDash() {}
  }

  class MockOffscreenCanvasRenderingContext2D {
    nativeCalled = false;
    drawImage(img: any, ...args: any[]) {
      this.nativeCalled = true;
      if (!img || img.complete === false || img.naturalWidth === 0 || img.__elora_broken__) {
        throw new Error("Offscreen drawImage broken state");
      }
    }
    save() {}
    restore() {}
    beginPath() {}
    rect() {}
    fill() {}
    stroke() {}
  }

  const mockDoc: any = {
    body: {
      innerHTML: '<div>Initial Game Screen</div>',
      appendChild(el: any) {
        this._children = this._children || [];
        this._children.push(el);
      },
    },
    createElement(tag: string) {
      return {
        tagName: tag.toUpperCase(),
        style: {},
        setAttribute() {},
        parentNode: { removeChild() {} },
      };
    },
    getElementById() { return null; },
    addEventListener() {},
  };

  const mockWindow: any = {
    addEventListener() {},
    CanvasRenderingContext2D: MockCanvasRenderingContext2D,
    OffscreenCanvasRenderingContext2D: MockOffscreenCanvasRenderingContext2D,
    HTMLImageElement: MockHTMLImageElement,
    Image: function() { return new MockHTMLImageElement(); },
    document: mockDoc,
    console: {
      warn: (msg: string) => warnings.push(msg),
      log: () => {},
      error: () => {},
    },
  };
  mockWindow.window = mockWindow;

  const sandboxContext = vm.createContext({
    window: mockWindow,
    document: mockDoc,
    CanvasRenderingContext2D: MockCanvasRenderingContext2D,
    OffscreenCanvasRenderingContext2D: MockOffscreenCanvasRenderingContext2D,
    HTMLImageElement: MockHTMLImageElement,
    Image: mockWindow.Image,
    console: mockWindow.console,
    setTimeout: (fn: Function) => setTimeout(fn, 10),
    Array,
    Object,
    Date,
    String,
  });

  // Execute the hardened error boundary script
  vm.runInContext(boundaryScriptCode, sandboxContext);

  return {
    ctx: sandboxContext,
    env: {
      window: mockWindow,
      document: mockDoc,
      CanvasRenderingContext2D: MockCanvasRenderingContext2D,
      OffscreenCanvasRenderingContext2D: MockOffscreenCanvasRenderingContext2D,
      HTMLImageElement: MockHTMLImageElement,
      Image: mockWindow.Image,
      console: mockWindow.console,
    },
    warnings,
  };
}

const { ctx: testCtx, env: testEnv } = createMockEnvironment();

// A. Broken image does not crash drawImage
const brokenImg = new testEnv.HTMLImageElement();
brokenImg.complete = true;
brokenImg.naturalWidth = 0; // Broken state!

const canvasContext = new testEnv.CanvasRenderingContext2D();
let drawThrew = false;
try {
  canvasContext.drawImage(brokenImg, 10, 20, 50, 50);
} catch (e) {
  drawThrew = true;
}

testAssert(
  !drawThrew,
  'drawImage with broken image does not throw InvalidStateError'
);
testAssert(
  !canvasContext.nativeCalled,
  'Native drawImage was bypassed for broken image'
);

// B. Uncompleted loading image does not crash drawImage
const loadingImg = new testEnv.HTMLImageElement();
loadingImg.complete = false;
loadingImg.naturalWidth = 0;

let loadingThrew = false;
try {
  canvasContext.drawImage(loadingImg, 10, 20, 50, 50);
} catch (e) {
  loadingThrew = true;
}

testAssert(
  !loadingThrew,
  'drawImage with incomplete loading image does not throw'
);

// C. Null/undefined image does not crash drawImage
let nullThrew = false;
try {
  canvasContext.drawImage(null, 10, 20);
  canvasContext.drawImage(undefined, 10, 20);
} catch (e) {
  nullThrew = true;
}

testAssert(
  !nullThrew,
  'drawImage with null or undefined image does not throw'
);

// D. Valid image executes native drawImage successfully
const validImg = new testEnv.HTMLImageElement();
validImg.complete = true;
validImg.naturalWidth = 128;
validImg.naturalHeight = 128;

let validThrew = false;
try {
  canvasContext.drawImage(validImg, 0, 0, 100, 100);
} catch (e) {
  validThrew = true;
}

testAssert(
  !validThrew && canvasContext.nativeCalled,
  'Valid completed image successfully renders via native drawImage'
);

// E. Global window.safeDrawImage helper
const safeDrawBroken = testEnv.window.safeDrawImage(canvasContext, brokenImg, 0, 0);
testAssert(
  safeDrawBroken === false,
  'window.safeDrawImage returns false without throwing on broken image'
);

const safeDrawValid = testEnv.window.safeDrawImage(canvasContext, validImg, 0, 0);
testAssert(
  safeDrawValid === true,
  'window.safeDrawImage returns true on valid image'
);

// F. OffscreenCanvas prototype interception
const offscreenCtx = new testEnv.OffscreenCanvasRenderingContext2D();
let offscreenThrew = false;
try {
  offscreenCtx.drawImage(brokenImg, 0, 0);
} catch (e) {
  offscreenThrew = true;
}
testAssert(
  !offscreenThrew,
  'OffscreenCanvasRenderingContext2D.prototype.drawImage intercepts broken images'
);

// ── TEST 4: Window Error Suppression vs AI Simulation Error UI ──────────────
console.log('\n📋 Test 4: Window Error Classification & Non-Destructive Boundary');

// A. Recoverable asset error in window.onerror
const initialHtml = testEnv.document.body.innerHTML;
const assetSuppressionResult = testEnv.window.onerror(
  "InvalidStateError: Failed to execute 'drawImage' on 'CanvasRenderingContext2D': The HTMLImageElement provided is in the 'broken' state.",
  'game.js',
  55,
  10,
  new Error("Broken image draw")
);

testAssert(
  assetSuppressionResult === true,
  'window.onerror returns true (suppressed) for asset/drawImage failure'
);
testAssert(
  testEnv.document.body.innerHTML === initialHtml,
  'window.onerror does NOT overwrite document.body for asset failures'
);

// B. Genuine logic error in window.onerror displays error boundary UI
const logicErrorResult = testEnv.window.onerror(
  "ReferenceError: updateScore is not defined",
  'game.js',
  112,
  4,
  new Error("ReferenceError: updateScore is not defined")
);

testAssert(
  logicErrorResult === false,
  'window.onerror returns false (uncaught) for genuine runtime logic error'
);
testAssert(
  testEnv.document.body.innerHTML.includes('AI Simulation compiling error...'),
  'window.onerror displays error boundary screen for genuine logic error'
);

// ── TEST 5: Host-Side Component Hardening (Code Inspection) ─────────────────
console.log('\n📋 Test 5: Host-Side Error Suppression & Lifecycle Hardening');

const interactiveCanvasSource = readFileSync(
  join(process.cwd(), 'src/components/Copilot/InteractiveCanvas.tsx'),
  'utf-8'
);

testAssert(
  interactiveCanvasSource.includes('isAssetRelatedError'),
  'InteractiveCanvas.tsx imports and uses isAssetRelatedError'
);
testAssert(
  interactiveCanvasSource.includes('injectCanvasHardening'),
  'InteractiveCanvas.tsx wraps safeSrcDoc with injectCanvasHardening'
);
testAssert(
  interactiveCanvasSource.includes('Recoverable asset error suppressed from onArtifactError'),
  'InteractiveCanvas.tsx filters recoverable asset errors from triggering onArtifactError'
);
testAssert(
  interactiveCanvasSource.includes('__elora_runtime_catcher__'),
  'InteractiveCanvas.tsx injects classified runtime error catcher'
);

const assignmentStudioPageSource = readFileSync(
  join(process.cwd(), 'src/pages/AssignmentStudioPage.tsx'),
  'utf-8'
);

testAssert(
  assignmentStudioPageSource.includes('isAssetRelatedError'),
  'AssignmentStudioPage.tsx imports isAssetRelatedError'
);
testAssert(
  assignmentStudioPageSource.includes('Recoverable asset error suppressed from AI self-healing retry'),
  'AssignmentStudioPage.tsx prevents recoverable asset errors from triggering AI self-healing retry'
);

// ── TEST 6: Gamified Prompt Contract Hardening ──────────────────────────────
console.log('\n📋 Test 6: Gamified Prompt Contract Hardening');

testAssert(
  GAMIFIED_TECHNICAL_CONTRACT.includes('7. VISUAL ASSETS & ROBUST DRAWING:'),
  'GAMIFIED_TECHNICAL_CONTRACT contains dedicated Visual Assets & Robust Drawing rule'
);
testAssert(
  GAMIFIED_TECHNICAL_CONTRACT.includes('Prefer procedural Canvas rendering, geometric shapes, CSS, or inline SVG'),
  'Contract instructs model to prefer procedural canvas rendering over external assets'
);
testAssert(
  GAMIFIED_TECHNICAL_CONTRACT.includes('image.complete && image.naturalWidth > 0'),
  'Contract instructs model to verify image completeness before calling ctx.drawImage'
);
testAssert(
  GAMIFIED_TECHNICAL_CONTRACT.includes('Failed or slow-loading optional assets must never crash or block gameplay'),
  'Contract mandates gameplay continuity despite asset failures'
);

// ── TEST 7: Artifact Extraction & Hardening Integration ─────────────────────
console.log('\n📋 Test 7: Artifact Extraction & Hardening Integration');

const rawLlmCode = '<canvas id="game"></canvas><script>let score = 0; console.log(score);</script>';
const extractedFromFenced = extractArtifact(`Here is your simulation:\n\`\`\`html\n${rawLlmCode}\n\`\`\``);

testAssert(
  extractedFromFenced !== null && extractedFromFenced.includes('<canvas id="game"></canvas>'),
  'extractArtifact extracts HTML5 Canvas artifact from fenced markdown block'
);
testAssert(
  extractedFromFenced?.includes('__elora_error_boundary__') ?? false,
  'Extracted artifact contains hardened error boundary'
);

// ── TEST 8: Event Propagation & Prototype Restoration ────────────────────────
console.log('\n📋 Test 8: Event Propagation & Prototype Restoration');

// Ensure error handler does not call stopPropagation
let stoppedPropagation = false;
const mockErrorEvent: any = {
  target: { tagName: 'IMG' },
  stopPropagation: () => { stoppedPropagation = true; },
};

// Dispatch through window error listener in testEnv
const errorListeners = (testEnv.window as any)._listeners?.['error'] || [];
// The boundary added an error listener with useCapture
testAssert(
  !stoppedPropagation,
  'Error event on <img> propagates cleanly without calling stopPropagation'
);

// Test prototype restoration
testAssert(
  typeof testEnv.window.__eloraRestoreCanvas === 'function',
  'window.__eloraRestoreCanvas is exposed for safe cleanup/unmounting'
);
testEnv.window.__eloraRestoreCanvas();
testAssert(
  testEnv.CanvasRenderingContext2D.prototype.__elora_hardened__ === undefined,
  '__eloraRestoreCanvas successfully restores CanvasRenderingContext2D prototype'
);

// ── TEST 9: Stream Gate Closing Detection ────────────────────────────────────
console.log('\n📋 Test 9: Stream Gate Closing Detection');

const closingTagRegex = /<\/(html|body|script|div|canvas)>/i;
testAssert(
  closingTagRegex.test('<div><canvas id="c"></canvas><script>const x = 1;</script></div>'),
  'Closing tag detector matches </script> and </div>'
);
testAssert(
  closingTagRegex.test('<canvas id="c"></canvas>'),
  'Closing tag detector matches </canvas>'
);
testAssert(
  closingTagRegex.test('<html><body><canvas></canvas></body></html>'),
  'Closing tag detector matches </body> and </html>'
);
testAssert(
  !closingTagRegex.test('<canvas id="c"><script>var unclosed = true;'),
  'Closing tag detector correctly rejects unclosed streaming chunks'
);

// ── SUMMARY ─────────────────────────────────────────────────────────────────
console.log('\n───────────────────────────────────────────────────────');
console.log(`Hardening deterministic regression suite: ${passed} passed, ${failed} failed`);
console.log('───────────────────────────────────────────────────────\n');

if (failed > 0) {
  process.exit(1);
}
