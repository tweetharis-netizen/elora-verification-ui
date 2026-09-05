import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Save, Loader2 } from 'lucide-react';
import { type EloraRole } from '@/config/navigation';

interface AssignmentSaveExitModalProps {
  isOpen: boolean;
  onClose?: () => void;
  onCancel?: () => void;
  onSaveAndExit: () => void;
  onDontSave: () => void;
  isSaving?: boolean;
  role?: EloraRole;
}

export const AssignmentSaveExitModal: React.FC<AssignmentSaveExitModalProps> = ({
  isOpen,
  onClose,
  onCancel,
  onSaveAndExit,
  onDontSave,
  isSaving = false,
  role = 'teacher',
}) => {
  const handleDismiss = onCancel || onClose || (() => {});
  // Theme classes based on role, mirroring SignOutModal
  const topBarBg = role === 'student' ? 'bg-[#68507B]' : (role === 'parent' ? 'bg-orange-500' : 'bg-teal-600');
  const iconBg = role === 'student' ? 'bg-[#F5EEFF]' : (role === 'parent' ? 'bg-orange-50' : 'bg-teal-50');
  const iconColor = role === 'student' ? 'text-[#68507B]' : (role === 'parent' ? 'text-orange-700' : 'text-teal-700');
  const primaryBg = role === 'student' 
    ? 'bg-[#68507B] hover:bg-[#523e63]' 
    : (role === 'parent' ? 'bg-orange-500 hover:bg-orange-600' : 'bg-teal-600 hover:bg-teal-700');

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={isSaving ? undefined : handleDismiss}
            className="absolute inset-0 bg-[#28193D]/40 backdrop-blur-md"
          />

          {/* Modal Content */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            className="relative w-full max-w-md overflow-hidden bg-white rounded-2xl shadow-[0_32px_64px_-16px_rgba(40,25,61,0.25)] border border-[#EAE7DD]"
          >
            {/* Top color bar matching role */}
            <div className={`h-2 w-full ${topBarBg}`} />

            <div className="absolute top-6 right-4 z-10">
              <button
                type="button"
                onClick={handleDismiss}
                disabled={isSaving}
                className="p-2 bg-slate-50 hover:bg-slate-100 rounded-full text-slate-400 hover:text-slate-600 transition-all disabled:opacity-50"
                aria-label="Close dialog"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-8 pb-10">
              <div className="flex flex-col items-center text-center">
                <div className={`w-16 h-16 rounded-2xl flex items-center justify-center mb-6 shadow-sm border border-slate-100 ${iconBg}`}>
                  <Save size={30} className={iconColor} />
                </div>
                
                <h2 className="text-2xl font-bold text-slate-800 mb-3 tracking-tight">
                  Save assignment before leaving?
                </h2>
                <p className="text-slate-500 font-medium mb-8 leading-relaxed max-w-[320px]">
                  Your assignment has unsaved changes. Save it so you can continue working on it later.
                </p>

                <div className="flex flex-col gap-3 w-full">
                  <button
                    type="button"
                    onClick={onSaveAndExit}
                    disabled={isSaving}
                    className={`w-full py-3.5 px-4 rounded-xl text-white font-bold text-[15px] shadow-sm transition-all hover:-translate-y-0.5 active:translate-y-0 flex items-center justify-center gap-2 disabled:opacity-75 disabled:hover:translate-y-0 ${primaryBg}`}
                  >
                    {isSaving ? (
                      <>
                        <Loader2 size={18} className="animate-spin" />
                        <span>Saving...</span>
                      </>
                    ) : (
                      <span>Save & Exit</span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={onDontSave}
                    disabled={isSaving}
                    className="w-full py-3.5 px-4 rounded-xl text-slate-600 font-bold text-[15px] hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 border border-slate-200 transition-all disabled:opacity-50"
                  >
                    Don't Save
                  </button>

                  <button
                    type="button"
                    onClick={handleDismiss}
                    disabled={isSaving}
                    className="w-full py-2.5 px-4 rounded-xl text-slate-500 font-medium text-[14px] hover:bg-slate-50 transition-all disabled:opacity-50"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
