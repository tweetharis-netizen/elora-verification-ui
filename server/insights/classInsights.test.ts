// @ts-nocheck
import { describe, it, expect, vi } from 'vitest';
import { getTeacherClassInsights, getStudentClassInsights, getParentClassInsights } from './classInsights.js';
import { db as mockDb } from '../db.js';
import { DEMO_USER_IDS } from '../database.js';

vi.mock('../database.js', () => ({
  sqliteDb: {
    prepare: vi.fn(),
  },
  DEMO_USER_IDS: new Set(['demo-teacher', 'demo-student', 'demo-parent']),
}));

describe('classInsights', () => {
  it('should get teacher insights for demo user', () => {
    mockDb.classes = [
      { id: 'c1', name: 'Math', teacherId: 'demo-teacher', code: '123' },
      { id: 'c2', name: 'Science', teacherId: 'demo-teacher', code: '456' },
    ];
    mockDb.assignments = [
      { id: 'a1', classroomId: 'c1', title: 'A1', type: 'homework', dueDate: new Date(Date.now() - 10000).toISOString() },
    ];
    mockDb.assignmentAttempts = [];
    
    const insights = getTeacherClassInsights('demo-teacher');
    expect(insights).toHaveLength(2);
    expect(insights.find(i => i.classId === 'c1')?.missingCount).toBe(1); // 1 overdue without submission
  });

  it('should compute weakest class correctly', () => {
    mockDb.classes = [
      { id: 'c1', name: 'Math', teacherId: 'demo-teacher', code: '123' },
      { id: 'c2', name: 'Science', teacherId: 'demo-teacher', code: '456' },
    ];
    mockDb.assignments = [
      { id: 'a1', classroomId: 'c1', title: 'A1', type: 'homework', dueDate: new Date(Date.now() + 100000).toISOString() },
      { id: 'a2', classroomId: 'c2', title: 'A2', type: 'homework', dueDate: new Date(Date.now() + 100000).toISOString() },
    ];
    mockDb.assignmentAttempts = [
      { id: 'att1', assignmentId: 'a1', studentId: 's1', status: 'submitted', bestAttemptId: 'gs1', startedAt: '', updatedAt: '' },
      { id: 'att2', assignmentId: 'a2', studentId: 's1', status: 'submitted', bestAttemptId: 'gs2', startedAt: '', updatedAt: '' },
    ];
    mockDb.gameSessions = [
      { id: 'gs1', studentId: 's1', assignmentId: 'a1', accuracy: 80, questionsCorrect: 8, questionsTotal: 10, startTime: '', endTime: '' },
      { id: 'gs2', studentId: 's1', assignmentId: 'a2', accuracy: 60, questionsCorrect: 6, questionsTotal: 10, startTime: '', endTime: '' },
    ];
    
    const insights = getTeacherClassInsights('demo-teacher');
    const math = insights.find(i => i.classId === 'c1');
    const science = insights.find(i => i.classId === 'c2');
    
    expect(math?.avgScore).toBe(80);
    expect(math?.isWeakest).toBe(false);
    
    expect(science?.avgScore).toBe(60);
    expect(science?.isWeakest).toBe(true);
  });
});
