import React, { useEffect } from 'react';
import { useDemo } from './DemoContext';
import TeacherDashboardPage from '../pages/TeacherDashboardPage';
import StudentDashboardPage from '../pages/StudentDashboardPage';
import ParentDashboardPage from '../pages/ParentDashboardPage';

export default function DemoShell() {
  const { demoRole } = useDemo();

  // simple analytics stub: tag the body with demo role for visual testing
  useEffect(() => {
    document.body.setAttribute('data-demo-role', demoRole);
    return () => document.body.removeAttribute('data-demo-role');
  }, [demoRole]);

  return (
    <div className="min-h-screen bg-elora-400 selection:bg-elora-100 selection:text-white">
      {/* Render the corresponding dashboard in embedded mode to mimic real UI */}
      {demoRole === 'teacher' && <TeacherDashboardPage embeddedInShell isDemo />}
      {demoRole === 'student' && <StudentDashboardPage embeddedInShell isDemo />}
      {demoRole === 'parent' && <ParentDashboardPage embeddedInShell isDemo />}
    </div>
  );
}
