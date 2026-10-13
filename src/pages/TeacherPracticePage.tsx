// src/pages/TeacherPracticePage.tsx
import React, { useEffect, useState } from 'react';
import {
    Plus,
    Target,
    ChevronRight,
    AlertCircle,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { DashboardShell } from '../components/ui/DashboardShell';
import { DashboardCard } from '../components/ui/DashboardCard';
import { DashboardSectionHeader } from '../components/ui/DashboardSectionHeader';
import { PracticeGeneratorDrawer } from '../components/PracticeGeneratorDrawer';
import * as dataService from '../services/dataService';
import type { ClassroomPracticeMock, GamePack, TeacherClass } from '../services/dataService';
import { useDemoMode } from '../hooks/useDemoMode';
import { DEMO_CLASS_NAME } from '../demo/demoTeacherScenarioA';

export default function TeacherPracticePage() {
    const navigate = useNavigate();
    const isDemo = useDemoMode();
    const [showGeneratorDrawer, setShowGeneratorDrawer] = useState(false);
    const [reviewPack, setReviewPack] = useState<GamePack | null>(null);
    const [assignPack, setAssignPack] = useState<GamePack | null>(null);
    const [teacherClasses, setTeacherClasses] = useState<TeacherClass[]>([]);
    const [selectedClassId, setSelectedClassId] = useState('');
    const [dueDate, setDueDate] = useState('');
    const [assigning, setAssigning] = useState(false);
    const [assignError, setAssignError] = useState<string | null>(null);
    const [assignSuccess, setAssignSuccess] = useState<string | null>(null);

    useEffect(() => {
        if (isDemo) return;
        let active = true;
        dataService.getTeacherClasses()
            .then((classes) => { if (active) setTeacherClasses(classes); })
            .catch(() => { if (active) setAssignError('Could not load your classes. Refresh the page and try again.'); });
        return () => { active = false; };
    }, [isDemo]);

    const handleAssignSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!assignPack) return;
        if (isDemo) {
            setAssignSuccess(`Demo preview: “${assignPack.title}” has not been saved or assigned to real students.`);
            setAssignPack(null);
            return;
        }
        if (!selectedClassId || !dueDate) {
            setAssignError('Choose a class and due date before assigning this practice set.');
            return;
        }

        setAssigning(true);
        setAssignError(null);
        try {
            await dataService.createTeacherAssignment({
                classId: selectedClassId,
                gamePackId: assignPack.id,
                title: assignPack.title,
                dueDate,
                description: `Practice set: ${assignPack.topic}`,
                questions: assignPack.questions,
                subject: assignPack.topic,
                level: assignPack.level,
                status: 'published',
                publish: true,
            });
            setAssignSuccess(`“${assignPack.title}” was assigned successfully.`);
            setAssignPack(null);
        } catch (error) {
            setAssignError(error instanceof Error ? error.message : 'Could not assign this practice set. Please try again.');
        } finally {
            setAssigning(false);
        }
    };

    // Demo data
    const practiceSets: ClassroomPracticeMock[] = isDemo
        ? [
            {
                id: 'cls-practice-1',
                classId: 'demo-class-1',
                title: 'Algebra: Factorisation Mastery',
                topic: 'Algebra – Factorisation',
                sourceType: 'generated',
                questionCount: 10,
                className: DEMO_CLASS_NAME,
                submittedCount: 8,
                totalCount: 32,
                averageScore: 52,
                status: 'upcoming',
                statusLabel: 'Recommended',
                needsAttention: true,
                studentStatus: 'upcoming',
            },
            {
                id: 'cls-practice-2',
                classId: 'demo-class-1',
                title: 'Quick Equations Drill',
                topic: 'Algebra – Linear Equations',
                sourceType: 'curated',
                questionCount: 10,
                className: DEMO_CLASS_NAME,
                submittedCount: 27,
                totalCount: 32,
                averageScore: 79,
                status: 'completed',
                statusLabel: 'Completed by most students',
                needsAttention: false,
                studentStatus: 'completed',
            },
        ]
        : [];

    const totalActiveSets = practiceSets.length;
    const targetingWeakTopics = practiceSets.filter((p) => p.needsAttention).length;

    return (
        <div className="min-h-full bg-[#FDFBF5] font-sans">
            <DashboardShell>
                {/* Header */}
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 mb-8">
                    <div>
                        <h1 className="text-3xl font-semibold tracking-[-0.02em] text-slate-900">
                            Practice & quizzes
                        </h1>
                        <p className="mt-2 text-sm text-slate-600">
                            Manage AI-generated and curated practice sets for your classes.
                        </p>
                    </div>
                    <button
                        onClick={() => setShowGeneratorDrawer(true)}
                        className="flex items-center gap-2 px-6 py-3 bg-teal-600 hover:bg-teal-700 text-white rounded-2xl font-semibold shadow-lg shadow-teal-600/20 transition-all duration-200 active:scale-[0.98] whitespace-nowrap"
                    >
                        <Plus size={18} /> Generate practice set
                    </button>
                </div>

                {/* Main content area: 8/4 split */}
                <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px] gap-8 items-start">
                    {/* Left column (8): Recent practice & quizzes */}
                    <section className="space-y-6">
                        <DashboardSectionHeader
                            variant="canonical"
                            title="Recent practice & quizzes"
                            badge={
                                <span className="text-xs font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full shrink-0">
                                    {totalActiveSets}
                                </span>
                            }
                        />

                        {(practiceSets?.length ?? 0) > 0 ? (
                            <div className="space-y-4">
                                {(practiceSets ?? []).map((practice) => {
                                    const submissionPercent = practice.totalCount > 0 ? (practice.submittedCount / practice.totalCount) * 100 : 0;
                                    const averageScore = practice.averageScore ?? 0;
                                    const hasAttentionSignal = practice.needsAttention || averageScore < 70;

                                    return (
                                        <React.Fragment key={practice.id}>
                                        <DashboardCard
                                            variant="canonical"
                                            className="hover:shadow-md transition-all"
                                            bodyClassName="p-5"
                                        >
                                            <div className="space-y-4">
                                                {/* Title + Status */}
                                                <div className="flex items-start justify-between gap-4">
                                                    <div className="flex-1 min-w-0">
                                                        <h3 className="text-base font-semibold text-slate-900 truncate">
                                                            {practice.title}
                                                        </h3>
                                                        <p className="text-xs text-slate-500 mt-1">
                                                            {practice.topic} · {practice.className}
                                                        </p>
                                                    </div>
                                                    <span
                                                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold uppercase tracking-wider whitespace-nowrap shrink-0 ${
                                                            hasAttentionSignal
                                                                ? 'bg-[#9F1239]/10 text-[#9F1239] border border-[#9F1239]/30'
                                                                : 'bg-teal-50 text-teal-700 border border-teal-200'
                                                        }`}
                                                    >
                                                        {hasAttentionSignal && <AlertCircle size={12} />}
                                                        {practice.statusLabel}
                                                    </span>
                                                </div>

                                                {/* Metrics Grid */}
                                                <div className="grid grid-cols-3 gap-4">
                                                    <div className="px-3 py-2 bg-slate-50/50 rounded-lg">
                                                        <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-widest">
                                                            Submissions
                                                        </p>
                                                        <p className="mt-1 text-base font-semibold text-slate-900 tabular-nums">
                                                            {practice.submittedCount}/{practice.totalCount}
                                                        </p>
                                                    </div>
                                                    <div className="px-3 py-2 bg-slate-50/50 rounded-lg">
                                                        <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-widest">
                                                            Avg. Score
                                                        </p>
                                                        <p
                                                            className={`mt-1 text-base font-semibold tabular-nums ${
                                                                hasAttentionSignal
                                                                    ? 'text-[#9F1239]'
                                                                    : 'text-teal-700'
                                                            }`}
                                                        >
                                                            {averageScore}%
                                                        </p>
                                                    </div>
                                                    <div className="px-3 py-2 bg-slate-50/50 rounded-lg">
                                                        <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-widest">
                                                            Questions
                                                        </p>
                                                        <p className="mt-1 text-base font-semibold text-slate-900 tabular-nums">
                                                            {practice.questionCount || 10}
                                                        </p>
                                                    </div>
                                                </div>

                                                {/* Progress bar */}
                                                <div className="space-y-2">
                                                    <div className="flex justify-between items-center">
                                                        <span className="text-xs font-medium text-slate-600">
                                                            Completion
                                                        </span>
                                                        <span className="text-xs font-semibold text-slate-500 tabular-nums">
                                                            {Math.round(submissionPercent)}%
                                                        </span>
                                                    </div>
                                                    <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                                                        <div
                                                            className={`h-full transition-all ${
                                                                hasAttentionSignal
                                                                    ? 'bg-[#9F1239]'
                                                                    : 'bg-teal-500'
                                                            }`}
                                                            style={{ width: `${submissionPercent}%` }}
                                                        />
                                                    </div>
                                                </div>

                                                {/* Action button */}
                                                <button
                                                    onClick={() =>
                                                        navigate(`/teacher/classes/demo-class-1?tab=classwork`)
                                                    }
                                                    className="w-full flex items-center justify-between px-4 py-3 bg-slate-50 hover:bg-slate-100 text-slate-700 rounded-xl font-semibold text-sm transition-all border border-slate-100 group"
                                                >
                                                    View details
                                                    <ChevronRight
                                                        size={16}
                                                        className="text-slate-400 group-hover:text-slate-600 transition-colors"
                                                    />
                                                </button>
                                            </div>
                                        </DashboardCard>
                                        </React.Fragment>
                                    );
                                })}
                            </div>
                        ) : (
                            <DashboardCard variant="canonical" bodyClassName="p-12 text-center">
                                <div className="space-y-3">
                                    <div className="w-12 h-12 rounded-lg bg-slate-100 flex items-center justify-center mx-auto">
                                        <Target size={24} className="text-slate-400" />
                                    </div>
                                    <h3 className="text-sm font-semibold text-slate-700">
                                        No practice sets yet
                                    </h3>
                                    <p className="text-xs text-slate-500">
                                        Create your first practice set to get started.
                                    </p>
                                </div>
                            </DashboardCard>
                        )}
                    </section>

                    {/* Right column (4): Summary sidebar */}
                    <aside className="space-y-6 xl:sticky xl:top-6">
                        {/* Summary metrics */}
                        <DashboardCard variant="canonical" bodyClassName="p-4 space-y-4">
                            <div>
                                <p className="text-[11px] font-medium text-slate-500 uppercase tracking-widest mb-2">
                                    Active Sets
                                </p>
                                <p className="text-3xl font-semibold text-teal-600 tabular-nums">
                                    {totalActiveSets}
                                </p>
                            </div>
                            <div className="border-t border-slate-200 pt-4">
                                <p className="text-[11px] font-medium text-slate-500 uppercase tracking-widest mb-2">
                                    Mastery
                                </p>
                                <p className="text-3xl font-semibold text-[#9F1239] tabular-nums">
                                    {totalActiveSets > 0 ? `${Math.max(0, 100 - (targetingWeakTopics * 22))}%` : '—'}
                                </p>
                            </div>
                        </DashboardCard>

                        {/* Tip card */}
                        <DashboardCard
                            variant="canonical"
                            className="border-l-4 border-l-teal-500"
                            bodyClassName="p-4"
                        >
                            <p className="text-xs text-slate-700 leading-relaxed font-medium">
                                <span className="font-semibold text-slate-900">Pro tip:</span> Generate targeted
                                practice sets based on recent weak topics to boost class performance.
                            </p>
                        </DashboardCard>
                    </aside>
                </div>
            </DashboardShell>

            {assignSuccess && (
                <div role="status" className="mx-6 mb-6 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900">
                    <div className="flex items-center justify-between gap-4">
                        <p>{assignSuccess}</p>
                        <button type="button" onClick={() => setAssignSuccess(null)} className="font-semibold underline">Dismiss</button>
                    </div>
                </div>
            )}

            {/* Generator Drawer */}
            <PracticeGeneratorDrawer
                isOpen={showGeneratorDrawer}
                visualMode={isDemo ? 'default' : 'teacher-full'}
                onClose={() => setShowGeneratorDrawer(false)}
                onReview={(game) => {
                    setReviewPack(game);
                    setShowGeneratorDrawer(false);
                }}
                onAssign={(game) => {
                    setAssignPack(game);
                    setSelectedClassId('');
                    setDueDate('');
                    setAssignError(null);
                    setAssignSuccess(null);
                    setShowGeneratorDrawer(false);
                }}
            />

            {reviewPack && (
                <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/50 p-4" role="presentation" onMouseDown={(event) => {
                    if (event.target === event.currentTarget) setReviewPack(null);
                }}>
                    <section role="dialog" aria-modal="true" aria-labelledby="practice-review-title" className="relative max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
                        <div className="mb-6 flex items-start justify-between gap-4">
                            <div>
                                <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">Teacher review</p>
                                <h2 id="practice-review-title" className="mt-2 text-2xl font-semibold text-slate-900">{reviewPack.title}</h2>
                                <p className="mt-1 text-sm text-slate-600">{reviewPack.topic} · {reviewPack.level} · {reviewPack.questions.length} questions</p>
                            </div>
                            <button type="button" onClick={() => setReviewPack(null)} className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">Close</button>
                        </div>
                        <div className="space-y-5">
                            {reviewPack.questions.map((question, index) => (
                                <article key={question.id || index} className="rounded-xl border border-slate-200 p-4">
                                    <h3 className="font-semibold text-slate-900">{index + 1}. {question.prompt}</h3>
                                    <ol className="mt-3 grid gap-2 sm:grid-cols-2">
                                        {question.options.map((option, optionIndex) => (
                                            <li key={optionIndex} className={optionIndex === question.correctIndex ? 'rounded-lg border border-teal-300 bg-teal-50 px-3 py-2 text-sm text-teal-900' : 'rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700'}>
                                                {String.fromCharCode(65 + optionIndex)}. {option}{optionIndex === question.correctIndex ? ' · Correct answer' : ''}
                                            </li>
                                        ))}
                                    </ol>
                                    {question.explanation && <p className="mt-3 text-sm text-slate-600"><span className="font-semibold text-slate-800">Explanation:</span> {question.explanation}</p>}
                                </article>
                            ))}
                        </div>
                        <div className="mt-6 flex justify-end gap-3">
                            <button type="button" onClick={() => setReviewPack(null)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Close review</button>
                            <button type="button" onClick={() => { setAssignPack(reviewPack); setReviewPack(null); setSelectedClassId(''); setDueDate(''); setAssignError(null); }} className="rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-700">Assign this set</button>
                        </div>
                    </section>
                </div>
            )}

            {assignPack && (
                <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/50 p-4" role="presentation" onMouseDown={(event) => {
                    if (event.target === event.currentTarget && !assigning) setAssignPack(null);
                }}>
                    <section role="dialog" aria-modal="true" aria-labelledby="practice-assign-title" className="relative w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
                        <div className="mb-5 flex items-start justify-between gap-4">
                            <div>
                                <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">{isDemo ? 'Demo preview' : 'Publish practice'}</p>
                                <h2 id="practice-assign-title" className="mt-2 text-2xl font-semibold text-slate-900">Assign practice set</h2>
                                <p className="mt-1 text-sm text-slate-600">{assignPack.title}</p>
                            </div>
                            <button type="button" disabled={assigning} onClick={() => setAssignPack(null)} className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50">Close</button>
                        </div>
                        {isDemo ? (
                            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-relaxed text-amber-950">
                                This is a demo. You can preview the assignment flow, but no class, student, or assignment data will be saved.
                            </div>
                        ) : (
                            <form onSubmit={handleAssignSubmit} className="space-y-4">
                                <div>
                                    <label htmlFor="practice-class" className="mb-1.5 block text-sm font-semibold text-slate-700">Class</label>
                                    {teacherClasses.length === 0 && (
                                        <p role="alert" className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                                            No classes are available yet. Create a class first, or refresh if you already have one.
                                        </p>
                                    )}
                                    <select id="practice-class" required value={selectedClassId} onChange={(event) => setSelectedClassId(event.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-900">
                                        <option value="">Select a class</option>
                                        {teacherClasses.map((classroom) => <option key={classroom.id} value={classroom.id}>{classroom.name}</option>)}
                                    </select>
                                </div>
                                <div>
                                    <label htmlFor="practice-due-date" className="mb-1.5 block text-sm font-semibold text-slate-700">Due date</label>
                                    <input id="practice-due-date" type="date" required min={new Date().toISOString().slice(0, 10)} value={dueDate} onChange={(event) => setDueDate(event.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-900" />
                                </div>
                                {assignError && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{assignError}</p>}
                                <div className="flex justify-end gap-3 pt-2">
                                    <button type="button" disabled={assigning} onClick={() => setAssignPack(null)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700">Cancel</button>
                                    <button type="submit" disabled={assigning || teacherClasses.length === 0} className="rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-60">{assigning ? 'Assigning…' : 'Assign to class'}</button>
                                </div>
                            </form>
                        )}
                        {isDemo && (
                            <div className="mt-5 flex justify-end gap-3">
                                <button type="button" onClick={() => setAssignPack(null)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700">Cancel</button>
                                <button type="button" onClick={() => { setAssignSuccess(`Demo preview: “${assignPack.title}” has not been saved or assigned to real students.`); setAssignPack(null); }} className="rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white">Preview only</button>
                            </div>
                        )}
                    </section>
                </div>
            )}
        </div>
    );
}
