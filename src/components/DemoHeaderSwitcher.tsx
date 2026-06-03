import React, { useState, useRef, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { GraduationCap, UserRound, Heart, ChevronDown } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { settingsService } from '../services/settingsService';

type RoleId = 'teacher' | 'student' | 'parent';

type RoleConfig = {
  id: RoleId;
  label: string;
  path: string;
  fallbackName: string;
  icon: LucideIcon;
};

const ROLE_CONFIGS: Record<RoleId, RoleConfig> = {
  teacher: { id: 'teacher', label: 'Teacher', path: '/teacher/demo', fallbackName: 'Mr. Michael Lee', icon: GraduationCap },
  student: { id: 'student', label: 'Student', path: '/student/demo', fallbackName: 'Jordan Lee', icon: UserRound },
  parent: { id: 'parent', label: 'Parent', path: '/parent/demo', fallbackName: 'Shaik Haris', icon: Heart },
};

export function DemoHeaderSwitcher({ currentRole }: { currentRole: string }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setIsOpen(false);
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleSelect = (rolePath: string) => {
    setIsOpen(false);
    
    let roleId: RoleId | undefined;
    if (rolePath.includes('teacher')) roleId = 'teacher';
    else if (rolePath.includes('student')) roleId = 'student';
    else if (rolePath.includes('parent')) roleId = 'parent';

    if (roleId) {
      try {
        const current = settingsService.getSettings(roleId);
        settingsService.saveSettings({ ...current, preferredTheme: 'light' });
      } catch (e) {
        console.error('Failed to set role theme to light on switch:', e);
      }
    }

    if (!pathname.startsWith(rolePath)) {
      // Small cross-fade logic (similar to FloatingExperienceController)
      document.documentElement.classList.remove('demo-role-switching');
      requestAnimationFrame(() => {
        document.documentElement.classList.add('demo-role-switching');
        setTimeout(() => {
          document.documentElement.classList.remove('demo-role-switching');
        }, 300);
      });
      navigate(rolePath);
    }
  };

  // Find active config based on currentRole prop, or fallback to first matching path
  const activeConfigId = (Object.keys(ROLE_CONFIGS) as RoleId[]).find(id => id === currentRole) 
    || (Object.keys(ROLE_CONFIGS) as RoleId[]).find(id => pathname.startsWith(ROLE_CONFIGS[id].path)) 
    || 'teacher';

  const activeConfig = ROLE_CONFIGS[activeConfigId];
  const ActiveIcon = activeConfig.icon;

  return (
    <div className="relative z-50" ref={ref}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--elora-border-subtle)] bg-[var(--elora-surface-alt)] hover:bg-[var(--elora-surface-hover)] px-2.5 py-1.5 transition-colors shadow-sm focus:outline-none focus:ring-2 focus:ring-slate-400/20"
      >
        <span className="flex items-center justify-center w-4 h-4 rounded-full bg-slate-200/50 text-slate-600">
          <ActiveIcon size={12} strokeWidth={2.5} />
        </span>
        <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--elora-text-strong)] leading-none pt-px">
          {activeConfig.label} Demo
        </span>
        <ChevronDown size={14} className={`text-[var(--elora-text-muted)] transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen && (
        <div className="absolute left-0 top-full mt-1.5 w-48 rounded-xl border border-[var(--elora-border-subtle)] bg-[var(--elora-surface-main)] p-1.5 shadow-lg animate-in fade-in zoom-in-95 duration-200">
          <div className="px-2 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--elora-text-muted)] opacity-80">
            Switch Perspective
          </div>
          <div className="space-y-0.5 mt-0.5">
            {(Object.values(ROLE_CONFIGS) as RoleConfig[]).map((config) => {
              const Icon = config.icon;
              const isActive = config.id === activeConfigId;
              return (
                <button
                  key={config.id}
                  onClick={() => handleSelect(config.path)}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm font-medium transition-colors ${
                    isActive 
                      ? 'bg-[var(--elora-surface-alt)] text-[var(--elora-text-strong)] cursor-default' 
                      : 'text-[var(--elora-text-muted)] hover:bg-[var(--elora-surface-hover)] hover:text-[var(--elora-text-strong)]'
                  }`}
                >
                  <Icon size={16} className={isActive ? 'text-[var(--elora-text-strong)]' : 'opacity-70'} />
                  <span className="leading-tight">{config.label}</span>
                  {isActive && (
                    <div className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
