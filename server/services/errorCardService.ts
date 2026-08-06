import { pool } from '../db';
import { callLlmRouter } from '../llm/eloraLlmClient';

interface IncorrectSubmissionPayload {
  userId: string;
  questionId: string;
  questionText: string;
  studentAnswer: string;
  correctAnswer: string;
  explanation?: string;
  subject: string;
  topicTag: string;
}

export async function handleIncorrectSubmission(submission: IncorrectSubmissionPayload) {
  try {
    const prompt = `You are an expert SEAB-aligned tutor. A student made an error on an assignment question.
Question: ${submission.questionText}
Student's Wrong Answer: ${submission.studentAnswer}
Correct Answer: ${submission.correctAnswer}
Explanation: ${submission.explanation || 'N/A'}

Generate a concise, high-impact error correction flashcard targeting this specific misconception. 
You MUST output valid JSON ONLY in this exact structure:
{
  "front": "A clear, focused question prompting the student on the misconception...",
  "back": "The exact conceptual correction and why the wrong answer fails...",
  "explanation": "A 2-sentence Socratic breakdown of the pitfall."
}`;

    const llmResponse = await callLlmRouter({
      messages: [{ role: 'user', content: prompt }],
      useCase: 'assignment_studio',
      userId: submission.userId,
    });

    const parsed = JSON.parse(llmResponse.content.replace(/```json|```/g, '').trim());

    const query = `
      INSERT INTO flashcards (id, user_id, front, back, subject, topic_tag, is_error_derived, source_question_id, stability, difficulty, reps, lapses, due_date)
      VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, true, $6, 1.0, 5.0, 0, 0, NOW())
      RETURNING id;
    `;

    await pool.query(query, [
      submission.userId,
      parsed.front,
      parsed.back,
      submission.subject || 'General',
      submission.topicTag || 'Core Concept',
      submission.questionId,
    ]);

    console.log(`[ErrorCardService] Successfully created error-derived FSRS card for user ${submission.userId}`);
  } catch (error) {
    console.warn('[ErrorCardService] Non-blocking background card generation failed:', error);
  }
}
