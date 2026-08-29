const apiKey =
  process.env.GROQ_API_KEY ||
  process.env.ELORA_GROQ_API_KEY ||
  process.env.ELORA_LLM_API_KEY ||
  process.env.ELORA_LLM_GROQ_API_KEY;

console.log('🔍 Groq Key Present in local process.env:', !!apiKey);

if (apiKey) {
  try {
    const res = await fetch('https://api.groq.com/openai/v1/models', {
      headers: {
        Authorization: `Bearer ${apiKey.trim()}`,
      },
    });
    console.log('Groq /openai/v1/models HTTP status:', res.status);
    const data = await res.json();
    if (data && Array.isArray(data.data)) {
      console.log('Available models count:', data.data.length);
      const modelIds = data.data.map((m: any) => m.id);
      console.log('Model IDs:', modelIds);
      console.log('Has llama-3.3-70b-versatile?', modelIds.includes('llama-3.3-70b-versatile'));
    } else {
      console.log('Response body:', JSON.stringify(data));
    }
  } catch (err: any) {
    console.error('Error fetching Groq models:', err.message);
  }
} else {
  console.log('No local GROQ_API_KEY in local shell environment.');
}
