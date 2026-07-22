export class LocalSemanticRouter {
  public isReady = true;

  public readonly localResponses: Record<string, string> = {
    nav_gradebook: "To view your grades, click on the **Assignments** tab in your dashboard, then select **Completed** to see your full scorecard and feedback.",
    faq_support: "If you need technical support, are having trouble logging in, or need a password reset, please contact your teacher directly or email support@elora.com."
  };

  async init() {
    console.log('✅ Lightweight Regex Semantic Router initialized (0MB RAM).');
  }

  async determineRoute(query: string): Promise<string> {
    const normalized = query.toLowerCase();

    // Regex patterns for intent matching
    const gradebookRegex = /(where.*score|where.*grade|my.*score|my.*grade|score.*card|assessment.*report)/i;
    const supportRegex = /(help.*login|password.*reset|how.*submit|bug.*report)/i;

    if (gradebookRegex.test(normalized)) return 'nav_gradebook';
    if (supportRegex.test(normalized)) return 'faq_support';

    return 'escalate_llm';
  }
}
export const semanticRouter = new LocalSemanticRouter();
