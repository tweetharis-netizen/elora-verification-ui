import { LLMProvider, LLMRequest, LLMResponse } from "../models/LLMClient";

export class MockProvider implements LLMProvider {
  name: string;

  constructor(name: string) {
    this.name = name;
  }

  async generateCompletion(request: LLMRequest): Promise<LLMResponse> {
    // In a real implementation, this would call the actual provider API (e.g. Google Vertex API for Gemini)
    // Here we'll return a mock response for now

    // Simulate network latency
    await new Promise(resolve => setTimeout(resolve, 50));

    return {
      content: `Mocked response from ${this.name} for tier: ${request.tier}`,
      modelUsed: this.name,
      latencyMs: 0 // Will be set by the LLMClient
    };
  }
}
