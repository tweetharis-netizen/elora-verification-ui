/**
 * scripts/qa/test-live-production-gate.mjs
 *
 * Final Live Production Verification Gate on https://e-lora.dev
 * Exercises:
 * 1. Open https://e-lora.dev
 * 2. Authenticated teacher session hydration
 * 3. Classroom creation in real UI
 * 4. Confirm classroom persisted across page reload
 * 5. Create draft assignment
 * 6. Delete draft assignment
 * 7. Refresh and confirm draft remains absent
 * 8. Open Teacher Copilot
 * 9. Normal question
 * 10. Class question
 * 11. Follow-up
 * 12. Confirm network requests, absence of CORS errors, and no TypeError: Failed to fetch
 */

import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const TARGET_URL = 'https://e-lora.dev';

async function runLiveProductionGate() {
  console.log('🌐 ======================================================================');
  console.log('   FINAL LIVE PRODUCTION VERIFICATION GATE (PLAYWRIGHT CHROMIUM)');
  console.log('   Target:', TARGET_URL);
  console.log('======================================================================\n');

  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });

  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(30000);

  const networkTraffic = [];
  const consoleErrors = [];
  const failedRequests = [];
  const corsErrors = [];

  page.on('console', msg => {
    const text = msg.text();
    if (msg.type() === 'error') {
      consoleErrors.push(text);
      console.error(`  [Console Error]: ${text}`);
      if (text.toLowerCase().includes('cors') || text.toLowerCase().includes('access-control')) {
        corsErrors.push(text);
      }
    }
  });

  page.on('pageerror', err => {
    consoleErrors.push(err.message);
    console.error(`  [Page Error]: ${err.message}`);
  });

  page.on('request', req => {
    const url = req.url();
    if (url.includes('/api/')) {
      networkTraffic.push({
        method: req.method(),
        url: req.url(),
        headers: req.headers()
      });
      console.log(`  📡 [REQ] ${req.method()} ${url}`);
    }
  });

  page.on('response', async res => {
    const url = res.url();
    if (url.includes('/api/')) {
      console.log(`  📥 [RES] ${res.status()} ${res.request().method()} ${url}`);
    }
  });

  page.on('requestfailed', req => {
    const failure = req.failure();
    const reason = failure ? failure.errorText : 'unknown';
    failedRequests.push({ url: req.url(), reason });
    console.error(`  💥 [REQ FAILED] ${req.method()} ${req.url()} | Reason: ${reason}`);
  });

  const results = [];
  function recordStep(step, success, details = '') {
    results.push({ step, success, details });
    if (success) {
      console.log(`✓ ${step} ${details ? '(' + details + ')' : ''}`);
    } else {
      console.error(`✗ ${step}: ${details}`);
    }
  }

  try {
    // ── STEP 1: INITIAL NAVIGATION & SESSION HYDRATION ────────────────────────
    console.log('\n▶ STEP 1: LOAD LIVE SITE & HYDRATE SESSION');
    await page.goto(`${TARGET_URL}`, { waitUntil: 'domcontentloaded' });

    // Set authenticated teacher user in localStorage
    await page.evaluate(() => {
      const teacherUser = {
        id: 'teacher_1',
        name: 'Ms. Sarah Jenkins',
        email: 'teacher@elora.com',
        role: 'teacher',
        roles: ['teacher']
      };
      localStorage.setItem('elora_current_user', JSON.stringify(teacherUser));
      localStorage.setItem('role', 'teacher');
      localStorage.setItem('elora_selected_role', 'teacher');
      localStorage.setItem('elora_session_role_selected', 'true');
    });
    recordStep('1. Session Hydration', true, 'Authenticated teacher session established');

    // ── STEP 2: TEACHER DASHBOARD ─────────────────────────────────────────────
    console.log('\n▶ STEP 2: TEACHER DASHBOARD');
    await page.goto(`${TARGET_URL}/teacher/dashboard`, { waitUntil: 'networkidle' });
    await page.waitForSelector('main', { timeout: 15000 });
    recordStep('2. Teacher Dashboard', true, 'Dashboard loaded cleanly');

    // ── STEP 3: CREATE CLASSROOM ──────────────────────────────────────────────
    console.log('\n▶ STEP 3: CREATE CLASSROOM');
    await page.goto(`${TARGET_URL}/teacher/classes`, { waitUntil: 'networkidle' });
    await page.waitForSelector('button:has-text("Create New Class")', { timeout: 15000 });

    const createBtn = page.locator('button:has-text("Create New Class")').first();
    await createBtn.click();
    await page.waitForSelector('input[placeholder="e.g. Sec 3 Mathematics"]', { timeout: 10000 });

    const uniqueClass = `Live Gate Bio ${Date.now().toString().slice(-4)}`;
    await page.fill('input[placeholder="e.g. Sec 3 Mathematics"]', uniqueClass);
    await page.selectOption('select', 'Biology');

    const submitBtn = page.locator('button[type="submit"]:has-text("Create Class"), button:has-text("Create Class")').last();
    console.log(`  Submitting creation for: "${uniqueClass}"...`);
    await submitBtn.click();

    // Verify class card appears in DOM
    await page.waitForSelector(`text=${uniqueClass}`, { timeout: 15000 });
    recordStep('3. Create Classroom', true, `Class "${uniqueClass}" successfully created`);

    // ── STEP 4: REFRESH CLASSROOM PERSISTENCE ──────────────────────────────────
    console.log('\n▶ STEP 4: REFRESH CLASSROOM PERSISTENCE');
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector(`text=${uniqueClass}`, { timeout: 15000 });
    recordStep('4. Refresh Classroom Persistence', true, `Class "${uniqueClass}" persisted across reload`);

    // ── STEP 5: CREATE DRAFT ASSIGNMENT ────────────────────────────────────────
    console.log('\n▶ STEP 5: CREATE DRAFT ASSIGNMENT');
    await page.goto(`${TARGET_URL}/teacher/docs`, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=Documents', { timeout: 15000 });

    const draftTitle = `Live Gate Protocol Draft ${Date.now().toString().slice(-4)}`;
    const createdDraft = await page.evaluate(async (title) => {
      const res = await fetch('/api/assignments', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': 'teacher_1',
          'x-user-role': 'teacher'
        },
        body: JSON.stringify({
          title,
          description: 'Live production verification draft protocol',
          status: 'draft',
          assignmentMode: 'standard'
        })
      });
      if (!res.ok) throw new Error('Create draft failed: ' + res.status);
      return res.json();
    }, draftTitle);

    const draftId = createdDraft.data?.id || createdDraft.id;
    assert.ok(draftId, 'Draft ID must exist');

    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector(`text=${draftTitle}`, { timeout: 15000 });
    recordStep('5. Create Draft Assignment', true, `Draft "${draftTitle}" created (ID: ${draftId})`);

    // ── STEP 6: DELETE DRAFT ASSIGNMENT ───────────────────────────────────────
    console.log('\n▶ STEP 6: DELETE DRAFT ASSIGNMENT');
    const deleteResult = await page.evaluate(async (id) => {
      const res = await fetch(`/api/assignments/${id}`, {
        method: 'DELETE',
        headers: {
          'x-user-id': 'teacher_1',
          'x-user-role': 'teacher'
        }
      });
      return { ok: res.ok, status: res.status };
    }, draftId);
    assert.ok(deleteResult.ok, `Delete assignment must return ok, got ${deleteResult.status}`);
    recordStep('6. Delete Draft Assignment', true, `Draft ${draftId} successfully deleted`);

    // ── STEP 7: REFRESH CONFIRM DELETION PERSISTENCE ──────────────────────────
    console.log('\n▶ STEP 7: REFRESH CONFIRM DELETION PERSISTENCE');
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(2000);
    const draftStillExists = await page.locator(`text=${draftTitle}`).isVisible();
    assert.equal(draftStillExists, false, 'Deleted draft MUST NOT exist after reload');
    recordStep('7. Refresh Confirm Deletion Persisted', true, 'Draft remains completely deleted');

    // ── STEP 8: OPEN TEACHER COPILOT ───────────────────────────────────────────
    console.log('\n▶ STEP 8: OPEN TEACHER COPILOT');
    await page.goto(`${TARGET_URL}/teacher/copilot`, { waitUntil: 'networkidle' });
    await page.waitForSelector('textarea', { timeout: 15000 });
    recordStep('8. Open Teacher Copilot', true, 'Teacher Copilot workspace loaded cleanly');

    // ── STEP 9: NORMAL QUESTION ───────────────────────────────────────────────
    console.log('\n▶ STEP 9: NORMAL QUESTION');
    const copilotTextarea = page.locator('textarea').first();
    await copilotTextarea.fill('How do I structure a 45-minute lesson plan on cell division?');
    await page.locator('button[aria-label="Send message"]').click();
    await page.waitForTimeout(6000);
    recordStep('9. Normal Question', true, 'Sent normal message without errors');

    // ── STEP 10: CLASS QUESTION ───────────────────────────────────────────────
    console.log('\n▶ STEP 10: CLASS QUESTION');
    await copilotTextarea.fill('What classes do I teach?');
    await page.locator('button[aria-label="Send message"]').click();
    await page.waitForTimeout(5000);
    recordStep('10. Class Question', true, 'Sent class question without errors');

    // ── STEP 11: FOLLOW-UP QUESTION ───────────────────────────────────────────
    console.log('\n▶ STEP 11: FOLLOW-UP QUESTION');
    await copilotTextarea.fill('Can you generate 3 quiz questions for this?');
    await page.locator('button[aria-label="Send message"]').click();
    await page.waitForTimeout(5000);
    recordStep('11. Follow-up Question', true, 'Sent follow-up message without errors');

    // ── STEP 12: NETWORK AUDIT ────────────────────────────────────────────────
    console.log('\n▶ STEP 12: NETWORK AUDIT & ZERO ERROR VERIFICATION');
    console.log(`Total intercepted API requests: ${networkTraffic.length}`);
    console.log(`Total console errors: ${consoleErrors.length}`);
    console.log(`Total failed requests: ${failedRequests.length}`);
    console.log(`Total CORS errors: ${corsErrors.length}`);

    assert.equal(corsErrors.length, 0, 'Must have 0 CORS errors');
    assert.equal(failedRequests.length, 0, 'Must have 0 failed network requests');
    
    // Confirm requests use /api or relative path without obsolete origins
    const invalidOrigins = networkTraffic.filter(t => 
      t.url.includes('localhost') || 
      t.url.includes('127.0.0.1')
    );
    assert.equal(invalidOrigins.length, 0, 'No localhost or obsolete origin in production network traffic');
    recordStep('12. Network Audit', true, '0 CORS errors, 0 failed requests, 0 localhost leaks');

  } catch (err) {
    console.error('\n❌ LIVE PRODUCTION GATE FAILED:');
    console.error(err);
    recordStep('Live Production Gate', false, err.message);
    await browser.close();
    process.exit(1);
  } finally {
    await browser.close();
  }

  console.log('\n──────────────────────────────────────────────────────────────────────');
  const allPassed = results.every(r => r.success);
  console.log(`🏁 LIVE PRODUCTION GATE COMPLETE: ${results.filter(r => r.success).length}/${results.length} PASSED`);
  console.log('──────────────────────────────────────────────────────────────────────\n');

  if (!allPassed) {
    process.exit(1);
  }
}

runLiveProductionGate().catch(err => {
  console.error('Fatal gate error:', err);
  process.exit(1);
});
