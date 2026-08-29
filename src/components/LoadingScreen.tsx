import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

const STATUS_PHRASES = [
  'Authenticating your session...',
  'Preparing your workspace...',
] as const;

export interface LoadingScreenProps {
  /** Optional custom message overriding the default phrase cycle */
  message?: string;
  /** Optional subtitle or secondary context */
  subtext?: string;
}

export const LoadingScreen: React.FC<LoadingScreenProps> = ({ message, subtext }) => {
  const [phraseIndex, setPhraseIndex] = useState(0);

  useEffect(() => {
    if (message) return;

    const interval = setInterval(() => {
      setPhraseIndex((prev) => (prev + 1) % STATUS_PHRASES.length);
    }, 1250);

    return () => clearInterval(interval);
  }, [message]);

  const currentPhrase = message || STATUS_PHRASES[phraseIndex];

  return (
    <div
      className="fixed inset-0 z-[200] flex flex-col items-center justify-center select-none bg-[#0a0514]"
      aria-label="Loading workspace"
      role="status"
    >
      {/* Ultra-minimal, distraction-free centered status group */}
      <div className="flex flex-col items-center gap-3">
        <div className="flex items-center gap-3">
          {/* Tiny, refined w-5 h-5 circular spinner with teal accent */}
          <div className="relative flex items-center justify-center w-5 h-5">
            <svg
              className="w-5 h-5 animate-spin"
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <circle
                cx="12"
                cy="12"
                r="9.5"
                stroke="rgba(255, 255, 255, 0.08)"
                strokeWidth="2"
              />
              <path
                d="M12 2.5C6.75329 2.5 2.5 6.75329 2.5 12"
                stroke="#14b8a6"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
            <div className="absolute w-1 h-1 rounded-full bg-teal-400 opacity-90" />
          </div>

          {/* Understated, refined status text with smooth micro-fade */}
          <div className="h-5 flex items-center">
            <AnimatePresence mode="wait">
              <motion.p
                key={currentPhrase}
                initial={{ opacity: 0, y: 1.5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -1.5 }}
                transition={{ duration: 0.2, ease: 'easeInOut' }}
                className="font-sans text-sm font-normal tracking-wide text-purple-200/70"
              >
                {currentPhrase}
              </motion.p>
            </AnimatePresence>
          </div>
        </div>

        {subtext && (
          <p className="text-xs text-teal-400/80 font-mono tracking-wide">
            {subtext}
          </p>
        )}
      </div>
    </div>
  );
};

export default LoadingScreen;
