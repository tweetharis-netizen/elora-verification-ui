import 'dotenv/config';
import { callGemini } from '../src/lib/llm/providers/gemini.js';
import { callGroq } from '../src/lib/llm/providers/groq.js';
import { callOpenRouter } from '../src/lib/llm/providers/openrouter.js';
import { callCohere } from '../src/lib/llm/providers/cohere.js';

async function runDiagnostics() {
  console.log('--- Elora LLM Providers Diagnostic Test ---');
  console.log('Testing each configured provider with the prompt: "What is 1+1?"\n');

  const testMessages = [{ role: 'user' as const, content: 'What is 1+1?' }];

  // 1. Gemini Models
  const geminiModels = [
    'gemini-1.5-flash',
    'gemini-2.0-flash',
    'gemini-2.5-flash',
    'gemini-3.5-flash',
    'gemini-flash-latest'
  ];

  for (const model of geminiModels) {
    console.log(`1. Testing Gemini (${model})...`);
    try {
      const res = await callGemini({
        model: model,
        messages: testMessages,
        temperature: 0.1,
        maxTokens: 50
      });
      console.log(`✅ SUCCESS [Gemini - ${model}]: "${res.content}"`);
    } catch (err: any) {
      console.error(`❌ FAILED [Gemini - ${model}]: ${err.message || err}`);
    }
    console.log('-------------------------------------------');
  }

  // 2. Groq
  console.log('2. Testing Groq (llama-3.3-70b-versatile)...');
  try {
    const res = await callGroq({
      model: 'llama-3.3-70b-versatile',
      messages: testMessages,
      temperature: 0.1,
      maxTokens: 50
    });
    console.log(`✅ SUCCESS [Groq]: "${res.content}"`);
  } catch (err: any) {
    console.error(`❌ FAILED [Groq]: ${err.message || err}`);
  }
  console.log('-------------------------------------------');

  // 3. OpenRouter
  console.log('3. Testing OpenRouter (openai/gpt-4.1-mini)...');
  try {
    const res = await callOpenRouter({
      model: 'openai/gpt-4.1-mini',
      messages: testMessages,
      temperature: 0.1,
      maxTokens: 50
    });
    console.log(`✅ SUCCESS [OpenRouter]: "${res.content}"`);
  } catch (err: any) {
    console.error(`❌ FAILED [OpenRouter]: ${err.message || err}`);
  }
  console.log('-------------------------------------------');

  // 4. Cohere
  console.log('4. Testing Cohere (command-r-plus)...');
  try {
    const res = await callCohere({
      model: 'command-r-plus',
      messages: testMessages,
      temperature: 0.1,
      maxTokens: 50
    });
    console.log(`✅ SUCCESS [Cohere]: "${res.content}"`);
  } catch (err: any) {
    console.error(`❌ FAILED [Cohere]: ${err.message || err}`);
  }
  console.log('-------------------------------------------');
}

runDiagnostics().catch(err => {
  console.error('Fatal diagnostic error:', err);
});
