import React from 'react';
import { CheckCircle2, AlertCircle } from 'lucide-react';

export type StatusBadgeTone = 'neutral' | 'success' | 'warning' | 'danger';

export const StatusBadge = ({ status, tone }: { status?: string | null; tone?: StatusBadgeTone }) => {
    let resolvedTone: StatusBadgeTone = tone ?? 'neutral';
    let icon = null;
    const displayStatus = (status ?? 'Unknown').toString();

    const lower = displayStatus.toLowerCase();

    if (!tone && (lower.includes('completed') || lower.includes('done') || lower.includes('success'))) {
        resolvedTone = 'success';
        icon = <CheckCircle2 size={12} className="shrink-0" />;
    } else if (!tone && (lower.includes('attention') || lower.includes('warning') || lower.includes('overdue') || lower.includes('due soon'))) {
        resolvedTone = 'warning';
        icon = <AlertCircle size={12} className="shrink-0" />;
    } else if (!tone && (lower.includes('draft') || lower.includes('stable'))) {
        resolvedTone = 'success';
    }

    const toneClasses: Record<StatusBadgeTone, string> = {
        neutral: 'bg-slate-100 text-slate-600 border-slate-200',
        success: 'bg-teal-50 text-teal-700 border-teal-100',
        warning: 'bg-orange-50 text-orange-700 border-orange-200',
        danger: 'bg-red-50 text-red-700 border-red-200',
    };

    return (
        <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border whitespace-nowrap ${toneClasses[resolvedTone]}`}
        >
            {icon}
            {displayStatus}
        </span>
    );
};
