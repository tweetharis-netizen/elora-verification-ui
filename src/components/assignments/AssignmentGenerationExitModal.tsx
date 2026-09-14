import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, AlertTriangle } from 'lucide-react';
import { type EloraRole } from '@/config/navigation';

export interface AssignmentGenerationExitModalProps {
  isOpen: boolean;
  onStay: () => void;
  onLeaveAndDiscard: () => void;
  role?: EloraRole;
}

export const AssignmentGenerationExitModal: React.FC<AssignmentGenerationExitModalProps> = ({
  isOpen,
  onStay,
  onLeaveAndDiscard,
  role = 'teacher',
}) => {
  // Theme bar matching role or alert theme
  const topBarBg = role === 'student' ? 'bg-[#68507B]' : (role === 'parent' ? 'bg-orange-500' : 'bg-amber-500');

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="generation-exit-title"
          aria-describedby="generation-exit-desc"
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onStay}
            className="absolute inset-0 bg-[#28193D]/40 backdrop-blur-xs"
          />

          {/* Modal Content */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="relative w-full max-w-md overflow-hidden bg-white rounded-2xl shadow-[0_24px_48px_-12px_rgba(40,25,61,0.2)] border border-[#EAE7DD]"
          >
            {/* Top accent bar */}
            <div className={`h-1.5 w-full ${topBarBg}`} />

            <div className="absolute top-4 right-4 z-10">
              <button
                type="button"
                onClick={onStay}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors"
                aria-label="Close dialog"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 sm:p-7">
              <div className="flex items-start gap-3 mb-2">
                <div className="p-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-600 shrink-0 mt-0.5">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h2
                    id="generation-exit-title"
                    className="text-xl font-bold text-slate-800 tracking-tight"
                  >
                    Assignment is still being generated
                  </h2>
                </div>
              </div>

              <p
                id="generation-exit-desc"
                className="text-slate-600 text-sm font-normal mb-6 leading-relaxed"
              >
                Leaving now will stop the generation and discard this unsaved assignment.
              </p>

              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={onStay}
                  className="px-4 py-2.5 rounded-xl text-slate-700 hover:text-slate-900 hover:bg-slate-100 font-medium text-sm transition-colors text-center"
                >
                  Stay
                </button>

                <button
                  type="button"
                  onClick={onLeaveAndDiscard}
                  className="px-4 py-2.5 rounded-xl text-white bg-rose-600 hover:bg-rose-700 font-semibold text-sm shadow-xs transition-all flex items-center justify-center gap-2 text-center"
                >
                  Leave & Discard
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
