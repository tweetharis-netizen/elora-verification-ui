import { llmClient } from "../skills/models/LLMClient.js";
import { MockProvider } from "../skills/providers/MockProvider.js";

async function run() {
  console.log("Setting up LLM Client...");

  // Register Mock providers mimicking our target models
  llmClient.registerProvider(new MockProvider("gemini-fast"));
  llmClient.registerProvider(new MockProvider("gemini-thinking"));
  llmClient.registerProvider(new MockProvider("mistral"));

  try {
    console.log("\nTesting fast tier routing...");
    const fastRes = await llmClient.generate({
      messages: [{ role: "user", content: "Hello" }],
      tier: "fast"
    });
    console.log(`Success: Used ${fastRes.modelUsed} in ${fastRes.latencyMs}ms`);

    console.log("\nTesting thinking tier routing...");
    const thinkRes = await llmClient.generate({
      messages: [{ role: "user", content: "Plan a lesson" }],
      tier: "thinking"
    });
    console.log(`Success: Used ${thinkRes.modelUsed} in ${thinkRes.latencyMs}ms`);

    console.log("\nTesting fallback tier routing...");
    const fallRes = await llmClient.generate({
      messages: [{ role: "user", content: "Check grammar" }],
      tier: "fallback"
    });
    console.log(`Success: Used ${fallRes.modelUsed} in ${fallRes.latencyMs}ms`);

  } catch (error) {
    console.error("Test failed:", error);
  }
}

run();
