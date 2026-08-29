import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

const DEFAULT_PHRASES = [
  'Signing you in...',
  'Preparing your workspace...',
] as const;

export interface LoadingScreenProps {
  /** Optional custom message overriding the phrase cycle */
  message?: string;
}

export const LoadingScreen: React.FC<LoadingScreenProps> = ({ message }) => {
  const [phraseIndex, setPhraseIndex] = useState(0);

  useEffect(() => {
    if (message) return;

    const interval = setInterval(() => {
      setPhraseIndex((prev) => (prev + 1) % DEFAULT_PHRASES.length);
    }, 1250);

    return () => clearInterval(interval);
  }, [message]);

  const currentPhrase = message || DEFAULT_PHRASES[phraseIndex];

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center select-none"
      style={{ backgroundColor: '#0a0514' }}
      aria-label="Loading workspace"
      role="status"
    >
      {/* Subtle radial ambient highlight behind the center card */}
      <div
        className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
        aria-hidden="true"
      >
        <div
          className="w-[380px] h-[380px] rounded-full opacity-20 blur-[90px]"
          style={{
            background: 'radial-gradient(circle, rgba(20, 184, 166, 0.45) 0%, transparent 70%)',
          }}
        />
      </div>

      {/* Clean Linear/Tines style minimal card */}
      <div className="relative z-10 flex flex-col items-center gap-5 px-8 py-7 rounded-2xl border border-white/[0.08] bg-white/[0.02] shadow-[0_8px_32px_rgba(0,0,0,0.4)] backdrop-blur-xl">
        {/* Minimal thin teal spinner with subtle glow */}
        <div className="relative flex items-center justify-center w-8 h-8">
          <svg
            className="w-8 h-8 animate-spin"
            viewBox="0 0 32 32"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <circle
              cx="16"
              cy="16"
              r="13"
              stroke="rgba(255, 255, 255, 0.08)"
              strokeWidth="2.5"
            />
            <path
              d="M16 3C8.8203 3 3 8.8203 3 16"
              stroke="#14b8a6"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </svg>
          {/* Subtle center teal micro-dot */}
          <div className="absolute w-1.5 h-1.5 rounded-full bg-teal-400 opacity-80" />
        </div>

        {/* Clean typography with smooth text fade transition */}
        <div className="h-5 flex items-center justify-center min-w-[190px]">
          <AnimatePresence mode="wait">
            <motion.p
              key={currentPhrase}
              initial={{ opacity: 0, y: 3 }}
              animate={{ opacity: 0.85, y: 0 }}
              exit={{ opacity: 0, y: -3 }}
              transition={{ duration: 0.3, ease: 'easeInOut' }}
              className="font-sans text-xs font-medium tracking-wide text-neutral-300 text-center"
            >
              {currentPhrase}
            </motion.p>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
};

export default LoadingScreen;
