import { db } from '../db.js';
import { sqliteDb, DEMO_USER_IDS } from '../database.js';

/**
 * Validates that the requesting student_id is actively enrolled in the targeted class_id.
 * Throws an Error if not enrolled.
 */
export async function validateStudentEnrollment(studentId: string, classId: string): Promise<void> {
  const isDemo = process.env.NODE_ENV !== 'production' && (DEMO_USER_IDS.has(studentId) || studentId.startsWith('student_') || studentId === 'student-123');
  
  if (isDemo) {
    const enrolled = db.enrollments.some(e =>
      e.studentId === studentId &&
      (e.classroomId === classId || 
       (classId === 'demo-class-1' && e.classroomId === '1') || 
       (classId === '1' && e.classroomId === 'demo-class-1')) &&
      e.status === 'active'
    ) || (studentId === 'student_1' && (classId === '1' || classId === 'demo-class-1'));
    
    if (!enrolled) {
      throw new Error(`Access Denied: Student ${studentId} is not actively enrolled in class ${classId}`);
    }
  } else {
    const enrollment = await sqliteDb.prepare(`
      SELECT 1 FROM enrollments 
      WHERE student_id = ? AND class_id = ? AND status = 'active'
    `).get(studentId, classId);
    
    if (!enrollment) {
      throw new Error(`Access Denied: Student ${studentId} is not actively enrolled in class ${classId}`);
    }
  }
}

/**
 * Scans the classroom announcement feed for recent posts.
 */
export async function fetch_recent_classroom_posts(studentId: string, classId: string, query?: string): Promise<any[]> {
  await validateStudentEnrollment(studentId, classId);
  
  const isDemo = process.env.NODE_ENV !== 'production' && (DEMO_USER_IDS.has(studentId) || studentId.startsWith('student_') || studentId === 'student-123');
  const targetClassId = classId === 'demo-class-1' ? '1' : classId;
  
  if (isDemo) {
    let posts = db.classroomPosts.filter(p => p.classId === targetClassId);
    if (query) {
      const q = query.toLowerCase();
      posts = posts.filter(p => p.title.toLowerCase().includes(q) || p.content.toLowerCase().includes(q));
    }
    return posts;
  } else {
    let sql = `SELECT id, COALESCE(class_id, '') AS class_id, title, COALESCE(content, '') AS content, COALESCE(author, 'Teacher') AS author, created_at FROM classroom_posts WHERE class_id = ?`;
    const params: any[] = [targetClassId];
    if (query) {
      sql += ` AND (title LIKE ? OR content LIKE ?)`;
      params.push(`%${query}%`, `%${query}%`);
    }
    sql += ` ORDER BY created_at DESC LIMIT 10`;
    return await sqliteDb.prepare(sql).all(...params);
  }
}

/**
 * Scans uploaded notes, files, and summaries attached to a class.
 */
export async function fetch_lesson_materials(studentId: string, classId: string, topic?: string): Promise<any[]> {
  await validateStudentEnrollment(studentId, classId);
  
  const isDemo = process.env.NODE_ENV !== 'production' && (DEMO_USER_IDS.has(studentId) || studentId.startsWith('student_') || studentId === 'student-123');
  const targetClassId = classId === 'demo-class-1' ? '1' : classId;
  
  if (isDemo) {
    let mats = db.materials.filter(m => m.classId === targetClassId);
    if (topic) {
      const t = topic.toLowerCase();
      mats = mats.filter(m => m.topic.toLowerCase().includes(t) || m.title.toLowerCase().includes(t) || m.content.toLowerCase().includes(t));
    }
    return mats;
  } else {
    let sql = `SELECT id, COALESCE(class_id, '') AS class_id, title, COALESCE(content, '') AS content, topic, COALESCE(filename, file_name, 'Untitled') AS filename, created_at FROM materials WHERE class_id = ?`;
    const params: any[] = [targetClassId];
    if (topic) {
      sql += ` AND (topic LIKE ? OR title LIKE ? OR content LIKE ?)`;
      params.push(`%${topic}%`, `%${topic}%`, `%${topic}%`);
    }
    sql += ` ORDER BY created_at DESC LIMIT 10`;
    return await sqliteDb.prepare(sql).all(...params);
  }
}
