import 'dotenv/config';
import http from 'http';
import { callPlugsky, getPlugskyUrl, normalizePlugskyModel, PLUGSKY_DEFAULT_BASE_URL, PLUGSKY_DEFAULT_MODEL } from '../src/lib/llm/providers/plugsky.js';
import { llmRouter, LLMTemporarilyUnavailableError } from '../src/lib/llm/router.js';
import { reviewStudentCopilotReply } from '../src/lib/llm/studentReview.js';

let passed = 0;
let failed = 0;

function assert(condition: boolean, message: string) {
  if (condition) {
    console.log(`  ✅ ${message}`);
    passed++;
  } else {
    console.error(`  ❌ FAIL: ${message}`);
    failed++;
  }
}

async function runTests() {
  console.log('\n======================================================');
  console.log('🧪 Comprehensive Plugsky AI Provider & Fallback Tests');
  console.log('======================================================\n');

  // ────────────────────────────────────────────────────────────
  // Test 1: URL Normalization & Model Config
  // ────────────────────────────────────────────────────────────
  console.log('Test 1: URL Normalization & Model Configuration');
  
  delete process.env.PLUGSKY_BASE_URL;
  delete process.env.PLUGSKY_MODEL;
  assert(getPlugskyUrl() === 'https://api.plugsky.com/v1/chat/completions', 'Default Plugsky URL is correctly resolved');
  assert(normalizePlugskyModel() === 'plugsky-pro', 'Default Plugsky model is plugsky-pro');

  process.env.PLUGSKY_BASE_URL = 'https://custom.plugsky.com/v1/';
  assert(getPlugskyUrl() === 'https://custom.plugsky.com/v1/chat/completions', 'Trailing slash normalized in custom PLUGSKY_BASE_URL');

  process.env.PLUGSKY_BASE_URL = '[https://markdown.plugsky.com/v1](https://markdown.plugsky.com/v1)';
  assert(getPlugskyUrl() === 'https://markdown.plugsky.com/v1/chat/completions', 'Markdown link syntax stripped from PLUGSKY_BASE_URL');

  process.env.PLUGSKY_BASE_URL = 'https://custom.plugsky.com/v1/chat/completions';
  assert(getPlugskyUrl() === 'https://custom.plugsky.com/v1/chat/completions', 'Redundant /chat/completions stripped and normalized');

  process.env.PLUGSKY_MODEL = 'plugsky-turbo';
  assert(normalizePlugskyModel() === 'plugsky-turbo', 'PLUGSKY_MODEL env override respected');
  assert(normalizePlugskyModel('plugsky-custom-3') === 'plugsky-custom-3', 'Explicit runtime model argument overrides env');

  // ────────────────────────────────────────────────────────────
  // Test 2: Missing API Key Guard
  // ────────────────────────────────────────────────────────────
  console.log('\nTest 2: Missing API Key Guard');
  delete process.env.PLUGSKY_API_KEY;
  delete process.env.ELORA_PLUGSKY_API_KEY;
  delete process.env.ELORA_LLM_API_KEY;
  delete process.env.ELORA_LLM_PLUGSKY_API_KEY;

  try {
    await callPlugsky({
      model: 'plugsky-pro',
      messages: [{ role: 'user', content: 'Hello' }],
    });
    assert(false, 'Should have thrown missing key error');
  } catch (err: any) {
    assert(err.message.includes('Missing PLUGSKY_API_KEY'), 'Throws clear missing key error when no key is set');
  }

  // ────────────────────────────────────────────────────────────
  // Test 3: Mock HTTP Server for End-to-End Plugsky Protocol & Fallback
  // ────────────────────────────────────────────────────────────
  console.log('\nTest 3: Plugsky Completion & Streaming Protocol (Local Mock Server)');

  let plugskyResponseMode: 'success_json' | 'success_stream' | 'rate_limit_429' | 'server_error_500' | 'timeout' = 'success_json';
  let openrouterResponseMode: 'success_json' | 'server_error_500' = 'success_json';
  const serverPort = 9876;

  const mockServer = http.createServer((req, res) => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      const parsedBody = body ? JSON.parse(body) : {};
      const isPlugskyReq = req.headers.authorization === 'Bearer test_plugsky_key_123';
      const isOpenRouterReq = req.headers.authorization === 'Bearer test_openrouter_key_456';

      if (isPlugskyReq) {
        if (plugskyResponseMode === 'timeout') {
          return;
        }

        if (plugskyResponseMode === 'rate_limit_429') {
          res.writeHead(429, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: { message: 'Rate limit exceeded: TPM threshold reached', type: 'rate_limit_error' } }));
          return;
        }

        if (plugskyResponseMode === 'server_error_500') {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: { message: 'Internal Server Error', type: 'server_error' } }));
          return;
        }

        if (plugskyResponseMode === 'success_stream') {
          res.writeHead(200, {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            'Connection': 'keep-alive',
          });
          res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Hello ' } }] })}\n\n`);
          res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'from ' } }] })}\n\n`);
          res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Plugsky!' } }] })}\n\n`);
          res.write('data: [DONE]\n\n');
          res.end();
          return;
        }

        // Default Plugsky JSON success
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          id: 'plugsky-mock-1',
          choices: [
            {
              message: {
                role: 'assistant',
                content: `Plugsky response for: ${parsedBody.model || 'plugsky-pro'}`,
              },
            },
          ],
        }));
        return;
      }

      if (isOpenRouterReq) {
        if (openrouterResponseMode === 'server_error_500') {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'OpenRouter fallback failed' }));
          return;
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          id: 'openrouter-mock-1',
          choices: [
            {
              message: {
                role: 'assistant',
                content: 'Fallback response from OpenRouter backup provider.',
              },
            },
          ],
        }));
        return;
      }

      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Unknown route' }));
    });
  });

  await new Promise<void>((resolve) => {
    mockServer.listen(serverPort, () => resolve());
  });

  process.env.PLUGSKY_BASE_URL = `http://127.0.0.1:${serverPort}/v1`;
  process.env.PLUGSKY_API_KEY = 'test_plugsky_key_123';

  // 3a. Non-streaming call
  const jsonResult = await callPlugsky({
    model: 'plugsky-pro',
    messages: [{ role: 'user', content: 'Test prompt' }],
  });
  assert(jsonResult.content === 'Plugsky response for: plugsky-pro', 'Non-streaming response parsed correctly');
  assert(jsonResult.provider === 'plugsky', 'Provider tag is plugsky');

  // 3b. Streaming call
  plugskyResponseMode = 'success_stream';
  let streamedChunks: string[] = [];
  const streamResult = await callPlugsky({
    model: 'plugsky-pro',
    messages: [{ role: 'user', content: 'Stream prompt' }],
    onChunk: (chunk) => {
      streamedChunks.push(chunk);
    },
  });
  assert(streamResult.content === 'Hello from Plugsky!', 'Streaming chunks aggregated correctly into complete content');
  assert(streamedChunks.join('') === 'Hello from Plugsky!', 'onChunk callback invoked for each chunk');

  // 3c. Rate limit 429 failover tagging
  plugskyResponseMode = 'rate_limit_429';
  try {
    await callPlugsky({
      model: 'plugsky-pro',
      messages: [{ role: 'user', content: 'Test' }],
    });
    assert(false, 'Should have thrown rate limit error');
  } catch (err: any) {
    assert(err.name === 'LLMQuotaExceededError', 'Rate limit 429 tagged with LLMQuotaExceededError for smart router fallback');
  }

  // ────────────────────────────────────────────────────────────
  // Test 4: Router Multi-Provider Integration & Fallback Cascading
  // ────────────────────────────────────────────────────────────
  console.log('\nTest 4: Router Multi-Provider Smart Fallback Chain');

  // 4a. Router calls Plugsky directly when provider: 'plugsky' is requested
  plugskyResponseMode = 'success_json';
  const routerPlugskyResponse = await llmRouter({
    role: 'teacher',
    useCase: 'teacher_chat',
    provider: 'plugsky',
    model: 'plugsky-pro',
    messages: [{ role: 'user', content: 'Hello teacher copilot' }],
  });
  assert(routerPlugskyResponse.provider === 'plugsky', 'llmRouter successfully executes Plugsky as active provider');
  assert(routerPlugskyResponse.content.includes('Plugsky response'), 'Router receives correct generated content from Plugsky');

  // 4b. Multi-provider active fallback: Configure secondary provider (OpenRouter) on mock server
  process.env.OPENROUTER_API_KEY = 'test_openrouter_key_456';
  // Route OpenRouter to the same mock server port
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input: any, init?: any) => {
    let url = typeof input === 'string' ? input : input?.url || '';
    if (url.includes('openrouter.ai')) {
      url = `http://127.0.0.1:${serverPort}/v1/chat/completions`;
      return originalFetch(url, init);
    }
    return originalFetch(input, init);
  };

  // When Plugsky returns 429 rate limit, router should seamlessly cascade to OpenRouter
  plugskyResponseMode = 'rate_limit_429';
  openrouterResponseMode = 'success_json';

  const routerFallbackResponse = await llmRouter({
    role: 'teacher',
    useCase: 'teacher_chat',
    provider: 'plugsky',
    messages: [{ role: 'user', content: 'Test fallback on 429' }],
  });
  assert(routerFallbackResponse.usedFallback === true, 'Router sets usedFallback: true on failover');
  assert(routerFallbackResponse.provider === 'openrouter', 'Router immediately triggers next provider (openrouter) when Plugsky hits rate limit');
  assert(routerFallbackResponse.content.includes('Fallback response from OpenRouter'), 'Router output is correctly retrieved from fallback provider');

  // 4c. Multi-provider fallback on 500 Server Error
  plugskyResponseMode = 'server_error_500';
  const router500Response = await llmRouter({
    role: 'student',
    useCase: 'student_chat',
    provider: 'plugsky',
    messages: [{ role: 'user', content: 'Test fallback on 500' }],
  });
  assert(router500Response.usedFallback === true, 'Router sets usedFallback: true on 500 failover');
  assert(router500Response.provider === 'openrouter', 'Router immediately triggers next provider on Plugsky 500 server error');

  // 4d. Complete chain exhaustion throws LLMTemporarilyUnavailableError with complete diagnosis
  openrouterResponseMode = 'server_error_500';
  try {
    await llmRouter({
      role: 'student',
      useCase: 'student_chat',
      provider: 'plugsky',
      messages: [{ role: 'user', content: 'Test total exhaustion' }],
    });
    assert(false, 'Should have thrown LLMTemporarilyUnavailableError');
  } catch (err: any) {
    assert(err.name === 'LLMTemporarilyUnavailableError' || err instanceof LLMTemporarilyUnavailableError, 'Throws LLMTemporarilyUnavailableError when all fallback providers are exhausted');
  }

  // Restore fetch
  globalThis.fetch = originalFetch;

  // ────────────────────────────────────────────────────────────
  // Test 5: Student Copilot Review Safety Layer Integration
  // ────────────────────────────────────────────────────────────
  console.log('\nTest 5: Student Copilot Review Integration');
  
  // Test student review layer with fallback mock validation
  const reviewResult = await reviewStudentCopilotReply({
    candidateReply: 'Here is a hint to help you solve x + 2 = 5. What happens if you subtract 2 from both sides?',
    context: {
      role: 'student',
      useCase: 'student_chat',
    },
    primaryProvider: 'plugsky',
  });
  assert(reviewResult.isSafe === true, 'Student review layer successfully evaluates candidate reply');
  assert(typeof reviewResult.adjustedReply === 'string', 'Student review returns valid adjusted reply');

  // Close mock server
  await new Promise<void>((resolve) => {
    mockServer.close(() => resolve());
  });

  // Cleanup environment variables
  delete process.env.PLUGSKY_BASE_URL;
  delete process.env.PLUGSKY_API_KEY;
  delete process.env.PLUGSKY_MODEL;
  delete process.env.OPENROUTER_API_KEY;

  console.log('\n======================================================');
  console.log(`Results: ${passed} passed, ${failed} failed`);
  console.log('======================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
