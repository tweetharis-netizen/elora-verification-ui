import { supabase } from '../supabase.js';
import { callModel } from '../llm/eloraLlmClient.js';
import { randomUUID } from 'crypto';
import { EventEmitter } from 'events';

export const alertEmitter = new EventEmitter();

export async function checkAndTriggerIntervention(studentId: string): Promise<any> {
    const { data: synthesisData } = await supabase
        .from('daily_synthesis')
        .select('summary_content')
        .eq('student_id', studentId)
        .order('created_at', { ascending: false })
        .limit(3);

    const { data: submissionsData } = await supabase
        .from('submissions')
        .select('score, feedback')
        .eq('student_id', studentId)
        .order('created_at', { ascending: false })
        .limit(3);

    const synthesisContext = synthesisData?.map(s => s.summary_content).join('\n') || 'No recent synthesis.';
    const subContext = submissionsData?.map(s => `Score: ${s.score}, Feedback: ${s.feedback}`).join('\n') || 'No recent submissions.';

    const prompt = `Analyze the student's recent data to detect if they are in a struggling state or have made a major breakthrough.
Student ID: ${studentId}

Recent Synthesis Notes:
${synthesisContext}

Recent Submissions:
${subContext}

If a critical block (e.g. consistently low scores) or major breakthrough is detected, output a JSON object in this format:
{
  "shouldAlert": true,
  "alertType": "struggle" | "breakthrough",
  "message": "Detailed reason for the alert"
}
If no alert is needed, return:
{
  "shouldAlert": false
}
Return ONLY valid JSON with no markdown wrapping.`;

    try {
        const rawResponse = await callModel({
            agentName: 'teacher-intervention',
            messages: [{ role: 'user', content: prompt }],
            complexity: 'fast',
            temperature: 0.1
        });

        const cleaned = rawResponse.replace(/^\s*```json/mi, '').replace(/```\s*$/m, '').trim();
        const result = JSON.parse(cleaned);

        if (result && result.shouldAlert) {
            const alertPayload = {
                id: randomUUID(),
                student_id: studentId,
                alert_type: result.alertType || 'struggle',
                message: result.message || 'Intervention needed.',
                status: 'active',
                created_at: new Date().toISOString()
            };

            const { error } = await supabase.from('alerts').insert(alertPayload);
            
            if (error) {
                console.error('[alertService] Error persisting alert to Supabase:', error);
                throw error;
            }

            // Broadcast via SSE event emitter
            alertEmitter.emit('new_alert', alertPayload);
            return alertPayload;
        }

        return { status: 'no_alert_needed' };
    } catch (e: any) {
        console.error('[alertService] Intervention check failed:', e);
        throw e;
    }
}
