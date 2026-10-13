import React, { useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { BookOpen, Library, ChevronLeft, ChevronRight, FileText, LayoutDashboard, LogOut, Settings, Sparkles, TrendingUp, X, CalendarDays, Folder, Target } from 'lucide-react';
import { useAuth } from '@/auth/AuthContext';
import { useDemoMode } from '@/hooks/useDemoMode';
import { useSidebarState } from '@/hooks/useSidebarState';
import { shouldGateCopilotAccess } from '@/hooks/useAuthGate';
import { getRoleSidebarTheme, type RoleSidebarTheme } from '@/lib/roleTheme';
import { DashboardHeader } from '@/components/DashboardHeader';
import { EloraLogo } from '@/components/EloraLogo';
import { AuthGate } from '@/components/auth/AuthGate';
import { SignOutModal } from '@/components/auth/SignOutModal';
import { demoTeacherName } from '@/demo/demoTeacherScenarioA';
import { settingsService } from '@/services/settingsService';
import { useEloraTheme } from '@/theme/ThemeProvider';
import { GlobalCopilot } from './GlobalCopilot';
import { useToast } from '@/components/ui/Toast';
import { getUserGreetingName } from '@/utils/userGreeting';

type NavItemConfig = {
  id: string;
  label: string;
  icon: any;
  to: string;
  state?: Record<string, unknown>;
  isActive: (pathname: string, hash: string) => boolean;
  onClick?: (e: React.MouseEvent) => void;
};

function SidebarLink({
  icon: Icon,
  label,
  to,
  state,
  active = false,
  collapsed,
  onNavigate,
  onClick,
  theme,
  roleAccent,
}: {
  icon: any;
  label: string;
  to: string;
  state?: Record<string, unknown>;
  active?: boolean;
  collapsed?: boolean;
  onNavigate?: () => void;
  onClick?: (event: React.MouseEvent) => void;
  theme: RoleSidebarTheme;
  roleAccent: string;
}) {
  const activeClasses = `${theme.navActiveBg} ${theme.navActiveText}`;
  const inactiveClasses = `${theme.navInactiveText} ${theme.navHoverBg} ${theme.navHoverText}`;

  return (
    <Link
      to={to}
      state={state}
      onClick={(event) => {
        if (onClick) {
          onClick(event);
        }
        onNavigate?.();
      }}
      className={`group relative flex w-full items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-colors duration-150 ease-out ${active ? activeClasses : inactiveClasses} ${collapsed ? 'justify-center' : ''}`}
      title={collapsed ? label : undefined}
    >
      {/* Active Vertical Accent Bar */}
      {active && (
        <span
          className="absolute left-0 top-1/2 -translate-y-1/2 w-[2px] h-6 rounded-r-full shadow-[0_0_8px_rgba(255,255,255,0.35)]"
          style={{ backgroundColor: roleAccent }}
        />
      )}
      
      <Icon size={20} className="shrink-0 transition-transform duration-150 group-hover:scale-110" />
      {!collapsed && <span className="whitespace-nowrap tracking-tight truncate">{label}</span>}
    </Link>
  );
}

export default function TeacherShellLayout() {
  const { pathname, hash } = useLocation();
  const navigate = useNavigate();
  const { currentUser, logout, isGuest, isVerified } = useAuth();
  const isDemo = useDemoMode();
  const [isSidebarOpen, setIsSidebarOpen] = useSidebarState(true);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const sidebarTheme = getRoleSidebarTheme('teacher');
  const [isSignOutOpen, setIsSignOutOpen] = useState(false);
  const { theme } = useEloraTheme();
  const isTeacherCopilotFullMode = pathname.includes('/copilot');
  const isTeacherStudioMode = pathname.includes('/studio');
  const isFullHeightPage = isTeacherCopilotFullMode || isTeacherStudioMode;
  const isDemoMode = pathname.includes('/demo');
  const { showToast } = useToast();

  const classContextId = useMemo(() => {
    const classPrefix = isDemo ? '/teacher/demo/class/' : '/teacher/classes/';
    if (!pathname.startsWith(classPrefix)) {
      return null;
    }

    const remainder = pathname.slice(classPrefix.length);
    const firstSegment = remainder.split('/')[0]?.trim();
    return firstSegment || null;
  }, [isDemo, pathname]);

  const navItems: NavItemConfig[] = useMemo(() => {
    const dashboard = isDemo ? '/teacher/demo' : '/teacher/dashboard';
    const overview = isDemo ? '/teacher/demo' : '/teacher/dashboard';
    const classes = isDemo ? '/teacher/demo/classes' : '/teacher/classes';
    const assignments = isDemo ? '/teacher/demo/assignments' : '/teacher/assignments';
    const practice = isDemo ? '/teacher/demo/practice' : '/teacher/practice';
    const library = isDemo ? '/teacher/demo/library' : '/teacher/library';
    const copilot = isDemo ? '/teacher/demo/copilot' : '/teacher/copilot';
    const reports = isDemo ? '/teacher/demo#reports' : '/teacher/dashboard#reports';
    const calendar = isDemo ? '/teacher/demo/calendar' : '/teacher/calendar';
    const docs = isDemo ? '/teacher/demo/docs' : '/teacher/docs';

    return [
      {
        id: 'dashboard',
        label: 'Overview',
        icon: LayoutDashboard,
        to: overview,
        isActive: (p, h) => (p === dashboard || p === '/teacher/dashboard') && (h === '' || h === '#overview'),
      },
      {
        id: 'library',
        label: 'Library',
        icon: Library,
        to: library,
        isActive: (p) => p.startsWith(library),
      },
      {
        id: 'classes',
        label: 'My Classes',
        icon: BookOpen,
        to: classes,
        isActive: (p) => p === classes || p.startsWith(isDemo ? '/teacher/demo/class/' : '/teacher/classes/'),
      },
      {
        id: 'assignments',
        label: 'Assignments',
        icon: FileText,
        to: assignments,
        isActive: (p) => p === assignments || p.startsWith(`${assignments}/`),
      },
      {
        id: 'practice',
        label: 'Practice & quizzes',
        icon: Target,
        to: practice,
        isActive: (p) => p === practice,
      },
      {
        id: 'documents',
        label: 'Documents',
        icon: Folder,
        to: docs,
        isActive: (p) => p === docs || p.endsWith('/docs'),
      },
      {
        id: 'copilot',
        label: 'Copilot',
        icon: Sparkles,
        to: copilot,
        state: classContextId
          ? {
               source: 'teacher-class-context',
               preferredClassId: classContextId,
               contextMode: 'class',
             }
          : {
               source: 'teacher-overview-context',
               preferredClassId: null,
               contextMode: 'all-classes',
             },
        isActive: (p) => p.startsWith(copilot),
      },
      {
        id: 'reports',
        label: 'Reports',
        icon: TrendingUp,
        to: reports,
        isActive: (p, h) => (p === dashboard && h === '#reports') || (!isDemo && p === '/teacher/reports'),
      },
      {
        id: 'calendar',
        label: 'Calendar',
        icon: CalendarDays,
        to: calendar,
        isActive: (p) => p.startsWith(calendar),
      },
    ];
  }, [classContextId, isDemo]);

  const [displayNameState, setDisplayNameState] = React.useState<string>(() => {
    if (isDemo) return demoTeacherName;
    return getUserGreetingName(currentUser, 'teacher', 'Teacher');
  });
  React.useEffect(() => {
    const onSettings = (e: Event) => {
      const ev = e as CustomEvent;
      const detail = ev.detail as any;
      if (detail && detail.role === 'teacher' && typeof detail.displayName === 'string') {
        setDisplayNameState(detail.displayName);
      }
    };
    window.addEventListener('elora-settings-updated', onSettings as EventListener);
    return () => window.removeEventListener('elora-settings-updated', onSettings as EventListener);
  }, []);
  const displayName = displayNameState;
  const initials = displayName
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const handleTeacherNavigate = (to: string) => {
    if (isTeacherStudioMode) {
      const event = new CustomEvent('elora-intercept-studio-exit', {
        cancelable: true,
        detail: { to, onAllow: () => navigate(to) },
      });
      const notPrevented = window.dispatchEvent(event);
      if (!notPrevented) return;
    }
    navigate(to);
  };

  return (
    <div className="flex h-screen min-h-screen overflow-hidden" style={{ backgroundColor: theme.appBg, color: theme.textPrimary }}>
      {isMobileMenuOpen && (
        <div
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-30 md:hidden"
          onClick={() => setIsMobileMenuOpen(false)}
        />
      )}

      <aside
        id="teacher-shell-sidebar"
        className={`relative inset-y-0 left-0 z-[120] flex h-screen flex-col overflow-visible transition-[width,transform,background-color,color] duration-200 ease-out md:translate-x-0 ${isSidebarOpen ? 'w-64' : 'w-20'} ${sidebarTheme.asideBg} shadow-xl md:sticky md:top-0 ${isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full'}`}
        style={{
          backgroundColor: theme.roleSidebar.teacher,
          color: theme.sidebarText,
        }}
      >
        <div className={`h-16 flex items-center border-b ${sidebarTheme.headerBorder} px-8 ${isSidebarOpen ? 'justify-between' : 'justify-center'}`}>
          <Link to={isDemo ? '/demo/teacher' : '/teacher/dashboard'} className="flex items-center text-slate-900 hover:text-slate-950 transition-colors overflow-hidden shrink-0">
            <EloraLogo className="w-10 h-10 text-current drop-shadow-sm transition-transform hover:scale-105" withWordmark={isSidebarOpen} />
          </Link>

          <button
            onClick={() => setIsMobileMenuOpen(false)}
            className="md:hidden p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-all"
            title="Close menu"
          >
            <X size={22} />
          </button>

        </div>

        <button
          onClick={() => setIsSidebarOpen((prev) => !prev)}
          className="absolute right-[-12px] top-1/2 z-20 hidden h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--elora-border-subtle)] bg-[var(--elora-surface-main)] text-[var(--elora-text-muted)] shadow-[0_6px_20px_rgba(15,23,42,0.10)] transition-all duration-200 ease-out hover:scale-105 hover:-translate-y-1/2 hover:border-[var(--elora-border-subtle)] hover:text-[var(--elora-text-strong)] hover:shadow-md md:flex"
          title={isSidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
        >
          {isSidebarOpen ? <ChevronLeft size={15} /> : <ChevronRight size={15} />}
        </button>

        <nav className="flex-1 space-y-1.5 overflow-y-auto px-3 py-6 no-scrollbar custom-scrollbar">
          {navItems.map((item) => {
            const sidebarLink = (
              <SidebarLink
                key={item.id}
                icon={item.icon}
                label={item.label}
                to={item.to}
                state={item.state}
                onClick={item.onClick}
                active={item.isActive(pathname, hash)}
                collapsed={!isSidebarOpen}
                onNavigate={() => setIsMobileMenuOpen(false)}
                theme={sidebarTheme}
                roleAccent={theme.roleAccents.teacher}
              />
            );

            if (item.id === 'copilot' && !isDemo && shouldGateCopilotAccess({ isVerified, isGuest })) {
              return (
                <AuthGate
                  key={item.id}
                  actionName="use Copilot"
                  forceGate={shouldGateCopilotAccess({ isVerified, isGuest })}
                >
                  {sidebarLink}
                </AuthGate>
              );
            }

            return <React.Fragment key={item.id}>{sidebarLink}</React.Fragment>;
          })}
        </nav>

        <div className={`mt-auto space-y-3 border-t border-slate-200/70 px-3 py-3 ${sidebarTheme.footerBorder}`}>
          <div className="space-y-1.5 pt-1">


            <button
              type="button"
              onClick={() => handleTeacherNavigate(isDemo ? '/demo/teacher' : '/teacher/settings')}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-teal-50 hover:text-teal-600"
              title={!isSidebarOpen ? 'Settings' : undefined}
            >
              <Settings size={18} className="shrink-0" />
              {isSidebarOpen && <span className="whitespace-nowrap">Settings</span>}
            </button>

            <button
              type="button"
              onClick={() => {
                if (isTeacherStudioMode) {
                  const event = new CustomEvent('elora-intercept-studio-exit', {
                    cancelable: true,
                    detail: { to: '', onAllow: () => setIsSignOutOpen(true) },
                  });
                  if (!window.dispatchEvent(event)) return;
                }
                setIsSignOutOpen(true);
              }}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-teal-50 hover:text-teal-600"
              title={!isSidebarOpen ? 'Sign out' : undefined}
            >
              <LogOut size={18} className="shrink-0" />
              {isSidebarOpen && <span className="whitespace-nowrap">Sign out</span>}
            </button>
          </div>
        </div>
      </aside>

      {useMemo(() => (
        <main
          className={`flex-1 flex min-h-0 flex-col overflow-hidden ${isFullHeightPage ? 'h-screen' : 'min-h-screen'}`}
          style={{ backgroundColor: theme.appBgMuted }}
        >
          <DashboardHeader
            role="teacher"
            displayName={displayName}
            roleLabel="TEACHER"
            avatarInitials={initials || 'T'}
            onMobileMenuToggle={() => setIsMobileMenuOpen(true)}
          />
          <div className={`flex-1 min-h-0 overflow-y-auto transition-opacity duration-300 ease-out motion-safe:animate-in motion-safe:fade-in ${isFullHeightPage ? 'overflow-hidden' : ''}`}>
            <Outlet />
          </div>
        </main>
      ), [isFullHeightPage, theme.appBgMuted, displayName, initials, setIsMobileMenuOpen])}

      <SignOutModal isOpen={isSignOutOpen} onClose={() => setIsSignOutOpen(false)} />
      
      {/* Global Copilot Drawer */}
      <GlobalCopilot role="teacher" />
    </div>
  );
}

