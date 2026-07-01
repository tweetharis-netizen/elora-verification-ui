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
        navActiveBg: 'bg-teal-100',
        navActiveText: 'text-teal-700 font-semibold',
        navInactiveText: 'text-slate-600',
        navHoverBg: 'hover:bg-teal-50',
        navHoverText: 'hover:text-teal-700',
    },
    student: {
        asideBg: 'bg-white',
        text: 'text-slate-900',
        headerBorder: 'border-slate-200',
        footerBorder: 'border-slate-200',
        navActiveBg: 'bg-purple-100',
        navActiveText: 'text-purple-700 font-semibold',
        navInactiveText: 'text-slate-600',
        navHoverBg: 'hover:bg-purple-50',
        navHoverText: 'hover:text-purple-600',
    },
    parent: {
        asideBg: 'bg-white',
        text: 'text-slate-900',
        headerBorder: 'border-slate-200',
        footerBorder: 'border-slate-200',
        navActiveBg: 'bg-orange-100',
        navActiveText: 'text-orange-700 font-semibold',
        navInactiveText: 'text-slate-600',
        navHoverBg: 'hover:bg-orange-50',
        navHoverText: 'hover:text-orange-600',
    },
};

export function getRoleSidebarTheme(role: EloraRole): RoleSidebarTheme {
    return ROLE_SIDEBAR_THEMES[role];
}
