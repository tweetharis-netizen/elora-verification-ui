/**
 * scripts/qa/diagnostic-live-browser.mjs
 *
 * PHASE 1 DIAGNOSTIC SCRIPT:
 * Captures the exact failing browser requests on https://e-lora.dev
 */

import { chromium } from 'playwright';

const TARGET_ORIGIN = 'https://e-lora.dev';

async function main() {
  console.log('🚀 Launching Chromium to inspect:', TARGET_ORIGIN);

  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });

  const context = await browser.newContext();
  const page = await context.newPage();

  const networkLog = [];
  const consoleLog = [];
  const errorsLog = [];

  page.on('console', msg => {
    const text = `[Browser Console ${msg.type()}]: ${msg.text()}`;
    consoleLog.push(text);
    console.log(text);
  });

  page.on('pageerror', err => {
    const text = `[Browser PageError]: ${err.message}\n${err.stack}`;
    errorsLog.push(text);
    console.error(text);
  });

  page.on('request', req => {
    const headers = req.headers();
    const info = {
      timestamp: new Date().toISOString(),
      type: 'REQUEST',
      url: req.url(),
      method: req.method(),
      resourceType: req.resourceType(),
      headers: {
        authorization: !!headers['authorization'],
        authHeaderVal: headers['authorization'] ? headers['authorization'].slice(0, 20) + '...' : null,
        cookie: !!headers['cookie'],
        'x-user-id': headers['x-user-id'] || null,
        'x-user-role': headers['x-user-role'] || null,
        'content-type': headers['content-type'] || null,
      },
      postData: req.postData() ? req.postData().slice(0, 300) : null
    };
    if (req.url().includes('/api/') || req.url().includes('supabase') || req.url().includes('render')) {
      console.log(`📡 [REQ] ${info.method} ${info.url} | x-user-id: ${info.headers['x-user-id']} | Auth: ${info.headers.authorization}`);
    }
  });

  page.on('response', async res => {
    const req = res.request();
    const isTarget = req.url().includes('/api/') || req.url().includes('supabase') || req.url().includes('render');
    let bodySnippet = '';
    if (isTarget) {
      try {
        const text = await res.text();
        bodySnippet = text.slice(0, 500);
      } catch (e) {
        bodySnippet = `[Error reading body: ${e.message}]`;
      }
      console.log(`📥 [RES] ${res.status()} ${req.method()} ${req.url()} | Content-Type: ${res.headers()['content-type']}`);
      if (res.status() >= 400 || !res.ok()) {
        console.log(`   🚨 [BODY] ${bodySnippet}`);
      }
    }

    networkLog.push({
      timestamp: new Date().toISOString(),
      url: req.url(),
      method: req.method(),
      status: res.status(),
      statusText: res.statusText(),
      contentType: res.headers()['content-type'],
      bodySnippet
    });
  });

  page.on('requestfailed', req => {
    const failure = req.failure();
    const errText = `💥 [REQ FAILED] ${req.method()} ${req.url()} | Error: ${failure ? failure.errorText : 'unknown'}`;
    errorsLog.push(errText);
    console.error(errText);
  });

  try {
    // 1. Open https://e-lora.dev
    console.log('\n--- Step 1: Navigating to https://e-lora.dev/login ---');
    await page.goto(`${TARGET_ORIGIN}/login`, { waitUntil: 'networkidle', timeout: 30000 });

    // Let's inspect what's loaded on /login
    console.log('Page loaded URL:', page.url());
    const title = await page.title();
    console.log('Page title:', title);

    // 2. Log in through the REAL UI
    console.log('\n--- Step 2: Logging in via UI ---');
    await page.waitForSelector('#login-email', { timeout: 10000 });
    await page.fill('#login-email', 'teacher@elora.com');
    await page.fill('#login-password', 'password123');

    // Click submit
    await page.click('button[type="submit"]');

    // Wait for navigation or dashboard
    console.log('Waiting for navigation to dashboard...');
    await page.waitForURL('**/dashboard**', { timeout: 20000 }).catch(e => {
      console.log('Current URL after submit:', page.url());
    });

    console.log('Current URL:', page.url());

    // Wait a moment for dashboard data to load
    await page.waitForTimeout(3000);

    // 3. Go to /teacher/classes and attempt classroom creation
    console.log('\n--- Step 3: Attempting Classroom Creation ---');
    await page.goto(`${TARGET_ORIGIN}/teacher/classes`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForTimeout(2000);

    const createBtn = page.locator('button:has-text("Create New Class")').first();
    if (await createBtn.isVisible()) {
      console.log('Clicking "Create New Class"...');
      await createBtn.click();
      await page.waitForTimeout(1000);

      const input = page.locator('input[placeholder="e.g. Sec 3 Mathematics"]');
      if (await input.isVisible()) {
        await input.fill('Live Diagnostic Bio Class');
        await page.selectOption('select', 'Biology');
        const submitModal = page.locator('button[type="submit"]:has-text("Create Class"), button:has-text("Create Class")').last();
        console.log('Submitting Create Class modal...');
        await submitModal.click();
        await page.waitForTimeout(4000);
      } else {
        console.log('Modal input not visible');
      }
    } else {
      console.log('Create New Class button not visible on page');
    }

    // 4. Open Teacher Copilot
    console.log('\n--- Step 4: Opening Teacher Copilot ---');
    await page.goto(`${TARGET_ORIGIN}/teacher/copilot`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForTimeout(3000);

    // 5. Send one normal message
    console.log('\n--- Step 5: Sending Copilot Message ---');
    const textarea = page.locator('textarea').first();
    if (await textarea.isVisible()) {
      await textarea.fill('Hello Copilot, can you hear me?');
      const sendBtn = page.locator('button[aria-label="Send message"]').first();
      await sendBtn.click();
      console.log('Sent message. Waiting for response...');
      await page.waitForTimeout(6000);
    } else {
      console.log('Textarea not found on Copilot page');
    }

    console.log('\n--- Diagnostic Run Finished ---');
  } catch (err) {
    console.error('Test execution error:', err);
  } finally {
    await browser.close();
  }
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
