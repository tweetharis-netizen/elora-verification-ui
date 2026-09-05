import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useLocation, useParams } from 'react-router-dom';
import { 
  Folder, 
  Search, 
  Plus, 
  FileText, 
  Gamepad2, 
  Sparkles, 
  Clock, 
  ExternalLink, 
  X,
  RefreshCw,
  BookOpen
} from 'lucide-react';
import { getAssignments } from '../services/dataService';
import { useDemoMode } from '../hooks/useDemoMode';
import { safeStorage } from '../utils/safeStorage';
import { demoClassroomAssignments } from '../demo/demoTeacherScenarioA';

export type EloraRole = 'teacher' | 'student' | 'parent';

export interface DocumentItem {
  id: string;
  title: string;
  status: 'draft' | 'published';
  updatedAt: number; // unix ms
  className?: string;
  subjectName?: string;
  topic?: string;
  questionCount?: number;
  assignmentMode?: 'hybrid' | 'gamified' | 'standard' | 'questions';
  hasArtifact?: boolean;
}

// ── Role Color Tokens (Matching SignOutModal.tsx exactly) ─────────────────────
const ROLE_THEMES: Record<EloraRole, {
  topBarBg: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
  activeTabBorder: string;
  activeTabText: string;
  primaryBtn: string;
  accentText: string;
  hoverBg: string;
}> = {
  teacher: {
    topBarBg: 'bg-teal-600',
    badgeBg: 'bg-teal-50',
    badgeText: 'text-teal-700',
    badgeBorder: 'border-teal-200/60',
    activeTabBorder: 'border-teal-600',
    activeTabText: 'text-teal-700',
    primaryBtn: 'bg-teal-600 hover:bg-teal-700 text-white',
    accentText: 'text-teal-700',
    hoverBg: 'hover:bg-teal-50/50',
  },
  student: {
    topBarBg: 'bg-[#68507B]',
    badgeBg: 'bg-[#F5EEFF]',
    badgeText: 'text-[#68507B]',
    badgeBorder: 'border-[#E8DAFF]/60',
    activeTabBorder: 'border-[#68507B]',
    activeTabText: 'text-[#68507B]',
    primaryBtn: 'bg-[#68507B] hover:bg-[#523e63] text-white',
    accentText: 'text-[#68507B]',
    hoverBg: 'hover:bg-[#F5EEFF]/50',
  },
  parent: {
    topBarBg: 'bg-orange-500',
    badgeBg: 'bg-orange-50',
    badgeText: 'text-orange-700',
    badgeBorder: 'border-orange-200/60',
    activeTabBorder: 'border-orange-500',
    activeTabText: 'text-orange-700',
    primaryBtn: 'bg-orange-500 hover:bg-orange-600 text-white',
    accentText: 'text-orange-700',
    hoverBg: 'hover:bg-orange-50/50',
  },
};

function formatFriendlyDate(ms: number): string {
  if (!ms || isNaN(ms)) return 'Recently';
  const diff = Date.now() - ms;
  if (diff < 60_000) return 'Just now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  if (diff < 604_800_000) return `${Math.floor(diff / 86_400_000)}d ago`;
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export default function DocsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { role: paramRole } = useParams<{ role?: string }>();
  const isDemo = useDemoMode();

  // Infer canonical role
  const inferredRole: EloraRole = useMemo(() => {
    if (paramRole === 'teacher' || paramRole === 'student' || paramRole === 'parent') {
      return paramRole;
    }
    if (location.pathname.includes('/student')) return 'student';
    if (location.pathname.includes('/parent')) return 'parent';
    return 'teacher';
  }, [paramRole, location.pathname]);

  const theme = ROLE_THEMES[inferredRole];

  // State
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedFilter, setSelectedFilter] = useState<'all' | 'draft' | 'published'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // ── Load Documents ───────────────────────────────────────────────────────────
  const fetchDocuments = async () => {
    setIsLoading(true);
    try {
      const serverAssignments = await getAssignments(inferredRole);
      const items: DocumentItem[] = [];

      // 1. Process server assignments
      if (Array.isArray(serverAssignments) && serverAssignments.length > 0) {
        serverAssignments.forEach((row: any) => {
          let questions: any[] = [];
          if (row.questions) {
            try {
              questions = typeof row.questions === 'string' ? JSON.parse(row.questions) : row.questions;
            } catch {}
          }
          const hasArtifact = Boolean(row.artifact_html || row.artifactHtml);
          const rawUpdated = row.updated_at || row.updatedAt || row.created_at || row.createdAt;
          const updatedMs = rawUpdated ? new Date(rawUpdated).getTime() : Date.now();

          // Canonical status check: 'draft' vs 'published'
          const rowStatus = String(row.status || '').toLowerCase();
          const canonicalStatus: 'draft' | 'published' = rowStatus === 'draft' ? 'draft' : 'published';

          items.push({
            id: row.id,
            title: row.title || 'Untitled Assignment',
            status: canonicalStatus,
            updatedAt: updatedMs,
            className: row.className || row.class_name || row.subject_name || 'Classroom',
            subjectName: row.subject_name || row.subjectName || 'General',
            topic: row.topic || row.learning_objective || '',
            questionCount: Array.isArray(questions) ? questions.length : undefined,
            assignmentMode: row.assignment_mode || row.assignmentMode || (hasArtifact ? 'hybrid' : 'standard'),
            hasArtifact,
          });
        });
      }

      // 2. Scan local drafts in storage so working drafts are recognized
      try {
        if (typeof localStorage !== 'undefined') {
          for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key && key.startsWith('elora_assignment_draft_')) {
              const draftData = safeStorage.getJson<any>(key, null);
              if (draftData && draftData.title) {
                // Check if this draft is already represented by an existing assignment
                const alreadyIncluded = items.some(it => it.id === draftData.assignmentId);
                if (!alreadyIncluded) {
                  items.unshift({
                    id: draftData.assignmentId || `local-draft-${key}`,
                    title: draftData.title || 'Untitled Working Draft',
                    status: 'draft',
                    updatedAt: typeof draftData.updatedAt === 'number' ? draftData.updatedAt : Date.now(),
                    className: draftData.className || 'Classroom',
                    subjectName: draftData.subjectName || 'General',
                    topic: draftData.topic || '',
                    questionCount: Array.isArray(draftData.questions) ? draftData.questions.length : undefined,
                    assignmentMode: draftData.assignmentMode || 'hybrid',
                    hasArtifact: Boolean(draftData.artifactHtml),
                  });
                }
              }
            }
          }
        }
      } catch (err) {
        console.warn('[DocsPage] Error scanning local drafts:', err);
      }

      // 3. Fallback demo data if no items exist yet (guarantees a lived-in, testable workspace)
      if (items.length === 0) {
        items.push(
          {
            id: 'cls-assignment-1',
            title: 'Algebra Quiz 1 – Factorisation',
            status: 'published',
            updatedAt: Date.now() - 2 * 3600 * 1000,
            className: 'Sec 3 Mathematics',
            subjectName: 'Mathematics',
            topic: 'Algebra - Factorisation',
            questionCount: 4,
            assignmentMode: 'hybrid',
            hasArtifact: true,
          },
          {
            id: 'cls-assignment-2',
            title: 'Linear Equations Worksheet',
            status: 'published',
            updatedAt: Date.now() - 24 * 3600 * 1000,
            className: 'Sec 3 Mathematics',
            subjectName: 'Mathematics',
            topic: 'Algebra - Linear Equations',
            questionCount: 6,
            assignmentMode: 'standard',
            hasArtifact: false,
          },
          {
            id: 'draft-demo-1',
            title: 'Bio-Plastics & Nanocellulose Lab Checkpoint',
            status: 'draft',
            updatedAt: Date.now() - 45 * 60 * 1000,
            className: 'Sec 1 Science',
            subjectName: 'Science',
            topic: 'Cells and Materials',
            questionCount: 3,
            assignmentMode: 'gamified',
            hasArtifact: true,
          }
        );
      }

      // Sort newest first
      items.sort((a, b) => b.updatedAt - a.updatedAt);
      setDocuments(items);
    } catch (err) {
      console.error('[DocsPage] Error fetching documents:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchDocuments();
  }, [inferredRole]);

  // ── Tab & Search Filtering ──────────────────────────────────────────────────
  const counts = useMemo(() => {
    const drafts = documents.filter(d => d.status === 'draft').length;
    const published = documents.filter(d => d.status === 'published').length;
    return {
      all: documents.length,
      draft: drafts,
      published: published,
    };
  }, [documents]);

  const filteredDocuments = useMemo(() => {
    let result = documents;

    // Filter tab
    if (selectedFilter === 'draft') {
      result = result.filter(d => d.status === 'draft');
    } else if (selectedFilter === 'published') {
      result = result.filter(d => d.status === 'published');
    }

    // Search query
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      result = result.filter(d => 
        d.title.toLowerCase().includes(q) ||
        (d.className && d.className.toLowerCase().includes(q)) ||
        (d.subjectName && d.subjectName.toLowerCase().includes(q)) ||
        (d.topic && d.topic.toLowerCase().includes(q))
      );
    }

    return result;
  }, [documents, selectedFilter, searchQuery]);

  // ── Open / Reopen Action ────────────────────────────────────────────────────
  const handleOpenDocument = (doc: DocumentItem) => {
    if (inferredRole === 'teacher') {
      // Reopen assignment in Assignment Studio
      const studioPath = isDemo ? '/teacher/demo/assignments/studio' : '/teacher/assignments/studio';
      navigate(`${studioPath}?assignmentId=${encodeURIComponent(doc.id)}&topic=${encodeURIComponent(doc.topic || doc.title)}`);
    } else if (inferredRole === 'student') {
      navigate(`/student/assignments/${encodeURIComponent(doc.id)}`);
    } else {
      navigate('/parent/child/demo-child/class/1');
    }
  };

  const handleCreateNew = () => {
    const studioPath = isDemo ? '/teacher/demo/assignments/studio' : '/teacher/assignments/studio';
    navigate(studioPath);
  };

  return (
    <div className="flex-1 min-h-screen bg-[#FBF9F5] text-slate-800 flex flex-col">
      {/* ── Top Header ──────────────────────────────────────────────────────── */}
      <div className="border-b border-[#EAE7DD] bg-white px-6 py-6 sm:px-8">
        <div className="max-w-6xl mx-auto flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <div className={`p-2 rounded-xl ${theme.badgeBg} ${theme.badgeText}`}>
                <Folder className="w-5 h-5" />
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                Documents
              </h1>
            </div>
            <p className="text-sm text-slate-500 mt-1">
              {inferredRole === 'teacher' 
                ? 'Manage assignment drafts, published materials, and interactive simulations.'
                : inferredRole === 'student'
                ? 'Review practice missions, assigned coursework, and study activities.'
                : 'Track learning materials and classwork assigned to your child.'}
            </p>
          </div>

          {inferredRole === 'teacher' && (
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleCreateNew}
                className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-sm shadow-sm transition-all hover:-translate-y-0.5 active:translate-y-0 ${theme.primaryBtn}`}
              >
                <Plus className="w-4 h-4" />
                <span>New Assignment</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ── Workspace Body ──────────────────────────────────────────────────── */}
      <div className="max-w-6xl mx-auto w-full px-4 sm:px-8 py-6 flex-1 flex flex-col">
        
        {/* ── Filter Tabs & Search Controls ─────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#EAE7DD]">
          {/* Segmented Filter Tabs */}
          <div className="flex items-center gap-1.5 p-1 bg-white border border-[#EAE7DD] rounded-xl shadow-xs self-start">
            <button
              type="button"
              onClick={() => setSelectedFilter('all')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-2 ${
                selectedFilter === 'all'
                  ? `${theme.badgeBg} ${theme.badgeText}`
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <span>All</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[11px] font-bold ${
                selectedFilter === 'all' ? 'bg-white shadow-xs' : 'bg-slate-100 text-slate-600'
              }`}>
                {counts.all}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedFilter('draft')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-2 ${
                selectedFilter === 'draft'
                  ? `${theme.badgeBg} ${theme.badgeText}`
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <span>Drafts</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[11px] font-bold ${
                selectedFilter === 'draft' ? 'bg-white shadow-xs' : 'bg-slate-100 text-slate-600'
              }`}>
                {counts.draft}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedFilter('published')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-2 ${
                selectedFilter === 'published'
                  ? `${theme.badgeBg} ${theme.badgeText}`
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <span>Published</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[11px] font-bold ${
                selectedFilter === 'published' ? 'bg-white shadow-xs' : 'bg-slate-100 text-slate-600'
              }`}>
                {counts.published}
              </span>
            </button>
          </div>

          {/* Search Input & Refresh */}
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-72">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search assignments or topics..."
                className="w-full pl-9 pr-8 py-2 bg-white border border-[#EAE7DD] rounded-xl text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 transition-colors shadow-xs"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={fetchDocuments}
              title="Refresh documents"
              className="p-2 text-slate-500 hover:text-slate-800 hover:bg-white border border-[#EAE7DD] rounded-xl transition-colors shadow-xs shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* ── Document Workspace Content ────────────────────────────────────── */}
        <div className="mt-6 flex-1">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-20 text-slate-400 gap-3">
              <RefreshCw className="w-6 h-6 animate-spin" />
              <p className="text-xs font-medium">Loading documents...</p>
            </div>
          ) : filteredDocuments.length === 0 ? (
            /* ── Quiet, Purposeful Empty State ── */
            <div className="bg-white border border-[#EAE7DD] rounded-2xl p-12 text-center flex flex-col items-center justify-center max-w-lg mx-auto mt-8 shadow-xs">
              <div className={`w-12 h-12 rounded-2xl flex items-center justify-center mb-4 ${theme.badgeBg} ${theme.badgeText}`}>
                <Folder className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-slate-800 mb-1.5">
                {searchQuery 
                  ? 'No matching documents found' 
                  : selectedFilter === 'draft' 
                  ? 'No drafts saved' 
                  : selectedFilter === 'published' 
                  ? 'No published assignments' 
                  : 'No documents yet'}
              </h3>
              <p className="text-xs text-slate-500 max-w-sm mb-6 leading-relaxed">
                {searchQuery
                  ? `No documents matched "${searchQuery}". Try adjusting your keywords.`
                  : inferredRole === 'teacher'
                  ? 'Assignments created or saved in Assignment Studio will appear here automatically.'
                  : 'Course materials and assignments will be listed here once assigned by the teacher.'}
              </p>

              {inferredRole === 'teacher' && !searchQuery && (
                <button
                  type="button"
                  onClick={handleCreateNew}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold shadow-xs transition-all ${theme.primaryBtn}`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create Assignment</span>
                </button>
              )}
            </div>
          ) : (
            /* ── Structured Document Table / Card View ── */
            <div className="bg-white border border-[#EAE7DD] rounded-2xl shadow-xs overflow-hidden">
              {/* Desktop / Tablet Table View */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#EAE7DD] bg-slate-50/60 text-[11px] font-bold text-slate-500 tracking-wider uppercase">
                      <th className="py-3.5 px-5">Document</th>
                      <th className="py-3.5 px-4">Status</th>
                      <th className="py-3.5 px-4">Mode & Content</th>
                      <th className="py-3.5 px-4">Class</th>
                      <th className="py-3.5 px-4">Last Updated</th>
                      <th className="py-3.5 px-5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAE7DD] text-xs">
                    {filteredDocuments.map((doc) => {
                      const isDraft = doc.status === 'draft';
                      return (
                        <tr 
                          key={doc.id}
                          onClick={() => handleOpenDocument(doc)}
                          className={`group cursor-pointer transition-colors ${theme.hoverBg}`}
                        >
                          {/* Title & Mode Icon */}
                          <td className="py-4 px-5">
                            <div className="flex items-center gap-3">
                              <div className={`p-2 rounded-xl shrink-0 ${theme.badgeBg} ${theme.badgeText}`}>
                                {doc.assignmentMode === 'gamified' ? (
                                  <Gamepad2 className="w-4 h-4" />
                                ) : doc.hasArtifact ? (
                                  <Sparkles className="w-4 h-4" />
                                ) : (
                                  <FileText className="w-4 h-4" />
                                )}
                              </div>
                              <div className="min-w-0 max-w-sm">
                                <div className="font-bold text-slate-900 group-hover:text-slate-950 truncate">
                                  {doc.title}
                                </div>
                                {doc.topic && (
                                  <div className="text-[11px] text-slate-400 truncate mt-0.5">
                                    {doc.topic}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>

                          {/* Status Badge */}
                          <td className="py-4 px-4 whitespace-nowrap">
                            {isDraft ? (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200/60">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                Draft
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/60">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                Published
                              </span>
                            )}
                          </td>

                          {/* Question Count / Content */}
                          <td className="py-4 px-4 whitespace-nowrap">
                            <div className="flex items-center gap-1.5 text-slate-600">
                              {doc.questionCount !== undefined && doc.questionCount > 0 ? (
                                <span>{doc.questionCount} Questions</span>
                              ) : doc.hasArtifact ? (
                                <span>Interactive Simulation</span>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </div>
                          </td>

                          {/* Class / Subject */}
                          <td className="py-4 px-4 whitespace-nowrap">
                            <div className="flex items-center gap-1.5 text-slate-700 font-medium">
                              <BookOpen className="w-3.5 h-3.5 text-slate-400" />
                              <span className="truncate max-w-[140px]">{doc.className}</span>
                            </div>
                          </td>

                          {/* Last Updated */}
                          <td className="py-4 px-4 whitespace-nowrap text-slate-500">
                            <div className="flex items-center gap-1.5">
                              <Clock className="w-3.5 h-3.5 text-slate-400" />
                              <span>{formatFriendlyDate(doc.updatedAt)}</span>
                            </div>
                          </td>

                          {/* Action Button */}
                          <td className="py-4 px-5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenDocument(doc);
                              }}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                                isDraft 
                                  ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50' 
                                  : `${theme.badgeBg} ${theme.badgeBorder} ${theme.badgeText} hover:opacity-90`
                              }`}
                            >
                              <span>{inferredRole === 'teacher' ? 'Open in Studio' : 'Open'}</span>
                              <ExternalLink className="w-3 h-3" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card List View */}
              <div className="md:hidden divide-y divide-[#EAE7DD]">
                {filteredDocuments.map((doc) => {
                  const isDraft = doc.status === 'draft';
                  return (
                    <div 
                      key={doc.id}
                      onClick={() => handleOpenDocument(doc)}
                      className="p-4 active:bg-slate-50 transition-colors cursor-pointer flex flex-col gap-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className={`p-2 rounded-xl shrink-0 ${theme.badgeBg} ${theme.badgeText}`}>
                            {doc.assignmentMode === 'gamified' ? (
                              <Gamepad2 className="w-4 h-4" />
                            ) : doc.hasArtifact ? (
                              <Sparkles className="w-4 h-4" />
                            ) : (
                              <FileText className="w-4 h-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold text-sm text-slate-900 truncate">
                              {doc.title}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate mt-0.5">
                              {doc.className}
                            </div>
                          </div>
                        </div>

                        {/* Status */}
                        {isDraft ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200/60 shrink-0">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                            Draft
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/60 shrink-0">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            Published
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
                        <div className="flex items-center gap-2">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          <span>{formatFriendlyDate(doc.updatedAt)}</span>
                        </div>

                        <span className="font-semibold text-slate-600">
                          {doc.questionCount !== undefined && doc.questionCount > 0 
                            ? `${doc.questionCount} Questions` 
                            : doc.hasArtifact 
                            ? 'Simulation' 
                            : 'Standard'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
