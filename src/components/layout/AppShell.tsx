import React, { useState, useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '@/auth/AuthContext';
import { useNavigate } from 'react-router-dom';
import { useDemoMode } from '@/hooks/useDemoMode';
import { useSidebarState } from '@/hooks/useSidebarState';
import { DashboardHeader } from '../DashboardHeader';
import { Sidebar } from './Sidebar';
import { MobileNav } from './MobileNav';
import { navigationConfig, type EloraRole } from '@/config/navigation';
import { useEloraTheme } from '@/theme/ThemeProvider';
import { motion, AnimatePresence } from 'framer-motion';
import { Sparkles, X } from 'lucide-react';
import TeacherCopilotPage from '@/pages/TeacherCopilotPage';
import StudentCopilotPage from '@/pages/StudentCopilotPage';
import ParentCopilotPage from '@/pages/ParentCopilotPage';

interface AppShellProps {
  role: EloraRole;
  searchPlaceholder?: string;
  showCopilot?: boolean;
}

export function AppShell({ role, searchPlaceholder, showCopilot }: AppShellProps) {
  const { currentUser, logout } = useAuth();
  const navigate = useNavigate();
  const isDemo = useDemoMode();
  const { pathname } = useLocation();
  const [isSidebarOpen, setIsSidebarOpen] = useSidebarState(true);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isCopilotOpen, setIsCopilotOpen] = useState(false);
  const { theme } = useEloraTheme();

  // Derive user info
  const userName = isDemo 
    ? (role === 'teacher' ? 'Dr. Elizabeth' : role === 'student' ? 'Alex Rivers' : 'Shaik Haris')
    : (currentUser?.preferredName ?? currentUser?.name ?? 'User');

  const roleLabel = role.toUpperCase();
  const navItems = navigationConfig[role];

  // Scroll to top on route change
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  // Handle Copilot Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsCopilotOpen(false);
    };
    if (isCopilotOpen) window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCopilotOpen]);

  return (
    <div className="flex min-h-screen overflow-x-hidden relative" style={{ backgroundColor: theme.appBg, color: theme.textPrimary }}>
      {/* Desktop Sidebar - Hidden on mobile */}
      <div className="hidden lg:flex">
        <Sidebar
          role={role}
          isSidebarOpen={isSidebarOpen}
          setIsSidebarOpen={setIsSidebarOpen}
          isMobileMenuOpen={isMobileMenuOpen}
          setIsMobileMenuOpen={setIsMobileMenuOpen}
          isDemo={isDemo}
          logout={() => {
            logout();
            navigate('/login');
          }}
          userName={userName}
        />
      </div>

      {/* Mobile Nav - Visible only on mobile */}
      <MobileNav 
        role={role}
        navItems={navItems}
        currentPath={pathname}
        isDemo={isDemo}
      />

      <main className="flex-1 flex flex-col min-w-0 pt-16 lg:pt-0 relative">
        {/* Desktop Header - Hidden on mobile */}
        <div className="hidden lg:block sticky top-0 z-30">
          <DashboardHeader
            role={role}
            displayName={userName}
            roleLabel={roleLabel}
            avatarInitials={userName.split(' ').map(n => n[0]).join('').slice(0, 2)}
            searchPlaceholder={searchPlaceholder || `Search ${role} dashboard...`}
          />
        </div>
        
        <div className="flex-1 min-h-0 overflow-x-hidden">
          <Outlet />
        </div>
      </main>

      {/* Persistent Copilot FAB */}
      <div className="fixed bottom-6 right-6 z-[80]">
        <motion.button
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          onClick={() => setIsCopilotOpen(true)}
          className="flex h-14 w-14 items-center justify-center rounded-full bg-elora-400 text-white shadow-[0_8px_30px_rgb(0,0,0,0.12)] hover:shadow-[0_8px_30px_rgb(0,0,0,0.2)] border border-white/10 transition-shadow"
          aria-label="Open Elora Copilot"
        >
          <Sparkles className="h-6 w-6 text-accent-yellow" />
        </motion.button>
      </div>

      {/* Global Copilot Drawer */}
      <AnimatePresence>
        {isCopilotOpen && (
          <>
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setIsCopilotOpen(false)}
              className="fixed inset-0 z-[90] bg-black/20 backdrop-blur-sm"
              aria-hidden="true"
            />

            {/* Drawer */}
            <motion.aside
              initial={{ x: '100%', opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: '100%', opacity: 0 }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="fixed right-0 top-0 bottom-0 z-[100] w-full max-w-2xl bg-white shadow-2xl flex flex-col border-l border-elora-400/10 overflow-hidden"
              role="dialog"
              aria-modal="true"
              aria-label="Elora Copilot"
            >
              {/* Premium Leather-Bound Aesthetic Header */}
              <div className="flex items-center justify-between px-6 py-4 border-b border-elora-400/10 bg-gradient-to-r from-elora-400 to-elora-300 text-white shadow-md">
                <div className="flex items-center gap-3">
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 border border-white/20">
                    <Sparkles className="h-4 w-4 text-accent-yellow" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold tracking-wide">Elora Copilot</h2>
                    <p className="text-[10px] text-white/70 font-mono tracking-widest uppercase">Intelligent Assistant</p>
                  </div>
                </div>
                <button 
                  onClick={() => setIsCopilotOpen(false)}
                  className="rounded-full p-2 text-white/70 hover:bg-white/10 hover:text-white transition-colors"
                  aria-label="Close Copilot"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Copilot Content Area */}
              <div className="flex-1 overflow-hidden relative bg-slate-50 flex flex-col">
                {role === 'teacher' && <TeacherCopilotPage embeddedInShell />}
                {role === 'student' && <StudentCopilotPage embeddedInShell />}
                {role === 'parent' && <ParentCopilotPage embeddedInShell />}
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
