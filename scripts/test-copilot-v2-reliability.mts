#!/usr/bin/env node
import assert from 'node:assert/strict';
import { resolveNluIntent } from '../src/services/copilotNluIntentResolver.js';
import { parseStudioStreamChunk } from '../src/lib/llm/studioStreamParser.js';

console.log('🧪 Testing Elora Copilot V2 — Reliability & Intelligence\n');

// ─────────────────────────────────────────────────────────────────────────────
// TEST 1: NLU Intent Classification (Ambiguous vs Clear)
// ─────────────────────────────────────────────────────────────────────────────
console.log('  1. NLU Intent Classification');
async function testIntentClassification() {
    const mockContext = {
        assignmentId: 'test-id',
        questions: [{ id: '1', type: 'multiple_choice', questionText: 'Q1' }],
    } as any;

    // Test 1a: Ambiguous single-word request should require clarification
    const ambiguousIntent = await resolveNluIntent({
        message: 'Change question 1',
        context: mockContext,
    });
    assert.equal(ambiguousIntent.status, 'clarification_needed');
    
    // Test 1b: Clear intent
    const clearIntent = await resolveNluIntent({
        message: 'Review this assignment',
        context: mockContext,
    });
    assert.equal(clearIntent.status, 'analysis');

    console.log('     ✓ Intent classification correctly flags ambiguous vs clear requests');
}

// ─────────────────────────────────────────────────────────────────────────────
// TEST 2: Stream Parser Robustness (No blanking on partial JSON)
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n  2. Stream Parser Robustness');
function testStreamParser() {
    const partialJsonStream = `Sure, here is the updated assignment.
\`\`\`json
[
  {
    "id": "q1",
    "questionText": "What is 2+`;
    
    const result1 = parseStudioStreamChunk(partialJsonStream);
    assert.equal(result1.questions.length, 0, 'Partial JSON should not crash and yield 0 questions');
    assert.equal(result1.cleanChatText, 'Sure, here is the updated assignment.', 'Chat text must be preserved even if JSON is partial');

    const fullJsonStream = `Sure, here is the updated assignment.
\`\`\`json
[
  {
    "id": "q1",
    "questionText": "What is 2+2?",
    "type": "open_ended"
  }
]
\`\`\``;
    const result2 = parseStudioStreamChunk(fullJsonStream);
    assert.equal(result2.questions.length, 1, 'Full JSON should parse 1 question');
    assert.equal(result2.questions[0].questionText, 'What is 2+2?');

    console.log('     ✓ Stream parser safely handles partial JSON without crashing or blanking text');
}

async function runTests() {
    try {
        await testIntentClassification();
        testStreamParser();
        console.log('\n✅ All V2 Reliability & Intelligence tests passed!');
    } catch (e) {
        console.error('❌ Test failed:', e);
        process.exit(1);
    }
}

runTests();
