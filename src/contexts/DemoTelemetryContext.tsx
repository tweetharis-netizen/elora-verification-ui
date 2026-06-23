import React, { createContext, useContext, useState, useCallback, useMemo, useRef, ReactNode } from 'react';

interface TelemetryEvent {
  time: string;
  action: string;
}

interface DemoTelemetryContextType {
  authenticityScore: number;
  socraticInterlocks: number;
  recentEvents: TelemetryEvent[];
  demoMessageCount: number;
  triggerPasteTrap: () => void;
  incrementInterlocks: () => void;
  incrementDemoMessageCount: () => void;
}

const DemoTelemetryContext = createContext<DemoTelemetryContextType | undefined>(undefined);

export const DemoTelemetryProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [authenticityScore, setAuthenticityScore] = useState(100);
  const [socraticInterlocks, setSocraticInterlocks] = useState(0);
  const [recentEvents, setRecentEvents] = useState<TelemetryEvent[]>([]);
  const [demoMessageCount, setDemoMessageCount] = useState(0);

  const addEvent = useCallback((action: string) => {
    setRecentEvents((prev) => [
      { time: new Date().toISOString(), action },
      ...prev,
    ].slice(0, 10)); // Keep last 10 events
  }, []);

  const trapTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const triggerPasteTrap = useCallback(() => {
    if (trapTimeoutRef.current) clearTimeout(trapTimeoutRef.current);
    trapTimeoutRef.current = setTimeout(() => {
      setAuthenticityScore(12);
      addEvent('Paste Trap Triggered: Attempted shortcut intercepted.');
    }, 150);
  }, [addEvent]);

  const incrementInterlocks = useCallback(() => {
    setSocraticInterlocks((prev) => prev + 1);
    addEvent('Socratic Interlock engaged.');
  }, [addEvent]);

  const incrementDemoMessageCount = useCallback(() => {
    setDemoMessageCount((prev) => prev + 1);
  }, []);

  const value = useMemo(() => ({
    authenticityScore,
    socraticInterlocks,
    recentEvents,
    demoMessageCount,
    triggerPasteTrap,
    incrementInterlocks,
    incrementDemoMessageCount,
  }), [authenticityScore, socraticInterlocks, recentEvents, demoMessageCount, triggerPasteTrap, incrementInterlocks, incrementDemoMessageCount]);

  return (
    <DemoTelemetryContext.Provider value={value}>
      {children}
    </DemoTelemetryContext.Provider>
  );
};

export const useDemoTelemetry = (): DemoTelemetryContextType | null => {
  return useContext(DemoTelemetryContext) ?? null;
};
