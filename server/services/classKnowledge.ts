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
