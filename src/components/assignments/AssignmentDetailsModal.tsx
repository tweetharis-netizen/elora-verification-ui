import React, { useEffect, useState, useRef } from 'react';
import { X, CheckCircle2, Clock, FileText, Users, Pencil, Trash2, MoreHorizontal, AlertCircle, Loader2 } from 'lucide-react';
import * as dataService from '../../services/dataService';
import { SubmissionReviewModal } from './SubmissionReviewModal';

export interface AssignmentDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  assignmentId: string | null;
  initialData?: {
    id?: string;
    title?: string;
    className?: string;
    topic?: string;
    dueDate?: string;
    statusLabel?: string;
    status?: string;
    questionCount?: number;
    assignmentMode?: string;
    submittedCount?: number;
    totalCount?: number;
    averageScore?: number | string;
    createdAt?: string;
    updatedAt?: string;
  } | null;
  onEdit?: (assignmentId: string, topic?: string) => void;
  onDelete?: (assignmentId: string, title?: string) => void;
}

export function AssignmentDetailsModal({
  isOpen,
  onClose,
  assignmentId,
  initialData,
  onEdit,
  onDelete,
}: AssignmentDetailsModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [assignment, setAssignment] = useState<any>(null);
  const [results, setResults] = useState<dataService.TeacherAssignmentResults | null>(null);
  const [selectedStudentForReview, setSelectedStudentForReview] = useState<{ studentId: string; studentName: string } | null>(null);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);

  // Close more menu when clicking outside
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setIsMoreMenuOpen(false);
      }
    };
    if (isMoreMenuOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, [isMoreMenuOpen]);

  // Handle escape key to close
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isMoreMenuOpen) {
          setIsMoreMenuOpen(false);
        } else {
          onClose();
        }
      }
    };
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, isMoreMenuOpen, onClose]);

  // Fetch assignment data and real results when modal opens
  useEffect(() => {
    if (!isOpen || !assignmentId) {
      setAssignment(null);
      setResults(null);
      setError(null);
      setIsMoreMenuOpen(false);
      return;
    }

    let isMounted = true;
    const fetchDetails = async () => {
      setLoading(true);
      setError(null);
      setIsMoreMenuOpen(false);

      // Pre-seed with available initialData so user doesn't see a blank card
      if (initialData) {
        setAssignment({
          id: assignmentId,
          title: initialData.title,
          className: initialData.className,
          topic: initialData.topic,
          dueDate: initialData.dueDate,
          status: initialData.status,
          statusLabel: initialData.statusLabel,
          assignmentMode: initialData.assignmentMode,
          questionCount: initialData.questionCount,
          createdAt: initialData.createdAt,
          updatedAt: initialData.updatedAt,
        });
      }

      try {
        // Fetch assignment details and teacher results in parallel
        const [assignmentRes, resultsRes] = await Promise.allSettled([
          dataService.getAssignmentById(assignmentId),
          dataService.getTeacherAssignmentResults(assignmentId),
        ]);

        if (!isMounted) return;

        if (assignmentRes.status === 'fulfilled') {
          setAssignment((prev: any) => ({
            ...prev,
            ...assignmentRes.value,
          }));
        } else {
          const reason = assignmentRes.reason;
          const msg = reason?.message || '';
          if (msg.includes('not found') || msg.includes('404')) {
            setError('Assignment not found or has been deleted.');
          } else if (msg.includes('permission') || msg.includes('403') || msg.includes('Forbidden')) {
            setError('You do not have permission to view this assignment.');
          } else if (!initialData?.title) {
            setError('Unable to load assignment details.');
          }
        }

        if (resultsRes.status === 'fulfilled' && resultsRes.value) {
          setResults(resultsRes.value);
        } else {
          setResults(null);
        }
      } catch (err: any) {
        if (!isMounted) return;
        console.warn('[AssignmentDetailsModal] Error fetching details:', err);
        if (!initialData?.title) {
          setError(err?.message || 'Unable to load assignment details.');
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    fetchDetails();

    return () => {
      isMounted = false;
    };
  }, [isOpen, assignmentId, initialData]);

  if (!isOpen) return null;

  // Derive display values
  const title = assignment?.title || initialData?.title || 'Assignment Details';
  const description = assignment?.description || assignment?.topic || initialData?.topic || '';
  const rawStatus = assignment?.status || initialData?.status || '';
  const rawStatusLabel = assignment?.statusLabel || initialData?.statusLabel || '';
  const isPublished =
    rawStatus === 'published' ||
    rawStatusLabel.toLowerCase().includes('published') ||
    assignment?.isPublished === true;
  const isDraft = !isPublished;

  const targetClass =
    assignment?.className ||
    assignment?.class_name ||
    initialData?.className ||
    'All Classes';

  // Format Due Date
  const rawDueDate = assignment?.dueDate || assignment?.due_date || initialData?.dueDate;
  let formattedDueDate = 'No due date';
  if (rawDueDate && rawDueDate !== 'No date') {
    try {
      const parsed = new Date(rawDueDate);
      if (!Number.isNaN(parsed.getTime())) {
        formattedDueDate = parsed.toLocaleDateString(undefined, {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        });
      }
    } catch {
      formattedDueDate = String(rawDueDate);
    }
  }

  // Format Question Count
  const questionsList = Array.isArray(assignment?.questions) ? assignment.questions : [];
  const questionCount =
    questionsList.length > 0
      ? questionsList.length
      : assignment?.questionCount || initialData?.questionCount || null;

  // Format Mode
  const rawMode = assignment?.assignmentMode || assignment?.assignment_mode || initialData?.assignmentMode || 'standard';
  const formattedMode =
    rawMode === 'practice'
      ? 'Practice'
      : rawMode === 'hybrid'
      ? 'Hybrid'
      : rawMode === 'interactive'
      ? 'Interactive'
      : 'Standard';

  // Format Created & Updated Dates
  const formatIsoDate = (val?: string) => {
    if (!val) return null;
    try {
      const d = new Date(val);
      if (Number.isNaN(d.getTime())) return null;
      return d.toLocaleDateString(undefined, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return null;
    }
  };

  const createdDate = formatIsoDate(assignment?.createdAt || assignment?.created_at || initialData?.createdAt);
  const updatedDate = formatIsoDate(assignment?.updatedAt || assignment?.updated_at || initialData?.updatedAt);

  // Real Student Performance calculation
  // Strictly enforce: NO fake metrics, NO fake 0%
  let realSubmittedCount: number | null = null;
  let realTotalCount: number | null = null;
  let realAverageScore: number | null = null;
  let hasRealResults = false;

  if (results && Array.isArray(results.students) && results.students.length > 0) {
    const totalStudents = results.students.length;
    const submittedList = results.students.filter((s: any) => s.status === 'submitted' || s.score !== null);
    const scoredList = results.students.filter((s: any) => typeof s.score === 'number' && !Number.isNaN(s.score));

    realSubmittedCount = submittedList.length;
    realTotalCount = totalStudents;

    if (scoredList.length > 0) {
      const totalScore = scoredList.reduce((acc: number, s: any) => acc + (s.score || 0), 0);
      realAverageScore = Math.round(totalScore / scoredList.length);
    }

    // Only surface if there is genuine student submission data
    if (realSubmittedCount > 0 || scoredList.length > 0) {
      hasRealResults = true;
    }
  } else if (
    typeof initialData?.submittedCount === 'number' &&
    typeof initialData?.totalCount === 'number' &&
    initialData.totalCount > 0 &&
    initialData.submittedCount > 0
  ) {
    realSubmittedCount = initialData.submittedCount;
    realTotalCount = initialData.totalCount;
    if (typeof initialData.averageScore === 'number') {
      realAverageScore = initialData.averageScore;
    } else if (typeof initialData.averageScore === 'string' && initialData.averageScore !== '--') {
      const parsedScore = parseInt(initialData.averageScore, 10);
      if (!Number.isNaN(parsedScore)) realAverageScore = parsedScore;
    }
    hasRealResults = true;
  }

  const weakTopics = Array.isArray(results?.weakTopics) ? results.weakTopics : [];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="assignment-details-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-900/40 backdrop-blur-xs transition-opacity animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="relative bg-white dark:bg-zinc-900 rounded-2xl shadow-xl border border-slate-200 dark:border-zinc-800 w-full max-w-xl flex flex-col max-h-[90vh] overflow-hidden animate-in zoom-in-95 duration-200 text-slate-800 dark:text-zinc-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between p-6 pb-4 border-b border-slate-100 dark:border-zinc-800">
          <div className="min-w-0 pr-4">
            <span className="text-[11px] font-bold uppercase tracking-widest text-slate-400 dark:text-zinc-500">
              Assignment
            </span>
            <div className="flex items-center gap-3 mt-1 flex-wrap">
              <h2
                id="assignment-details-title"
                className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white truncate"
              >
                {title}
              </h2>
              {isPublished ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60">
                  <CheckCircle2 size={12} className="text-emerald-600 dark:text-emerald-400" />
                  Published
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700">
                  <FileText size={12} className="text-slate-500 dark:text-zinc-400" />
                  Draft
                </span>
              )}
            </div>
            {description && (
              <p className="mt-2 text-sm text-slate-600 dark:text-zinc-400 leading-relaxed line-clamp-2">
                {description}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close assignment details"
            className="p-2 -mr-2 -mt-1 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {loading && !assignment?.title ? (
            <div className="flex flex-col items-center justify-center py-12 text-slate-400">
              <Loader2 size={24} className="animate-spin text-teal-600 mb-2" />
              <p className="text-sm font-medium">Loading assignment details...</p>
            </div>
          ) : error ? (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-start gap-3">
              <AlertCircle size={18} className="shrink-0 mt-0.5" />
              <div className="text-sm font-medium">{error}</div>
            </div>
          ) : (
            <>
              {/* Assignment Information Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                <div className="bg-slate-50/70 dark:bg-zinc-800/50 p-3.5 rounded-xl border border-slate-100 dark:border-zinc-800">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-zinc-500 block mb-1">
                    Class
                  </span>
                  <span className="text-sm font-semibold text-slate-800 dark:text-zinc-200 truncate block">
                    {targetClass}
                  </span>
                </div>

                <div className="bg-slate-50/70 dark:bg-zinc-800/50 p-3.5 rounded-xl border border-slate-100 dark:border-zinc-800">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-zinc-500 block mb-1">
                    Due
                  </span>
                  <span className="text-sm font-semibold text-slate-800 dark:text-zinc-200 flex items-center gap-1.5 truncate">
                    <Clock size={13} className="text-slate-400 shrink-0" />
                    {formattedDueDate}
                  </span>
                </div>

                <div className="bg-slate-50/70 dark:bg-zinc-800/50 p-3.5 rounded-xl border border-slate-100 dark:border-zinc-800">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-zinc-500 block mb-1">
                    Questions
                  </span>
                  <span className="text-sm font-semibold text-slate-800 dark:text-zinc-200 block">
                    {questionCount !== null ? `${questionCount} questions` : '--'}
                  </span>
                </div>

                <div className="bg-slate-50/70 dark:bg-zinc-800/50 p-3.5 rounded-xl border border-slate-100 dark:border-zinc-800">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-zinc-500 block mb-1">
                    Mode
                  </span>
                  <span className="text-sm font-semibold text-slate-800 dark:text-zinc-200 block">
                    {formattedMode}
                  </span>
                </div>

                {createdDate && (
                  <div className="bg-slate-50/70 dark:bg-zinc-800/50 p-3.5 rounded-xl border border-slate-100 dark:border-zinc-800">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-zinc-500 block mb-1">
                      Created
                    </span>
                    <span className="text-sm font-semibold text-slate-800 dark:text-zinc-200 block">
                      {createdDate}
                    </span>
                  </div>
                )}

                {updatedDate && (
                  <div className="bg-slate-50/70 dark:bg-zinc-800/50 p-3.5 rounded-xl border border-slate-100 dark:border-zinc-800">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-zinc-500 block mb-1">
                      Updated
                    </span>
                    <span className="text-sm font-semibold text-slate-800 dark:text-zinc-200 block">
                      {updatedDate}
                    </span>
                  </div>
                )}
              </div>

              {/* Student Performance (ONLY if backed by real data) */}
              {hasRealResults && (
                <div className="pt-4 border-t border-slate-100 dark:border-zinc-800">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400 mb-3">
                    Student Progress
                  </h3>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="p-4 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50/40 dark:bg-zinc-800/40">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-zinc-500 block mb-1">
                        Submissions
                      </span>
                      <span className="text-lg font-bold text-slate-800 dark:text-zinc-100 tabular-nums font-mono">
                        {realSubmittedCount} / {realTotalCount} submitted
                      </span>
                    </div>

                    {realAverageScore !== null && (
                      <div className="p-4 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50/40 dark:bg-zinc-800/40">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-zinc-500 block mb-1">
                          Average Score
                        </span>
                        <span className="text-lg font-bold text-slate-800 dark:text-zinc-100 tabular-nums font-mono">
                          {realAverageScore}%
                        </span>
                      </div>
                    )}
                  </div>

                  {weakTopics.length > 0 && (
                    <div className="mt-4 p-3.5 rounded-xl bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40">
                      <span className="text-xs font-semibold text-amber-800 dark:text-amber-300 block mb-2">
                        Topics Needing Attention
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {weakTopics.map((topic: string) => (
                          <span
                            key={topic}
                            className="px-2.5 py-1 bg-white dark:bg-zinc-800 text-amber-700 dark:text-amber-300 rounded-lg text-xs font-medium border border-amber-200 dark:border-amber-800"
                          >
                            {topic}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Student Submissions List */}
              {results && Array.isArray(results.students) && (
                <div className="pt-4 border-t border-slate-100 dark:border-zinc-800">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400 mb-3">
                    Student Submissions
                  </h3>
                  {results.students.length === 0 ? (
                    <div className="text-center py-6 border border-dashed border-slate-200 dark:border-zinc-700 rounded-xl">
                      <p className="text-xs text-slate-500 dark:text-zinc-400">No student submissions yet.</p>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-xl overflow-hidden">
                      {results.students.map((student) => {
                        const isSubmitted = student.status === 'submitted';
                        const hasScore = student.score !== null && student.score !== undefined;
                        const formattedDate = student.updatedAt ? formatIsoDate(student.updatedAt) : null;

                        return (
                          <div
                            key={student.studentId}
                            className="p-3.5 flex items-center justify-between gap-3 bg-white dark:bg-zinc-900 hover:bg-slate-50/50 dark:hover:bg-zinc-800/50 transition-colors"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-semibold text-slate-800 dark:text-zinc-100 truncate">
                                  {student.studentName}
                                </span>
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                                    isSubmitted
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60'
                                      : student.status === 'in_progress'
                                      ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60'
                                      : student.status === 'overdue'
                                      ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60'
                                      : 'bg-slate-50 text-slate-600 border-slate-200 dark:bg-zinc-800 dark:text-zinc-400 dark:border-zinc-700'
                                  }`}
                                >
                                  {student.status === 'not_started'
                                    ? 'Not Started'
                                    : student.status === 'in_progress'
                                    ? 'In Progress'
                                    : student.status === 'submitted'
                                    ? 'Submitted'
                                    : student.status === 'overdue'
                                    ? 'Overdue'
                                    : student.status}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 mt-1 text-xs text-slate-500 dark:text-zinc-400">
                                {hasScore && (
                                  <span className="font-semibold text-slate-700 dark:text-zinc-300">
                                    Score: {student.score}%
                                  </span>
                                )}
                                {hasScore && formattedDate && <span>•</span>}
                                {formattedDate && (
                                  <span>{isSubmitted ? `Submitted ${formattedDate}` : `Updated ${formattedDate}`}</span>
                                )}
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => setSelectedStudentForReview({ studentId: student.studentId, studentName: student.studentName })}
                              className="shrink-0 px-3 py-1.5 text-xs font-semibold rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-700 dark:bg-teal-950/40 dark:hover:bg-teal-900/60 dark:text-teal-300 border border-teal-200 dark:border-teal-800 transition-colors cursor-pointer"
                            >
                              Review
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Actions Footer */}
        <div className="p-4 sm:p-5 border-t border-slate-100 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900/80 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-semibold text-slate-600 hover:text-slate-800 dark:text-zinc-400 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 rounded-xl transition-colors cursor-pointer"
          >
            Close
          </button>

          <div className="flex items-center gap-2">
            {/* Primary Action: Edit (Pencil) */}
            {onEdit && assignmentId && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEdit(assignmentId, title);
                }}
                title="Edit assignment"
                aria-label="Edit assignment"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-sm font-bold shadow-xs transition-all active:scale-95 cursor-pointer"
              >
                <Pencil size={15} />
                <span>Edit</span>
              </button>
            )}

            {/* Overflow Menu: More (...) */}
            {onDelete && assignmentId && (
              <div className="relative" ref={moreMenuRef}>
                <button
                  type="button"
                  onClick={() => setIsMoreMenuOpen(!isMoreMenuOpen)}
                  title="More assignment actions"
                  aria-label="More assignment actions"
                  className={`p-2 rounded-xl border transition-all cursor-pointer ${
                    isMoreMenuOpen
                      ? 'bg-slate-100 dark:bg-zinc-800 border-slate-300 dark:border-zinc-600 text-slate-700 dark:text-zinc-200'
                      : 'border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-slate-500 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-700 shadow-xs'
                  }`}
                >
                  <MoreHorizontal size={17} />
                </button>

                {isMoreMenuOpen && (
                  <div className="absolute right-0 bottom-full mb-2 w-36 bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-xl shadow-lg z-20 py-1 overflow-hidden animate-in fade-in zoom-in-95">
                    <button
                      type="button"
                      onClick={() => {
                        setIsMoreMenuOpen(false);
                        onClose();
                        onDelete(assignmentId, title);
                      }}
                      title="Delete assignment"
                      aria-label="Delete assignment"
                      className="w-full text-left px-3 py-2 text-sm text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center gap-2 font-medium transition-colors cursor-pointer"
                    >
                      <Trash2 size={14} />
                      <span>Delete</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {selectedStudentForReview && assignmentId && (
        <SubmissionReviewModal
          isOpen={!!selectedStudentForReview}
          onClose={async () => {
            setSelectedStudentForReview(null);
            try {
              const updated = await dataService.getTeacherAssignmentResults(assignmentId);
              if (updated) setResults(updated);
            } catch {}
          }}
          assignmentId={assignmentId}
          studentId={selectedStudentForReview.studentId}
          studentName={selectedStudentForReview.studentName}
        />
      )}
    </div>
  );
}
