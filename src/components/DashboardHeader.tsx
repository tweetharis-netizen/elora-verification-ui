import React from 'react';
import { Search, Menu } from 'lucide-react';
import { useDemoMode } from '../hooks/useDemoMode';
import { DemoHeaderSwitcher } from './DemoHeaderSwitcher';
import { useAuth } from '../auth/AuthContext';

interface DashboardHeaderProps {
  role: 'student' | 'teacher' | 'parent';
  displayName: string;
  roleLabel: string;
  avatarInitials: string;
  searchPlaceholder?: string;
  onSearchChange?: (val: string) => void;
  onMobileMenuToggle?: () => void;
  notificationsNode?: React.ReactNode;
}

export function DashboardHeader({
  role,
  displayName,
  roleLabel,
  avatarInitials,
  searchPlaceholder = "Find lesson, quiz...",
  onSearchChange,
  onMobileMenuToggle,
  notificationsNode
}: DashboardHeaderProps) {
  const isDemo = useDemoMode();
  const { isGuest } = useAuth();

  const roleColors = {
    student: {
      text: 'text-purple-500',
      focusRing: 'focus:ring-purple-500/10',
      focusBorder: 'focus:border-purple-500',
      iconFocus: 'group-focus-within:text-purple-500',
      avatarBg: 'bg-purple-400',
      shadow: 'shadow-purple-400/15',
      hoverBg: 'hover:bg-purple-50'
    },
    teacher: {
      text: 'text-teal-600',
      focusRing: 'focus:ring-teal-500/10',
      focusBorder: 'focus:border-teal-500',
      iconFocus: 'group-focus-within:text-teal-500',
      avatarBg: 'bg-teal-500',
      shadow: 'shadow-teal-500/15',
      hoverBg: 'hover:bg-teal-50'
    },
    parent: {
      text: 'text-orange-500',
      focusRing: 'focus:ring-orange-500/10',
      focusBorder: 'focus:border-orange-500',
      iconFocus: 'group-focus-within:text-orange-500',
      avatarBg: 'bg-orange-400',
      shadow: 'shadow-orange-400/15',
      hoverBg: 'hover:bg-orange-50'
    }
  };

  const colors = roleColors[role];
  const accountName = displayName?.trim() || roleLabel;

  return (
    <header className="sticky top-0 z-30 w-full border-b border-[var(--elora-border-subtle)] bg-[var(--elora-surface-main)]/92 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-[1320px] items-center justify-between gap-3 px-3 sm:px-4 lg:px-6">
        {/* Left: Mobile Toggle & Search */}
        <div className="flex flex-1 items-center gap-3 max-w-xl">
          {onMobileMenuToggle && (
            <button
              onClick={onMobileMenuToggle}
              className={`-ml-2 rounded-lg p-2 text-slate-500 transition-all hover:${colors.text} md:hidden`}
            >
              <Menu size={24} />
            </button>
          )}
          {isDemo && (
            <DemoHeaderSwitcher currentRole={role} />
          )}
          <div className="relative group flex-1 hidden md:block">
            <Search className={`absolute left-4 top-1/2 -translate-y-1/2 text-[var(--elora-text-muted)] ${colors.iconFocus} transition-colors`} size={18} />
            <input
              type="text"
              placeholder={searchPlaceholder}
              onChange={(e) => onSearchChange?.(e.target.value)}
              className={`w-full rounded-full border-[0.5px] border-[var(--elora-border-subtle)] bg-[var(--elora-surface-main)] py-2 pl-12 pr-16 text-sm font-medium text-[var(--elora-text-strong)] outline-none shadow-sm transition-all ${colors.focusRing} ${colors.focusBorder}`}
            />
            <kbd className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 inline-flex items-center rounded-md border border-[var(--elora-border-subtle)] bg-[var(--elora-surface-alt)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--elora-text-muted)]">
              ⌘K
            </kbd>
          </div>
        </div>
        {/* Right: Notifications, Sign Out & Profile Pill */}
        <div className="flex items-center gap-3">
          {notificationsNode && (
            <div className="mr-1 flex items-center border-r border-[var(--elora-border-subtle)] px-2 py-1">
              {notificationsNode}
            </div>
          )}
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--elora-border-subtle)] bg-[var(--elora-surface-main)] px-3.5 py-1.5 shadow-sm">
            <div className="min-w-0 text-right">
              <div className="truncate text-sm font-semibold text-[var(--elora-text-strong)] leading-tight">{accountName}</div>
              <div className="text-[10px] font-medium tracking-[0.15em] uppercase leading-tight text-[var(--elora-text-muted)] opacity-70">{roleLabel}</div>
            </div>
            <div className={`h-9 w-9 rounded-2xl border-2 border-white ${colors.avatarBg} flex items-center justify-center font-bold text-white shadow-lg ${colors.shadow} md:h-10 md:w-10`}>
              {avatarInitials}
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
