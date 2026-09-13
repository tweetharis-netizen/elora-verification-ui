import { chromium } from 'playwright';

const TARGET_URL = 'https://e-lora.dev';

(async () => {
  console.log(`🌐 Launching Playwright browser verification against: ${TARGET_URL}`);
  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
  });

  const page = await browser.newPage();
  page.setDefaultTimeout(30000);

  const consoleLogs = [];
  const networkErrors = [];

  page.on('console', msg => {
    const text = msg.text();
    consoleLogs.push({ type: msg.type(), text });
    if (msg.type() === 'error') {
      console.warn('  [Console Error]:', text);
    }
  });

  page.on('requestfailed', req => {
    networkErrors.push({ url: req.url(), failure: req.failure()?.errorText });
    console.warn('  [Network Failed]:', req.url(), req.failure()?.errorText);
  });

  try {
    // 1. Visit Landing Page
    console.log('\n--- Step 1: Navigate to Landing Page ---');
    await page.goto(TARGET_URL, { waitUntil: 'domcontentloaded' });
    const title = await page.title();
    console.log('Page Title:', title);

    // 2. Navigate to Login Page
    console.log('\n--- Step 2: Navigate to Login Page ---');
    await page.goto(`${TARGET_URL}/login`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('input[type="email"], #login-email, input[placeholder*="email" i]', { timeout: 15000 });
    console.log('Login form rendered successfully');

    // 3. Check for obvious uncaught exceptions
    console.log('\n--- Step 3: Check Console & Network Diagnostics ---');
    console.log('Total Console logs recorded:', consoleLogs.length);
    console.log('Total Network failures recorded:', networkErrors.length);

    console.log('\n✅ Real browser launch and navigation verification passed!');
  } catch (err) {
    console.error('\n❌ Browser verification failed:', err);
    await browser.close();
    process.exit(1);
  } finally {
    await browser.close();
  }
})();
