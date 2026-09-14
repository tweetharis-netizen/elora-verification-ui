import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Loader2 } from 'lucide-react';
import { type EloraRole } from '@/config/navigation';

interface AssignmentSaveExitModalProps {
  isOpen: boolean;
  onClose?: () => void;
  onCancel?: () => void;
  onSaveAndExit: () => void;
  onExitWithoutSaving?: () => void;
  onDontSave?: () => void;
  isSaving?: boolean;
  role?: EloraRole;
}

export const AssignmentSaveExitModal: React.FC<AssignmentSaveExitModalProps> = ({
  isOpen,
  onClose,
  onCancel,
  onSaveAndExit,
  onExitWithoutSaving,
  onDontSave,
  isSaving = false,
  role = 'teacher',
}) => {
  const handleDismiss = onCancel || onClose || (() => {});
  const handleExit = onExitWithoutSaving || onDontSave || (() => {});

  // Theme classes based on role
  const topBarBg = role === 'student' ? 'bg-[#68507B]' : (role === 'parent' ? 'bg-orange-500' : 'bg-teal-600');
  const primaryBg = role === 'student' 
    ? 'bg-[#68507B] hover:bg-[#523e63]' 
    : (role === 'parent' ? 'bg-orange-500 hover:bg-orange-600' : 'bg-teal-600 hover:bg-teal-700');

  return (
    <AnimatePresence>
      {isOpen && (
        <div 
          className="fixed inset-0 z-[100] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="save-exit-title"
          aria-describedby="save-exit-desc"
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={isSaving ? undefined : handleDismiss}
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
            {/* Top color bar matching role */}
            <div className={`h-1.5 w-full ${topBarBg}`} />

            <div className="absolute top-4 right-4 z-10">
              <button
                type="button"
                onClick={handleDismiss}
                disabled={isSaving}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors disabled:opacity-40"
                aria-label="Close dialog"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 sm:p-7">
              <h2 
                id="save-exit-title"
                className="text-xl font-bold text-slate-800 mb-2 tracking-tight"
              >
                Leave assignment studio?
              </h2>
              <p 
                id="save-exit-desc"
                className="text-slate-600 text-sm font-normal mb-6 leading-relaxed"
              >
                Your current changes haven't been saved.
              </p>

              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={handleDismiss}
                  disabled={isSaving}
                  className="px-4 py-2.5 rounded-xl text-slate-600 hover:text-slate-800 hover:bg-slate-100 font-medium text-sm transition-colors disabled:opacity-40 text-center"
                >
                  Cancel
                </button>

                <button
                  type="button"
                  onClick={handleExit}
                  disabled={isSaving}
                  className="px-4 py-2.5 rounded-xl text-slate-700 hover:text-rose-600 hover:bg-rose-50 border border-slate-200 hover:border-rose-200 font-medium text-sm transition-all disabled:opacity-40 text-center"
                >
                  Exit without saving
                </button>

                <button
                  type="button"
                  onClick={onSaveAndExit}
                  disabled={isSaving}
                  className={`px-4 py-2.5 rounded-xl text-white font-semibold text-sm shadow-xs transition-all flex items-center justify-center gap-2 disabled:opacity-75 ${primaryBg}`}
                >
                  {isSaving ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <span>Save & exit</span>
                  )}
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export { AssignmentGenerationExitModal, type AssignmentGenerationExitModalProps } from './AssignmentGenerationExitModal';
