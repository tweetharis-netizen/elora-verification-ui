import React, { ReactNode } from 'react';

interface DashboardShellProps {
    children: ReactNode;
    className?: string;
    contentClassName?: string;
}

export function DashboardShell({
    children,
    className = '',
    contentClassName = '',
}: DashboardShellProps) {
    return (
        <div className={`flex-1 overflow-y-auto p-4 lg:p-6 ${className}`.trim()}>
            <div className={`mx-auto max-w-[1320px] space-y-5 ${contentClassName}`.trim()}>
                {children}
            </div>
        </div>
    );
}
