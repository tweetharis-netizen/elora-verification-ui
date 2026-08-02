const GITHUB_API_BASE = 'https://api.github.com';

const getAuthHeaders = (customHeader?: Record<string, string>) => {
  const token = process.env.GITHUB_TOKEN || process.env.GITHUB_PAT;
  if (!token) {
    console.warn('[githubService] Warning: GITHUB_TOKEN or GITHUB_PAT is not set. Some endpoints may fail or be rate limited.');
  }

  const headers: Record<string, string> = {
    'Accept': 'application/vnd.github.v3+json',
    'X-GitHub-Api-Version': '2022-11-28',
    ...customHeader
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  return headers;
};

export async function fetchRepositoryFile(owner: string, repo: string, path: string, ref?: string) {
  let url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/contents/${path}`;
  if (ref) {
    url += `?ref=${encodeURIComponent(ref)}`;
  }

  const response = await fetch(url, {
    headers: getAuthHeaders()
  });

  if (!response.ok) {
    if (response.status === 404) {
      throw new Error(`File not found: ${path} in ${owner}/${repo}`);
    }
    const errorBody = await response.text();
    throw new Error(`GitHub API error (${response.status}): ${errorBody}`);
  }

  const data = await response.json();
  
  if (Array.isArray(data)) {
    throw new Error('Requested path is a directory, not a file.');
  }
  
  if (data.type === 'file' && data.content) {
    const content = Buffer.from(data.content, data.encoding === 'base64' ? 'base64' : 'utf-8').toString('utf-8');
    return { ...data, decodedContent: content };
  }

  return data;
}

export async function fetchPullRequestDiff(owner: string, repo: string, pullNumber: number) {
  const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/pulls/${pullNumber}`;
  
  const response = await fetch(url, {
    headers: getAuthHeaders({ 'Accept': 'application/vnd.github.v3.diff' })
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`Failed to fetch PR diff (${response.status}): ${errorBody}`);
  }

  return await response.text();
}

export async function listRepositoryIssues(owner: string, repo: string) {
  const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/issues?state=open`;
  
  const response = await fetch(url, {
    headers: getAuthHeaders()
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`Failed to list issues (${response.status}): ${errorBody}`);
  }

  return await response.json();
}
