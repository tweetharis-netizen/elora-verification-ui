import React, { useEffect } from 'react';
import { Sparkles, Zap, X } from 'lucide-react';

interface XpRewardToastProps {
  xpAmount: number;
  badgeName?: string;
  isVisible: boolean;
  onClose: () => void;
}

export function XpRewardToast({ xpAmount, badgeName, isVisible, onClose }: XpRewardToastProps) {
  useEffect(() => {
    if (isVisible) {
      const timer = setTimeout(() => {
        onClose();
      }, 4500);
      return () => clearTimeout(timer);
    }
  }, [isVisible, onClose]);

  if (!isVisible) return null;

  return (
    <div className="fixed bottom-8 right-8 z-50 transition-all duration-500 ease-out animate-[bounce_1s_ease-out_1]">
      <div className="flex items-center gap-4 px-5 py-3.5 bg-gray-900/95 text-white backdrop-blur-xl border border-emerald-500/30 rounded-2xl shadow-[0_20px_50px_rgba(16,185,129,0.2)]">
        {/* Glowing Badge Icon */}
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 flex items-center justify-center text-white shadow-inner">
          <Zap className="w-5 h-5 fill-current"/>
        </div>

        {/* Details */}
        <div className="flex flex-col">
          <div className="flex items-center gap-1.5">
            <span className="text-xs uppercase font-bold tracking-wider text-emerald-400">Assignment Completed</span>
            <Sparkles className="w-3.5 h-3.5 text-emerald-300"/>
          </div>
          <p className="text-sm font-semibold text-gray-100">
            You earned <span className="text-emerald-400 font-bold">+{xpAmount} XP</span>{badgeName ? ` • ${badgeName}` : ''}!
          </p>
        </div>

        {/* Close Button */}
        <button 
          onClick={onClose}
          className="ml-2 p-1 text-gray-400 hover:text-white rounded-lg transition-colors"
        >
          <X className="w-4 h-4"/>
        </button>
      </div>
    </div>
  );
}
