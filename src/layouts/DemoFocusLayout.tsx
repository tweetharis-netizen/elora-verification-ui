import React, { useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from '../components/layout/Sidebar';
import { DashboardHeader } from '../components/DashboardHeader';
import { EloraRole } from '../config/navigation';

export default function DemoFocusLayout() {
  const { pathname } = useLocation();
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const isStudent = pathname.includes('/student');
  const isTeacher = pathname.includes('/teacher');
  const isParent = pathname.includes('/parent');

  const role: EloraRole = isParent ? 'parent' : isTeacher ? 'teacher' : 'student';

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
    <div className="flex h-screen min-h-screen overflow-hidden bg-[var(--elora-surface-main)] font-sans">
      <style>{`
        .demo-sidebar-wrapper nav a {
          pointer-events: none;
          opacity: 0.8;
        }
      `}</style>
      
      {/* ── SIDEBAR ── */}
      <div className="hidden md:block demo-sidebar-wrapper">
        <Sidebar
          role={role}
          isSidebarOpen={isSidebarOpen}
          setIsSidebarOpen={setIsSidebarOpen}
          isMobileMenuOpen={isMobileMenuOpen}
          setIsMobileMenuOpen={setIsMobileMenuOpen}
          isDemo={true}
          logout={() => {}}
          userName={userName}
        />
      </div>

      {/* ── MAIN CONTENT AREA ── */}
      <main className={`flex-1 flex flex-col min-h-0 overflow-hidden ${bgClass}`}>
        <DashboardHeader
          role={role}
          displayName={userName}
          roleLabel={roleLabel}
          avatarInitials={avatarInitials}
          searchPlaceholder={searchPlaceholder}
          onMobileMenuToggle={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
          notificationsNode={viewSwitcher}
        />

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto min-h-0 relative z-0">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
