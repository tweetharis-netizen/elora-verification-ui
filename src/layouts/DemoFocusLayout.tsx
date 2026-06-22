import React, { useEffect } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { DashboardHeader } from '../components/DashboardHeader';
import { EloraRole } from '../config/navigation';

export default function DemoFocusLayout() {
  const { pathname } = useLocation();

  const isStudent = pathname.includes('/student');
  const isTeacher = pathname.includes('/teacher');
  const isParent = pathname.includes('/parent');

  const role: EloraRole = isParent ? 'parent' : isTeacher ? 'teacher' : 'student';

  // Force light theme attribute and styles on document root while demo is mounted
  useEffect(() => {
    const root = document.documentElement;
    const previousTheme = root.getAttribute('data-theme');
    
    root.setAttribute('data-theme', 'light');
    root.style.setProperty('--elora-bg', '#ffffff');
    root.style.setProperty('--elora-surface-main', '#ffffff');
    root.style.setProperty('--elora-surface-alt', '#f8fafc');
    root.style.setProperty('--elora-border-subtle', '#e2e8f0');
    root.style.setProperty('--elora-text-strong', '#111827');
    root.style.setProperty('--elora-text-muted', '#475569');

    return () => {
      if (previousTheme) {
        root.setAttribute('data-theme', previousTheme);
      }
    };
  }, []);

  // Enforce background colors of the real app content area
  const bgClass = isParent
    ? 'bg-[#FAF9F6]'
    : isTeacher
    ? 'bg-stone-50'
    : isStudent
    ? 'bg-[#FDFBF5]'
    : 'bg-white';

  const roleLabel = isParent ? 'PARENT' : isTeacher ? 'TEACHER' : 'STUDENT';
  const avatarInitials = isParent ? 'LU' : isTeacher ? 'TH' : 'JL';
  const userName = isParent ? 'Local User' : isTeacher ? 'Teacher Haris' : 'John Leo';
  const searchPlaceholder = isParent 
    ? "Search kids' progress..." 
    : isTeacher 
    ? "Find lesson, quiz..." 
    : "Ask Elora, find lesson...";

  const viewSwitcher = (
    <nav className="flex items-center gap-1 sm:gap-2 bg-[var(--elora-surface-alt)] p-1 rounded-xl border border-[var(--elora-border-subtle)] pointer-events-auto">
      <Link
        to="/demo/student"
        className={`px-2.5 sm:px-3 py-1 rounded-lg text-[10px] sm:text-xs font-mono font-bold tracking-wider transition-all ${
          isStudent
            ? 'bg-[var(--elora-surface-main)] text-[var(--elora-text-strong)] shadow-sm border border-[var(--elora-border-subtle)]'
            : 'text-[var(--elora-text-muted)] hover:text-[var(--elora-text-strong)]'
        }`}
      >
        STUDENT
      </Link>
      <Link
        to="/demo/teacher"
        className={`px-2.5 sm:px-3 py-1 rounded-lg text-[10px] sm:text-xs font-mono font-bold tracking-wider transition-all ${
          isTeacher
            ? 'bg-[var(--elora-surface-main)] text-[var(--elora-text-strong)] shadow-sm border border-[var(--elora-border-subtle)]'
            : 'text-[var(--elora-text-muted)] hover:text-[var(--elora-text-strong)]'
        }`}
      >
        TEACHER
      </Link>
      <Link
        to="/demo/parent"
        className={`px-2.5 sm:px-3 py-1 rounded-lg text-[10px] sm:text-xs font-mono font-bold tracking-wider transition-all ${
          isParent
            ? 'bg-[var(--elora-surface-main)] text-[var(--elora-text-strong)] shadow-sm border border-[var(--elora-border-subtle)]'
            : 'text-[var(--elora-text-muted)] hover:text-[var(--elora-text-strong)]'
        }`}
      >
        PARENT
      </Link>
    </nav>
  );

  return (
    <div className="flex flex-col h-screen min-h-screen overflow-hidden bg-[#fcfcfc] text-slate-900 font-sans relative demo-focus-root" data-theme="light">
      <style>{`
        /* Force light mode overrides for the demo focus root */
        .demo-focus-root,
        .demo-focus-root * {
          color-scheme: light !important;
        }
        /* Override specific dark selectors inside demo focus root */
        [data-theme="dark"] .demo-focus-root,
        .demo-focus-root [data-theme="dark"] {
          background-color: #fcfcfc !important;
          color: #0f172a !important;
        }
        /* Ensure any classes with hardcoded dark styles are overridden */
        [data-theme="dark"] .demo-focus-root .bg-white {
          background-color: #ffffff !important;
        }
        [data-theme="dark"] .demo-focus-root .border-slate-200 {
          border-color: #e2e8f0 !important;
        }
        [data-theme="dark"] .demo-focus-root .text-slate-600 {
          color: #475569 !important;
        }
        [data-theme="dark"] .demo-focus-root .text-slate-500 {
          color: #64748b !important;
        }
        [data-theme="dark"] .demo-focus-root .bg-[#FAFAF9] {
          background-color: #fafaf9 !important;
        }
        [data-theme="dark"] .demo-focus-root .border-neutral-200 {
          border-color: #e5e7eb !important;
        }
      `}</style>
      
      {/* ── MAIN CONTENT AREA ── */}
      <main className={`flex-1 flex flex-col min-h-0 overflow-hidden w-full ${bgClass}`}>
        <DashboardHeader
          role={role}
          displayName={userName}
          roleLabel={roleLabel}
          avatarInitials={avatarInitials}
          searchPlaceholder={searchPlaceholder}
          notificationsNode={viewSwitcher}
          isDemoMode={true}
        />

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto min-h-0 relative z-0">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
