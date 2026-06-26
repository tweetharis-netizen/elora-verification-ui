import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, LogOut } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { useNavigate } from 'react-router-dom';

interface SignOutModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SignOutModal: React.FC<SignOutModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { role, isGuest, logout } = useAuth();
  const navigate = useNavigate();

  const ROLE_CLASSES = {
    student: {
      bar: 'bg-violet-600',
      iconBg: 'bg-violet-50',
      icon: 'text-violet-600',
      button: 'bg-violet-600 hover:bg-violet-700 focus:ring-violet-500',
    },
    parent: {
      bar: 'bg-amber-500',
      iconBg: 'bg-amber-50',
      icon: 'text-amber-500',
      button: 'bg-amber-500 hover:bg-amber-600 focus:ring-amber-500',
    },
    teacher: {
      bar: 'bg-teal-600',
      iconBg: 'bg-teal-50',
      icon: 'text-teal-600',
      button: 'bg-teal-600 hover:bg-teal-700 focus:ring-teal-500',
    },
  };

  const theme = ROLE_CLASSES[role as keyof typeof ROLE_CLASSES] || ROLE_CLASSES.student;

  const handleSignOut = () => {
    logout();
    onClose();
    navigate('/');
  };

  const isDemoRoute = window.location.pathname.startsWith('/demo');
  const showDemoText = isGuest && isDemoRoute;

  const title = showDemoText ? 'Leave demo?' : 'Sign out?';
  const description = showDemoText 
    ? 'Reset your demo sandbox and return to the homepage. Your demo session will be cleared.'
    : 'Are you sure you want to sign out of your account? You will need to log back in to access your dashboard.';
  
  const primaryActionLabel = showDemoText ? 'Leave demo' : 'Sign out';

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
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
            <div className={`h-2 w-full ${theme.bar}`} />

            <div className="absolute top-6 right-4 z-10">
              <button
                onClick={onClose}
                className="p-2 bg-slate-50 hover:bg-slate-100 rounded-full text-slate-400 hover:text-slate-600 transition-all"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-8 pb-10">
              <div className="flex flex-col items-center text-center">
                <div className={`w-16 h-16 rounded-2xl flex items-center justify-center mb-6 shadow-sm border border-slate-100 ${theme.iconBg}`}>
                    <LogOut size={32} className={theme.icon} />
                </div>
                
                <h2 className="text-2xl font-bold text-slate-800 mb-3 tracking-tight">{title}</h2>
                <p className="text-slate-500 font-medium mb-8 leading-relaxed max-w-[280px]">
                  {description}
                </p>

                <div className="flex flex-col gap-3 w-full">
                  <button
                    onClick={handleSignOut}
                    className={`w-full py-3.5 px-4 rounded-xl text-white font-bold text-[15px] shadow-sm transition-all focus:outline-none focus:ring-2 focus:ring-offset-2 ${theme.button}`}
                  >
                    {primaryActionLabel}
                  </button>
                  <button
                    onClick={onClose}
                    className="w-full py-3.5 px-4 rounded-xl text-slate-600 font-bold text-[15px] hover:bg-slate-50 border border-slate-200 transition-all"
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
