import React, { useState, useRef, useEffect } from 'react';
import { Search, Menu, ChevronDown, Settings, LogOut } from 'lucide-react';

import { useAuth } from '../auth/AuthContext';
import { useNavigate } from 'react-router-dom';

interface DashboardHeaderProps {
  role: 'student' | 'teacher' | 'parent';
  displayName: string;
  roleLabel: string;
  avatarInitials: string;
  searchPlaceholder?: string;
  onSearchChange?: (val: string) => void;
  onMobileMenuToggle?: () => void;
  notificationsNode?: React.ReactNode;
  isDemoMode?: boolean;
}

export function DashboardHeader({
  role,
  displayName,
  roleLabel,
  avatarInitials,
  searchPlaceholder = "Find lesson, quiz...",
  onSearchChange,
  onMobileMenuToggle,
  notificationsNode,
  isDemoMode = false
}: DashboardHeaderProps) {
  const { isGuest, logout } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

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

  const colors = roleColors[role] || roleColors.student;
  const accountName = displayName?.trim() || roleLabel;

  return (
    <header className="sticky top-0 z-40 w-full border-b border-[var(--elora-border-subtle)] bg-[var(--elora-surface-main)]/92 backdrop-blur-xl">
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

          {!isDemoMode && (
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
          )}
        </div>
        {/* Right: Notifications & Integrated User Menu Dropdown */}
        <div className="flex items-center gap-3">
          {notificationsNode && !isDemoMode && (
            <div className="mr-1 flex items-center border-r border-[var(--elora-border-subtle)] px-2 py-1">
              {notificationsNode}
            </div>
          )}
          
          {!isDemoMode && (
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen(!menuOpen)}
                className="group flex items-center gap-2 rounded-full border border-[var(--elora-border-subtle)] bg-[var(--elora-surface-main)] px-3.5 py-1.5 shadow-sm hover:border-[var(--elora-accent)]/40 focus:outline-none focus:border-[var(--elora-accent)] transition-all cursor-pointer"
              >
                <div className="min-w-0 text-right">
                  <div className="truncate text-sm font-semibold text-[var(--elora-text-strong)] transition-all duration-300 hover:animate-luminous-breath focus:animate-luminous-breath group-hover:text-[var(--elora-accent)] group-focus:text-[var(--elora-accent)] leading-tight">
                    {accountName}
                  </div>
                  <div className="text-[10px] font-medium tracking-[0.15em] uppercase leading-tight text-[var(--elora-text-muted)] opacity-70">
                    {roleLabel}
                  </div>
                </div>
                <div className={`h-9 w-9 rounded-2xl border-2 border-white ${colors.avatarBg} flex items-center justify-center font-bold text-white shadow-lg ${colors.shadow} md:h-10 md:w-10`}>
                  {avatarInitials}
                </div>
                <ChevronDown size={14} className="text-[var(--elora-text-muted)] group-hover:text-[var(--elora-accent)] transition-colors shrink-0" />
              </button>
   
              {menuOpen && (
                <div className="absolute right-0 mt-2.5 w-52 rounded-2xl border border-[var(--elora-border-subtle)] dark:border-zinc-800 bg-[var(--elora-surface-main)] dark:bg-zinc-900 shadow-2xl p-1.5 z-50 animate-in fade-in slide-in-from-top-2 duration-200 ring-1 ring-black/5 dark:ring-white/5">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      if (window.location.pathname.includes('/studio')) {
                        const target = `/${role}/settings`;
                        const event = new CustomEvent('elora-intercept-studio-exit', {
                          cancelable: true,
                          detail: { to: target, onAllow: () => navigate(target) },
                        });
                        if (!window.dispatchEvent(event)) return;
                      }
                      navigate(`/${role}/settings`);
                    }}
                    className="group flex w-full items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-[var(--elora-text-strong)] dark:text-zinc-100 hover:bg-[var(--elora-surface-alt)] dark:hover:bg-zinc-800 hover:text-[var(--elora-accent)] transition-all duration-200 cursor-pointer text-left"
                  >
                    <Settings size={16} className="text-zinc-400 dark:text-zinc-500 group-hover:text-[var(--elora-accent)] transition-colors" />
                    <span>Settings</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setMenuOpen(false);
                      if (window.location.pathname.includes('/studio')) {
                        const event = new CustomEvent('elora-intercept-studio-exit', {
                          cancelable: true,
                          detail: { to: '/login', onAllow: async () => { await logout(); navigate('/login'); } },
                        });
                        if (!window.dispatchEvent(event)) return;
                      }
                      await logout();
                      navigate('/login');
                    }}
                    className="group flex w-full items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-red-500 dark:text-zinc-100 hover:bg-red-500/10 dark:hover:bg-zinc-800 transition-all duration-200 cursor-pointer text-left"
                  >
                    <LogOut size={16} className="text-red-500 dark:text-zinc-400" />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
