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
import { GlobalCopilot } from './GlobalCopilot';
import { getUserGreetingName } from '@/utils/userGreeting';
// Demo persona names are intentionally NOT imported here so they cannot
// leak into the real-user shell. Demo pages supply their own context.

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
  const { theme } = useEloraTheme();

  // Derive user info — never fall back to a demo persona name for real users
  const roleBasedFallback = role === 'teacher' ? 'Teacher' : role === 'student' ? 'Student' : 'Parent';
  const userName = getUserGreetingName(currentUser, role, currentUser?.preferredName ?? currentUser?.name ?? roleBasedFallback);

  const roleLabel = role.toUpperCase();
  const navItems = navigationConfig[role];

  // Scroll to top on route change
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  const mainContent = React.useMemo(() => (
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
  ), [role, userName, roleLabel, searchPlaceholder]);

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
          logout={async () => {
            await logout();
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

      {mainContent}

      {/* Global Copilot Drawer */}
      <GlobalCopilot role={role} />
    </div>
  );
}
