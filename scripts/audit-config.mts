import { CURRENT_COPILOT_VERSION, COPILOT_POLICIES, ROLE_BUDGET_LIMITS } from '../src/lib/llm/config.js';

console.log('--- Elora Copilot Configuration Audit ---');
console.log('\n[ACTIVE VERSIONS]');
console.log(JSON.stringify(CURRENT_COPILOT_VERSION, null, 2));

console.log('\n[POLICIES]');
console.log(JSON.stringify(COPILOT_POLICIES, null, 2));

console.log('\n[ROLE BUDGETS]');
console.log(JSON.stringify(ROLE_BUDGET_LIMITS, null, 2));

console.log('\nAudit complete.');
