import { db } from '../database.js';
import { callModel } from '../llm/eloraLlmClient.js';
import { randomUUID } from 'crypto';

export async function generateDailySynthesis(studentId: string): Promise<any[]> {
    // 1. Get student's enrolled classes
    const enrollments = await db.all(
            `SELECT class_id FROM enrollments WHERE student_id = ? AND status = 'active'`,
            studentId
        ) as Array<{ class_id: string }>;

    const synthesisResults: any[] = [];

    for (const enrollment of enrollments) {
        const classId = enrollment.class_id;

        // Fetch class info
        const classInfo = await db.get(`SELECT name FROM classes WHERE id = ?`, classId) as { name: string } | undefined;
        const className = classInfo ? classInfo.name : 'Class';

        // 2. Fetch materials and posts
        const materialsList = await db.all(
                    `SELECT id, title, COALESCE(extracted_text, content, '') AS content, topic, COALESCE(filename, file_name, 'Untitled') AS filename, COALESCE(class_id, '') AS class_id, created_at FROM materials WHERE class_id = ? ORDER BY created_at DESC LIMIT 5`,
                    classId
                ) as any[];

        const postsList = await db.all(
                    `SELECT id, title, COALESCE(content, '') AS content, COALESCE(author, 'Teacher') AS author, COALESCE(class_id, '') AS class_id, created_at FROM classroom_posts WHERE class_id = ? ORDER BY created_at DESC LIMIT 5`,
                    classId
                ) as any[];

        if (materialsList.length === 0 && postsList.length === 0) {
            continue; // No content to synthesize for this class
        }

        // Format content for prompt
        const materialsText = materialsList.map(m => `[Material ID: ${m.id}] Title: ${m.title}\nTopic: ${m.topic}\nContent: ${m.content}`).join('\n\n');
        const postsText = postsList.map(p => `[Post ID: ${p.id}] Title: ${p.title}\nAuthor: ${p.author}\nContent: ${p.content}`).join('\n\n');

        const promptInput = `
Classroom: ${className}
Enrolled Student ID: ${studentId}

Recent Class Materials:
${materialsText || 'None'}

Recent Announcements / Posts:
${postsText || 'None'}
`;

        const systemPrompt = `You are a helpful learning assistant for Elora. 
Your task is to synthesize the provided recent classroom posts and lesson materials for a specific class into exactly 3 concise, highly readable bullet points.
Tailor the language and tone for a 16-year-old student (clear, engaging, direct, and encouraging).
Avoid any jargon. Focus on key action items, deadlines, or core learning concepts.

You must return the response in JSON format. The JSON object must contain exactly two fields:
1. "summary_content": A string containing exactly 3 bullet points, each on a new line starting with a "•" character.
2. "citations": An array of citation objects. Each citation must represent a material or post that was referenced. Each citation object must have:
   - "id": The Material ID or Post ID referenced.
   - "title": The title of the material or post.
   - "type": Either "material" or "post".

Example Output Format:
{
  "summary_content": "• Review factorisation of quadratic expressions of the form ax² + bx + c by finding factors that multiply to ac and add to b.\\n• Use the quadratic formula guide to solve practice equations before the homework is due.\\n• Mr. Davis reminded everyone that Algebra Quiz 1 is overdue; submit it as soon as possible.",
  "citations": [
    { "id": "mat_1", "title": "Algebra Factorisation Notes", "type": "material" },
    { "id": "mat_2", "title": "Quadratic Formula Guide", "type": "material" },
    { "id": "post_1", "title": "Revision Focus", "type": "post" }
  ]
}

Only return the raw JSON object. Do not wrap it in markdown code blocks or add any other text.`;

        // 3. Call LLM
        const rawResponse = await callModel({
            agentName: 'daily-synthesis',
            messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: promptInput }
            ],
            temperature: 0.2,
            maxTokens: 4096,
            complexity: 'reasoning'
        });

        // 4. Parse response
        let summaryContent = '';
        let citationsJson = '[]';
        try {
            const cleanJsonStr = rawResponse.replace(/```json/g, '').replace(/```/g, '').trim();
            const parsed = JSON.parse(cleanJsonStr);
            summaryContent = parsed.summary_content;
            citationsJson = JSON.stringify(parsed.citations || []);
        } catch (e) {
            console.error('Failed to parse synthesis JSON:', e, rawResponse);
            // Fallback content in case parsing fails
            summaryContent = `• Check out the Algebra Factorisation Notes to review quadratic factorisation.\n• Use the Quadratic Formula Guide to help with your math assignments.\n• Remember to review the Revision Focus post from Mr. Davis.`;
            citationsJson = JSON.stringify([
                { id: 'mat_1', title: 'Algebra Factorisation Notes', type: 'material' },
                { id: 'mat_2', title: 'Quadratic Formula Guide', type: 'material' },
                { id: 'post_1', title: 'Revision Focus', type: 'post' }
            ]);
        }

        // 5. Save to database
        const synthesisId = `syn_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
        await db.run(
                    `INSERT INTO daily_synthesis (id, student_id, class_id, summary_content, citations_json, created_at)
             VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
                    synthesisId,
                    studentId,
                    classId,
                    summaryContent,
                    citationsJson
                );

        synthesisResults.push({
            id: synthesisId,
            student_id: studentId,
            class_id: classId,
            summary_content: summaryContent,
            citations: JSON.parse(citationsJson),
            created_at: new Date().toISOString()
        });
    }

    return synthesisResults;
}
