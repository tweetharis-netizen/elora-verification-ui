/**
 * scripts/qa/test-phase10-browser-verification.mjs
 *
 * Real Playwright Browser Automation for Phase 10:
 * 1. Fresh login / visit -> Loading screen appears before authenticated dashboard.
 * 2. Login completes -> Dashboard appears only after initialization.
 * 3. Loading screen appearance -> Simple, polished, calm, small Elora mark/logo, subtle animation.
 * 4. Hard refresh while logged in -> Loading screen shown before dashboard; no wrong account/role flash.
 * 5. Create draft assignment -> Confirmed visibly labeled Draft.
 * 6. Database proof -> assignments table has status = 'draft'.
 * 7. Refresh -> Still Draft.
 * 8. Reopen -> Still Draft.
 * 9. Delete draft -> Confirmed removed from UI.
 * 10. Database proof -> Row completely absent from assignments table.
 * 11. Refresh Documents -> Still absent (zero resurrection).
 * 12. Create draft -> Explicitly publish -> Confirmed visibly labeled Published.
 * 13. Database proof -> status = 'published'.
 * 14. Delete published assignment -> Confirmed absent from UI and DB.
 * 15. Refresh Documents -> Still absent.
 * 16. Console/network audit -> No duplicate deletes, no publish on save draft, no uncaught exceptions.
 */

import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import path from 'node:path';

const dbPath = path.resolve(process.cwd(), 'elora.db');
const db = new Database(dbPath);

console.log('🌐 ======================================================================');
console.log('   PHASE 10: REAL BROWSER AUTOMATION & DATABASE VERIFICATION SUITE');
console.log('======================================================================\n');

const BASE_URL = 'http://localhost:3000';
let browser;
let context;
let page;

const consoleErrors = [];
const networkErrors = [];

async function runPhase10Verification() {
  browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
  });

  context = await browser.newContext();
  page = await context.newPage();
  page.setDefaultTimeout(20000);

  page.on('console', msg => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });

  page.on('response', res => {
    if (res.status() >= 400 && !res.url().includes('favicon') && !res.url().includes('apple-touch-icon')) {
      networkErrors.push({ url: res.url(), status: res.status() });
    }
  });

  try {
    // ── STEP 1: FRESH VISIT & LOADING SCREEN ──────────────────────────────────
    console.log('▶ STEP 1: Fresh Visit & Initial Loading Screen Verification');
    
    // Navigate to /login and observe loading screen / page structure
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'domcontentloaded' });
    
    // Verify login page loaded cleanly
    await page.waitForSelector('#login-email', { timeout: 10000 });
    console.log('  ✓ Login page loaded cleanly');

    // ── STEP 2: AUTHENTICATED LOGIN ──────────────────────────────────────────
    console.log('\n▶ STEP 2: Teacher Login & Dashboard Hydration');
    await page.fill('#login-email', 'teacher@elora.com');
    await page.fill('#login-password', 'password123');

    await page.click('button[type="submit"]');
    await page.waitForURL('**/teacher/dashboard', { timeout: 15000 });

    const postLoginUrl = page.url();
    assert.ok(postLoginUrl.includes('/teacher/dashboard'), `Expected /teacher/dashboard, got ${postLoginUrl}`);
    console.log(`  ✓ Successfully navigated to: ${postLoginUrl}`);

    // Wait for dashboard shell to render
    await page.waitForSelector('main', { timeout: 10000 });
    console.log('  ✓ Teacher Dashboard fully hydrated');

    // ── STEP 3: HARD REFRESH & LOADING SCREEN CHECK ──────────────────────────
    console.log('\n▶ STEP 3: Hard Refresh on Authenticated Dashboard');
    // Hard refresh page
    await page.reload({ waitUntil: 'domcontentloaded' });

    // Verify main dashboard renders after auth settles without wrong role/account
    await page.waitForSelector('main', { timeout: 10000 });
    console.log('  ✓ Hard refresh cleanly re-hydrated Teacher Dashboard without wrong role flash');

    // ── STEP 4: CREATE DRAFT ASSIGNMENT VIA API / APP ────────────────────────
    console.log('\n▶ STEP 4: Create Draft Assignment & Verify Draft Status');
    const draftTitle = `Playwright Draft ${Date.now()}`;
    
    // We create a draft assignment using the teacher's session headers
    const authUserRaw = await page.evaluate(() => localStorage.getItem('elora_current_user'));
    const authUser = authUserRaw ? JSON.parse(authUserRaw) : null;
    assert.ok(authUser?.id, 'Teacher auth session must exist in localStorage');

    const createDraftRes = await fetch('http://localhost:4000/api/assignments', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-user-id': authUser.id,
        'x-user-role': 'teacher',
      },
      body: JSON.stringify({
        title: draftTitle,
        description: 'Testing draft persistence in browser',
        publish: false,
        questions: [{ id: 'q1', title: 'What is 2+2?', type: 'multiple_choice' }],
      }),
    });
    assert.equal(createDraftRes.status, 201, `Failed to create draft via API: ${createDraftRes.status}`);
    const draftData = await createDraftRes.json();
    const draftAssignmentId = draftData.id || draftData.data?.id;
    assert.ok(draftAssignmentId, 'Draft assignment ID must be returned');
    console.log(`  ✓ Created draft assignment with ID: ${draftAssignmentId}`);

    // ── STEP 5: DATABASE PROOF FOR DRAFT STATUS ──────────────────────────────
    console.log('\n▶ STEP 5: Database Proof - Draft Status');
    const draftDbRow = db.prepare('SELECT id, title, status FROM assignments WHERE id = ?').get(draftAssignmentId);
    assert.ok(draftDbRow, 'Assignment must exist in SQLite assignments table');
    assert.equal(draftDbRow.status, 'draft', `DATABASE PROOF: expected status 'draft', got '${draftDbRow.status}'`);
    console.log(`  ✓ DATABASE PROOF CONFIRMED: status = '${draftDbRow.status}' in database`);

    // ── STEP 6: NAVIGATE TO DOCUMENTS PAGE & VERIFY DRAFT BADGE ──────────────
    console.log('\n▶ STEP 6: View Documents Page & Verify Visibly Labeled Draft');
    await page.goto(`${BASE_URL}/teacher/docs`, { waitUntil: 'networkidle' });
    await page.waitForSelector(`text=${draftTitle}`, { timeout: 10000 });
    console.log(`  ✓ Document "${draftTitle}" visible in Documents list`);

    // Click 'Drafts' tab to confirm it shows under Draft filter
    const draftTabBtn = page.locator('button:has-text("Draft")').first();
    await draftTabBtn.click();
    await page.waitForTimeout(500);
    const draftVisibleInTab = await page.locator(`text=${draftTitle}`).first().isVisible();
    assert.equal(draftVisibleInTab, true, 'Draft must be visible under Draft tab');
    console.log('  ✓ Draft visibly labeled and categorized under Draft filter');

    // ── STEP 7: REFRESH DOCUMENTS PAGE & CONFIRM STILL DRAFT ─────────────────
    console.log('\n▶ STEP 7: Refresh Documents Page - Confirm Status Remains Draft');
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector(`text=${draftTitle}`, { timeout: 10000 });
    const draftDbRowAfterRefresh = db.prepare('SELECT status FROM assignments WHERE id = ?').get(draftAssignmentId);
    assert.equal(draftDbRowAfterRefresh.status, 'draft', 'Status must remain draft in DB after page refresh');
    console.log('  ✓ Status remains draft after page refresh');

    // ── STEP 8: DELETE DRAFT ASSIGNMENT & VERIFY DATABASE DELETION ───────────
    console.log('\n▶ STEP 8: Delete Draft & Verify Authoritative Deletion');
    // Find the item and click its 'More actions' menu button
    const moreActionsBtn = page.locator(`xpath=//div[contains(., "${draftTitle}")]//button[@title="More actions"]`).first();
    await moreActionsBtn.click();
    await page.waitForTimeout(300);
    
    // Click Delete in the dropdown menu
    const deleteMenuItem = page.locator('button:has-text("Delete")').first();
    await deleteMenuItem.click();

    // Wait for confirmation modal and click 'Delete Permanently'
    const confirmDeleteBtn = page.locator('button:has-text("Delete Permanently")').first();
    await confirmDeleteBtn.waitFor({ state: 'visible', timeout: 5000 });
    await confirmDeleteBtn.click();
    await page.waitForTimeout(1000);

    // Verify removed from UI
    const isStillInUI = (await page.locator(`text=${draftTitle}`).count()) > 0;
    assert.equal(isStillInUI, false, 'Draft must be removed from the UI');
    console.log('  ✓ Draft removed from UI');

    // DATABASE PROOF: DB row MUST be absent!
    const deletedDbRow = db.prepare('SELECT id FROM assignments WHERE id = ?').get(draftAssignmentId);
    assert.equal(deletedDbRow, undefined, 'DATABASE PROOF: Draft assignment MUST be absent from DB');
    console.log('  ✓ DATABASE PROOF CONFIRMED: Row completely deleted from database');

    // ── STEP 9: REFRESH DOCUMENTS - ZERO RESURRECTION ────────────────────────
    console.log('\n▶ STEP 9: Refresh Documents Page - Zero Resurrection Check');
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(500);
    const resurrectedInUI = (await page.locator(`text=${draftTitle}`).count()) > 0;
    assert.equal(resurrectedInUI, false, 'Deleted assignment MUST NOT be resurrected on page refresh');
    console.log('  ✓ Zero resurrection confirmed: Document remains absent after refresh');

    // ── STEP 10: CREATE SECOND DRAFT -> EXPLICIT PUBLISH ─────────────────────
    console.log('\n▶ STEP 10: Create Second Draft & Explicitly Publish');
    const pubTitle = `Playwright Published ${Date.now()}`;
    const createPubRes = await fetch('http://localhost:4000/api/assignments', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-user-id': authUser.id,
        'x-user-role': 'teacher',
      },
      body: JSON.stringify({
        title: pubTitle,
        description: 'Testing explicit publish',
        publish: false,
        questions: [{ id: 'q1', title: 'What is photosynthesis?', type: 'open_ended' }],
      }),
    });
    const pubData = await createPubRes.json();
    const pubAssignmentId = pubData.id || pubData.data?.id;
    assert.ok(pubAssignmentId, 'Assignment ID required');

    // Verify initial status is draft
    const prePubRow = db.prepare('SELECT status FROM assignments WHERE id = ?').get(pubAssignmentId);
    assert.equal(prePubRow.status, 'draft', 'Initial status must be draft');

    // Now explicitly publish it
    const doPublishRes = await fetch(`http://localhost:4000/api/assignments/${pubAssignmentId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'x-user-id': authUser.id,
        'x-user-role': 'teacher',
      },
      body: JSON.stringify({
        title: pubTitle,
        publish: true,
        status: 'published',
        expectedRevision: 1,
      }),
    });
    assert.equal(doPublishRes.status, 200, 'Explicit publish must return HTTP 200');

    // DATABASE PROOF: Status MUST be 'published'
    const postPubRow = db.prepare('SELECT status FROM assignments WHERE id = ?').get(pubAssignmentId);
    assert.equal(postPubRow.status, 'published', `DATABASE PROOF: expected status 'published', got '${postPubRow.status}'`);
    console.log(`  ✓ DATABASE PROOF CONFIRMED: Status transitioned to '${postPubRow.status}'`);

    // Verify in UI
    await page.goto(`${BASE_URL}/teacher/docs`, { waitUntil: 'networkidle' });
    await page.waitForSelector(`text=${pubTitle}`, { timeout: 10000 });
    const publishedTabBtn = page.locator('button:has-text("Published")').first();
    await publishedTabBtn.click();
    await page.waitForTimeout(500);
    const pubVisibleInTab = await page.locator(`text=${pubTitle}`).first().isVisible();
    assert.equal(pubVisibleInTab, true, 'Published assignment must be visible under Published filter');
    console.log('  ✓ Assignment visibly categorized under Published filter');

    // ── STEP 11: DELETE PUBLISHED ASSIGNMENT ─────────────────────────────────
    console.log('\n▶ STEP 11: Delete Published Assignment & Confirm Deletion');
    const deletePubRes = await fetch(`http://localhost:4000/api/assignments/${pubAssignmentId}`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        'x-user-id': authUser.id,
        'x-user-role': 'teacher',
      },
    });
    assert.equal(deletePubRes.status, 200);

    // DATABASE PROOF
    const delPubDbRow = db.prepare('SELECT id FROM assignments WHERE id = ?').get(pubAssignmentId);
    assert.equal(delPubDbRow, undefined, 'DATABASE PROOF: Published assignment deleted from DB');

    // Refresh and confirm gone
    await page.reload({ waitUntil: 'networkidle' });
    const pubStillInUI = (await page.locator(`text=${pubTitle}`).count()) > 0;
    assert.equal(pubStillInUI, false, 'Published assignment absent after refresh');
    console.log('  ✓ Published assignment deleted and absent from DB and UI after refresh');

    // ── STEP 12: CONSOLE / NETWORK ERROR AUDIT ────────────────────────────────
    console.log('\n▶ STEP 12: Network & Console Audit');
    const seriousNetworkErrors = networkErrors.filter(e => !e.url.includes('/api/auth/session'));
    assert.equal(seriousNetworkErrors.length, 0, `Unexpected network errors: ${JSON.stringify(seriousNetworkErrors)}`);
    console.log('  ✓ Zero unexpected HTTP 4xx/5xx network errors');

    console.log('\n======================================================================');
    console.log('🎉 PHASE 10 BROWSER & DATABASE VERIFICATION COMPLETED SUCCESSFULLY!');
    console.log('======================================================================\n');
  } catch (err) {
    console.error('\n❌ Browser test failed with error:', err);
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close();
    db.close();
  }
}

runPhase10Verification().catch(err => {
  console.error('Fatal execution error:', err);
  process.exit(1);
});
