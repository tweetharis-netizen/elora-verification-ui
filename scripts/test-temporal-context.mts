#!/usr/bin/env node
import assert from 'node:assert/strict';
import {
  getAuthoritativeTimeContext,
  classifyTimeOfDay,
  formatRelativeDueDate,
  resolveSafeTimezone,
} from '../src/lib/timeContext.js';
import { buildSystemPrompt } from '../src/lib/llm/prompt.js';

console.log('🧪 Testing Authoritative Time & Temporal Context System');

// 1. Test getAuthoritativeTimeContext with fixed timestamp
const fixedDate = new Date('2026-08-19T15:45:00.000Z'); // 23:45 in UTC+8
const sgContext = getAuthoritativeTimeContext(fixedDate, 'Asia/Singapore');

console.log('  1. Testing Singapore timezone context output:', sgContext);
assert.equal(sgContext.currentDateIso, '2026-08-19');
assert.equal(sgContext.currentTimeIso, '23:45:00');
assert.equal(sgContext.dayOfWeek, 'Wednesday');
assert.equal(sgContext.timeOfDay, 'night');
assert.equal(sgContext.timezone, 'Asia/Singapore');
assert.equal(sgContext.timezoneOffsetMinutes, -480);
assert.match(sgContext.formattedDateTime, /Wednesday, 19 August 2026, 11:45 PM/i);

// 2. Test getAuthoritativeTimeContext in New York (EDT, UTC-4)
const nyContext = getAuthoritativeTimeContext(fixedDate, 'America/New_York');
console.log('  2. Testing New York timezone context output:', nyContext);
assert.equal(nyContext.currentDateIso, '2026-08-19');
assert.equal(nyContext.currentTimeIso, '11:45:00');
assert.equal(nyContext.dayOfWeek, 'Wednesday');
assert.equal(nyContext.timeOfDay, 'morning');
assert.equal(nyContext.timezone, 'America/New_York');
assert.match(nyContext.formattedDateTime, /Wednesday, 19 August 2026, 11:45 AM/i);

// 3. Test TimeOfDay classification across 24 hours
console.log('  3. Testing TimeOfDay classification');
assert.equal(classifyTimeOfDay(4), 'night');
assert.equal(classifyTimeOfDay(5), 'morning');
assert.equal(classifyTimeOfDay(9), 'morning');
assert.equal(classifyTimeOfDay(11), 'morning');
assert.equal(classifyTimeOfDay(12), 'afternoon');
assert.equal(classifyTimeOfDay(15), 'afternoon');
assert.equal(classifyTimeOfDay(16), 'afternoon');
assert.equal(classifyTimeOfDay(17), 'evening');
assert.equal(classifyTimeOfDay(20), 'evening');
assert.equal(classifyTimeOfDay(21), 'night');
assert.equal(classifyTimeOfDay(23), 'night');
assert.equal(classifyTimeOfDay(0), 'night');

// 4. Test safe timezone resolution & fallback
console.log('  4. Testing safe fallback on invalid timezone');
const resolvedFallback = resolveSafeTimezone('Invalid/Timezone_Name_123');
assert.ok(typeof resolvedFallback === 'string' && resolvedFallback.length > 0);
const fallbackContext = getAuthoritativeTimeContext(fixedDate, 'Invalid/Timezone');
assert.ok(fallbackContext.currentDateIso);
assert.ok(fallbackContext.currentTimeIso);
assert.ok(fallbackContext.formattedDateTime);

// 5. Test formatRelativeDueDate
console.log('  5. Testing relative assignment due date calculations');
// Reference date: Wednesday, 19 August 2026 at 14:00:00 UTC (22:00:00 Singapore)
const baseTime = new Date('2026-08-19T14:00:00.000Z');
const baseContext = getAuthoritativeTimeContext(baseTime, 'Asia/Singapore');

// Due in 2 days: 2026-08-21T14:00:00.000Z
const dueIn2Days = formatRelativeDueDate('2026-08-21T14:00:00.000Z', baseContext);
console.log('     Due in 2 days ->', dueIn2Days);
assert.equal(dueIn2Days, 'Due in 2 days');

// Due today at 5:00 PM: when base is 2:00 PM SG (06:00 UTC), target 5:00 PM SG (09:00 UTC)
const earlyBase = new Date('2026-08-19T06:00:00.000Z');
const earlyContext = getAuthoritativeTimeContext(earlyBase, 'Asia/Singapore');
const dueToday5PM = formatRelativeDueDate('2026-08-19T09:00:00.000Z', earlyContext);
console.log('     Due today at 5:00 PM ->', dueToday5PM);
assert.match(dueToday5PM, /Due today at 5:00 PM/i);

// Overdue by 3 hours: when base is 22:00 SG (14:00 UTC), target 19:00 SG (11:00 UTC)
const overdue3Hours = formatRelativeDueDate('2026-08-19T11:00:00.000Z', baseContext);
console.log('     Overdue by 3 hours ->', overdue3Hours);
assert.equal(overdue3Hours, 'Overdue by 3 hours');

// Due tomorrow
const dueTomorrow = formatRelativeDueDate('2026-08-20T09:00:00.000Z', earlyContext);
console.log('     Due tomorrow at 5:00 PM ->', dueTomorrow);
assert.match(dueTomorrow, /Due tomorrow at 5:00 PM/i);

// Overdue by 2 days
const overdue2Days = formatRelativeDueDate('2026-08-17T14:00:00.000Z', baseContext);
console.log('     Overdue by 2 days ->', overdue2Days);
assert.equal(overdue2Days, 'Overdue by 2 days');

// Date-only string "2026-08-21"
const dateOnlyFuture = formatRelativeDueDate('2026-08-21', baseContext);
console.log('     Date only 2026-08-21 ->', dateOnlyFuture);
assert.equal(dateOnlyFuture, 'Due in 2 days');

// Empty / invalid input
assert.equal(formatRelativeDueDate(''), '');
assert.equal(formatRelativeDueDate(null), '');
assert.equal(formatRelativeDueDate(undefined), '');

// 6. Test buildSystemPrompt injection
console.log('  6. Testing buildSystemPrompt temporal context injection');
const studentPrompt = buildSystemPrompt({
  role: 'student',
  useCase: 'student_chat' as any,
  context: {
    timeContext: sgContext,
    contextMeta: {
      studentAssignments: [
        {
          id: 'asg-1',
          title: 'Quadratic Equations Practice',
          status: 'pending',
          dueDate: '2026-08-21T14:00:00.000Z',
        },
      ],
    },
  },
});

assert.match(studentPrompt, /Current Time Context: Wednesday, 19 August 2026, 11:45 PM \(Asia\/Singapore, Wednesday, night\)/i);
assert.match(studentPrompt, /Assignment: Quadratic Equations Practice \(Status: pending \(Due: Due in 2 days\)\)/i);

const parentPrompt = buildSystemPrompt({
  role: 'parent',
  useCase: 'parent_chat' as any,
  context: {
    timeContext: baseContext,
    contextMeta: {
      childAssignments: [
        {
          id: 'asg-2',
          title: 'Science Project Draft',
          status: 'in_progress',
          dueDate: '2026-08-19T11:00:00.000Z',
        },
      ],
    },
  },
});

assert.match(parentPrompt, /Current Time Context: Wednesday, 19 August 2026, 10:00 PM/i);
assert.match(parentPrompt, /Assignment: Science Project Draft \(Status: in_progress \(Due: Overdue by 3 hours\)\)/i);

console.log('✅ All Authoritative Time & Temporal Context tests passed successfully!');
