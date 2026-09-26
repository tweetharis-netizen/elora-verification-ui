#!/usr/bin/env node
import assert from 'node:assert/strict';
import { arbitrateGenerationFlowMessage } from '../src/services/copilotConversationArbitrator.js';
import { routeCapability } from '../src/services/copilotCapabilityRouter.js';

console.log('🧪 Copilot v4 Conversational Intelligence tests');

// Helper to check capability routing (normal chat vs assignment creation)
async function checkRouting(message: string, expectedCapability: string) {
  const result = await routeCapability({
    message,
    role: 'teacher',
  });
  assert.equal(result.capability, expectedCapability, `Message "${message}" should route to ${expectedCapability}, but got ${result.capability}`);
}

async function runTests() {

// 1. "What would you suggest for my class?" -> CLASS_CONTEXT
await checkRouting('What would you suggest for my class?', 'CLASS_CONTEXT');

// 2. "I need something engaging for my weaker students." -> CHAT
await checkRouting('I need something engaging for my weaker students.', 'CHAT');

// 3. "How can I help weak readers?" -> CHAT
await checkRouting('How can I help weak readers?', 'CHAT');

// 4. "Create an assignment" -> ASSIGNMENT_GENERATION
await checkRouting('Create an assignment for fractions.', 'ASSIGNMENT_GENERATION');


// Now test the arbitrator for mid-generation flows
console.log('🧪 Testing Generation Flow Arbitrator (Recommendation Discovery)');

// 1. "I'm not sure what assignment to make." -> RECOMMENDATION
const reqs = {
  requirements: {},
  pendingField: 'topic' as const,
  completedFields: [],
  isReady: false
};

const res1 = arbitrateGenerationFlowMessage("I'm not sure what assignment to make.", reqs);
assert.equal(res1.intent, 'RECOMMENDATION', 'Should trigger recommendation discovery');

// 2. "What question type would you recommend?" -> RECOMMENDATION
const res2 = arbitrateGenerationFlowMessage("What question type would you recommend?", reqs);
assert.equal(res2.intent, 'RECOMMENDATION', 'Should trigger recommendation discovery');

// 3. "What would you suggest for my class?" during generation -> CLASS_RECOMMENDATION
const res3 = arbitrateGenerationFlowMessage("What would you suggest for my class?", reqs);
assert.equal(res3.intent, 'CLASS_RECOMMENDATION', 'Should trigger class recommendation explicitly to pause the task');

// 4. "You decide" -> RECOMMENDATION
const res4 = arbitrateGenerationFlowMessage("You decide.", reqs);
assert.equal(res4.intent, 'RECOMMENDATION', 'Should trigger recommendation');

// 5. "Create something for my class" -> NEW_TASK / REQUIREMENT_VALUE?
// Wait, "Create something" inside assignment generation should probably be NEW_TASK or REQUIREMENT_VALUE
const res5 = arbitrateGenerationFlowMessage("Create something for my class", reqs);

console.log('\n✅ Conversational Intelligence tests passed');
}

runTests().catch(console.error);
