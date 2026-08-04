import { useLocation } from 'react-router-dom';
import { useMemo } from 'react';

/**
 * 2026 Dynamic Context Injection Hook for Elora LMS
 * Taps into the application router and active state to compute a concise view context string.
 */
export function useActiveContext(): string {
  let location: { pathname: string; search: string };
  try {
    location = useLocation();
  } catch (e) {
    location = typeof window !== 'undefined' ? window.location : { pathname: '/', search: '' };
  }

  return useMemo(() => {
    const path = location.pathname || '/';
    const searchParams = new URLSearchParams(location.search || '');

    const classId = searchParams.get('classId') || searchParams.get('class') || searchParams.get('cid');
    const assignmentId = searchParams.get('assignmentId') || searchParams.get('assignment') || searchParams.get('aid');
    const studentId = searchParams.get('studentId') || searchParams.get('student') || searchParams.get('sid');
    const topic = searchParams.get('topic');

    let viewName = 'Dashboard: Global Overview';

    if (path.includes('/teacher/copilot')) {
      viewName = 'Teacher Copilot Studio';
    } else if (path.includes('/teacher/create-assignment') || path.includes('/teacher/assignments')) {
      viewName = 'Teacher Assignment Builder';
    } else if (path.includes('/teacher/classroom')) {
      viewName = 'Teacher Classroom Hub';
    } else if (path.includes('/teacher')) {
      viewName = 'Teacher Dashboard: Global Overview';
    } else if (path.includes('/student/copilot')) {
      viewName = 'Student AI Tutor Studio';
    } else if (path.includes('/student/classroom')) {
      viewName = 'Student Learning Hub';
    } else if (path.includes('/student/game')) {
      viewName = 'Student Quest & Practice Area';
    } else if (path.includes('/student')) {
      viewName = 'Student Dashboard: Learning Overview';
    } else if (path.includes('/parent/copilot')) {
      viewName = 'Parent Support Studio';
    } else if (path.includes('/parent/classroom')) {
      viewName = 'Parent Child Progress View';
    } else if (path.includes('/parent')) {
      viewName = 'Parent Dashboard: Family Overview';
    } else if (path.includes('/assignment-studio') || path.includes('/studio')) {
      viewName = 'Assignment Studio';
    } else if (path.includes('/library')) {
      viewName = 'Curriculum & Resource Library';
    } else if (path.includes('/settings')) {
      viewName = 'Account & Workspace Settings';
    } else if (path.includes('/docs')) {
      viewName = 'Elora Platform Documentation';
    } else if (path !== '/' && path !== '') {
      const cleanPath = path.replace(/^\//, '').replace(/-/g, ' ');
      viewName = `View: ${cleanPath.charAt(0).toUpperCase() + cleanPath.slice(1)}`;
    }

    const details: string[] = [viewName];

    if (classId) {
      details.push(`Viewing Class: ${classId}`);
    }
    if (assignmentId) {
      details.push(`Active Assignment: ${assignmentId}`);
    }
    if (studentId) {
      details.push(`Target Student: ${studentId}`);
    }
    if (topic) {
      details.push(`Topic: ${topic}`);
    }

    return details.join(' | ');
  }, [location.pathname, location.search]);
}

/**
 * Helper for non-React or static utility contexts to compute current active context from window.location
 */
export function getActiveContextString(): string {
  if (typeof window === 'undefined') return 'Global Workspace';
  const path = window.location.pathname || '/';
  const searchParams = new URLSearchParams(window.location.search || '');
  const classId = searchParams.get('classId') || searchParams.get('class');
  const assignmentId = searchParams.get('assignmentId') || searchParams.get('assignment');

  let view = 'Dashboard: Global Overview';
  if (path.includes('/teacher/copilot')) view = 'Teacher Copilot Studio';
  else if (path.includes('/teacher/classroom')) view = 'Teacher Classroom Hub';
  else if (path.includes('/teacher')) view = 'Teacher Dashboard: Global Overview';
  else if (path.includes('/student/copilot')) view = 'Student AI Tutor Studio';
  else if (path.includes('/student')) view = 'Student Dashboard: Learning Overview';
  else if (path.includes('/parent/copilot')) view = 'Parent Support Studio';
  else if (path.includes('/parent')) view = 'Parent Dashboard: Family Overview';

  const parts = [view];
  if (classId) parts.push(`Viewing Class: ${classId}`);
  if (assignmentId) parts.push(`Active Assignment: ${assignmentId}`);

  return parts.join(' | ');
}
