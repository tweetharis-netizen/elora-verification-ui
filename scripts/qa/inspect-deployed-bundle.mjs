/**
 * scripts/qa/inspect-deployed-bundle.mjs
 *
 * Inspects the deployed HTML and JS bundles at https://e-lora.dev
 */

async function main() {
  console.log('Fetching https://e-lora.dev...');
  const res = await fetch('https://e-lora.dev');
  console.log('Status:', res.status);
  console.log('Server headers:');
  for (const [k, v] of res.headers.entries()) {
    console.log(`  ${k}: ${v}`);
  }

  const html = await res.text();
  console.log('\nHTML size:', html.length);
  
  const scriptRegex = /<script[^>]+src=["']([^"']+)["']/g;
  let match;
  const scriptUrls = [];
  while ((match = scriptRegex.exec(html)) !== null) {
    scriptUrls.push(match[1]);
  }

  console.log('Discovered script tags:', scriptUrls);

  for (const sUrl of scriptUrls) {
    const fullUrl = sUrl.startsWith('http') ? sUrl : `https://e-lora.dev${sUrl.startsWith('/') ? '' : '/'}${sUrl}`;
    console.log(`\nFetching bundle: ${fullUrl}`);
    const bRes = await fetch(fullUrl);
    console.log(`Status: ${bRes.status}, Content-Type: ${bRes.headers.get('content-type')}`);
    const bText = await bRes.text();
    console.log(`Bundle length: ${bText.length}`);

    // Search bundle for key patterns
    const patterns = [
      'localhost',
      '127.0.0.1',
      'elora-shbe.onrender.com',
      '/api/teacher/copilot',
      '/api/classes',
      'PRODUCTION_BACKEND_URL',
      'getApiBaseUrl',
      'Failed to fetch'
    ];

    console.log('Pattern matches in bundle:');
    for (const p of patterns) {
      const idx = bText.indexOf(p);
      if (idx !== -1) {
        console.log(`  ✓ Found "${p}" at offset ${idx}:`);
        console.log(`    Snippet: ${JSON.stringify(bText.slice(Math.max(0, idx - 40), Math.min(bText.length, idx + p.length + 80)))}`);
      } else {
        console.log(`  ✗ NOT found: "${p}"`);
      }
    }
  }
}

main().catch(console.error);
