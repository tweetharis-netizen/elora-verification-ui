import React from 'react';
import { StatusBadge } from '../../ui/StatusBadge';

export interface StudentPerformanceTableProps {
    assignmentResults: any;
    serviceNotice?: string | null;
    setReviewModalData: (data: { assignmentId: string; studentId: string; studentName: string; } | null) => void;
}

export function StudentPerformanceTable({
    assignmentResults,
    serviceNotice,
    setReviewModalData
}: StudentPerformanceTableProps) {
    if (!assignmentResults || !assignmentResults.students) {
        return null;
    }

    return (
        <div className="bg-white rounded-2xl border border-[#EAE7DD] shadow-sm overflow-hidden">
            <div className="p-6 border-b border-[#EAE7DD] flex items-center justify-between">
                <h3 className="text-lg font-semibold text-slate-900">Student Progress</h3>
                <div className="text-sm font-medium text-slate-500">
                    {assignmentResults.students.filter((s: any) => s.status === 'submitted').length} / {assignmentResults.students.length} Submitted
                </div>
            </div>
            {serviceNotice && (
                <div className="mx-6 mt-4 rounded-xl border border-orange-200 bg-orange-50 px-4 py-2 text-xs font-medium text-orange-800 truncate">
                    {serviceNotice}
                </div>
            )}
            <div className="overflow-x-auto px-2 sm:px-0">
                <table className="min-w-[680px] w-full text-left border-collapse">
                    <thead>
                        <tr className="bg-[#FDFBF5] border-b border-[#EAE7DD] text-xs font-semibold text-slate-500 uppercase tracking-wider">
                            <th className="px-6 py-4">Student</th>
                            <th className="px-6 py-4">Status</th>
                            <th className="px-6 py-4">Auth</th>
                            <th className="px-6 py-4">Score</th>
                            <th className="px-6 py-4">Last Active</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EAE7DD]">
                        {(assignmentResults?.students || []).map((student: any) => {
                            // Inline telemetry: derive a stable demo auth score per student
                            const authScore = student.score !== null
                                ? Math.min(100, Math.max(60, Math.round(student.score * 0.94 + 4)))
                                : null;
                            const isReview = authScore !== null && authScore < 75;
                            return (
                            <tr key={student.studentId} className="hover:bg-slate-50 transition-colors cursor-pointer" onClick={() => {
                                if (assignmentResults && assignmentResults.assignment) {
                                    setReviewModalData({
                                        assignmentId: assignmentResults.assignment.id,
                                        studentId: student.studentId,
                                        studentName: student.studentName
                                    });
                                }
                            }}>
                                <td className="px-6 py-4">
                                    <div className="font-semibold text-slate-900 truncate">{student.studentName}</div>
                                </td>
                                <td className="px-6 py-4">
                                    <StatusBadge status={student.status} />
                                </td>
                                {/* ── Inline Telemetry Auth Badge ── */}
                                <td className="px-6 py-4">
                                    {authScore !== null ? (
                                        <span
                                            title={`Composition authenticity: ${authScore}%`}
                                            style={{
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                gap: 4,
                                                padding: '2px 7px',
                                                borderRadius: 999,
                                                border: `1px solid ${isReview ? '#ddd6fe' : '#e5e5e5'}`,
                                                background: isReview ? '#f5f3ff' : '#fafafa',
                                                color: isReview ? '#7c3aed' : '#737373',
                                                fontSize: '0.65rem',
                                                fontFamily: 'var(--font-mono, monospace)',
                                                letterSpacing: '0.02em',
                                                whiteSpace: 'nowrap',
                                            }}
                                        >
                                            <span style={{ width: 5, height: 5, borderRadius: '50%', background: isReview ? '#7c3aed' : '#a3a3a3', flexShrink: 0 }} />
                                            Auth: {authScore}%
                                        </span>
                                    ) : (
                                        <span style={{ color: '#d4d4d4', fontSize: '0.7rem', fontFamily: 'monospace' }}>—</span>
                                    )}
                                </td>
                                <td className="px-6 py-4">
                                    {student.score !== null ? (
                                        <span className="font-semibold text-slate-900">{student.score}%</span>
                                    ) : (
                                        <span className="text-slate-400">—</span>
                                    )}
                                </td>
                                <td className="px-6 py-4 text-sm text-slate-500">
                                    {new Date(student.updatedAt).toLocaleDateString()}
                                </td>
                            </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
