import { chromium } from 'playwright';

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  
  page.on('console', msg => {
    console.log(`[${msg.type()}] ${msg.text()}`);
  });
  
  page.on('pageerror', exception => {
    console.log(`[pageerror] ${exception}`);
  });
  
  try {
    await page.goto('http://localhost:3000', { waitUntil: 'networkidle', timeout: 10000 });
  } catch (e) {
    console.log('Timeout or error:', e);
  }
  
  await browser.close();
})();
