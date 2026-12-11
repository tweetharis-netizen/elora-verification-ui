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
        <p className="text-[#FDFBF5]/85">
          <span className="font-semibold text-[#FDFBF5]">Preview Workspace</span>
          <span className="mx-1.5 text-[#FDFBF5]/40" aria-hidden="true">
            ·
          </span>
          <span className="text-[#FDFBF5]/75">Working isn&apos;t saved in preview mode.</span>
        </p>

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
            Save progress — Sign up free →
          </Link>
        </div>
      </div>
    </div>
  );
};

export default DemoBanner;
