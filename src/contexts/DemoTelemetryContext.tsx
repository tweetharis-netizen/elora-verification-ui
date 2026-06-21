import React, { createContext, useContext, useState, useCallback, ReactNode } from 'react';

interface TelemetryEvent {
  time: string;
  action: string;
}

interface DemoTelemetryContextType {
  authenticityScore: number;
  socraticInterlocks: number;
  recentEvents: TelemetryEvent[];
  triggerPasteTrap: () => void;
  incrementInterlocks: () => void;
}

const DemoTelemetryContext = createContext<DemoTelemetryContextType | undefined>(undefined);

export const DemoTelemetryProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [authenticityScore, setAuthenticityScore] = useState(100);
  const [socraticInterlocks, setSocraticInterlocks] = useState(0);
  const [recentEvents, setRecentEvents] = useState<TelemetryEvent[]>([]);

  const addEvent = useCallback((action: string) => {
    setRecentEvents((prev) => [
      { time: new Date().toISOString(), action },
      ...prev,
    ].slice(0, 10)); // Keep last 10 events
  }, []);

  const triggerPasteTrap = useCallback(() => {
    setAuthenticityScore(12);
    addEvent('Paste Trap Triggered: Attempted shortcut intercepted.');
  }, [addEvent]);

  const incrementInterlocks = useCallback(() => {
    setSocraticInterlocks((prev) => prev + 1);
    addEvent('Socratic Interlock engaged.');
  }, [addEvent]);

  return (
    <DemoTelemetryContext.Provider
      value={{
        authenticityScore,
        socraticInterlocks,
        recentEvents,
        triggerPasteTrap,
        incrementInterlocks,
      }}
    >
      {children}
    </DemoTelemetryContext.Provider>
  );
};

export const useDemoTelemetry = (): DemoTelemetryContextType => {
  const context = useContext(DemoTelemetryContext);
  if (!context) {
    throw new Error('useDemoTelemetry must be used within a DemoTelemetryProvider');
  }
  return context;
};
