/**
 * Local Semantic Router
 *
 * Uses a local ONNX sentence-embedding model (all-MiniLM-L6-v2) to classify
 * incoming user queries against a small set of pre-computed route vectors.
 *
 * When a query matches a known route above the similarity threshold the router
 * returns a pre-baked local answer, bypassing the cloud LLM entirely.
 * If the model is not yet ready, or no route matches, it returns 'escalate_llm'
 * so the normal pipeline continues unchanged.
 */

import type { pipeline as PipelineFn } from '@xenova/transformers';

/** Typed handle for the feature-extraction pipeline instance. */
type EmbedderPipeline = Awaited<ReturnType<typeof PipelineFn>>;

/** Shape of a single embedding output from the Xenova pipeline. */
interface EmbeddingOutput {
  data: Float32Array | number[];
}

// ── Route definitions ─────────────────────────────────────────────────────────

/** Human-readable phrases used to compute each route's centroid vector. */
const ROUTE_SEED_TEXT: Record<string, string> = {
  nav_gradebook:
    'open my grades, view assessment reports, see scorecard, check gradebook, where are my marks',
  faq_support:
    'help with login, password reset, how to submit homework, system requirements, bug report',
};

/** Minimum cosine similarity score required to activate a local route. */
const DEFAULT_THRESHOLD = 0.55;

// ── Class ─────────────────────────────────────────────────────────────────────

export class LocalSemanticRouter {
  private embedder: EmbedderPipeline | null = null;
  public isReady = false;
  private initFailed = false;

  /** Pre-computed embedding vectors for each route, keyed by route name. */
  private routes: Map<string, number[]> = new Map();

  /**
   * Static local responses served when a route matches.
   * Keyed by the same route names used in ROUTE_SEED_TEXT.
   */
  public readonly localResponses: Record<string, string> = {
    nav_gradebook:
      'To view your grades, click on the **Assignments** tab in your dashboard, then select **Completed** to see your full scorecard and feedback.',
    faq_support:
      'If you need technical support, are having trouble logging in, or need a password reset, please contact your teacher directly or email support@elora.com.',
  };

  // ── Init ──────────────────────────────────────────────────────────────────

  async init(): Promise<void> {
    if (this.isReady || this.initFailed) return;

    try {
      const { pipeline } = await import('@xenova/transformers');
      this.embedder = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2');

      for (const [key, text] of Object.entries(ROUTE_SEED_TEXT)) {
        const output = (await (this.embedder as any)(text, {
          pooling: 'mean',
          normalize: true,
        })) as EmbeddingOutput;
        this.routes.set(key, Array.from(output.data));
      }

      this.isReady = true;
      console.log('✅ Semantic Router initialized.');
    } catch (error) {
      this.initFailed = true;
      console.error(
        '[semantic-router] Init failed — all queries will escalate to the cloud LLM.',
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  // ── Cosine similarity ────────────────────────────────────────────────────

  private cosineSimilarity(a: number[], b: number[]): number {
    const dotProduct = a.reduce((sum, val, idx) => sum + val * b[idx], 0);
    const magA = Math.hypot(...a);
    const magB = Math.hypot(...b);
    return magA === 0 || magB === 0 ? 0 : dotProduct / (magA * magB);
  }

  // ── Route determination ──────────────────────────────────────────────────

  /**
   * Embeds `query` and compares it against all known route vectors.
   *
   * @returns The matched route key, or `'escalate_llm'` when no route
   *          meets the threshold or the model is not yet available.
   */
  async determineRoute(query: string, threshold = DEFAULT_THRESHOLD): Promise<string> {
    // Model not ready or permanently failed — pass through to cloud LLM.
    if (!this.isReady || !this.embedder) return 'escalate_llm';

    try {
      const output = (await (this.embedder as any)(query, {
        pooling: 'mean',
        normalize: true,
      })) as EmbeddingOutput;
      const queryVector = Array.from(output.data) as number[];

      let bestRoute = 'escalate_llm';
      let highestScore = -1;

      for (const [route, vector] of this.routes.entries()) {
        const score = this.cosineSimilarity(queryVector, vector);
        if (score > highestScore) {
          highestScore = score;
          bestRoute = route;
        }
      }

      return highestScore >= threshold ? bestRoute : 'escalate_llm';
    } catch {
      return 'escalate_llm';
    }
  }
}

// Singleton — shared across all requests in the long-running Node process.
export const semanticRouter = new LocalSemanticRouter();
