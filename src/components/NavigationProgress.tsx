// src/components/NavigationProgress.tsx
// ─────────────────────────────────────────────────────────────────────────────
// A slim, subtle progress indicator shown while a lazy route chunk is being loaded.
// Completely non-blocking, distraction-free, and visually aligned with Elora.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useEffect, useState } from 'react';
import { EloraLogo } from './EloraLogo';

/**
 * A subtle top-of-page loading bar.
 */
export const NavigationProgressBar: React.FC = () => {
  const [width, setWidth] = useState(20);

  useEffect(() => {
    const t1 = setTimeout(() => setWidth(50), 100);
    const t2 = setTimeout(() => setWidth(80), 300);
    const t3 = setTimeout(() => setWidth(95), 800);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, []);

  return (
    <div
      className="fixed top-0 left-0 right-0 z-[300] h-[2px] pointer-events-none"
      aria-hidden="true"
    >
      <div
        className="h-full transition-all duration-300 ease-out"
        style={{
          width: `${width}%`,
          background: '#a855f7',
        }}
      />
    </div>
  );
};

/**
 * Shell fallback shown while a lazy route chunk is loading.
 * Renders a clean, calm, distraction-free placeholder with subtle branding.
 */
export const RouteShellFallback: React.FC = () => (
  <>
    <NavigationProgressBar />
    <div className="fixed inset-0 z-40 flex flex-col items-center justify-center select-none bg-[#0a0514]">
      <div className="flex flex-col items-center gap-3">
        <EloraLogo className="w-8 h-8 text-purple-300/80" />
        <div className="flex items-center gap-2">
          <div className="w-3.5 h-3.5 border-2 border-white/10 border-t-purple-400 rounded-full animate-spin" />
          <span className="text-xs text-white/50 tracking-wide font-sans">Loading…</span>
        </div>
      </div>
    </div>
  </>
);

export default RouteShellFallback;
