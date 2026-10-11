import { db as mockDb } from '../db.js';
import { sqliteDb, DEMO_USER_IDS } from '../database.js';

export interface ClassInsight {
  classId: string;
  name: string;
  avgScore?: number;
  missingCount?: number;
  isWeakest?: boolean;
}

function computeIsWeakest(insights: ClassInsight[]): ClassInsight[] {
  const classesWithScore = insights.filter(i => typeof i.avgScore === 'number');
  if (classesWithScore.length > 0) {
    let weakest = classesWithScore[0];
    for (let i = 1; i < classesWithScore.length; i++) {
      if (classesWithScore[i].avgScore! < weakest.avgScore!) {
        weakest = classesWithScore[i];
      } else if (classesWithScore[i].avgScore === weakest.avgScore!) {
        if ((classesWithScore[i].missingCount || 0) > (weakest.missingCount || 0)) {
          weakest = classesWithScore[i];
        }
      }
    }
    const targetId = weakest.classId;
    return insights.map(i => ({
      ...i,
      isWeakest: i.classId === targetId
    }));
  }
  return insights.map(i => ({ ...i, isWeakest: false }));
}

export const getTeacherClassInsights = async (teacherId: string): Promise<ClassInsight[]> => {
  const isDemo = DEMO_USER_IDS.has(teacherId);
  const now = new Date();

  if (isDemo) {
    const classes = mockDb.classes.filter(c => c.teacherId === teacherId);
    const insights: ClassInsight[] = classes.map(c => {
      const classAssignments = mockDb.assignments.filter(a => a.classroomId === c.id);
      
      let totalAccuracy = 0;
      let validAttemptCount = 0;
      let overdueWithoutSubmissionsCount = 0;

      for (const assignment of classAssignments) {
        const dueDate = new Date(assignment.dueDate);
        const attempts = mockDb.assignmentAttempts.filter(a => a.assignmentId === assignment.id);
        
        // Count assignment as "missing/overdue" if past due date and 0 submitted attempts overall
        if (dueDate < now && attempts.filter(a => a.status === 'submitted').length === 0) {
            overdueWithoutSubmissionsCount++;
        }

        for (const attempt of attempts) {
          if (attempt.bestAttemptId) {
            const session = mockDb.gameSessions.find(gs => gs.id === attempt.bestAttemptId);
            if (session && typeof session.accuracy === 'number') {
              totalAccuracy += session.accuracy;
              validAttemptCount++;
            }
          }
        }
      }

      const avgScore = validAttemptCount > 0 ? Math.round(totalAccuracy / validAttemptCount) : undefined;
      return {
        classId: c.id,
        name: c.name,
        avgScore,
        missingCount: overdueWithoutSubmissionsCount
      };
    });
    return computeIsWeakest(insights);
  } else {
    const classRows = await sqliteDb.prepare(`SELECT id, name FROM classes WHERE teacher_id = ?`).all(teacherId) as any[];
    const insights: ClassInsight[] = await Promise.all(classRows.map(async c => {
          const classAssignments = await sqliteDb.prepare(`SELECT id, due_date as dueDate FROM assignments WHERE class_id = ?`).all(c.id) as any[];
          
          let totalAccuracy = 0;
          let validAttemptCount = 0;
          let overdueWithoutSubmissionsCount = 0;

          for (const assignment of classAssignments) {
            const dueDate = new Date(assignment.dueDate);
            const submittedCount = (await sqliteDb.prepare(`SELECT COUNT(*) as count FROM assignment_attempts WHERE assignment_id = ? AND status = 'submitted'`).get(assignment.id) as any).count;
            
            if (dueDate < now && submittedCount === 0) {
              overdueWithoutSubmissionsCount++;
            }

            const attempts = await sqliteDb.prepare(`SELECT best_session_id FROM assignment_attempts WHERE assignment_id = ? AND best_session_id IS NOT NULL`).all(assignment.id) as any[];
            for (const attempt of attempts) {
              const session = await sqliteDb.prepare(`SELECT accuracy FROM game_sessions WHERE id = ? AND score_verified = TRUE`).get(attempt.best_session_id) as any;
              if (session && typeof session.accuracy === 'number') {
                 totalAccuracy += session.accuracy;
                 validAttemptCount++;
              }
            }
          }

          const avgScore = validAttemptCount > 0 ? Math.round(totalAccuracy / validAttemptCount) : undefined;
          return {
            classId: c.id,
            name: c.name,
            avgScore,
            missingCount: overdueWithoutSubmissionsCount
          };
        }));
    return computeIsWeakest(insights);
  }
};

export const getStudentClassInsights = async (studentId: string): Promise<ClassInsight[]> => {
  const isDemo = DEMO_USER_IDS.has(studentId);
  const now = new Date();

  if (isDemo) {
    const enrollments = mockDb.enrollments.filter(e => e.studentId === studentId && e.status === 'active');
    const classIds = new Set(enrollments.map(e => e.classroomId));
    const classes = mockDb.classes.filter(c => classIds.has(c.id));
    
    const insights: ClassInsight[] = classes.map(c => {
      const classAssignments = mockDb.assignments.filter(a => a.classroomId === c.id);
      
      let totalAccuracy = 0;
      let validAttemptCount = 0;
      let missingCount = 0;

      for (const assignment of classAssignments) {
        const dueDate = new Date(assignment.dueDate);
        const attempt = mockDb.assignmentAttempts.find(a => a.assignmentId === assignment.id && a.studentId === studentId);
        
        if (dueDate < now && (!attempt || attempt.status !== 'submitted')) {
          missingCount++;
        }

        if (attempt && attempt.bestAttemptId) {
          const session = mockDb.gameSessions.find(gs => gs.id === attempt.bestAttemptId);
          if (session && typeof session.accuracy === 'number') {
            totalAccuracy += session.accuracy;
            validAttemptCount++;
          }
        }
      }
      
      const avgScore = validAttemptCount > 0 ? Math.round(totalAccuracy / validAttemptCount) : undefined;
      return {
        classId: c.id,
        name: c.name,
        avgScore,
        missingCount
      };
    });
    return computeIsWeakest(insights);
  } else {
    const classRows = await sqliteDb.prepare(`
      SELECT c.id, c.name 
      FROM classes c
      JOIN enrollments e ON c.id = e.class_id
      WHERE e.student_id = ? AND e.status = 'active'
    `).all(studentId) as any[];

    const insights: ClassInsight[] = await Promise.all(classRows.map(async c => {
          const classAssignments = await sqliteDb.prepare(`SELECT id, due_date as dueDate FROM assignments WHERE class_id = ?`).all(c.id) as any[];
          
          let totalAccuracy = 0;
          let validAttemptCount = 0;
          let missingCount = 0;

          for (const assignment of classAssignments) {
            const dueDate = new Date(assignment.dueDate);
            const attempt = await sqliteDb.prepare(`SELECT status, best_session_id FROM assignment_attempts WHERE assignment_id = ? AND student_id = ?`).get(assignment.id, studentId) as any;
            
            if (dueDate < now && (!attempt || attempt.status !== 'submitted')) {
              missingCount++;
            }

            if (attempt && attempt.best_session_id) {
              const session = await sqliteDb.prepare(`SELECT accuracy FROM game_sessions WHERE id = ? AND score_verified = TRUE`).get(attempt.best_session_id) as any;
              if (session && typeof session.accuracy === 'number') {
                totalAccuracy += session.accuracy;
                validAttemptCount++;
              }
            }
          }
          const avgScore = validAttemptCount > 0 ? Math.round(totalAccuracy / validAttemptCount) : undefined;
          return {
            classId: c.id,
            name: c.name,
            avgScore,
            missingCount
          };
        }));
    return computeIsWeakest(insights);
  }
};

export const getParentClassInsights = async (parentId: string): Promise<ClassInsight[]> => {
  const isDemo = DEMO_USER_IDS.has(parentId);
  
  let childIds: string[] = [];
  if (isDemo) {
    const parent = mockDb.users.find(u => u.id === parentId && u.role === 'parent');
    if (parent && parent.childrenIds) {
      childIds = parent.childrenIds;
    }
  } else {
    const rows = await sqliteDb.prepare(`SELECT child_id FROM parent_children WHERE parent_id = ?`).all(parentId) as any[];
    childIds = rows.map(r => r.child_id);
  }

  // Aggregate insights for all children
  const allInsights: ClassInsight[] = [];
  const classMap = new Map<string, ClassInsight>();

  for (const childId of childIds) {
    const childInsights = await getStudentClassInsights(childId);
    for (const insight of childInsights) {
      // If multiple children share a class, average the averages or keep separate?
      // Simplest is to keep them separate with a disambiguated name if needed, but let's just aggregate by classId.
      if (!classMap.has(insight.classId)) {
        classMap.set(insight.classId, { ...insight, _childCount: 1, _totalAvg: insight.avgScore || 0 } as any);
      } else {
        const existing = classMap.get(insight.classId)! as any;
        existing._childCount++;
        if (insight.avgScore !== undefined) {
          existing._totalAvg += insight.avgScore;
        }
        if (insight.missingCount !== undefined) {
          existing.missingCount = (existing.missingCount || 0) + insight.missingCount;
        }
      }
    }
  }

  const finalInsights = Array.from(classMap.values()).map(ci => {
    const count = (ci as any)._childCount;
    const totalAvg = (ci as any)._totalAvg;
    const avgScore = totalAvg > 0 ? Math.round(totalAvg / count) : undefined;
    return {
      classId: ci.classId,
      name: ci.name,
      avgScore,
      missingCount: ci.missingCount
    };
  });

  return computeIsWeakest(finalInsights);
};
