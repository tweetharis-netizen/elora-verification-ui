import { chromium } from 'playwright';

(async () => {
  console.log('Testing Playwright launch with minimal options...');
  try {
    const browser = await chromium.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    });
    console.log('Browser launched successfully');
    const page = await browser.newPage();
    console.log('Page created successfully');
    await page.goto('http://localhost:3000', { waitUntil: 'domcontentloaded', timeout: 15000 });
    console.log('Navigated to http://localhost:3000, title:', await page.title());
    await browser.close();
    console.log('Browser closed cleanly');
  } catch (err) {
    console.error('Playwright launch error:', err);
    process.exit(1);
  }
})();
