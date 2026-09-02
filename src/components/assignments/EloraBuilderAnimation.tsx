import React, { useEffect, useState } from 'react';
import { Sparkles, CheckCircle2, AlertCircle } from 'lucide-react';

export interface EloraBuilderAnimationProps {
    stage?: 'building' | 'questions' | 'assembling' | 'complete' | 'error';
    assignmentMode?: 'hybrid' | 'gamified' | 'questions' | 'standard';
    errorMessage?: string;
    onRetry?: () => void;
    className?: string;
}

/**
 * Minimal line-art SVG builder animation showing a tiny character assembling
 * question cards into an assignment.
 *
 * Characteristics:
 * - Minimal, elegant, line-art aesthetic in Elora's slate & teal palette.
 * - Restrained animation with gentle transitions.
 * - Full prefers-reduced-motion compliance.
 * - Honest progress messaging reflecting genuine frontend generation stages.
 */
export const EloraBuilderAnimation: React.FC<EloraBuilderAnimationProps> = ({
    stage: externalStage,
    assignmentMode = 'standard',
    errorMessage,
    onRetry,
    className = '',
}) => {
    // Internal progressive stage timer if not controlled externally
    const [internalStep, setInternalStep] = useState<number>(0);

    useEffect(() => {
        if (externalStage) return;

        const timer1 = setTimeout(() => setInternalStep(1), 1800);
        const timer2 = setTimeout(() => setInternalStep(2), 4200);

        return () => {
            clearTimeout(timer1);
            clearTimeout(timer2);
        };
    }, [externalStage]);

    const currentStep = externalStage === 'complete' 
        ? 3 
        : externalStage === 'error'
        ? -1
        : externalStage === 'assembling'
        ? 2
        : externalStage === 'questions'
        ? 1
        : internalStep;

    const getStageCopy = () => {
        if (currentStep === -1) {
            return {
                title: "Couldn't complete assignment generation",
                subtitle: errorMessage || "Your previous draft is safe. Click below to try again.",
            };
        }
        if (currentStep === 3) {
            return {
                title: "Your assignment is ready ✨",
                subtitle: "All questions and materials have been prepared.",
            };
        }
        if (currentStep === 2) {
            return {
                title: assignmentMode === 'gamified'
                    ? "Putting the interactive experience together..."
                    : "Putting everything together...",
                subtitle: "Structuring rubrics, answer keys, and options.",
            };
        }
        if (currentStep === 1) {
            return {
                title: assignmentMode === 'gamified'
                    ? "Designing educational gameplay mechanics..."
                    : "Creating your questions...",
                subtitle: "Aligning difficulty and learning objectives.",
            };
        }
        return {
            title: "Elora is building your assignment...",
            subtitle: "Analyzing curriculum context and guidelines.",
        };
    };

    const copy = getStageCopy();

    return (
        <div 
            className={`w-full max-w-xl mx-auto flex flex-col items-center justify-center p-8 bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 rounded-3xl shadow-xs transition-all duration-300 ${className}`}
            role="status"
            aria-live="polite"
        >
            {/* SVG Line-Art Builder Illustration */}
            <div className="relative w-64 h-44 flex items-center justify-center mb-6">
                <svg
                    viewBox="0 0 260 180"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                    className="w-full h-full text-slate-700 dark:text-slate-200 select-none"
                    aria-hidden="true"
                >
                    <style>{`
                        @media (prefers-reduced-motion: reduce) {
                            .elora-anim-arm,
                            .elora-anim-card-1,
                            .elora-anim-card-2,
                            .elora-anim-card-3,
                            .elora-anim-sparkle {
                                animation: none !important;
                                transform: none !important;
                            }
                        }

                        @keyframes eloraCardFlyIn1 {
                            0% { opacity: 0; transform: translateY(-12px) scale(0.95); }
                            50%, 100% { opacity: 1; transform: translateY(0) scale(1); }
                        }

                        @keyframes eloraCardFlyIn2 {
                            0%, 30% { opacity: 0; transform: translateY(-12px) scale(0.95); }
                            75%, 100% { opacity: 1; transform: translateY(0) scale(1); }
                        }

                        @keyframes eloraCardFlyIn3 {
                            0%, 60% { opacity: 0; transform: translateY(-12px) scale(0.95); }
                            90%, 100% { opacity: 1; transform: translateY(0) scale(1); }
                        }

                        @keyframes eloraArmMove {
                            0%, 100% { transform: rotate(0deg); }
                            50% { transform: rotate(-8deg); }
                        }

                        @keyframes eloraSparkleGlow {
                            0%, 100% { opacity: 0.3; transform: scale(0.9); }
                            50% { opacity: 1; transform: scale(1.15); }
                        }

                        .elora-anim-card-1 {
                            animation: eloraCardFlyIn1 3s ease-in-out infinite;
                            transform-origin: center;
                        }
                        .elora-anim-card-2 {
                            animation: eloraCardFlyIn2 3s ease-in-out infinite;
                            transform-origin: center;
                        }
                        .elora-anim-card-3 {
                            animation: eloraCardFlyIn3 3s ease-in-out infinite;
                            transform-origin: center;
                        }
                        .elora-anim-arm {
                            animation: eloraArmMove 2.4s ease-in-out infinite;
                            transform-origin: 68px 105px;
                        }
                        .elora-anim-sparkle {
                            animation: eloraSparkleGlow 2s ease-in-out infinite;
                            transform-origin: center;
                        }
                    `}</style>

                    {/* Desk / Canvas Base Surface */}
                    <path
                        d="M 20 150 L 240 150"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        className="opacity-30 dark:opacity-40"
                    />
                    <path
                        d="M 35 150 L 25 170"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        className="opacity-20"
                    />
                    <path
                        d="M 225 150 L 235 170"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        className="opacity-20"
                    />

                    {/* Notebook / Assignment Base on Desk */}
                    <rect
                        x="100"
                        y="85"
                        width="110"
                        height="65"
                        rx="6"
                        className="fill-slate-50 dark:fill-slate-800/80 stroke-slate-300 dark:stroke-slate-700"
                        strokeWidth="2"
                    />
                    {/* Notebook binding rings */}
                    <line x1="100" y1="98" x2="108" y2="98" stroke="currentColor" strokeWidth="2" className="opacity-40" />
                    <line x1="100" y1="115" x2="108" y2="115" stroke="currentColor" strokeWidth="2" className="opacity-40" />
                    <line x1="100" y1="132" x2="108" y2="132" stroke="currentColor" strokeWidth="2" className="opacity-40" />

                    {/* Question Card 1 (Base placed card) */}
                    <g className="elora-anim-card-1">
                        <rect
                            x="118"
                            y="95"
                            width="80"
                            height="18"
                            rx="3.5"
                            className="fill-teal-50/80 dark:fill-teal-950/40 stroke-teal-500/70 dark:stroke-teal-500/50"
                            strokeWidth="1.5"
                        />
                        <circle cx="126" cy="104" r="2.5" className="fill-teal-500" />
                        <line x1="133" y1="104" x2="188" y2="104" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className="opacity-30" />
                    </g>

                    {/* Question Card 2 (Middle stacked card) */}
                    <g className="elora-anim-card-2">
                        <rect
                            x="118"
                            y="118"
                            width="80"
                            height="18"
                            rx="3.5"
                            className="fill-slate-100/90 dark:fill-slate-800 stroke-slate-300 dark:stroke-slate-600"
                            strokeWidth="1.5"
                        />
                        <circle cx="126" cy="127" r="2.5" className="fill-slate-400" />
                        <line x1="133" y1="127" x2="175" y2="127" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className="opacity-30" />
                    </g>

                    {/* Question Card 3 (Floating into position) */}
                    <g className="elora-anim-card-3">
                        <rect
                            x="130"
                            y="48"
                            width="72"
                            height="24"
                            rx="4"
                            className="fill-white dark:fill-slate-900 stroke-teal-600 dark:stroke-teal-400 shadow-sm"
                            strokeWidth="1.8"
                            strokeDasharray="2 1"
                        />
                        <line x1="138" y1="56" x2="182" y2="56" stroke="#0d9488" strokeWidth="2" strokeLinecap="round" />
                        <line x1="138" y1="63" x2="168" y2="63" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className="opacity-30" />
                    </g>

                    {/* Tiny Line-Art Builder Character */}
                    {/* Head */}
                    <circle
                        cx="58"
                        cy="82"
                        r="12"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        className="fill-white dark:fill-slate-900"
                    />
                    {/* Playful eye dot */}
                    <circle cx="63" cy="80" r="1.5" className="fill-slate-800 dark:fill-slate-100" />

                    {/* Body / Torso */}
                    <path
                        d="M 58 94 L 58 132"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                    />

                    {/* Left Arm (holding desk / resting) */}
                    <path
                        d="M 58 105 L 42 122 L 48 140"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="opacity-70"
                    />

                    {/* Right Arm (actively placing/pointing at question card) */}
                    <g className="elora-anim-arm">
                        <path
                            d="M 58 105 L 82 98 L 126 62"
                            stroke="currentColor"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className="text-teal-600 dark:text-teal-400"
                        />
                        {/* Hand grip */}
                        <circle cx="127" cy="61" r="2" className="fill-teal-600 dark:fill-teal-400" />
                    </g>

                    {/* Legs (seated or standing at desk) */}
                    <path
                        d="M 58 132 L 48 150"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                    />
                    <path
                        d="M 58 132 L 68 150"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                    />

                    {/* Subtle Elora Sparkles */}
                    <g className="elora-anim-sparkle">
                        <path
                            d="M 215 45 Q 215 52 222 52 Q 215 52 215 59 Q 215 52 208 52 Q 215 52 215 45 Z"
                            className="fill-teal-500 dark:fill-teal-400"
                        />
                        <path
                            d="M 90 40 Q 90 44 94 44 Q 90 44 90 48 Q 90 44 86 44 Q 90 44 90 40 Z"
                            className="fill-teal-400/70"
                        />
                    </g>
                </svg>
            </div>

            {/* Stage Copy & Status */}
            <div className="text-center space-y-1.5 max-w-md">
                <div className="flex items-center justify-center gap-2">
                    {currentStep === -1 ? (
                        <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                    ) : currentStep === 3 ? (
                        <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
                    ) : (
                        <Sparkles className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0 animate-pulse" />
                    )}
                    <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100 leading-snug">
                        {copy.title}
                    </h3>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {copy.subtitle}
                </p>
            </div>

            {/* Progressive Step Dots Indicator */}
            {currentStep >= 0 && currentStep < 3 && (
                <div className="flex items-center gap-1.5 mt-5">
                    <span 
                        className={`h-1.5 rounded-full transition-all duration-300 ${
                            currentStep >= 0 ? 'w-6 bg-teal-500' : 'w-1.5 bg-slate-200 dark:bg-slate-700'
                        }`} 
                    />
                    <span 
                        className={`h-1.5 rounded-full transition-all duration-300 ${
                            currentStep >= 1 ? 'w-6 bg-teal-500' : 'w-1.5 bg-slate-200 dark:bg-slate-700'
                        }`} 
                    />
                    <span 
                        className={`h-1.5 rounded-full transition-all duration-300 ${
                            currentStep >= 2 ? 'w-6 bg-teal-500' : 'w-1.5 bg-slate-200 dark:bg-slate-700'
                        }`} 
                    />
                </div>
            )}

            {/* Error Retry CTA */}
            {currentStep === -1 && onRetry && (
                <div className="mt-5">
                    <button
                        type="button"
                        onClick={onRetry}
                        className="px-4 py-2 bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 rounded-xl text-xs font-semibold shadow-xs transition-all cursor-pointer"
                    >
                        Try Again
                    </button>
                </div>
            )}
        </div>
    );
};
