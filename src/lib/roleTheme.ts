export type EloraRole = 'teacher' | 'student' | 'parent';

export type RoleSidebarTheme = {
    asideBg: string;
    text: string;
    headerBorder: string;
    footerBorder: string;
    navActiveBg: string;
    navActiveText: string;
    navInactiveText: string;
    navHoverBg: string;
    navHoverText: string;
};

export const ROLE_SIDEBAR_THEMES: Record<EloraRole, RoleSidebarTheme> = {
    teacher: {
        asideBg: 'bg-white',
        text: 'text-slate-900',
        headerBorder: 'border-slate-200',
        footerBorder: 'border-slate-200',
        navActiveBg: 'bg-slate-100',
        navActiveText: 'text-slate-900 font-semibold',
        navInactiveText: 'text-slate-600',
        navHoverBg: 'hover:bg-slate-50',
        navHoverText: 'hover:text-slate-900',
    },
    student: {
        asideBg: 'bg-white',
        text: 'text-slate-900',
        headerBorder: 'border-slate-200',
        footerBorder: 'border-slate-200',
        navActiveBg: 'bg-slate-100',
        navActiveText: 'text-slate-900 font-semibold',
        navInactiveText: 'text-slate-600',
        navHoverBg: 'hover:bg-slate-50',
        navHoverText: 'hover:text-slate-900',
    },
    parent: {
        asideBg: 'bg-white',
        text: 'text-slate-900',
        headerBorder: 'border-slate-200',
        footerBorder: 'border-slate-200',
        navActiveBg: 'bg-slate-100',
        navActiveText: 'text-slate-900 font-semibold',
        navInactiveText: 'text-slate-600',
        navHoverBg: 'hover:bg-slate-50',
        navHoverText: 'hover:text-slate-900',
    },
};

export function getRoleSidebarTheme(role: EloraRole): RoleSidebarTheme {
    return ROLE_SIDEBAR_THEMES[role];
}
