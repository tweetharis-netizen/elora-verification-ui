export class StabilityQuotaExceededError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StabilityQuotaExceededError';
  }
}

export interface StabilityGenerateOptions {
  prompt: string;
  outputFormat?: 'jpeg' | 'png' | 'webp';
  aspectRatio?: '16:9' | '1:1' | '21:9' | '2:3' | '3:2' | '4:5' | '5:4' | '9:16' | '9:21';
  model?: 'core' | 'ultra';
}

export interface StabilityGenerateResult {
  imageBuffer: Buffer;
  finishReason: string;
  seed: number;
}

const getStabilityKey = (): string => {
  const apiKey = process.env.STABILITY_API_KEY;
  if (!apiKey) {
    throw new Error('[stability] Missing STABILITY_API_KEY');
  }
  return apiKey.trim();
};

export async function generateEducationalDiagram(options: StabilityGenerateOptions): Promise<StabilityGenerateResult> {
  const apiKey = getStabilityKey();
  const model = options.model || 'core';
  const url = `https://api.stability.ai/v2beta/stable-image/generate/${model}`;

  const formData = new FormData();
  formData.append('prompt', options.prompt);
  if (options.outputFormat) {
    formData.append('output_format', options.outputFormat);
  }
  if (options.aspectRatio) {
    formData.append('aspect_ratio', options.aspectRatio);
  }

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      Accept: 'application/json',
    },
    body: formData,
  });

  if (!response.ok) {
    const errorText = await response.text();
    
    if (response.status === 429 || response.status === 402 || errorText.toLowerCase().includes('rate limit') || errorText.toLowerCase().includes('insufficient credits')) {
      throw new StabilityQuotaExceededError(`[stability] Quota or rate-limit exceeded: ${errorText}`);
    }

    throw new Error(`[stability] Request failed (${response.status}): ${errorText}`);
  }

  const data = await response.json();

  if (!data.image) {
    throw new Error(`[stability] Missing image in response`);
  }

  const imageBuffer = Buffer.from(data.image, 'base64');

  return {
    imageBuffer,
    finishReason: data.finish_reason || 'SUCCESS',
    seed: data.seed || 0,
  };
}
