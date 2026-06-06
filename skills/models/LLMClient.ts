export type ModelTier = "fast" | "thinking" | "fallback";

export interface LLMRequest {
  messages: any[];
  schema?: any;
  tier: ModelTier;
}

export interface LLMResponse {
  content: string;
  parsedJSON?: any;
  modelUsed: string;
  latencyMs: number;
}

export interface LLMProvider {
  name: string;
  generateCompletion(request: LLMRequest): Promise<LLMResponse>;
}

export class LLMClient {
  private providers: Map<string, LLMProvider> = new Map();
  private routingPolicy: Record<ModelTier, string[]> = {
    fast: ["gemini-fast"],
    thinking: ["gemini-thinking"],
    fallback: ["mistral", "gemini-fast"], // mistral first, then fallback
  };

  registerProvider(provider: LLMProvider) {
    this.providers.set(provider.name, provider);
  }

  async generate(request: LLMRequest): Promise<LLMResponse> {
    const preferredProviders = this.routingPolicy[request.tier];
    if (!preferredProviders || preferredProviders.length === 0) {
      throw new Error(`No routing policy for tier: ${request.tier}`);
    }

    let lastError = null;

    for (const providerName of preferredProviders) {
      const provider = this.providers.get(providerName);
      if (!provider) {
        console.warn(`Provider ${providerName} not found, skipping...`);
        continue;
      }

      try {
        const start = Date.now();
        const response = await provider.generateCompletion(request);
        const end = Date.now();

        response.latencyMs = end - start;
        response.modelUsed = providerName;
        return response;
      } catch (error) {
        console.error(`Provider ${providerName} failed:`, error);
        lastError = error;
      }
    }

    throw new Error(`All providers for tier ${request.tier} failed. Last error: ${lastError}`);
  }
}

export const llmClient = new LLMClient();
