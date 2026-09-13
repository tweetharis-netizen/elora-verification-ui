/**
 * scripts/qa/wait-for-render-deploy.mjs
 *
 * Polls Render and e-lora.dev until the new deployment is live.
 */

async function checkDeployment() {
  try {
    // Check 1: CORS allowed headers on Render
    const res = await fetch('https://elora-shbe.onrender.com/api/classes', {
      method: 'OPTIONS',
      headers: {
        'Origin': 'https://e-lora.dev',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'Content-Type, x-user-email'
      }
    });

    const allowHeaders = (res.headers.get('access-control-allow-headers') || '').toLowerCase();
    const hasCorsFix = allowHeaders.includes('x-user-email');

    // Check 2: HTML bundle on e-lora.dev
    const htmlRes = await fetch('https://e-lora.dev');
    const html = await htmlRes.text();
    const isNewBundle = !html.includes('index-BiqHJwhp.js');

    return {
      hasCorsFix,
      isNewBundle,
      allowHeaders,
      htmlStatus: htmlRes.status
    };
  } catch (err) {
    return { error: err.message };
  }
}

async function main() {
  console.log('Waiting for Render deployment of commit d17f4d3...');
  const startTime = Date.now();
  const maxWait = 10 * 60 * 1000; // 10 minutes

  while (Date.now() - startTime < maxWait) {
    const status = await checkDeployment();
    const elapsed = Math.round((Date.now() - startTime) / 1000);
    console.log(`[+${elapsed}s] CORS fix live: ${status.hasCorsFix} | New bundle on e-lora.dev: ${status.isNewBundle}`);

    if (status.hasCorsFix && status.isNewBundle) {
      console.log('\n🎉 Render deployment is LIVE with commit d17f4d3!');
      process.exit(0);
    }

    await new Promise(r => setTimeout(r, 10000)); // wait 10s
  }

  console.error('Timed out waiting for Render deployment.');
  process.exit(1);
}

main().catch(console.error);
