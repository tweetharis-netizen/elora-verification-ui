// src/components/NavigationProgress.tsx
// ─────────────────────────────────────────────────────────────────────────────
// A slim progress bar shown at the top of the page while a lazy route chunk
// is being fetched. Completely non-blocking.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useEffect, useState } from 'react';

/**
 * A subtle top-of-page loading bar.
 * Mount this as the Suspense fallback shell so users see immediate feedback
 * during lazy route chunk loading, without a full-page blocking overlay.
 */
export const NavigationProgressBar: React.FC = () => {
  const [width, setWidth] = useState(15);

  useEffect(() => {
    // Advance quickly to 80%, then slow down to simulate waiting for network
    const t1 = setTimeout(() => setWidth(40), 80);
    const t2 = setTimeout(() => setWidth(65), 250);
    const t3 = setTimeout(() => setWidth(80), 600);
    const t4 = setTimeout(() => setWidth(90), 1200);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      clearTimeout(t4);
    };
  }, []);

  return (
    <div
      className="fixed top-0 left-0 right-0 z-[300] h-[3px] pointer-events-none"
      aria-hidden="true"
    >
      <div
        className="h-full transition-all duration-300 ease-out"
        style={{
          width: `${width}%`,
          background: 'linear-gradient(90deg, #14b8a6, #8b5cf6)',
          boxShadow: '0 0 8px rgba(20, 184, 166, 0.6)',
        }}
      />
    </div>
  );
};

/**
 * Shell skeleton shown while a lazy route chunk is loading.
 * Renders a minimal but non-blank placeholder so the page never goes white.
 */
export const RouteShellFallback: React.FC = () => (
  <>
    <NavigationProgressBar />
    <div className="flex h-screen w-full overflow-hidden bg-[#0f0a1e]">
      {/* Sidebar skeleton */}
      <div className="hidden md:flex w-20 h-full flex-col border-r border-white/5 bg-white/[0.03] shrink-0">
        <div className="h-16 border-b border-white/5 flex items-center justify-center">
          <div className="w-8 h-8 rounded-lg bg-white/10 animate-pulse" />
        </div>
        <div className="flex-1 p-3 space-y-2">
          {[...Array(6)].map((_, i) => (
            <div
              key={i}
              className="h-10 rounded-xl bg-white/[0.06] animate-pulse"
              style={{ animationDelay: `${i * 60}ms` }}
            />
          ))}
        </div>
      </div>
      {/* Main content skeleton */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Header skeleton */}
        <div className="h-14 border-b border-white/5 bg-white/[0.02] flex items-center px-6 gap-4 shrink-0">
          <div className="flex-1 h-4 max-w-xs rounded-full bg-white/10 animate-pulse" />
          <div className="w-8 h-8 rounded-full bg-white/10 animate-pulse" />
        </div>
        {/* Content skeleton */}
        <div className="flex-1 p-6 space-y-6 overflow-hidden">
          <div className="h-7 w-56 rounded-lg bg-white/10 animate-pulse" />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[...Array(3)].map((_, i) => (
              <div
                key={i}
                className="h-28 rounded-2xl bg-white/[0.06] animate-pulse"
                style={{ animationDelay: `${i * 80}ms` }}
              />
            ))}
          </div>
          <div className="space-y-3">
            {[...Array(4)].map((_, i) => (
              <div
                key={i}
                className="h-14 rounded-xl bg-white/[0.04] animate-pulse"
                style={{ animationDelay: `${i * 60}ms` }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  </>
);

export default RouteShellFallback;
