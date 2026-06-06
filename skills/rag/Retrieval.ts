export interface SearchQuery {
  text: string;
  filters?: {
    grade?: string;
    subject?: string;
    collectionType?: "standards" | "policies" | "rubrics";
  };
}

export interface RetrievalResult {
  id: string;
  content: string;
  metadata: any;
  score: number;
}

export interface ContextInjector {
  inject(prompt: string, results: RetrievalResult[]): string;
}

export class MockVectorDB {
  private documents: RetrievalResult[] = [
    {
      id: "CCSS.MATH.CONTENT.4.NF.A.1",
      content: "Explain why a fraction a/b is equivalent to a fraction (n x a)/(n x b) by using visual fraction models...",
      metadata: { grade: "4", subject: "math", type: "standard" },
      score: 1.0
    },
    {
      id: "POLICY_GRADING",
      content: "Late work is penalized 10% per day, up to a maximum of 50%.",
      metadata: { type: "policy" },
      score: 0.95
    }
  ];

  async search(query: SearchQuery, limit: number = 3): Promise<RetrievalResult[]> {
    // In a real implementation this would perform BM25 / Vector Search.
    // For now, simple mock search:
    const results = this.documents.filter(doc => {
      if (query.filters?.collectionType === "standards" && doc.metadata.type !== "standard") return false;
      if (query.filters?.collectionType === "policies" && doc.metadata.type !== "policy") return false;
      return true;
    });

    return results.slice(0, limit);
  }
}

export class XMLContextInjector implements ContextInjector {
  inject(prompt: string, results: RetrievalResult[]): string {
    if (results.length === 0) return prompt;

    let contextString = "<retrieved_context>\n";
    for (const res of results) {
      contextString += `  <document source_id="${res.id}">\n    ${res.content}\n  </document>\n`;
    }
    contextString += "</retrieved_context>\n\n";

    return contextString + prompt;
  }
}

export const vectorDB = new MockVectorDB();
export const contextInjector = new XMLContextInjector();
