export interface WebSearchResult {
  source: string;
  snippet: string;
  url: string;
}

/**
 * Validates and sanitizes the search query to ensure it doesn't contain obvious PII
 * or extremely long strings.
 */
function sanitizeQuery(query: string): string {
  if (!query) return '';
  // Basic sanitization: limit length
  let sanitized = query.trim().substring(0, 150);
  
  // Remove potential PII patterns (very naive implementation for safety)
  // e.g. emails, phone numbers, ID numbers
  sanitized = sanitized.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g, '[EMAIL]');
  sanitized = sanitized.replace(/\b\d{8,10}\b/g, '[ID]');

  return sanitized;
}

/**
 * Performs a web research search.
 * Currently implemented as a mock/stub that simulates fetching from a web API
 * (e.g. MOE, official curriculum sites, trusted references).
 */
export async function performWebResearch(query: string): Promise<WebSearchResult[]> {
  const sanitizedQuery = sanitizeQuery(query);
  
  if (!sanitizedQuery) {
    return [];
  }

  // Log usage metadata (no PII)
  console.info('[web-research]', JSON.stringify({
    event: 'web_search_called',
    queryLength: sanitizedQuery.length,
    timestamp: new Date().toISOString()
  }));

  // Simulate API delay
  await new Promise((resolve) => setTimeout(resolve, 500));

  // Mock results based on query content
  if (sanitizedQuery.toLowerCase().includes('moe')) {
    return [
      {
        source: 'MOE Singapore',
        snippet: 'The Ministry of Education (MOE) formulates and implements policies on education structure and curriculum. Recent guidance emphasizes holistic development and the safe, responsible use of AI in classrooms to enhance learning.',
        url: 'https://www.moe.gov.sg/education'
      },
      {
        source: 'Educational Tech Guidelines',
        snippet: 'Official guidelines state that AI should be used as a "co-pilot" for teachers and students, maintaining human oversight in grading and assessment.',
        url: 'https://www.moe.gov.sg/edtech'
      }
    ];
  }

  if (sanitizedQuery.toLowerCase().includes('photosynthesis')) {
    return [
      {
        source: 'Science Daily',
        snippet: 'Photosynthesis is a process used by plants and other organisms to convert light energy into chemical energy that, through cellular respiration, can later be released to fuel the organism\'s activities.',
        url: 'https://www.sciencedaily.com/terms/photosynthesis.htm'
      }
    ];
  }

  // Generic fallback results
  return [
    {
      source: 'Educational Encyclopedia',
      snippet: `Search results for "${sanitizedQuery}" indicate that this topic is widely discussed in educational literature. It focuses on core curriculum principles and pedagogical best practices.`,
      url: 'https://example-education-encyclopedia.org/search'
    },
    {
      source: 'Curriculum Standards Board',
      snippet: `General standards related to "${sanitizedQuery}" emphasize critical thinking, appropriate technology integration, and age-appropriate content.`,
      url: 'https://example-standards-board.org/guidelines'
    }
  ];
}
