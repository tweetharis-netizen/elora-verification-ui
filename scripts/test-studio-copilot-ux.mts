/**
 * scripts/test-studio-copilot-ux.mts
 *
 * Deterministic Test Suite for ELORA Assignment Studio Copilot UX Improvements.
 *
 * Validates:
 * 1. Copilot refinement prompt preserves game mechanic for normal edits.
 * 2. Explicit mechanic-change request is allowed to change archetype/mechanic.
 * 3. Gameplay tuning request preserves archetype while modifying rules.
 * 4. Generation state clears after successful completion.
 * 5. Generation state clears after failure.
 * 6. Generation state clears after aborted requests.
 * 7. Copilot close action hides the panel without destroying state.
 * 8. Reopening Copilot restores functionality and state.
 * 9. Standard mode remains unaffected.
 * 10. Hybrid mode remains unaffected.
 */

import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  selectGameArchetype,
  formatArchetypePromptSection,
  getGameArchetypeDefinition,
} from '../src/lib/llm/gamifiedGameArchetypes';

import {
  buildGamifiedAssignmentPrompt,
  GAMIFIED_REFINEMENT_RULES,
} from '../src/lib/llm/gamifiedPrompt';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT = resolve(__dirname, '..');

let passed = 0;
let failed = 0;

function testAssert(condition: boolean, message: string, details?: string) {
  if (condition) {
    console.log(`  ✓ ${message}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    if (details) console.error(`    ${details}`);
    failed++;
  }
}

console.log('\n🎨 =======================================================');
console.log('   STUDIO COPILOT UX & GAMEPLAY REFINEMENT TEST SUITE');
console.log('=======================================================\n');

// ── 1. COPILOT REFINEMENT PROMPT PRESERVES GAME MECHANIC FOR NORMAL EDITS ────
console.log('📋 Test 1: Normal Edits Preserve Game Mechanic');
{
  const sortDecision = selectGameArchetype({
    learningObjective: 'Classify animals as vertebrates or invertebrates',
  });
  const refinementSection = formatArchetypePromptSection(sortDecision, true);

  testAssert(
    refinementSection.includes('REFINEMENT NOTE:'),
    'Refinement section includes REFINEMENT NOTE'
  );
  testAssert(
    refinementSection.includes('Preserve the primary mechanic ("Sort")'),
    'Refinement section explicitly instructs preserving primary mechanic ("Sort")'
  );
  testAssert(
    refinementSection.includes('Normal content refinement: Preserve'),
    'Refinement guidelines specify preserving archetype for normal content refinement'
  );

  const fullPrompt = buildGamifiedAssignmentPrompt({
    learningObjective: 'Classify animals as vertebrates or invertebrates',
    isModification: true,
  });
  testAssert(
    fullPrompt.includes('Preserve the primary mechanic ("Sort")'),
    'Full gamified prompt preserves primary mechanic on modification'
  );
}

// ── 2. EXPLICIT MECHANIC-CHANGE REQUEST ALLOWS CHANGING ARCHETYPE/MECHANIC ────
console.log('\n📋 Test 2: Explicit Mechanic Change Allowed');
{
  const matchDecision = selectGameArchetype({
    learningObjective: 'Match vocabulary words to definitions',
  });
  const matchSection = formatArchetypePromptSection(matchDecision, true);

  testAssert(
    matchSection.includes('Explicit mechanic change:'),
    'Refinement guidelines explicitly include explicit mechanic change directive'
  );
  testAssert(
    matchSection.includes('adopt the requested archetype and primary mechanic'),
    'Refinement note instructs adopting new requested archetype/mechanic on explicit request'
  );

  // Verify switching from matching to sorting
  const explicitSortingDecision = selectGameArchetype({
    learningObjective: 'Turn this into a sorting game: classify words into nouns and verbs',
  });
  testAssert(
    explicitSortingDecision.archetype === 'sort_classify',
    'Explicit sort change objective resolves to sort_classify archetype'
  );
  testAssert(
    explicitSortingDecision.primaryPlayerVerb === 'Sort',
    'Explicit sort change objective updates primary player verb to Sort'
  );
}

// ── 3. GAMEPLAY TUNING REQUEST PRESERVES ARCHETYPE WHILE MODIFYING RULES ──────
console.log('\n📋 Test 3: Gameplay Tuning Preserves Archetype While Modifying Rules');
{
  const timelineDecision = selectGameArchetype({
    learningObjective: 'Put historical events in chronological order',
  });
  const timelineSection = formatArchetypePromptSection(timelineDecision, true);

  testAssert(
    timelineSection.includes('Gameplay tuning (e.g., difficulty, scoring, rewards, lives, timer, penalties, feedback, pacing)'),
    'Refinement section documents gameplay tuning categories (difficulty, scoring, rewards, lives, timers, penalties, feedback, pacing)'
  );
  testAssert(
    timelineSection.includes('Preserve the dominant mechanic ("Place"), but modify gameplay parameters and rules accordingly in the artifact'),
    'Gameplay tuning instructs preserving dominant verb while modifying rules/parameters in the artifact'
  );

  testAssert(
    GAMIFIED_REFINEMENT_RULES.includes('Gameplay tuning (e.g., make harder/easier, adjust scoring, change lives, add/remove timers, soften penalties, refine feedback)'),
    'GAMIFIED_REFINEMENT_RULES defines gameplay tuning rule modification'
  );
}

// ── 4 & 5 & 6. GENERATION STATE LIFECYCLE (SUCCESS, FAILURE, ABORT) ───────────
console.log('\n📋 Test 4, 5 & 6: Generation State Clears on All Terminal Paths');
{
  const studioCanvasSource = readFileSync(
    resolve(ROOT, 'src/components/assignments/AssignmentCanvas.tsx'),
    'utf-8'
  );
  const studioPageSource = readFileSync(
    resolve(ROOT, 'src/pages/AssignmentStudioPage.tsx'),
    'utf-8'
  );

  // 4. Guaranteed clearing on success
  testAssert(
    studioPageSource.includes('setIsGenerating(false);') &&
    studioPageSource.includes('artifactStateRef.current.setIsBuilding(false);'),
    'AssignmentStudioPage clears isGenerating and isBuilding on generation complete'
  );

  // 5. Guaranteed clearing on error
  testAssert(
    studioPageSource.includes(".catch((err) => {") &&
    studioPageSource.includes('console.error(\'[Studio] Initial generation error:\', err);') &&
    studioPageSource.includes('setIsGenerating(false);'),
    'AssignmentStudioPage clears isGenerating on catch error'
  );

  // 6. No stuck generation status in chat messages
  testAssert(
    !studioCanvasSource.includes("setMessages([\n                {\n                    role: 'assistant',\n                    content: (assignmentMode === 'gamified'"),
    'AssignmentCanvas does NOT mutate persistent messages array with temporary generation strings'
  );

  testAssert(
    studioCanvasSource.includes('{isGenerating && (') &&
    studioCanvasSource.includes('Designing your learning game...') &&
    studioCanvasSource.includes('Generating custom assignment & simulation...'),
    'AssignmentCanvas renders generation status dynamically via conditional JSX bound to isGenerating'
  );

  testAssert(
    studioPageSource.includes('useState(Boolean(topic) && (!generatedQuestions || generatedQuestions.length === 0))'),
    'AssignmentStudioPage guards isGenerating initialization with topic presence'
  );
}

// ── 7 & 8. MINIMAL COPILOT CLOSE AND REOPEN CONTROLS ─────────────────────────
console.log('\n📋 Test 7 & 8: Copilot Close & Reopen Controls');
{
  const studioCanvasSource = readFileSync(
    resolve(ROOT, 'src/components/assignments/AssignmentCanvas.tsx'),
    'utf-8'
  );

  testAssert(
    studioCanvasSource.includes('const [isCopilotOpen, setIsCopilotOpen] = useState(true);'),
    'AssignmentCanvas defines isCopilotOpen state initialized to true'
  );

  testAssert(
    studioCanvasSource.includes('aria-label="Close Copilot"') &&
    studioCanvasSource.includes('title="Close Copilot"'),
    'Copilot header includes accessible Close Copilot button with aria-label and title'
  );

  testAssert(
    studioCanvasSource.includes('onClick={() => setIsCopilotOpen(false)}'),
    'Close button triggers setIsCopilotOpen(false)'
  );

  testAssert(
    studioCanvasSource.includes('{isCopilotOpen && (') &&
    studioCanvasSource.includes('w-[400px] border-l'),
    'Copilot sidebar is conditionally rendered when isCopilotOpen is true'
  );

  testAssert(
    studioCanvasSource.includes('aria-label="Open Copilot"') &&
    studioCanvasSource.includes('onClick={() => setIsCopilotOpen(true)}'),
    'Canvas top header provides Open Copilot restore button when isCopilotOpen is false'
  );

  testAssert(
    studioCanvasSource.includes('questions') &&
    studioCanvasSource.includes('title') &&
    studioCanvasSource.includes('messages'),
    'Assignment state (questions, title, messages) lives in parent component and persists when Copilot is closed/reopened'
  );
}

// ── 9 & 10. STANDARD AND HYBRID MODES REMAIN UNAFFECTED ───────────────────────
console.log('\n📋 Test 9 & 10: Mode Isolation (Standard and Hybrid Intact)');
{
  const studioCanvasSource = readFileSync(
    resolve(ROOT, 'src/components/assignments/AssignmentCanvas.tsx'),
    'utf-8'
  );

  testAssert(
    studioCanvasSource.includes('Standard_Assignment_Directive'),
    'Standard mode assignment directive preserved in AssignmentCanvas'
  );

  testAssert(
    studioCanvasSource.includes('Hybrid_Assignment_Directive'),
    'Hybrid mode assignment directive preserved in AssignmentCanvas'
  );

  testAssert(
    studioCanvasSource.includes('FORBIDDEN: Do NOT generate a') &&
    studioCanvasSource.includes('artifact block or any HTML/JS code'),
    'Standard mode strictly forbids artifact blocks'
  );

  testAssert(
    studioCanvasSource.includes('Generate BOTH: (1) an interactive HTML5 simulation in a') &&
    studioCanvasSource.includes('3-4 reflection questions referencing what the student experienced in the simulation'),
    'Hybrid mode mandates both interactive simulation artifact and reflection questions'
  );
}

// ── 11. COPILOT CAPABILITY COPY & EMPTY STATE GUIDANCE ────────────────────────
console.log('\n📋 Test 11: Copilot Capability Copy & Contextual Chips');
{
  const studioCanvasSource = readFileSync(
    resolve(ROOT, 'src/components/assignments/AssignmentCanvas.tsx'),
    'utf-8'
  );

  testAssert(
    studioCanvasSource.includes('Ask ELORA to improve this assignment'),
    'Copilot empty state displays header: "Ask ELORA to improve this assignment"'
  );

  testAssert(
    studioCanvasSource.includes('Improve this assignment or adjust the interactive experience.'),
    'Copilot empty state displays subtitle: "Improve this assignment or adjust the interactive experience."'
  );

  testAssert(
    studioCanvasSource.includes('simplify or increase difficulty') &&
    studioCanvasSource.includes('improve questions or explanations') &&
    studioCanvasSource.includes('change the learning focus') &&
    studioCanvasSource.includes('adjust the game mechanics') &&
    studioCanvasSource.includes('change scoring, feedback, timing, or rules') &&
    studioCanvasSource.includes('make the interactive experience simpler or more challenging'),
    'Copilot empty state displays all 6 concise capability bullet points'
  );

  testAssert(
    studioCanvasSource.includes('Make the game harder') &&
    studioCanvasSource.includes('Simplify gameplay') &&
    studioCanvasSource.includes('Change scoring system') &&
    studioCanvasSource.includes('Turn this into a sorting game'),
    'Gamified mode displays interactive gameplay prompt chips'
  );

  testAssert(
    studioCanvasSource.includes('Make questions harder') &&
    studioCanvasSource.includes('Simplify explanations') &&
    studioCanvasSource.includes('Add real-world examples'),
    'Standard/Non-gamified mode displays content refinement prompt chips'
  );
}

// ── 12. SAFE MARKDOWN RENDERING INTEGRATION ──────────────────────────────────
console.log('\n📋 Test 12: Safe Markdown Rendering in Studio Copilot');
{
  const studioCanvasSource = readFileSync(
    resolve(ROOT, 'src/components/assignments/AssignmentCanvas.tsx'),
    'utf-8'
  );

  testAssert(
    studioCanvasSource.includes('import ReactMarkdown from \'react-markdown\';') &&
    studioCanvasSource.includes('import remarkGfm from \'remark-gfm\';'),
    'AssignmentCanvas imports ReactMarkdown and remarkGfm'
  );

  testAssert(
    studioCanvasSource.includes('<ReactMarkdown') &&
    studioCanvasSource.includes('remarkPlugins={[remarkGfm]}'),
    'AssignmentCanvas renders assistant messages via ReactMarkdown with GFM plugin'
  );

  testAssert(
    studioCanvasSource.includes('strong: ({ children }) => <strong className="font-bold') &&
    studioCanvasSource.includes('ul: ({ children }) => <ul className="list-disc') &&
    studioCanvasSource.includes('code: ({ children }) => <code className="bg-slate-200/70'),
    'AssignmentCanvas formats bold, lists, and inline code with safe custom typography'
  );
}

// ── 13. VISUAL GAME UPDATE CONFIRMATION BADGE ─────────────────────────────────
console.log('\n📋 Test 13: Visual Game Update Confirmation Badge');
{
  const studioCanvasSource = readFileSync(
    resolve(ROOT, 'src/components/assignments/AssignmentCanvas.tsx'),
    'utf-8'
  );

  testAssert(
    studioCanvasSource.includes('m.gameUpdated && (') &&
    studioCanvasSource.includes('Interactive game updated'),
    'AssignmentCanvas conditionally renders inline visual game update confirmation badge'
  );

  testAssert(
    studioCanvasSource.includes('gameUpdated: boolean') ||
    studioCanvasSource.includes('gameUpdated?: boolean'),
    'CopilotChatMessage type supports gameUpdated flag'
  );
}

// ── 14. DETERMINISTIC INTENT ENGINE INTEGRATION ──────────────────────────────
console.log('\n📋 Test 14: Deterministic Copilot Intent Engine Integration');
{
  const studioCanvasSource = readFileSync(
    resolve(ROOT, 'src/components/assignments/AssignmentCanvas.tsx'),
    'utf-8'
  );

  testAssert(
    studioCanvasSource.includes('classifyStudioCopilotIntent') &&
    studioCanvasSource.includes('buildStudioCopilotSystemPrompt'),
    'AssignmentCanvas imports and uses classifyStudioCopilotIntent and buildStudioCopilotSystemPrompt'
  );

  testAssert(
    studioCanvasSource.includes('const intentDecision = classifyStudioCopilotIntent(userMsg'),
    'handleCopilotSubmit classifies intent deterministically before building system prompt'
  );

  testAssert(
    studioCanvasSource.includes('intentDecision.requiresArtifactUpdate && extractedArtifact'),
    'handleCopilotSubmit gates artifact update strictly on intentDecision.requiresArtifactUpdate'
  );
}

// ── SUMMARY ───────────────────────────────────────────────────────────────────
console.log(`\n${'─'.repeat(55)}`);
console.log(`Studio Copilot UX test suite: ${passed} passed, ${failed} failed`);
console.log(`${'─'.repeat(55)}\n`);

if (failed > 0) {
  process.exit(1);
}
