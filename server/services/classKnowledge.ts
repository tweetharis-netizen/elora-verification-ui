import { db } from '../database.js';
import { canUserAccessClass } from './classroomAuth.js';

export interface ClassKnowledgeDocument {
  file_name?: string;
  filename?: string;
  extracted_text: string;
}

export async function getAuthorizedClassKnowledge(
  userId: string,
  role: string,
  classId: string | undefined
): Promise<ClassKnowledgeDocument[]> {
  if (!classId || !(await canUserAccessClass(userId, role, classId))) return [];
  try {
    return await db.prepare(
      "SELECT COALESCE(file_name, filename, 'Untitled') AS filename, COALESCE(filename, file_name, 'Untitled') AS file_name, COALESCE(extracted_text, content, '') AS extracted_text FROM class_knowledge WHERE class_id = ?"
    ).all(classId) as ClassKnowledgeDocument[];
  } catch (error) {
    console.warn('[classKnowledge] Knowledge lookup failed closed:', error instanceof Error ? error.message : 'Unknown error');
    return [];
  }
}

export async function buildClassKnowledgePrompt(
  userId: string,
  role: string,
  classId: string | undefined
): Promise<string> {
  try {
    const docs = await getAuthorizedClassKnowledge(userId, role, classId);
    if (!docs || docs.length === 0) return '';
    const header = role === 'student'
      ? "\n\n<KNOWLEDGE_BASE>\nThe following syllabus and course materials have been provided by the teacher for this class. Rely strictly on these documents to answer the student's questions regarding class rules, schedules, and materials:\n"
      : "\n\n<KNOWLEDGE_BASE>\nThe following uploaded syllabus/documents are available for this class:\n";
    return (
      header +
      docs
        .map(
          (d) =>
            `--- DOCUMENT: ${d.file_name || d.filename || 'Untitled'} ---\n${d.extracted_text.slice(0, 15000)}`
        )
        .join('\n\n') +
      '\n</KNOWLEDGE_BASE>'
    );
  } catch (err) {
    console.warn('[classKnowledge] Knowledge base context injection skipped:', err);
    return '';
  }
}
