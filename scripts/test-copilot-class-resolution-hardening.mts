/**
 * scripts/test-copilot-class-resolution-hardening.mts
 *
 * Automated regression suite for Copilot Normal Mode hardening.
 */
import assert from 'node:assert/strict';
import {
  resolveCanonicalClass,
  normalizeClassQuery,
  extractClassToken,
} from '../src/services/canonicalClassResolver.js';
import {
  processAssignmentRequirements,
  extractQuestionCount,
  extractTopic,
  extractAssignmentType,
  extractDifficulty,
  extractLevel,
} from '../src/services/copilotAssignmentRequirements.js';
import { routeCapability } from '../src/services/copilotCapabilityRouter.js';
import { createInitialConversationMemory, updateMemoryOnAssignmentGenerated } from '../src/services/copilotConversationMemory.js';

let passed = 0;
let failed = 0;
const failures = [];

function test(name, fn) {
  try {
    const r = fn();
    if (r && typeof r.then === 'function') {
      return r.then(() => { passed++; console.log('  PASS: ' + name); }).catch(e => { failed++; failures.push(name + ': ' + (e.message || e)); console.error('  FAIL: ' + name + ': ' + (e.message || e)); });
    }
    passed++;
    console.log('  PASS: ' + name);
  } catch(e) {
    failed++;
    failures.push(name + ': ' + (e.message || e));
    console.error('  FAIL: ' + name + ': ' + (e.message || e));
  }
}

const TEACHER_A_CLASSES = [
  { id: 'cls_english_1', name: 'Sec 1 English', subject: 'English', grade: 'Sec 1', teacher_id: 'teacher_a' },
  { id: 'cls_math_1',    name: 'Sec 1 Math',    subject: 'Math',    grade: 'Sec 1', teacher_id: 'teacher_a' },
  { id: 'cls_english_2', name: 'Sec 2 English', subject: 'English', grade: 'Sec 2', teacher_id: 'teacher_a' },
];

// 1. Loading state
console.log('\n-- Loading state (undefined/null vs empty)');
test('undefined => loading', () => {
  const r = resolveCanonicalClass({ rawClassRef: 'Sec 1 English', authorizedClasses: undefined });
  assert.equal(r.status, 'loading');
});
test('null => loading', () => {
  const r = resolveCanonicalClass({ rawClassRef: 'Sec 1 English', authorizedClasses: null });
  assert.equal(r.status, 'loading');
});
test('[] => no_classes (not loading)', () => {
  const r = resolveCanonicalClass({ rawClassRef: 'Sec 1 English', authorizedClasses: [] });
  assert.equal(r.status, 'no_classes');
});

// 2. normalizeClassQuery
console.log('\n-- normalizeClassQuery');
test('trims+lowercase', () => assert.equal(normalizeClassQuery('  SEC 1 ENGLISH  '), 'sec 1 english'));
test('strips trailing punct', () => assert.equal(normalizeClassQuery('Sec 1 English.'), 'sec 1 english'));
test('strips leading my', () => assert.equal(normalizeClassQuery('my Sec 1 English'), 'sec 1 english'));
test('strips trailing class', () => assert.equal(normalizeClassQuery('Sec 1 English class'), 'sec 1 english'));
test('strips leading the+trailing classroom', () => assert.equal(normalizeClassQuery('the Sec 1 English classroom'), 'sec 1 english'));

// 3. extractClassToken
console.log('\n-- extractClassToken');
test('short input unchanged', () => assert.equal(extractClassToken('Sec 1 English'), 'Sec 1 English'));
test('extracts from for-my-X-class sentence', () => {
  const t = extractClassToken('Create a 10 question quiz about fractions for my Sec 1 English class');
  assert.match(t.toLowerCase(), /sec 1 english/);
});
test('extracts from my-X-class sentence', () => {
  const t = extractClassToken('I want to make an assignment for my Sec 2 English class please');
  assert.match(t.toLowerCase(), /sec 2 english/);
});

// 4. resolveCanonicalClass - name matching
console.log('\n-- resolveCanonicalClass name matching');
test('exact name', () => { const r = resolveCanonicalClass({ rawClassRef: 'Sec 1 English', authorizedClasses: TEACHER_A_CLASSES }); assert.equal(r.status, 'resolved'); });
test('all lower', () => { const r = resolveCanonicalClass({ rawClassRef: 'sec 1 english', authorizedClasses: TEACHER_A_CLASSES }); assert.equal(r.status, 'resolved'); });
test('all upper', () => { const r = resolveCanonicalClass({ rawClassRef: 'SEC 1 ENGLISH', authorizedClasses: TEACHER_A_CLASSES }); assert.equal(r.status, 'resolved'); });
test('trailing punct', () => { const r = resolveCanonicalClass({ rawClassRef: 'Sec 1 English.', authorizedClasses: TEACHER_A_CLASSES }); assert.equal(r.status, 'resolved'); });
test('with whitespace', () => { const r = resolveCanonicalClass({ rawClassRef: '  Sec 1 English  ', authorizedClasses: TEACHER_A_CLASSES }); assert.equal(r.status, 'resolved'); });
test('my X class wrapper', () => { const r = resolveCanonicalClass({ rawClassRef: 'my Sec 1 English class', authorizedClasses: TEACHER_A_CLASSES }); assert.equal(r.status, 'resolved'); if(r.status==='resolved')assert.equal(r.classId,'cls_english_1'); });
test('full sentence via extractClassToken', () => {
  const r = resolveCanonicalClass({ rawClassRef: 'Create a 10 question quiz about fractions for my Sec 1 English class', authorizedClasses: TEACHER_A_CLASSES });
  assert.equal(r.status, 'resolved');
  if(r.status==='resolved') assert.equal(r.classId, 'cls_english_1');
});
test('canonical ID match', () => { const r = resolveCanonicalClass({ rawClassRef: 'cls_english_1', authorizedClasses: TEACHER_A_CLASSES }); assert.equal(r.status, 'resolved'); });
test('not_found for unknown name', () => { const r = resolveCanonicalClass({ rawClassRef: 'Physics Advanced', authorizedClasses: TEACHER_A_CLASSES }); assert.equal(r.status, 'not_found'); });
test('ambiguous for duplicate names', () => {
  const dup = [{ id:'c1',name:'English',teacher_id:'t1' },{id:'c2',name:'English',teacher_id:'t1'}];
  const r = resolveCanonicalClass({ rawClassRef: 'English', authorizedClasses: dup });
  assert.equal(r.status, 'ambiguous');
});

// 5. Active class fallback
console.log('\n-- Active class fallback');
test('1. active class + multiple classes -> resolves active canonical ID, no clarification', () => {
  const r = resolveCanonicalClass({ authorizedClasses: TEACHER_A_CLASSES, activeClassId: 'cls_math_1' });
  assert.equal(r.status, 'resolved');
  if (r.status === 'resolved') assert.equal(r.classId, 'cls_math_1');
});
test('2. active class + explicit different class -> explicit class wins', () => {
  const r = resolveCanonicalClass({ rawClassRef: 'Sec 1 English', authorizedClasses: TEACHER_A_CLASSES, activeClassId: 'cls_math_1' });
  assert.equal(r.status, 'resolved');
  if (r.status === 'resolved') assert.equal(r.classId, 'cls_english_1');
});
test('3. stale active class + multiple classes -> missing/clarification', () => {
  const r = resolveCanonicalClass({ authorizedClasses: TEACHER_A_CLASSES, activeClassId: 'cls_stale' });
  assert.equal(r.status, 'missing');
  const req = processAssignmentRequirements({ userInput: 'Create a quiz about fractions', authorizedClasses: TEACHER_A_CLASSES, activeClassId: 'cls_stale' });
  assert.equal(req.state.pendingField, 'class');
});
test('4. no active class + multiple classes -> missing/clarification', () => {
  const r = resolveCanonicalClass({ authorizedClasses: TEACHER_A_CLASSES });
  assert.equal(r.status, 'missing');
  const req = processAssignmentRequirements({ userInput: 'Create a quiz about fractions', authorizedClasses: TEACHER_A_CLASSES });
  assert.equal(req.state.pendingField, 'class');
});
test('5. no active class + one class -> auto-select single class', () => {
  const singleClass = [{ id: 'cls_single', name: 'Primary 1 Math', subject: 'Math', grade: 'P1', teacher_id: 'teacher_a' }];
  const req = processAssignmentRequirements({ userInput: 'Create a quiz about fractions', authorizedClasses: singleClass });
  assert.equal(req.state.classId, 'cls_single');
  assert.equal(req.state.className, 'Primary 1 Math');
});
test('6. explicit class -> canonical resolution', () => {
  const r = resolveCanonicalClass({ rawClassRef: 'Sec 1 English', authorizedClasses: TEACHER_A_CLASSES });
  assert.equal(r.status, 'resolved');
  if (r.status === 'resolved') assert.equal(r.classId, 'cls_english_1');
});
test('7. ambiguous explicit class -> clarification', () => {
  const dup = [
    { id: 'c1', name: 'Sec 1 English', teacher_id: 't1' },
    { id: 'c2', name: 'Sec 1 English', teacher_id: 't1' },
  ];
  const r = resolveCanonicalClass({ rawClassRef: 'Sec 1 English', authorizedClasses: dup });
  assert.equal(r.status, 'ambiguous');
});
test('8. unauthorized explicit class -> rejection/not_found', () => {
  const r = resolveCanonicalClass({ rawClassRef: 'Grade 12 Physics', authorizedClasses: TEACHER_A_CLASSES });
  assert.equal(r.status, 'not_found');
});
test('9. active class belongs to another teacher -> rejected as missing', () => {
  const r = resolveCanonicalClass({ authorizedClasses: TEACHER_A_CLASSES, activeClassId: 'cls_teacher_b_class' });
  assert.equal(r.status, 'missing');
});
test('10. active class name changes -> canonical active ID remains authoritative and refreshes name', () => {
  const renamedClasses = [
    { id: 'cls_english_1', name: 'Sec 1 English Renamed', subject: 'English', grade: 'Sec 1', teacher_id: 'teacher_a' },
    { id: 'cls_math_1', name: 'Sec 1 Math', subject: 'Math', grade: 'Sec 1', teacher_id: 'teacher_a' },
  ];
  const r = resolveCanonicalClass({ authorizedClasses: renamedClasses, activeClassId: 'cls_english_1' });
  assert.equal(r.status, 'resolved');
  if (r.status === 'resolved') {
    assert.equal(r.classId, 'cls_english_1');
    assert.equal(r.className, 'Sec 1 English Renamed');
  }
});

// 6. Extraction helpers
console.log('\n-- Extraction helpers');
test('extractQuestionCount digits', () => assert.equal(extractQuestionCount('10 questions quiz'), 10));
test('extractQuestionCount word', () => assert.equal(extractQuestionCount('ten question quiz'), 10));
test('extractQuestionCount make-it', () => assert.equal(extractQuestionCount('make it 15'), 15));
test('extractQuestionCount none', () => assert.equal(extractQuestionCount('create a quiz'), null));
test('extractTopic about', () => { const t = extractTopic('create a quiz about fractions'); assert.ok(t && t.toLowerCase().includes('fraction')); });
test('extractAssignmentType MCQ', () => assert.equal(extractAssignmentType('I want MCQ'), 'objective'));
test('extractAssignmentType hybrid', () => assert.equal(extractAssignmentType('use hybrid format'), 'hybrid'));
test('extractDifficulty challenging', () => assert.equal(extractDifficulty('make it challenging'), 'challenging'));
test('extractDifficulty hard', () => assert.equal(extractDifficulty('make it hard'), 'challenging'));
test('extractLevel Sec 1', () => { const l = extractLevel('for Sec 1 students'); assert.ok(l && l.toLowerCase().includes('sec 1')); });

// 7. processAssignmentRequirements state machine
console.log('\n-- Requirements state machine');
test('one-shot complete request resolves', () => {
  const r = processAssignmentRequirements({ userInput: 'Create a 10 question multiple choice quiz about fractions for my Sec 1 English class, medium difficulty', authorizedClasses: TEACHER_A_CLASSES });
  assert.equal(r.isReady, true); assert.ok(r.actionPayload); assert.equal(r.actionPayload.classId, 'cls_english_1'); assert.equal(r.actionPayload.questionCount, 10);
});
test('active class used when no explicit ref', () => {
  const r = processAssignmentRequirements({ userInput: 'Create a 10 question multiple choice quiz about fractions, medium difficulty', authorizedClasses: TEACHER_A_CLASSES, activeClassId: 'cls_math_1' });
  assert.equal(r.isReady, true); assert.equal(r.state.classId, 'cls_math_1');
});
test('explicit class overrides active class', () => {
  const r = processAssignmentRequirements({ userInput: 'Create a quiz about fractions for my Sec 1 English class, 10 questions, multiple choice, easy', authorizedClasses: TEACHER_A_CLASSES, activeClassId: 'cls_math_1' });
  assert.equal(r.isReady, true); assert.equal(r.state.classId, 'cls_english_1');
});
test('undefined classes returns loading prompt', () => {
  const r = processAssignmentRequirements({ userInput: 'Create a quiz about fractions for my Sec 1 English class, 10 questions, multiple choice, easy', authorizedClasses: undefined });
  assert.equal(r.isReady, false); assert.match(r.prompt || '', /look up|moment/i);
});
test('confirmed empty [] prompts create class', () => {
  const r = processAssignmentRequirements({ userInput: 'Create a quiz', authorizedClasses: [] });
  assert.equal(r.isReady, false); assert.match(r.prompt || '', /create or join/i);
});
test('multi-turn topic+class persist', () => {
  const t1 = processAssignmentRequirements({ userInput: 'Create a quiz about photosynthesis for my Sec 1 English class', authorizedClasses: TEACHER_A_CLASSES });
  const t2 = processAssignmentRequirements({ userInput: 'Multiple choice', previousRequirements: t1.state, authorizedClasses: TEACHER_A_CLASSES });
  assert.match(t2.state.topic || '', /photosynthesis/i);
  assert.equal(t2.state.classId, 'cls_english_1');
});
test('3-turn accumulation reaches isReady', () => {
  const t1 = processAssignmentRequirements({ userInput: 'Create a quiz about fractions for Sec 1 English class', authorizedClasses: TEACHER_A_CLASSES });
  const t2 = processAssignmentRequirements({ userInput: 'Multiple choice', previousRequirements: t1.state, authorizedClasses: TEACHER_A_CLASSES });
  const t3 = processAssignmentRequirements({ userInput: 'Easy', previousRequirements: t2.state, authorizedClasses: TEACHER_A_CLASSES });
  assert.equal(t3.isReady, true); assert.equal(t3.actionPayload.classId, 'cls_english_1');
});

// 8. Capability routing
console.log('\n-- Capability routing');
test('routing: What is an assignment? => QUESTION', async () => {
  const r = await routeCapability({ message: 'What is an assignment?', role: 'teacher', authorizedClasses: TEACHER_A_CLASSES, conversationMemory: createInitialConversationMemory() });
  assert.equal(r.capability, 'QUESTION');
});
test('routing: How should I structure an assignment? => EXPLANATION', async () => {
  const r = await routeCapability({ message: 'How should I structure an assignment?', role: 'teacher', authorizedClasses: TEACHER_A_CLASSES, conversationMemory: createInitialConversationMemory() });
  assert.equal(r.capability, 'EXPLANATION');
});
test('routing: Can you help me with my assignment? => CHAT', async () => {
  const r = await routeCapability({ message: 'Can you help me with my assignment?', role: 'teacher', authorizedClasses: TEACHER_A_CLASSES, conversationMemory: createInitialConversationMemory() });
  assert.equal(r.capability, 'CHAT');
});
test('routing: Create a quiz => ASSIGNMENT_GENERATION', async () => {
  const r = await routeCapability({ message: 'Create a 10 question quiz about fractions', role: 'teacher', authorizedClasses: TEACHER_A_CLASSES, conversationMemory: createInitialConversationMemory() });
  assert.equal(r.capability, 'ASSIGNMENT_GENERATION');
});
test('routing: Assign to class => ASSIGN_TO_CLASS', async () => {
  const r = await routeCapability({ message: 'Assign this assignment to my English class', role: 'teacher', authorizedClasses: TEACHER_A_CLASSES, conversationMemory: createInitialConversationMemory() });
  assert.equal(r.capability, 'ASSIGN_TO_CLASS');
});
test('routing: Review this assignment => ASSIGNMENT_REVIEW', async () => {
  const r = await routeCapability({ message: 'Review this assignment', role: 'teacher', authorizedClasses: TEACHER_A_CLASSES, conversationMemory: createInitialConversationMemory() });
  assert.equal(r.capability, 'ASSIGNMENT_REVIEW');
});

// 9. Payload sanitization
console.log('\n-- ACTION_PAYLOAD sanitization');
function stripPayloads(text) {
  return text.replace(/<ACTION_PAYLOAD>\s*[\s\S]*?\s*<\/ACTION_PAYLOAD>/g, '').trim();
}
test('strips complete payload', () => {
  const r = stripPayloads('Creating.\n<ACTION_PAYLOAD> {"action":"GENERATE_ASSIGNMENT"} </ACTION_PAYLOAD>');
  assert.ok(!r.includes('<ACTION_PAYLOAD>')); assert.ok(!r.includes('GENERATE_ASSIGNMENT')); assert.ok(r.includes('Creating.'));
});
test('strips multiple payloads', () => {
  const r = stripPayloads('A.\n<ACTION_PAYLOAD> {"a":1} </ACTION_PAYLOAD>\nB.\n<ACTION_PAYLOAD> {"b":2} </ACTION_PAYLOAD>');
  assert.ok(!r.includes('<ACTION_PAYLOAD>')); assert.ok(r.includes('A.')); assert.ok(r.includes('B.'));
});
test('no payload unchanged', () => {
  const s = 'Normal response.';
  assert.equal(stripPayloads(s), s);
});
test('markdown preserved after strip', () => {
  const r = stripPayloads('## Title\n\nBody.\n\n<ACTION_PAYLOAD> {} </ACTION_PAYLOAD>');
  assert.ok(r.includes('## Title')); assert.ok(!r.includes('<ACTION_PAYLOAD>'));
});

// 10. Security
console.log('\n-- Security cross-teacher');
test('teacher A cannot resolve teacher B canonical ID', () => {
  const r = resolveCanonicalClass({ rawClassRef: 'cls_english_b', authorizedClasses: TEACHER_A_CLASSES });
  assert.notEqual(r.status, 'resolved');
});
test('same class name resolves to correct teacher', () => {
  const r = resolveCanonicalClass({ rawClassRef: 'Sec 1 English', authorizedClasses: TEACHER_A_CLASSES });
  assert.equal(r.status, 'resolved');
  if(r.status==='resolved') assert.equal(r.classObj.teacher_id, 'teacher_a');
});
test('stale activeClassId from other account is rejected', () => {
  const r = resolveCanonicalClass({ authorizedClasses: TEACHER_A_CLASSES, activeClassId: 'cls_english_b' });
  assert.equal(r.status, 'missing');
});

// 11. Follow-up memory
console.log('\n-- Follow-up memory');
test('updateMemoryOnAssignmentGenerated sets IDs', () => {
  const mem = createInitialConversationMemory();
  const updated = updateMemoryOnAssignmentGenerated(mem, 'asn_123', 'Fractions Quiz');
  assert.equal(updated.lastGeneratedAssignmentId, 'asn_123');
  assert.equal(updated.activeEntityId, 'asn_123');
});
test('memory update is immutable (original unchanged)', () => {
  const mem = createInitialConversationMemory();
  updateMemoryOnAssignmentGenerated(mem, 'asn_456', 'Test');
  assert.equal(mem.lastGeneratedAssignmentId, null);
});

// Wait for async tests
await new Promise(resolve => setTimeout(resolve, 2000));

console.log('\n===========================');
console.log('RESULTS: ' + passed + ' passed, ' + failed + ' failed');
if(failures.length) { console.log('\nFailed:'); failures.forEach(f => console.log('  - ' + f)); process.exit(1); }
else { console.log('All tests passed.'); }
