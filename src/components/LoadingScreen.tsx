import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { EloraLogo } from './EloraLogo';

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
      className="fixed inset-0 z-[200] flex flex-col items-center justify-center overflow-hidden select-none bg-[#0a0514]"
      aria-label="Loading Elora workspace"
      role="status"
    >
      {/* ── Homepage Ambient Glow & Depth (Matches landing page dark purple/teal palette) ── */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {/* Subtle grid pattern matching the homepage hero */}
        <div className="absolute inset-0 bg-grid opacity-25 pointer-events-none" />

        {/* Top-center deep purple glow */}
        <div
          className="absolute -top-40 left-1/2 -translate-x-1/2 w-[550px] h-[550px] rounded-full opacity-20 blur-[130px]"
          style={{ background: 'radial-gradient(circle, #68507B 0%, transparent 70%)' }}
        />

        {/* Center-bottom soft teal glow */}
        <div
          className="absolute -bottom-40 left-1/2 -translate-x-1/2 w-[480px] h-[480px] rounded-full opacity-15 blur-[120px]"
          style={{ background: 'radial-gradient(circle, #14b8a6 0%, transparent 70%)' }}
        />

        {/* 1px subtle vertical structure beam */}
        <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-[1px] bg-gradient-to-b from-transparent via-purple-500/20 to-transparent" />
      </div>

      {/* ── Seamless Glassmorphic Card (Matches Homepage Linear/Tines language) ── */}
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
        className="relative z-10 flex flex-col items-center gap-4 px-8 py-6 rounded-2xl bg-purple-900/10 border border-purple-500/20 backdrop-blur-xl shadow-[0_12px_40px_rgba(0,0,0,0.5)] min-w-[280px] sm:min-w-[320px]"
      >
        {/* Logo & Minimal Spinner Group */}
        <div className="flex items-center gap-3">
          <EloraLogo className="w-6 h-6 text-white/90" />
          <div className="h-4 w-[1px] bg-purple-500/30" />
          
          {/* Understated Linear/Tines Thin Circular Spinner with Teal Gradient Accent */}
          <div className="relative flex items-center justify-center w-5 h-5">
            <svg
              className="w-5 h-5 animate-spin text-teal-500"
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <circle
                cx="12"
                cy="12"
                r="9.5"
                stroke="rgba(255, 255, 255, 0.1)"
                strokeWidth="2"
              />
              <path
                d="M12 2.5C6.75329 2.5 2.5 6.75329 2.5 12"
                stroke="#14b8a6"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
            <div className="absolute w-1 h-1 rounded-full bg-teal-400 shadow-[0_0_8px_#14b8a6]" />
          </div>
        </div>

        {/* ── Status Typography with Smooth Micro-Fade Transition ── */}
        <div className="h-5 flex items-center justify-center">
          <AnimatePresence mode="wait">
            <motion.p
              key={currentPhrase}
              initial={{ opacity: 0, y: 2 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -2 }}
              transition={{ duration: 0.25, ease: 'easeInOut' }}
              className="font-sans text-xs font-medium tracking-normal text-gray-200 text-center"
            >
              {currentPhrase}
            </motion.p>
          </AnimatePresence>
        </div>

        {subtext && (
          <p className="text-[11px] text-teal-400/80 font-mono tracking-wide -mt-2">
            {subtext}
          </p>
        )}
      </motion.div>
    </div>
  );
};

export default LoadingScreen;
