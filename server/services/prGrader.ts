import { fetchPullRequestDiff } from './githubService.js';
import { callModel } from '../llm/eloraLlmClient.js';
import { supabase } from '../supabase.js';

function sanitizeJson(raw: string) {
  try {
    const cleaned = raw.replace(/^\s*```json/mi, '').replace(/```\s*$/m, '').trim();
    return JSON.parse(cleaned);
  } catch (e) {
    return { score: 75, feedback: "Error parsing LLM JSON. Raw output: " + raw };
  }
}

export async function evaluatePullRequest(
  owner: string,
  repo: string,
  pullNumber: number,
  rubric: string,
  studentId: string,
  assignmentId: string
): Promise<{ score: number; feedback: string }> {
  try {
    const diff = await fetchPullRequestDiff(owner, repo, pullNumber);

    const prompt = `Act as an expert software engineer and teacher. Evaluate the following pull request diff against the provided rubric.
Rubric:
${rubric}

Pull Request Diff:
${diff}

Return ONLY valid JSON in this exact format, with no markdown code block wrapping:
{
  "score": number, // 0-100
  "feedback": "string (markdown allowed)"
}`;

    const rawResponse = await callModel({
      agentName: 'assignment-quality',
      messages: [{ role: 'user', content: prompt }],
      complexity: 'reasoning',
      temperature: 0.2
    });

    const parsed = sanitizeJson(rawResponse);
    const score = typeof parsed.score === 'number' ? parsed.score : 0;
    const feedback = typeof parsed.feedback === 'string' ? parsed.feedback : 'No feedback provided.';
    const submissionId = `${assignmentId}_${studentId}_pr_${pullNumber}`;

    const { error } = await supabase.from('submissions').upsert({
      id: submissionId,
      assignment_id: assignmentId,
      student_id: studentId,
      content: diff,
      score: score,
      feedback: feedback,
      status: 'evaluated'
    }, { onConflict: 'id' });

    if (error) {
      console.error('[prGrader] Error persisting to Supabase:', error);
      throw new Error(`Failed to save submission: ${error.message}`);
    }

    return { score, feedback };
  } catch (error) {
    console.error('[prGrader] evaluatePullRequest failed:', error);
    throw error;
  }
}
