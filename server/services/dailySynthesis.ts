import { supabase } from '../supabase.js';
import { callModel } from '../llm/eloraLlmClient.js';
import { randomUUID } from 'crypto';

export async function generateDailySynthesis(studentId: string): Promise<string> {
    // 1. Fetch recent chat logs
    const { data: chatLogs, error: chatError } = await supabase
        .from('chat_messages')
        .select('role, content, created_at')
        .eq('user_id', studentId)
        .order('created_at', { ascending: false })
        .limit(20);

    if (chatError) {
        console.error('[dailySynthesis] Error fetching chat logs:', chatError);
    }

    // 2. Fetch submission scores
    const { data: submissions, error: subError } = await supabase
        .from('submissions')
        .select('score, feedback, status, created_at')
        .eq('student_id', studentId)
        .order('created_at', { ascending: false })
        .limit(10);

    if (subError) {
        console.error('[dailySynthesis] Error fetching submissions:', subError);
    }

    // 3. Construct prompt
    const chatContext = chatLogs ? chatLogs.map(log => `[${log.role}] ${log.content}`).join('\n') : 'No recent chat logs.';
    const subContext = submissions ? submissions.map(sub => `Score: ${sub.score}, Feedback: ${sub.feedback}`).join('\n') : 'No recent submissions.';

    const prompt = `Act as an expert educational strategist. Synthesize the student's recent activities into a concise daily progress summary.
Student ID: ${studentId}

Recent Chat Logs:
${chatContext}

Recent Submission Scores and Feedback (including Code Grading Metrics):
${subContext}

Analyze the data and provide a unified daily summary covering:
- Strengths
- Growth areas
- Actionable next steps

Format the output strictly as a concise Markdown summary.`;

    const summaryContent = await callModel({
        agentName: 'daily-synthesis',
        messages: [{ role: 'user', content: prompt }],
        complexity: 'reasoning',
        temperature: 0.3
    });

    // 4. Save/upsert to daily_synthesis
    const synthesisId = randomUUID();
    const { error: upsertError } = await supabase
        .from('daily_synthesis')
        .upsert({
            id: synthesisId,
            student_id: studentId,
            summary_content: summaryContent,
        }, { onConflict: 'id' });

    if (upsertError) {
        console.error('[dailySynthesis] Error persisting synthesis:', upsertError);
        throw new Error(`Failed to save synthesis: ${upsertError.message}`);
    }

    return summaryContent;
}
