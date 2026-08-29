import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

const PHRASES = [
  'Initializing secure pipeline...',
  'Analyzing system context...',
  'Syncing role dependencies...',
  'Rendering your workspace...',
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
      setPhraseIndex((prev) => (prev + 1) % PHRASES.length);
    }, 1250);

    return () => clearInterval(interval);
  }, [message]);

  return (
    <div
      className="fixed inset-0 z-[200] flex flex-col items-center justify-center overflow-hidden backdrop-blur-md select-none"
      style={{ background: '#0a0514' }}
      aria-label="Loading Elora workspace"
      role="status"
    >
      {/* ── Ambient Background Glow & Radial Depth ── */}
      <div
        className="pointer-events-none absolute inset-0 flex items-center justify-center"
        aria-hidden="true"
      >
        <div
          className="w-[450px] h-[450px] rounded-full opacity-30 blur-[100px]"
          style={{
            background: 'radial-gradient(circle, rgba(20, 184, 166, 0.4) 0%, rgba(139, 92, 246, 0.15) 50%, transparent 70%)',
          }}
        />
        {/* Subtle structural vertical beam */}
        <div className="absolute inset-y-0 w-[1px] bg-gradient-to-b from-transparent via-teal-500/20 to-transparent" />
      </div>

      {/* ── Center Stylized Geometric 'E' Glyph with Vibrant Teal Glow ── */}
      <div className="relative flex flex-col items-center justify-center">
        {/* Rotating Outer Geometric Octagon Accent */}
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ duration: 18, ease: 'linear', repeat: Infinity }}
          className="absolute w-24 h-24 rounded-2xl border border-teal-500/20"
          style={{
            boxShadow: '0 0 25px rgba(20, 184, 166, 0.08)',
          }}
        />

        {/* Counter-rotating Inner Diamond */}
        <motion.div
          animate={{ rotate: -360 }}
          transition={{ duration: 12, ease: 'linear', repeat: Infinity }}
          className="absolute w-20 h-20 rounded-xl border border-teal-400/30"
        />

        {/* Pulsing Core Glyph */}
        <motion.div
          animate={{
            scale: [1, 1.06, 1],
            filter: [
              'drop-shadow(0 0 12px rgba(20, 184, 166, 0.5)) drop-shadow(0 0 25px rgba(20, 184, 166, 0.25))',
              'drop-shadow(0 0 22px rgba(20, 184, 166, 0.85)) drop-shadow(0 0 40px rgba(20, 184, 166, 0.45))',
              'drop-shadow(0 0 12px rgba(20, 184, 166, 0.5)) drop-shadow(0 0 25px rgba(20, 184, 166, 0.25))',
            ],
          }}
          transition={{
            duration: 2.5,
            ease: 'easeInOut',
            repeat: Infinity,
          }}
          className="relative z-10 flex items-center justify-center w-16 h-16"
        >
          <svg
            width="44"
            height="44"
            viewBox="0 0 44 44"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="text-teal-400"
          >
            {/* Geometric stylized 'E' Prism Glyph */}
            {/* Vertical spine */}
            <path
              d="M14 10V34"
              stroke="#14b8a6"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            {/* Top horizontal bar */}
            <path
              d="M14 11H30"
              stroke="#14b8a6"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            {/* Middle horizontal bar with angled terminal */}
            <path
              d="M14 22H25"
              stroke="#2dd4bf"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            {/* Bottom horizontal bar */}
            <path
              d="M14 33H30"
              stroke="#14b8a6"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            {/* Futuristic facet accent dot */}
            <circle cx="30" cy="22" r="2" fill="#5eead4" />
          </svg>
        </motion.div>
      </div>

      {/* ── Monospace Status Text with Smooth Cycling Transitions ── */}
      <div className="mt-8 h-7 flex items-center justify-center z-10 px-4">
        <AnimatePresence mode="wait">
          <motion.p
            key={message || phraseIndex}
            initial={{ opacity: 0, y: 5 }}
            animate={{ opacity: 0.7, y: 0 }}
            exit={{ opacity: 0, y: -5 }}
            transition={{ duration: 0.3, ease: 'easeOut' }}
            className="font-mono text-xs tracking-widest text-neutral-300 text-center"
          >
            {message || PHRASES[phraseIndex]}
          </motion.p>
        </AnimatePresence>
      </div>

      {/* ── Micro Progress Indicator Dots ── */}
      <div className="mt-3 flex items-center gap-1.5 z-10" aria-hidden="true">
        {PHRASES.map((_, idx) => (
          <motion.span
            key={idx}
            animate={{
              opacity: (message ? 0 : phraseIndex === idx) ? 0.9 : 0.2,
              scale: (message ? 0 : phraseIndex === idx) ? 1.25 : 1,
            }}
            transition={{ duration: 0.3 }}
            className="w-1 h-1 rounded-full bg-teal-400"
          />
        ))}
      </div>
    </div>
  );
};

export default LoadingScreen;
