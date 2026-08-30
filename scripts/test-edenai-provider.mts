import 'dotenv/config';
import http from 'http';
import {
  callEdenAi,
  getEdenAiUrl,
  normalizeEdenAiModelAndProvider,
  readEdenAiContent,
  EDENAI_DEFAULT_BASE_URL,
  EDENAI_DEFAULT_MODEL,
  EDENAI_DEFAULT_PROVIDER,
} from '../src/lib/llm/providers/edenai.js';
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
  console.log('🧪 Comprehensive Eden AI Provider & Fallback Tests');
  console.log('======================================================\n');

  // ────────────────────────────────────────────────────────────
  // Test 1: URL Normalization & Model/Provider Configuration
  // ────────────────────────────────────────────────────────────
  console.log('Test 1: URL Normalization & Model/Provider Configuration');

  delete process.env.EDENAI_BASE_URL;
  delete process.env.EDENAI_MODEL;
  delete process.env.EDENAI_PROVIDER;

  assert(getEdenAiUrl() === 'https://api.edenai.run/v3/chat/completions', 'Default Eden AI URL is https://api.edenai.run/v3/chat/completions');
  
  const defaultNorm = normalizeEdenAiModelAndProvider();
  assert(defaultNorm.model === 'google/gemma-2-9b-it', 'Default model is google/gemma-2-9b-it');
  assert(defaultNorm.provider === 'google', 'Default provider is google');
  assert(defaultNorm.modelName === 'gemma-2-9b-it', 'Default modelName is gemma-2-9b-it');

  process.env.EDENAI_BASE_URL = 'https://custom.edenai.run/v3/';
  assert(getEdenAiUrl() === 'https://custom.edenai.run/v3/chat/completions', 'Trailing slash normalized in custom EDENAI_BASE_URL');

  process.env.EDENAI_BASE_URL = '[https://markdown.edenai.run/v3](https://markdown.edenai.run/v3)';
  assert(getEdenAiUrl() === 'https://markdown.edenai.run/v3/chat/completions', 'Markdown link syntax stripped from EDENAI_BASE_URL');

  process.env.EDENAI_BASE_URL = 'https://custom.edenai.run/v3/chat/completions';
  assert(getEdenAiUrl() === 'https://custom.edenai.run/v3/chat/completions', 'Redundant /chat/completions stripped and normalized');

  // Dynamic provider & model environment configuration
  process.env.EDENAI_PROVIDER = 'cloudflare';
  process.env.EDENAI_MODEL = 'llama-3-8b-instruct';
  const cloudflareNorm = normalizeEdenAiModelAndProvider();
  assert(cloudflareNorm.model === 'cloudflare/llama-3-8b-instruct', 'Combined provider/model resolved from EDENAI_PROVIDER + EDENAI_MODEL');
  assert(cloudflareNorm.provider === 'cloudflare', 'Sub-provider correctly extracted as cloudflare');

  // Runtime explicit argument override
  const runtimeNorm = normalizeEdenAiModelAndProvider('openai/gpt-4o-mini');
  assert(runtimeNorm.model === 'openai/gpt-4o-mini', 'Runtime argument overrides environment');
  assert(runtimeNorm.provider === 'openai', 'Provider parsed from slash string');
  assert(runtimeNorm.modelName === 'gpt-4o-mini', 'Model name parsed from slash string');

  // ────────────────────────────────────────────────────────────
  // Test 2: Missing API Key Guard
  // ────────────────────────────────────────────────────────────
  console.log('\nTest 2: Missing API Key Guard');
  delete process.env.EDENAI_API_KEY;
  delete process.env.ELORA_EDENAI_API_KEY;
  delete process.env.ELORA_LLM_API_KEY;
  delete process.env.ELORA_LLM_EDENAI_API_KEY;

  try {
    await callEdenAi({
      model: 'google/gemma-2-9b-it',
      messages: [{ role: 'user', content: 'Hello' }],
    });
    assert(false, 'Should have thrown missing key error');
  } catch (err: any) {
    assert(err.message.includes('Missing EDENAI_API_KEY'), 'Throws clear missing key error when no key is configured');
  }

  // ────────────────────────────────────────────────────────────
  // Test 3: Mock HTTP Server for End-to-End Eden AI Protocol
  // ────────────────────────────────────────────────────────────
  console.log('\nTest 3: Eden AI Completion & Streaming Protocol (Local Mock Server)');

  let edenAiResponseMode:
    | 'success_openai_json'
    | 'success_aggregator_json'
    | 'success_stream'
    | 'rate_limit_429'
    | 'aggregator_fail'
    | 'server_error_500' = 'success_openai_json';
  let openrouterResponseMode: 'success_json' | 'server_error_500' = 'success_json';
  const serverPort = 9877;

  let lastCapturedEdenPayload: any = null;

  const mockServer = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      const parsedBody = body ? JSON.parse(body) : {};
      const isEdenReq = req.headers.authorization === 'Bearer test_edenai_key_123';
      const isOpenRouterReq = req.headers.authorization === 'Bearer test_openrouter_key_456';

      if (isEdenReq) {
        lastCapturedEdenPayload = parsedBody;

        if (edenAiResponseMode === 'rate_limit_429') {
          res.writeHead(429, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: { message: 'Rate limit or credits exceeded', type: 'rate_limit_error' } }));
          return;
        }

        if (edenAiResponseMode === 'server_error_500') {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: { message: 'Internal Server Error', type: 'server_error' } }));
          return;
        }

        if (edenAiResponseMode === 'aggregator_fail') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            google: {
              status: 'fail',
              error: { message: 'Google provider quota exceeded on Eden AI' },
            },
          }));
          return;
        }

        if (edenAiResponseMode === 'success_aggregator_json') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            google: {
              status: 'success',
              generated_text: 'Eden AI aggregator response from Google Gemma.',
            },
          }));
          return;
        }

        if (edenAiResponseMode === 'success_stream') {
          res.writeHead(200, {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            Connection: 'keep-alive',
          });
          res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Hello ' } }] })}\n\n`);
          res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'from ' } }] })}\n\n`);
          res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Eden AI!' } }] })}\n\n`);
          res.write('data: [DONE]\n\n');
          res.end();
          return;
        }

        // Default: success_openai_json
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          id: 'edenai-mock-1',
          choices: [
            {
              message: {
                role: 'assistant',
                content: `Eden AI response for: ${parsedBody.model || 'google/gemma-2-9b-it'}`,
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

  process.env.EDENAI_BASE_URL = `http://127.0.0.1:${serverPort}/v3`;
  process.env.EDENAI_API_KEY = 'test_edenai_key_123';
  process.env.EDENAI_MODEL = 'google/gemma-2-9b-it';
  process.env.EDENAI_PROVIDER = 'google';

  // 3a. Non-streaming OpenAI format call & Payload verification
  const jsonResult = await callEdenAi({
    model: 'google/gemma-2-9b-it',
    messages: [{ role: 'user', content: 'Test prompt' }],
  });
  assert(jsonResult.content === 'Eden AI response for: google/gemma-2-9b-it', 'Non-streaming OpenAI response format parsed correctly');
  assert(jsonResult.provider === 'edenai', 'Provider tag is edenai');
  assert(lastCapturedEdenPayload.providers === 'google', 'Request body correctly includes providers parameter');
  assert(lastCapturedEdenPayload.settings?.google === 'gemma-2-9b-it', 'Request body correctly formats settings object for aggregator');

  // 3b. Non-streaming Aggregator Map format call
  edenAiResponseMode = 'success_aggregator_json';
  const aggResult = await callEdenAi({
    model: 'google/gemma-2-9b-it',
    messages: [{ role: 'user', content: 'Aggregator prompt' }],
  });
  assert(aggResult.content === 'Eden AI aggregator response from Google Gemma.', 'Aggregator provider map response format parsed correctly');

  // 3c. Streaming call
  edenAiResponseMode = 'success_stream';
  let streamedChunks: string[] = [];
  const streamResult = await callEdenAi({
    model: 'google/gemma-2-9b-it',
    messages: [{ role: 'user', content: 'Stream prompt' }],
    onChunk: (chunk) => {
      streamedChunks.push(chunk);
    },
  });
  assert(streamResult.content === 'Hello from Eden AI!', 'Streaming chunks aggregated correctly into complete content');
  assert(streamedChunks.join('') === 'Hello from Eden AI!', 'onChunk callback invoked for each streaming delta');

  // 3d. Rate limit 429 failover tagging
  edenAiResponseMode = 'rate_limit_429';
  try {
    await callEdenAi({
      model: 'google/gemma-2-9b-it',
      messages: [{ role: 'user', content: 'Test rate limit' }],
    });
    assert(false, 'Should have thrown rate limit error');
  } catch (err: any) {
    assert(err.name === 'LLMQuotaExceededError', 'Rate limit 429 tagged with LLMQuotaExceededError for smart router fallback');
  }

  // 3e. Aggregator sub-provider fail status tagging
  edenAiResponseMode = 'aggregator_fail';
  try {
    await callEdenAi({
      model: 'google/gemma-2-9b-it',
      messages: [{ role: 'user', content: 'Test sub-provider fail' }],
    });
    assert(false, 'Should have thrown aggregator fail error');
  } catch (err: any) {
    assert(err.name === 'LLMQuotaExceededError', 'Sub-provider failure status tagged with LLMQuotaExceededError for immediate router fallback');
  }

  // ────────────────────────────────────────────────────────────
  // Test 4: Router Multi-Provider Integration & Fallback Cascading
  // ────────────────────────────────────────────────────────────
  console.log('\nTest 4: Router Multi-Provider Smart Fallback Chain');

  // 4a. Router calls Eden AI directly when provider: 'edenai' is requested
  edenAiResponseMode = 'success_openai_json';
  const routerEdenResponse = await llmRouter({
    role: 'teacher',
    useCase: 'teacher_chat',
    provider: 'edenai',
    model: 'google/gemma-2-9b-it',
    messages: [{ role: 'user', content: 'Hello teacher copilot' }],
  });
  assert(routerEdenResponse.provider === 'edenai', 'llmRouter successfully executes Eden AI as active provider');
  assert(routerEdenResponse.content.includes('Eden AI response'), 'Router receives correct generated content from Eden AI');

  // 4b. Multi-provider active fallback: Configure secondary provider (OpenRouter) on mock server
  process.env.OPENROUTER_API_KEY = 'test_openrouter_key_456';
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input: any, init?: any) => {
    let url = typeof input === 'string' ? input : input?.url || '';
    if (url.includes('openrouter.ai')) {
      url = `http://127.0.0.1:${serverPort}/v3/chat/completions`;
      return originalFetch(url, init);
    }
    return originalFetch(input, init);
  };

  // When Eden AI returns 429 rate limit, router should seamlessly cascade to OpenRouter
  edenAiResponseMode = 'rate_limit_429';
  openrouterResponseMode = 'success_json';

  const routerFallbackResponse = await llmRouter({
    role: 'teacher',
    useCase: 'teacher_chat',
    provider: 'edenai',
    messages: [{ role: 'user', content: 'Test fallback on 429' }],
  });
  assert(routerFallbackResponse.usedFallback === true, 'Router sets usedFallback: true on failover');
  assert(routerFallbackResponse.provider === 'openrouter', 'Router immediately triggers next provider (openrouter) when Eden AI hits rate limit');
  assert(routerFallbackResponse.content.includes('Fallback response from OpenRouter'), 'Router output is correctly retrieved from fallback provider');

  // 4c. Multi-provider fallback on 500 Server Error
  edenAiResponseMode = 'server_error_500';
  const router500Response = await llmRouter({
    role: 'student',
    useCase: 'student_chat',
    provider: 'edenai',
    messages: [{ role: 'user', content: 'Test fallback on 500' }],
  });
  assert(router500Response.usedFallback === true, 'Router sets usedFallback: true on 500 failover');
  assert(router500Response.provider === 'openrouter', 'Router immediately triggers next provider on Eden AI 500 server error');

  // 4d. Complete chain exhaustion throws LLMTemporarilyUnavailableError
  openrouterResponseMode = 'server_error_500';
  try {
    await llmRouter({
      role: 'student',
      useCase: 'student_chat',
      provider: 'edenai',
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

  const reviewResult = await reviewStudentCopilotReply({
    candidateReply: 'Here is a hint to help you solve 2x + 4 = 10. What happens if you subtract 4 from both sides?',
    context: {
      role: 'student',
      useCase: 'student_chat',
    },
    primaryProvider: 'edenai',
  });
  assert(reviewResult.isSafe === true, 'Student review layer successfully evaluates candidate reply');
  assert(typeof reviewResult.adjustedReply === 'string', 'Student review returns valid adjusted reply');

  // Close mock server
  await new Promise<void>((resolve) => {
    mockServer.close(() => resolve());
  });

  // Cleanup environment variables
  delete process.env.EDENAI_BASE_URL;
  delete process.env.EDENAI_API_KEY;
  delete process.env.EDENAI_MODEL;
  delete process.env.EDENAI_PROVIDER;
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
