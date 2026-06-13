export interface RagDocument {
  id: string;
  content: string;
  metadata?: Record<string, any>;
}

export interface ReRankedDocument extends RagDocument {
  relevanceScore: number;
}

/**
 * Simulates a Cross-Encoder or lightweight re-ranker (e.g., Cohere Rerank).
 * In a real environment, this would call an API like Cohere or a local HuggingFace model
 * to score each chunk against the user's prompt.
 */
export async function reRankDocuments(
  query: string,
  documents: RagDocument[],
  threshold: number = 0.7,
  maxTopK: number = 5
): Promise<ReRankedDocument[]> {
  if (documents.length === 0) return [];

  // For demonstration, we simulate scoring by keyword overlap and randomness.
  // In production, replace with: `await cohere.rerank({ query, documents: docs.map(d => d.content), model: 'rerank-english-v2.0' })`
  
  const queryWords = query.toLowerCase().split(/\s+/);
  
  const scoredDocs = documents.map(doc => {
    const contentLower = doc.content.toLowerCase();
    
    // Simple mock heuristic: overlap ratio + base confidence
    const matchCount = queryWords.filter(qw => contentLower.includes(qw)).length;
    const overlapRatio = queryWords.length > 0 ? matchCount / queryWords.length : 0;
    
    // Add base relevance so that not everything is filtered out in simple testing
    const simulatedScore = Math.min(1.0, 0.4 + (overlapRatio * 0.5) + (Math.random() * 0.2));

    return {
      ...doc,
      relevanceScore: simulatedScore
    };
  });

  // Sort descending by score
  scoredDocs.sort((a, b) => b.relevanceScore - a.relevanceScore);

  // Filter by threshold and limit to Top K
  const filtered = scoredDocs
    .filter(doc => doc.relevanceScore >= threshold)
    .slice(0, maxTopK);
    
  return filtered;
}

/**
 * Helper to build the final context string injecting Document IDs for citations.
 */
export function buildCitationContext(docs: ReRankedDocument[]): string {
  if (docs.length === 0) return '';
  return docs.map(doc => `<source id="${doc.id}">\n${doc.content}\n</source>`).join('\n\n');
}
