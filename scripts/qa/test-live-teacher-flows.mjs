/**
 * scripts/qa/test-live-teacher-flows.mjs
 *
 * Runs browser on https://e-lora.dev with authenticated teacher session in localStorage.
 * Exercises:
 * 1. Classroom creation
 * 2. Copilot conversation creation
 * 3. Copilot message sending
 * 4. MemoryVault context
 */

import { chromium } from 'playwright';

async function main() {
  console.log('🚀 Launching Chromium to test authenticated flows on https://e-lora.dev');

  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });

  const context = await browser.newContext();
  const page = await context.newPage();

  page.on('console', msg => {
    console.log(`[Browser Console ${msg.type()}]: ${msg.text()}`);
  });

  page.on('pageerror', err => {
    console.error(`[Browser PageError]: ${err.message}`);
  });

  page.on('request', req => {
    const url = req.url();
    if (url.includes('/api/') || url.includes('supabase') || url.includes('render')) {
      const headers = req.headers();
      console.log(`📡 [REQ] ${req.method()} ${url} | origin: ${headers['origin']} | x-user-id: ${headers['x-user-id']} | Auth: ${headers['authorization'] ? 'present' : 'none'}`);
    }
  });

  page.on('response', async res => {
    const req = res.request();
    const url = req.url();
    if (url.includes('/api/') || url.includes('supabase') || url.includes('render')) {
      let snippet = '';
      try {
        snippet = (await res.text()).slice(0, 300);
      } catch (e) {
        snippet = `[Error reading body: ${e.message}]`;
      }
      console.log(`📥 [RES] ${res.status()} ${req.method()} ${url} | Content-Type: ${res.headers()['content-type']}`);
      if (res.status() >= 400) {
        console.log(`   🚨 Error Body: ${snippet}`);
      }
    }
  });

  page.on('requestfailed', req => {
    const failure = req.failure();
    console.error(`💥 [REQ FAILED] ${req.method()} ${req.url()} | Reason: ${failure ? failure.errorText : 'unknown'}`);
  });

  // Navigate to e-lora.dev first so we can seed localStorage on the domain
  console.log('Step 1: Navigating to https://e-lora.dev to set up teacher session...');
  await page.goto('https://e-lora.dev', { waitUntil: 'domcontentloaded' });

  // Seed localStorage as a logged-in teacher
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

  console.log('Teacher session seeded in localStorage.');

  // Step 2: Navigate to /teacher/classes
  console.log('\nStep 2: Navigating to https://e-lora.dev/teacher/classes...');
  await page.goto('https://e-lora.dev/teacher/classes', { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForTimeout(2000);

  // Attempt classroom creation
  console.log('\nStep 3: Attempting Classroom Creation...');
  const createClassBtn = page.locator('button:has-text("Create New Class")').first();
  if (await createClassBtn.isVisible()) {
    await createClassBtn.click();
    await page.waitForSelector('input[placeholder="e.g. Sec 3 Mathematics"]', { timeout: 5000 });
    await page.fill('input[placeholder="e.g. Sec 3 Mathematics"]', 'Live E2E Verification Bio');
    await page.selectOption('select', 'Biology');

    const submitBtn = page.locator('button[type="submit"]:has-text("Create Class"), button:has-text("Create Class")').last();
    console.log('Submitting Create Class form in UI...');
    await submitBtn.click();
    await page.waitForTimeout(5000);
  } else {
    console.log('Create New Class button not visible!');
  }

  // Step 4: Navigate to /teacher/copilot
  console.log('\nStep 4: Navigating to https://e-lora.dev/teacher/copilot...');
  await page.goto('https://e-lora.dev/teacher/copilot', { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForTimeout(4000);

  // Attempt sending Copilot message
  console.log('\nStep 5: Sending Copilot Message...');
  const textarea = page.locator('textarea').first();
  if (await textarea.isVisible()) {
    await textarea.fill('What classes do I teach?');
    const sendBtn = page.locator('button[aria-label="Send message"]').first();
    await sendBtn.click();
    console.log('Sent Copilot message. Waiting for response...');
    await page.waitForTimeout(8000);
  } else {
    console.log('Copilot textarea not visible!');
  }

  console.log('\nTest complete.');
  await browser.close();
}

main().catch(console.error);
