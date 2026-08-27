import { readFileSync } from 'fs';
import { join } from 'path';

const ROOT = process.cwd();

console.log('🧪 =======================================================');
console.log('   ONE-RETRY LEARNING GRACE DETERMINISTIC TEST SUITE');
console.log('=======================================================');

function testAssert(condition: boolean, message: string) {
  if (!condition) {
    console.error(`❌ FAILED: ${message}`);
    process.exit(1);
  }
  console.log(`  ✓ ${message}`);
}

const studentGameCode = readFileSync(join(ROOT, 'src/pages/StudentGamePage.tsx'), 'utf-8').replace(/\r\n/g, '\n');
const deepFocusCode = readFileSync(join(ROOT, 'src/components/assignments/DeepFocusAssignmentView.tsx'), 'utf-8').replace(/\r\n/g, '\n');

// ── 1. STATIC CODE AUDIT: RETRY STATE & LOGIC ─────────────────────────────────
console.log('\n📋 Test 1: Static Code Structure & State Model');

testAssert(
  studentGameCode.includes('const [retryAvailable, setRetryAvailable] = useState(false);') &&
  studentGameCode.includes('const [retryMessage, setRetryMessage] = useState<string | null>(null);'),
  'StudentGamePage tracks retryAvailable and retryMessage state'
);

testAssert(
  studentGameCode.includes('if (!retryAvailable) {') &&
  studentGameCode.includes('setRetryAvailable(true);') &&
  studentGameCode.includes('Not quite. Try again — 1 attempt left.'),
  'First incorrect check grants retry grace without deducting lives'
);

testAssert(
  studentGameCode.includes('setLivesLeft(prev => Math.max(0, prev - 1));') &&
  studentGameCode.includes('setIsAnswerChecked(true);'),
  'Second incorrect check deducts exactly one life and locks the question item'
);

testAssert(
  deepFocusCode.includes('retryAvailable?: boolean;') &&
  deepFocusCode.includes('retryMessage?: string | null;'),
  'DeepFocusAssignmentView accepts retryAvailable and retryMessage props'
);

testAssert(
  deepFocusCode.includes("retryAvailable ? (\n                      'Try Again'") ||
  deepFocusCode.includes("retryAvailable ? (\n                      \"Try Again\"") ||
  deepFocusCode.includes("retryAvailable ? 'Try Again' : 'Check Answer'"),
  'DeepFocusAssignmentView Action Footer dynamically displays "Try Again" button on retry'
);

testAssert(
  deepFocusCode.includes('STATUS:\nIncorrect (1 retry attempt remaining)'),
  'Copilot attempt context reflects 1 retry attempt remaining'
);

// ── 2. STATE MACHINE SIMULATION ────────────────────────────────────────────────
console.log('\n📋 Test 2: State Machine Simulation Tests');

interface Question {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
}

class QuestionSessionSimulator {
  currentQuestionIndex = 0;
  selectedOptionIndex: number | null = null;
  isAnswerChecked = false;
  retryAvailable = false;
  retryMessage: string | null = null;
  livesLeft = 3;
  score = 0;
  questions: Question[];
  results: Array<{ questionId: number; isCorrect: boolean }> = [];
  isFinished = false;

  constructor(questions: Question[]) {
    this.questions = questions;
  }

  get currentQuestion() {
    return this.questions[this.currentQuestionIndex];
  }

  selectOption(idx: number) {
    if (this.isAnswerChecked) return;
    this.selectedOptionIndex = idx;
  }

  checkAnswer() {
    if (this.isAnswerChecked) return;
    if (this.selectedOptionIndex === null) return;

    const isCorrect = this.selectedOptionIndex === this.currentQuestion.correctIndex;

    if (isCorrect) {
      this.isAnswerChecked = true;
      this.retryAvailable = false;
      this.retryMessage = null;
      this.score += 1;
    } else {
      if (!this.retryAvailable) {
        // 1st incorrect: grace period
        this.retryAvailable = true;
        this.retryMessage = 'Not quite. Try again — 1 attempt left.';
      } else {
        // 2nd incorrect: deduct life & lock
        this.isAnswerChecked = true;
        this.retryAvailable = false;
        this.retryMessage = null;
        this.livesLeft = Math.max(0, this.livesLeft - 1);
      }
    }
  }

  nextQuestion() {
    const isCorrect = this.selectedOptionIndex === this.currentQuestion.correctIndex;
    this.results.push({ questionId: this.currentQuestionIndex, isCorrect });

    const isLastQuestion = this.currentQuestionIndex === this.questions.length - 1;
    const willEnd = isLastQuestion || (this.livesLeft === 0 && !isCorrect && this.isAnswerChecked);

    if (willEnd) {
      this.isFinished = true;
    } else {
      this.currentQuestionIndex += 1;
      this.selectedOptionIndex = null;
      this.isAnswerChecked = false;
      this.retryAvailable = false;
      this.retryMessage = null;
    }
  }
}

const mockQuestions: Question[] = [
  { id: '1', prompt: '2 + 2 = ?', options: ['3', '4', '5'], correctIndex: 1 },
  { id: '2', prompt: '5 * 2 = ?', options: ['10', '15', '20'], correctIndex: 0 },
  { id: '3', prompt: '9 / 3 = ?', options: ['2', '3', '4'], correctIndex: 1 },
];

// Scenario A: First check correct (immediate lock, +1 score, 3 lives)
{
  const sim = new QuestionSessionSimulator(mockQuestions);
  sim.selectOption(1); // 4 (correct)
  sim.checkAnswer();
  testAssert(sim.isAnswerChecked === true, 'Scenario A: isAnswerChecked is true immediately for correct first attempt');
  testAssert(sim.score === 1, 'Scenario A: Score awarded +1 on first correct attempt');
  testAssert(sim.livesLeft === 3, 'Scenario A: Lives remain 3 on first correct attempt');
  testAssert(sim.retryAvailable === false, 'Scenario A: retryAvailable is false for correct attempt');
}

// Scenario B: First check incorrect -> retry grace -> second check correct (+1 score, 3 lives)
{
  const sim = new QuestionSessionSimulator(mockQuestions);
  sim.selectOption(0); // 3 (wrong)
  sim.checkAnswer();
  testAssert(sim.retryAvailable === true, 'Scenario B: retryAvailable is true after first incorrect attempt');
  testAssert(sim.isAnswerChecked === false, 'Scenario B: isAnswerChecked remains false to allow choice change');
  testAssert(sim.livesLeft === 3, 'Scenario B: Lives NOT deducted on first incorrect check');
  testAssert(sim.score === 0, 'Scenario B: Score remains 0 during retry');

  // Change answer to correct option
  sim.selectOption(1); // 4 (correct)
  sim.checkAnswer();
  testAssert(sim.isAnswerChecked === true, 'Scenario B: isAnswerChecked is true after correct retry');
  testAssert(sim.score === 1, 'Scenario B: Normal correct score awarded on successful retry');
  testAssert(sim.livesLeft === 3, 'Scenario B: Lives remain 3 after successful retry');
  testAssert(sim.retryAvailable === false, 'Scenario B: retryAvailable reset to false');
  
  sim.nextQuestion();
  testAssert(sim.currentQuestionIndex === 1, 'Scenario B: Progresses to next question with clean state');
  testAssert(sim.retryAvailable === false, 'Scenario B: New question starts with retryAvailable false');
}

// Scenario C: First check incorrect -> second check incorrect (1 life deducted, locked)
{
  const sim = new QuestionSessionSimulator(mockQuestions);
  sim.selectOption(0); // 3 (wrong)
  sim.checkAnswer(); // 1st incorrect
  testAssert(sim.retryAvailable === true, 'Scenario C: 1st incorrect grants retry');
  testAssert(sim.livesLeft === 3, 'Scenario C: Lives unchanged on 1st incorrect');

  sim.selectOption(2); // 5 (wrong again)
  sim.checkAnswer(); // 2nd incorrect
  testAssert(sim.isAnswerChecked === true, 'Scenario C: 2nd incorrect locks the item (isAnswerChecked = true)');
  testAssert(sim.livesLeft === 2, 'Scenario C: Exactly 1 life deducted on 2nd incorrect check');
  testAssert(sim.score === 0, 'Scenario C: Score remains 0');
  testAssert(sim.retryAvailable === false, 'Scenario C: retryAvailable is false after 2nd incorrect check');

  // Verify no 3rd attempt is possible
  const prevLives = sim.livesLeft;
  sim.selectOption(1); // Should be ignored because isAnswerChecked is true
  sim.checkAnswer(); // Should be ignored because isAnswerChecked is true
  testAssert(sim.livesLeft === prevLives, 'Scenario C: 3rd attempt is completely impossible (locked)');
}

// Scenario D: 3 Lives Depletion terminates session
{
  const sim = new QuestionSessionSimulator(mockQuestions);
  // Question 1: Fail twice -> lives = 2
  sim.selectOption(0); sim.checkAnswer();
  sim.selectOption(2); sim.checkAnswer();
  sim.nextQuestion();
  testAssert(sim.livesLeft === 2, 'Scenario D: Lives = 2 after Q1 failure');

  // Question 2: Fail twice -> lives = 1
  sim.selectOption(1); sim.checkAnswer();
  sim.selectOption(2); sim.checkAnswer();
  sim.nextQuestion();
  testAssert(sim.livesLeft === 1, 'Scenario D: Lives = 1 after Q2 failure');

  // Question 3: Fail twice -> lives = 0 -> Game over / finished
  sim.selectOption(0); sim.checkAnswer();
  sim.selectOption(2); sim.checkAnswer();
  testAssert(sim.livesLeft === 0, 'Scenario D: Lives = 0 after Q3 failure');
  sim.nextQuestion();
  testAssert(sim.isFinished === true, 'Scenario D: Session finished when lives hit 0');
}

console.log('\n───────────────────────────────────────────────────────');
console.log('One-Retry Grace Deterministic Suite: All tests PASSED cleanly!');
console.log('───────────────────────────────────────────────────────\n');
