import React, { createContext, useContext, useEffect, useState } from 'react';

type DemoRole = 'teacher' | 'student' | 'parent';

type DemoContextValue = {
  demoRole: DemoRole | null;
  setDemoRole: (r: DemoRole) => void;
  isDemo: boolean;
};

const defaultValue: DemoContextValue = {
  demoRole: null,
  setDemoRole: () => {},
  isDemo: false,
};

const DemoContext = createContext<DemoContextValue>(defaultValue);

export const DemoProvider: React.FC<{ initial?: DemoRole | undefined; children: React.ReactNode }> = ({ initial, children }) => {
  const [demoRole, setDemoRoleState] = useState<DemoRole | null>(initial ?? null);
  const [isDemo, setIsDemo] = useState<boolean>(!!initial);

  useEffect(() => {
    // Resolve initial role from query / pathname / storage when not provided
    if (demoRole) {
      setIsDemo(true);
      try { sessionStorage.setItem('demoRole', demoRole); } catch {}
      return;
    }

    try {
      const qs = new URLSearchParams(window.location.search);
      const qRole = qs.get('role') as DemoRole | null;
      if (qRole) {
        setDemoRoleState(qRole);
        setIsDemo(true);
        return;
      }
    } catch (e) {
      // ignore
    }

    const path = window.location.pathname;
    if (path.startsWith('/teacher/demo')) {
      setDemoRoleState('teacher');
      setIsDemo(true);
      return;
    }
    if (path.startsWith('/student/demo')) {
      setDemoRoleState('student');
      setIsDemo(true);
      return;
    }
    if (path.startsWith('/parent/demo')) {
      setDemoRoleState('parent');
      setIsDemo(true);
      return;
    }

    // fallback to stored role
    try {
      const stored = sessionStorage.getItem('demoRole') as DemoRole | null;
      if (stored) {
        setDemoRoleState(stored);
        setIsDemo(true);
      }
    } catch (e) {
      // ignore
    }
  }, []);

  const setDemoRole = (r: DemoRole) => {
    setDemoRoleState(r);
    setIsDemo(true);
    try { sessionStorage.setItem('demoRole', r); } catch {}
  };

  return (
    <DemoContext.Provider value={{ demoRole, setDemoRole, isDemo }}>
      {children}
    </DemoContext.Provider>
  );
};

export function useDemo() {
  return useContext(DemoContext);
}

export type { DemoRole };
