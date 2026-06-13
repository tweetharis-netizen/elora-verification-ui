import 'dotenv/config';

console.log('--- Elora Copilot API Key Diagnostics ---');
console.log(`GEMINI_API_KEY: ${process.env.GEMINI_API_KEY ? '✅ Configured' : '❌ Missing'}`);
console.log(`OPENROUTER_API_KEY: ${process.env.OPENROUTER_API_KEY ? '✅ Configured' : '❌ Missing'}`);
console.log(`GROQ_API_KEY: ${process.env.GROQ_API_KEY ? '✅ Configured' : '❌ Missing'}`);
console.log(`COHERE_API_KEY: ${process.env.COHERE_API_KEY ? '✅ Configured' : '❌ Missing'}`);

if (!process.env.GEMINI_API_KEY && !process.env.OPENROUTER_API_KEY && !process.env.GROQ_API_KEY && !process.env.COHERE_API_KEY) {
  console.log('\n🚨 CONCLUSION: All API keys are missing. The Copilot is intentionally intercepting queries and returning the safe Fallback message because it has no brain to connect to.');
  console.log('💡 FIX: Add your API keys to the .env file (or Vercel Environment Variables) and restart the server.');
} else {
  console.log('\n✅ CONCLUSION: At least one API key is present. Copilot should be able to route requests.');
}
