import React, { useEffect, useRef, useState } from 'react';
import { useDemo } from './DemoContext';
import { useLocation, useNavigate } from 'react-router-dom';
import { GraduationCap, BookOpen, Shield } from 'lucide-react';

const ROLE_META: { [k: string]: { label: string; icon: any; path: string } } = {
  teacher: { label: 'Teacher', icon: GraduationCap, path: '/teacher/demo' },
  student: { label: 'Student', icon: BookOpen, path: '/student/demo' },
  parent: { label: 'Parent', icon: Shield, path: '/parent/demo' },
};

export default function DemoSwitch() {
  const { demoRole, setDemoRole, isDemo } = useDemo();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  const navigate = useNavigate();
  const { pathname } = useLocation();

  // Only show switch when demo is active or we're on a demo path
  const isDemoPath = pathname.startsWith('/demo') || pathname.startsWith('/teacher/demo') || pathname.startsWith('/student/demo') || pathname.startsWith('/parent/demo');
  if (!isDemo && !isDemoPath) return null;

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!ref.current) return;
      if (!ref.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('click', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const handleSelect = (role: string) => {
    setOpen(false);
    if (role === demoRole) return;
    setDemoRole(role as any);
    const meta = ROLE_META[role];
    // Navigate to demo root for the role without reloading
    navigate(meta.path);
  };

  const Icon = demoRole ? ROLE_META[demoRole].icon : GraduationCap;

  return (
    <div className="ml-4 relative" ref={ref}>
      <button
        onClick={() => setOpen((s) => !s)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/5 border border-white/10 text-white text-sm font-medium hover:bg-white/10 transition shadow-sm"
      >
        <span className="inline-flex items-center gap-2">
          <Icon className="w-4 h-4 text-white/90" />
          <span className="hidden sm:inline">{demoRole ? ROLE_META[demoRole].label : 'Demo'}</span>
        </span>
        <svg className={`w-3 h-3 transition-transform ${open ? 'rotate-180' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-44 bg-elora-400/95 border border-white/10 rounded-md shadow-2xl py-1 z-50">
          {Object.keys(ROLE_META).map((r) => {
            const M = ROLE_META[r];
            const Active = r === demoRole;
            const ItemIcon = M.icon;
            return (
              <button
                key={r}
                onClick={() => handleSelect(r)}
                className={`w-full text-left px-3 py-2 flex items-center gap-3 text-sm ${Active ? 'bg-white/5' : 'hover:bg-white/5'}`}
              >
                <ItemIcon className="w-4 h-4 text-white/90" />
                <span className="flex-1">{M.label}</span>
                {Active && <span className="text-xs text-white/60">Active</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
