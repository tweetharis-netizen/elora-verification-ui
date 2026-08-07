import React, { useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { BookOpen, Library, ChevronLeft, ChevronRight, FileText, Gamepad2, LayoutDashboard, LogOut, Settings, Sparkles, TrendingUp, X, CalendarDays, Folder } from 'lucide-react';
import { useAuth } from '@/auth/AuthContext';
import { useSidebarState } from '@/hooks/useSidebarState';
import { useDemoMode } from '@/hooks/useDemoMode';
import { shouldGateCopilotAccess } from '@/hooks/useAuthGate';
import { getRoleSidebarTheme, type RoleSidebarTheme } from '@/lib/roleTheme';
import { DashboardHeader } from '@/components/DashboardHeader';
import { EloraLogo } from '@/components/EloraLogo';
import { AuthGate } from '@/components/auth/AuthGate';
import { demoStudentName } from '@/demo/demoStudentScenarioA';
import { settingsService } from '@/services/settingsService';
import { useEloraTheme } from '@/theme/ThemeProvider';
import { SignOutModal } from '@/components/auth/SignOutModal';
import { GlobalCopilot } from './GlobalCopilot';
import { useToast } from '@/components/ui/Toast';

type NavItemConfig = {
  id: string;
  label: string;
  icon: any;
  to: string;
  isActive: (pathname: string, hash: string) => boolean;
  onClick?: (e: React.MouseEvent) => void;
};

function SidebarItem({
  icon: Icon,
  label,
  to,
  active,
  collapsed,
  onNavigate,
  onClick,
  theme,
  roleAccent,
}: {
  icon: any;
  label: string;
  to?: string;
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
      to={to || '#'}
      onClick={(event) => {
        onClick?.(event);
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

export default function StudentShellLayout() {
  const navigate = useNavigate();
  const { pathname, hash } = useLocation();
  const { currentUser, logout, isGuest, isVerified } = useAuth();
  const isDemo = useDemoMode();
  const [isSidebarOpen, setIsSidebarOpen] = useSidebarState(true);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const sidebarTheme = getRoleSidebarTheme('student');
  const { theme } = useEloraTheme();
  const [isSignOutOpen, setIsSignOutOpen] = useState(false);
  const isDemoMode = pathname.includes('/demo');
  const { showToast } = useToast();

  React.useEffect(() => {
    if (!isDemo && currentUser && currentUser.role !== 'student') {
      if (currentUser.role === 'teacher') {
        navigate('/teacher/dashboard', { replace: true });
      } else if (currentUser.role === 'parent') {
        navigate('/parent/dashboard', { replace: true });
      }
    }
  }, [isDemo, currentUser, navigate]);

  const navItems: NavItemConfig[] = useMemo(() => {
    const base = isDemo ? '/demo/student' : '/student/dashboard';
    const classes = isDemo ? '/demo/student' : '/student/classes';
    const assignments = isDemo ? '/demo/student' : '/student/assignments';
    const library = isDemo ? '/student/demo/library' : '/student/library';
    const copilot = isDemo ? '/demo/student' : '/student/copilot';

    return [
      {
        id: 'overview',
        label: 'Overview',
        icon: LayoutDashboard,
        to: base,
        isActive: (p, h) => p === base && h !== '#practice' && h !== '#reports',
      },
      {
        id: 'library',
        label: 'Library',
        icon: Library,
        to: isDemo ? '/student/demo/library' : '/student/library',
        isActive: (p) => p.startsWith(isDemo ? '/student/demo/library' : '/student/library'),
      },
      {
        id: 'classes',
        label: 'My Classes',
        icon: BookOpen,
        to: classes,
        isActive: (p) => p === classes || p.startsWith(isDemo ? '/demo/student/class/' : '/student/class/'),
      },
      {
        id: 'copilot',
        label: 'Copilot',
        icon: Sparkles,
        to: copilot,
        isActive: (p) => p.startsWith(copilot),
      },
      {
        id: 'practice',
        label: 'Practice & Quizzes',
        icon: Gamepad2,
        to: `${base}#practice`,
        isActive: (p, h) => p === base && h === '#practice',
      },
      {
        id: 'assignments',
        label: 'Assignments',
        icon: FileText,
        to: assignments,
        isActive: (p) => p === assignments,
      },
      {
        id: 'documents',
        label: 'Documents',
        icon: Folder,
        to: '#',
        isActive: () => false,
        onClick: (e: React.MouseEvent) => {
          e.preventDefault();
          showToast('Documents module coming soon');
        }
      },
      {
        id: 'reports',
        label: 'Reports',
        icon: TrendingUp,
        to: `${base}#reports`,
        isActive: (p, h) => p === base && h === '#reports',
      },
      {
        id: 'calendar',
        label: 'Calendar',
        icon: CalendarDays,
        to: isDemo ? '/demo/student' : '/student/calendar',
        isActive: (p) => p.startsWith(isDemo ? '/demo/student' : '/student/calendar'),
      },
    ];
  }, [isDemo]);

  const [displayNameState, setDisplayNameState] = React.useState<string>(() => {
    if (isDemo) return demoStudentName;
    const ss = settingsService.getSettings('student');
    return ss.displayName || (currentUser?.preferredName ?? currentUser?.name ?? 'Student');
  });
  React.useEffect(() => {
    const onSettings = (e: Event) => {
      const ev = e as CustomEvent;
      const detail = ev.detail as any;
      if (detail && detail.role === 'student' && typeof detail.displayName === 'string') {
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

  return (
    <div className="flex h-screen min-h-screen overflow-hidden" style={{ backgroundColor: theme.appBg, color: theme.textPrimary }}>
      {isMobileMenuOpen && (
        <div
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-30 md:hidden"
          onClick={() => setIsMobileMenuOpen(false)}
        />
      )}

      <aside
        id="student-shell-sidebar"
        className={`relative inset-y-0 left-0 z-[120] flex h-screen flex-col overflow-visible transition-[width,transform,background-color,color] duration-200 ease-out md:translate-x-0 ${isSidebarOpen ? 'w-64' : 'w-20'} ${sidebarTheme.asideBg} shadow-xl md:sticky md:top-0 ${isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full'}`}
        style={{
          backgroundColor: theme.roleSidebar.student,
          color: theme.sidebarText,
        }}
      >
        <div className={`h-16 flex items-center border-b ${sidebarTheme.headerBorder} px-8 ${isSidebarOpen ? 'justify-between' : 'justify-center'}`}>
          <Link to={isDemo ? '/demo/student' : '/student/dashboard'} className="flex items-center text-slate-900 hover:text-slate-950 transition-colors overflow-hidden shrink-0">
            <EloraLogo className="w-10 h-10 text-current drop-shadow-[0_8px_30px_rgb(0,0,0,0.04)] transition-transform hover:scale-105" withWordmark={isSidebarOpen} />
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
            const sidebarItem = (
              <SidebarItem
                key={item.id}
                icon={item.icon}
                label={item.label}
                to={item.to}
                onClick={item.onClick}
                active={item.isActive(pathname, hash)}
                collapsed={!isSidebarOpen}
                onNavigate={() => {
                  setIsMobileMenuOpen(false);
                }}
                theme={sidebarTheme}
                roleAccent={theme.roleAccents.student}
              />
            );

            if (item.id === 'copilot' && !isDemo && shouldGateCopilotAccess({ isVerified, isGuest })) {
              return (
                <AuthGate
                  key={item.id}
                  actionName="use Copilot"
                  forceGate={shouldGateCopilotAccess({ isVerified, isGuest })}
                >
                  {sidebarItem}
                </AuthGate>
              );
            }


            return <React.Fragment key={item.id}>{sidebarItem}</React.Fragment>;
          })}
        </nav>

        <div className={`mt-auto space-y-3 border-t border-slate-200/70 px-3 py-3 ${sidebarTheme.footerBorder}`}>
          <div className="space-y-1.5 pt-1">


            <button
              type="button"
              onClick={() => navigate(isDemo ? '/demo/student' : '/student/settings')}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-[#F5EEFF] hover:text-[#68507B]"
              title={!isSidebarOpen ? 'Settings' : undefined}
            >
              <Settings size={18} className="shrink-0" />
              {isSidebarOpen && <span className="whitespace-nowrap">Settings</span>}
            </button>

            <button
              type="button"
              onClick={() => setIsSignOutOpen(true)}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-[#F5EEFF] hover:text-[#68507B]"
              title={!isSidebarOpen ? 'Sign out' : undefined}
            >
              <LogOut size={18} className="shrink-0" />
              {isSidebarOpen && <span className="whitespace-nowrap">Sign out</span>}
            </button>
          </div>
        </div>
      </aside>

      {useMemo(() => (
        <main className="flex-1 flex min-h-0 flex-col overflow-hidden" style={{ backgroundColor: theme.appBgMuted }}>
          <DashboardHeader
            role="student"
            displayName={displayName}
            roleLabel="STUDENT"
            avatarInitials={initials || 'S'}
            onMobileMenuToggle={() => setIsMobileMenuOpen(true)}
          />
          <div className="flex-1 min-h-0 flex flex-col overflow-y-auto">
            <Outlet />
          </div>
        </main>
      ), [theme.appBgMuted, displayName, initials, setIsMobileMenuOpen])}
      
      <SignOutModal isOpen={isSignOutOpen} onClose={() => setIsSignOutOpen(false)} />
      
      {/* Global Copilot Drawer */}
      <GlobalCopilot role="student" />
    </div>
  );
}

