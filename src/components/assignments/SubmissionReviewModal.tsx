import React, { useEffect, useState } from 'react';
import { X, CheckCircle2, AlertTriangle, XCircle, Loader2 } from 'lucide-react';
import { getSubmissionDetail, getAuthHeaders } from '../../services/dataService';
import { API_BASE } from '../../config/api';

interface SubmissionReviewModalProps {
    isOpen: boolean;
    onClose: () => void;
    assignmentId: string;
    studentId: string;
    studentName: string;
}

export function SubmissionReviewModal({ isOpen, onClose, assignmentId, studentId, studentName }: SubmissionReviewModalProps) {
    const [loading, setLoading] = useState(false);
    const [data, setData] = useState<any>(null);
    const [error, setError] = useState<string | null>(null);

    const [scoreInput, setScoreInput] = useState<string>('');
    const [feedbackInput, setFeedbackInput] = useState<string>('');
    const [isSubmittingGrade, setIsSubmittingGrade] = useState(false);
    const [gradeSuccess, setGradeSuccess] = useState(false);
    const [gradeError, setGradeError] = useState<string | null>(null);

    useEffect(() => {
        if (!isOpen) return;
        
        let isMounted = true;
        const loadData = async () => {
            setLoading(true);
            setError(null);
            setGradeSuccess(false);
            setGradeError(null);
            try {
                const result = await getSubmissionDetail(assignmentId, studentId);
                if (isMounted) {
                    setData(result);
                    if (result?.evaluation?.score !== undefined && result?.evaluation?.score !== null) {
                        setScoreInput(String(result.evaluation.score));
                    } else {
                        setScoreInput('');
                    }
                    if (result?.evaluation?.ai_feedback) {
                        setFeedbackInput(result.evaluation.ai_feedback);
                    } else {
                        setFeedbackInput('');
                    }
                }
            } catch (err: any) {
                if (isMounted) setError(err.message || 'Failed to load submission');
            } finally {
                if (isMounted) setLoading(false);
            }
        };

        loadData();
        return () => { isMounted = false; };
    }, [isOpen, assignmentId, studentId]);

    const submitGrade = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        const submissionId = data?.submission?.id;
        if (!submissionId) {
            setGradeError("Submission ID not found");
            return;
        }

        setIsSubmittingGrade(true);
        setGradeError(null);
        setGradeSuccess(false);

        try {
            const numScore = Number(scoreInput);
            if (isNaN(numScore) || numScore < 0 || numScore > 100) {
                throw new Error("Please enter a valid score between 0 and 100.");
            }

            let headers: Record<string, string> = { 'Content-Type': 'application/json' };
            try { headers = { ...getAuthHeaders(), 'Content-Type': 'application/json' }; } catch (e) {}

            const res = await fetch(`${API_BASE}/submissions/${submissionId}/grade`, {
                method: 'POST',
                headers,
                body: JSON.stringify({
                    score: numScore,
                    feedback: feedbackInput,
                }),
            });

            if (!res.ok) {
                const errData = await res.json();
                throw new Error(errData.error || 'Failed to grade submission');
            }

            const resData = await res.json();
            setGradeSuccess(true);
            setData((prev: any) => ({
                ...prev,
                submission: { ...prev?.submission, status: 'graded' },
                evaluation: {
                    ...prev?.evaluation,
                    score: numScore,
                    ai_feedback: feedbackInput,
                },
            }));
        } catch (err: any) {
            console.error('Grading error:', err);
            setGradeError(err.message || 'Failed to grade submission');
        } finally {
            setIsSubmittingGrade(false);
        }
    };

    if (!isOpen) return null;

    // We assume data.submission.content is a string that might be parseable JSON array,
    // or just a raw string answer.
    let studentAnswers: string[] = [];
    if (data?.submission?.content) {
        try {
            studentAnswers = JSON.parse(data.submission.content);
            if (!Array.isArray(studentAnswers)) {
                studentAnswers = [data.submission.content];
            }
        } catch (e) {
            studentAnswers = [data.submission.content];
        }
    }

    const score = data?.evaluation?.score ?? null;
    const aiFeedback = data?.evaluation?.ai_feedback ?? '';

    let badgeColor = 'bg-slate-100 text-slate-700';
    let BadgeIcon = null;
    
    if (score !== null) {
        if (score >= 80) {
            badgeColor = 'bg-emerald-50 text-emerald-700 border-emerald-200';
            BadgeIcon = CheckCircle2;
        } else if (score >= 50) {
            badgeColor = 'bg-amber-50 text-amber-700 border-amber-200';
            BadgeIcon = AlertTriangle;
        } else {
            badgeColor = 'bg-red-50 text-red-700 border-red-200';
            BadgeIcon = XCircle;
        }
    }

    return (
        <div className="fixed inset-0 z-[100] backdrop-blur-sm bg-slate-900/40 flex items-center justify-center p-4 sm:p-6" onClick={onClose}>
            <div 
                className="bg-white rounded-2xl shadow-xl w-full max-w-3xl flex flex-col max-h-[90vh] overflow-hidden"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="flex items-center justify-between p-5 sm:p-6 border-b border-slate-100">
                    <div>
                        <h2 className="text-xl font-bold text-slate-900">Submission Review</h2>
                        <p className="text-sm font-medium text-slate-500 mt-1">{studentName}</p>
                    </div>
                    <button 
                        onClick={onClose}
                        className="p-2 -mr-2 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-50 transition-colors"
                    >
                        <X size={20} />
                    </button>
                </div>

                {/* Content */}
                <div className="flex-1 overflow-y-auto p-5 sm:p-6 bg-slate-50/50">
                    {loading && (
                        <div className="flex flex-col items-center justify-center py-12 text-slate-400">
                            <Loader2 size={24} className="animate-spin mb-3" />
                            <p className="text-sm">Loading submission...</p>
                        </div>
                    )}

                    {error && (
                        <div className="p-4 rounded-xl bg-red-50 border border-red-100 text-red-600 text-sm">
                            {error}
                        </div>
                    )}

                    {!loading && !error && data && (
                        <div className="space-y-6">
                            {/* Score & AI Feedback */}
                            {score !== null && (
                                <div className="flex items-center gap-3">
                                    <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-sm font-semibold ${badgeColor}`}>
                                        {BadgeIcon && <BadgeIcon size={16} />}
                                        Score: {score}%
                                    </div>
                                </div>
                            )}

                            {aiFeedback && (
                                <div className="bg-slate-50 border-l-2 border-teal-500 p-4 rounded-r-xl shadow-sm">
                                    <h4 className="text-xs font-bold text-teal-700 uppercase tracking-wider mb-2">AI Evaluation</h4>
                                    <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">{aiFeedback}</p>
                                </div>
                            )}

                            {/* Teacher Grading Panel */}
                            <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-sm space-y-4">
                                <div className="flex items-center justify-between">
                                    <h3 className="text-sm font-bold text-slate-800 tracking-tight">Teacher Grading Panel</h3>
                                    {data?.submission?.status === 'graded' && (
                                        <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                                            Graded
                                        </span>
                                    )}
                                </div>

                                {gradeError && (
                                    <div className="p-3 text-xs rounded-lg bg-red-50 border border-red-100 text-red-600 font-medium">
                                        {gradeError}
                                    </div>
                                )}

                                {gradeSuccess && (
                                    <div className="p-3 text-xs rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 font-medium flex items-center gap-1.5">
                                        <CheckCircle2 size={16} />
                                        Grade submitted and returned successfully!
                                    </div>
                                )}

                                <div className="flex items-center gap-3">
                                    <label className="text-xs font-semibold text-slate-600 shrink-0">Score:</label>
                                    <input 
                                        type="number" 
                                        placeholder="Score (0-100)" 
                                        min={0}
                                        max={100}
                                        value={scoreInput}
                                        onChange={(e) => setScoreInput(e.target.value)}
                                        className="w-24 px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-1 text-center font-medium focus:border-teal-500 focus:ring-teal-500" 
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">Feedback:</label>
                                    <textarea 
                                        placeholder="Add feedback for the student..." 
                                        value={feedbackInput}
                                        onChange={(e) => setFeedbackInput(e.target.value)}
                                        className="w-full px-3 py-2 border border-gray-200 rounded-xl focus:outline-none focus:ring-1 resize-none min-h-[80px] focus:border-teal-500 focus:ring-teal-500"
                                    ></textarea>
                                </div>

                                <button 
                                    onClick={submitGrade}
                                    disabled={isSubmittingGrade}
                                    className="w-full px-4 py-2.5 text-white rounded-xl font-medium shadow-sm transition-all bg-teal-600 hover:bg-teal-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                                >
                                    {isSubmittingGrade ? (
                                        <>
                                            <Loader2 size={16} className="animate-spin" />
                                            Submitting Grade...
                                        </>
                                    ) : (
                                        'Return Grade'
                                    )}
                                </button>
                            </div>

                            {/* Q&A List */}
                            <div className="space-y-6 mt-8">
                                {(data.questions || []).map((q: any, i: number) => {
                                    const ans = studentAnswers[i] || 'No answer provided.';
                                    return (
                                        <div key={i} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
                                            <h3 className="font-bold text-slate-800 mb-3">{i + 1}. {q.text || q}</h3>
                                            <div className="bg-slate-50 p-4 rounded-lg text-slate-700 text-sm whitespace-pre-wrap">
                                                {ans}
                                            </div>
                                        </div>
                                    );
                                })}
                                
                                {/* Fallback if no questions but answers exist */}
                                {(!data.questions || data.questions.length === 0) && studentAnswers.map((ans, i) => (
                                    <div key={i} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
                                        <h3 className="font-bold text-slate-800 mb-3">Response {i + 1}</h3>
                                        <div className="bg-slate-50 p-4 rounded-lg text-slate-700 text-sm whitespace-pre-wrap">
                                            {ans}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
