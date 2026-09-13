import React from 'react';
import { EloraLogo } from './EloraLogo';

export interface LoadingScreenProps {
  /** Optional custom message overriding "Loading Elora…" */
  message?: string;
  /** Optional subtitle or secondary context */
  subtext?: string;
}

export const LoadingScreen: React.FC<LoadingScreenProps> = ({
  message = 'Loading Elora…',
  subtext,
}) => {
  return (
    <div
      className="fixed inset-0 z-[200] flex flex-col items-center justify-center select-none bg-[#0a0514]"
      aria-label="Loading Elora"
      role="status"
    >
      <div className="flex flex-col items-center gap-4">
        {/* Small polished Elora mark */}
        <div className="relative flex items-center justify-center">
          <EloraLogo className="w-9 h-9 text-purple-300/90 drop-shadow-sm" />
        </div>

        {/* Small subtle spinner & calm status text */}
        <div className="flex items-center gap-2.5">
          <div className="relative flex items-center justify-center w-3.5 h-3.5">
            <svg
              className="w-3.5 h-3.5 animate-spin"
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <circle
                cx="12"
                cy="12"
                r="9.5"
                stroke="rgba(255, 255, 255, 0.12)"
                strokeWidth="2.5"
              />
              <path
                d="M12 2.5C6.75329 2.5 2.5 6.75329 2.5 12"
                stroke="#a855f7"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            </svg>
          </div>
          <span className="font-sans text-xs font-normal tracking-wide text-white/60">
            {message}
          </span>
        </div>

        {subtext && (
          <p className="text-[11px] text-white/40 tracking-wider">
            {subtext}
          </p>
        )}
      </div>
    </div>
  );
};

export default LoadingScreen;
