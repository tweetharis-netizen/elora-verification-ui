// src/components/DemoBanner.tsx
import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useDemoMode } from '../hooks/useDemoMode';

const PREVIEW_ROLES = [
  { id: 'student', label: 'Student', to: '/practise' },
  { id: 'teacher', label: 'Teacher', to: '/demo/teacher' },
  { id: 'parent', label: 'Parent', to: '/demo/parent' },
] as const;

export const DemoBanner: React.FC = () => {
  const isDemo = useDemoMode();
  const { pathname } = useLocation();

  if (!isDemo) {
    return null;
  }

  const activeRole =
    pathname.startsWith('/demo/teacher') || pathname.startsWith('/teacher/demo')
      ? 'teacher'
      : pathname.startsWith('/demo/parent') || pathname.startsWith('/parent/demo')
        ? 'parent'
        : 'student';

  return (
    <div
      role="region"
      aria-label="Preview workspace banner"
      className="w-full shrink-0 bg-[#28193D] text-[#FDFBF5] border-b border-[#46315C]/60 font-sans z-40"
    >
      <div className="w-full min-h-10 px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-xs leading-snug">
        <div className="flex items-center gap-x-3 gap-y-1 min-w-0">
          <Link
            to="/"
            className="inline-flex items-center font-medium text-[#FDFBF5]/85 hover:text-[#FDFBF5] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DDB76A] rounded px-1 py-0.5"
          >
            ← Home
          </Link>
          <span className="h-3.5 w-px bg-[#FDFBF5]/20 shrink-0" aria-hidden="true" />
          <p className="text-[#FDFBF5]/80">
            Preview mode · Changes aren&apos;t saved.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <nav aria-label="Preview role switcher" className="flex items-center gap-1">
            {PREVIEW_ROLES.map((role, index) => {
              const isActive = activeRole === role.id;
              return (
                <React.Fragment key={role.id}>
                  {index > 0 && (
                    <span className="text-[#FDFBF5]/35 select-none" aria-hidden="true">
                      ·
                    </span>
                  )}
                  <Link
                    to={role.to}
                    aria-current={isActive ? 'page' : undefined}
                    className={`px-2 py-0.5 rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DDB76A] ${
                      isActive
                        ? 'bg-[#46315C] text-[#FDFBF5] font-semibold'
                        : 'text-[#FDFBF5]/75 hover:text-[#FDFBF5]'
                    }`}
                  >
                    {role.label}
                  </Link>
                </React.Fragment>
              );
            })}
          </nav>

          <span className="hidden sm:inline-block h-3.5 w-px bg-[#FDFBF5]/20" aria-hidden="true" />

          <Link
            to="/signup"
            className="inline-flex items-center font-semibold text-[#DDB76A] hover:text-[#FDFBF5] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DDB76A] rounded px-1 py-0.5"
          >
            Create free account →
          </Link>
        </div>
      </div>
    </div>
  );
};

export default DemoBanner;
