import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '@/auth/AuthContext';
import type { LibraryResource } from '@/data/mockLibraryContent';
import { getLibraryCatalog, getAuthHeaders } from '@/services/dataService';
import { API_BASE } from '@/config/api';
import { MonitorPlay, Search, X, Play, Sparkles, School, CheckCircle2, XCircle, Lightbulb, Save, Cloud, AlertCircle, RefreshCw } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useToast } from '@/components/ui/Toast';
import AssignToClassModal from '@/components/assignments/AssignToClassModal';

interface LibraryPageProps {
  role?: 'teacher' | 'student' | 'parent';
  embeddedInShell?: boolean;
}

// ─── YouTube helpers ──────────────────────────────────────────────────────────
/**
 * Accepts either a raw YouTube URL or a bare video ID.
 * Returns the 11-char video ID, or null on failure.
 */
const getYouTubeId = (urlOrId: string): string | null => {
  // If it's already an 11-char bare ID, return it directly
  if (/^[a-zA-Z0-9_-]{11}$/.test(urlOrId)) return urlOrId;
  const regExp =
    /^.*(youtu\.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/;
  const match = urlOrId.match(regExp);
  return match && match[2].length === 11 ? match[2] : null;
};

const getThumbnailUrl = (ytId: string) => `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;

// ─── Role accent map ──────────────────────────────────────────────────────────
const ROLE_ACCENT: Record<string, {
  ring: string; glow: string; badge: string; hoverShadow: string; activeTab: string; borderLeft: string;
  // ─── Work Studio accent tokens ────────────────────────────────────────────
  progressBar: string; accentText: string; accentHover: string;
  radioClass: string; textareaFocus: string; submitBtn: string;
}> = {
  teacher: {
    ring: 'focus:ring-teal-500', glow: 'shadow-[0_0_80px_rgba(20,184,166,0.3)]', badge: 'bg-teal-50 text-teal-600 border border-teal-100', hoverShadow: 'hover:shadow-teal-500/15', activeTab: 'bg-teal-600 text-white border-teal-600 shadow-sm', borderLeft: 'border-l-[4px] border-l-teal-500',
    progressBar: 'bg-teal-600', accentText: 'text-teal-600', accentHover: 'hover:text-teal-700', radioClass: 'text-teal-600 focus:ring-teal-500', textareaFocus: 'focus:ring-teal-500/30', submitBtn: 'bg-teal-600 hover:bg-teal-700',
  },
  student: {
    ring: 'focus:ring-[#68507B]', glow: 'shadow-[0_0_80px_rgba(104,80,123,0.3)]', badge: 'bg-[#68507B]/10 text-[#68507B] border border-[#68507B]/20', hoverShadow: 'hover:shadow-[#68507B]/15', activeTab: 'bg-[#68507B] text-white border-[#68507B] shadow-sm', borderLeft: 'border-l-[4px] border-l-[#68507B]',
    progressBar: 'bg-[#68507B]', accentText: 'text-[#68507B]', accentHover: 'hover:text-[#523F62]', radioClass: 'text-[#68507B] focus:ring-[#68507B]', textareaFocus: 'focus:ring-[#68507B]/30', submitBtn: 'bg-[#68507B] hover:bg-[#523F62]',
  },
  parent: {
    ring: 'focus:ring-amber-500', glow: 'shadow-[0_0_80px_rgba(245,158,11,0.3)]', badge: 'bg-amber-50 text-amber-600 border border-amber-100', hoverShadow: 'hover:shadow-amber-500/15', activeTab: 'bg-amber-500 text-white border-amber-500 shadow-sm', borderLeft: 'border-l-[4px] border-l-amber-500',
    progressBar: 'bg-amber-500', accentText: 'text-amber-600', accentHover: 'hover:text-amber-700', radioClass: 'text-amber-500 focus:ring-amber-500', textareaFocus: 'focus:ring-amber-500/30', submitBtn: 'bg-amber-500 hover:bg-amber-600',
  },
};

export default function LibraryPage({ role: propRole, embeddedInShell }: LibraryPageProps) {
  const { role: authRole, currentUser } = useAuth();
  // Authoritative authenticated role takes precedence over propRole / URL
  const role = authRole ?? propRole ?? 'student';

  const [resources, setResources] = useState<LibraryResource[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchLibraryCatalog = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const data = await getLibraryCatalog();
      setResources(Array.isArray(data) ? data : []);
    } catch (err: any) {
      console.error('[LibraryPage] Error loading catalog:', err);
      setLoadError(err?.message || 'Failed to load library catalog.');
      setResources([]); // Explicitly empty — NO fake fallback!
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLibraryCatalog();
  }, [fetchLibraryCatalog]);

  const [activeVideo, setActiveVideo] = useState<LibraryResource | null>(null);
  const [activeAssignment, setActiveAssignment] = useState<LibraryResource | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeCategory, setActiveCategory] = useState('All');
  const [filter, setFilter] = useState<'all' | 'assignment'>('all');
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});

  // ─── Multi-step pagination state ─────────────────────────────────────────
  const [currentStep, setCurrentStep] = useState(0);
  const [answers, setAnswers] = useState<Record<string, any>>({});
  const [assignmentDrafts, setAssignmentDrafts] = useState<Record<string, { step: number, answers: Record<string, any> }>>({});
  const [showFilters, setShowFilters] = useState(false);
  const [expandedContent, setExpandedContent] = useState<string | null>(null);
  const { showToast } = useToast();

  // ─── Assign-to-Class modal state ──────────────────────────────────────────
  const [assignModalItem, setAssignModalItem] = useState<LibraryResource | null>(null);

  const [showHintBtn, setShowHintBtn] = useState(false);
  const [isGrading, setIsGrading] = useState(false);
  const [gradingResult, setGradingResult] = useState<{
    earnedXP: number;
    correctMCQ: number;
    totalMCQ: number;
    feedback: string;
    awaitingReview?: boolean;
    scorePercent?: number | null;
  } | null>(null);
  const activeSubmissionIdRef = useRef<string | null>(null);
  useEffect(() => {
    // Reset hint visibility on step change
    setShowHintBtn(false); 
    // Show hint after 10 seconds if they are lingering
    const timer = setTimeout(() => setShowHintBtn(true), 10000);
    return () => clearTimeout(timer);
  }, [currentStep, activeAssignment]);

  /** Restore draft state when opening an assignment */
  const openAssignment = (item: LibraryResource) => {
    const draft = assignmentDrafts[item.id];
    setCurrentStep(draft ? draft.step : 0);
    setAnswers(draft ? draft.answers : {});
    setGradingResult(null);
    setIsGrading(false);
    activeSubmissionIdRef.current = null;
    setActiveAssignment(item);
  };

  const handleSubmitAssignment = async () => {
    if (!activeAssignment || isGrading || gradingResult) return;
    setIsGrading(true);
    try {
      const storageKey = `elora_library_submission:${currentUser?.id || 'unknown'}:${activeAssignment.id}`;
      const storedSubmissionId = sessionStorage.getItem(storageKey);
      const submissionId = activeSubmissionIdRef.current || storedSubmissionId || globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      activeSubmissionIdRef.current = submissionId;
      sessionStorage.setItem(storageKey, submissionId);
      const response = await fetch(`${API_BASE}/assignments/catalog/${encodeURIComponent(activeAssignment.id)}/submit`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          submissionId,
          answers: Object.entries(answers).map(([questionId, value]) => ({ questionId, value })),
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload?.error || 'Unable to submit assessment. Please try again.');
      const objectiveTotal = Number(payload.objectiveTotal ?? (activeAssignment.questions || []).filter(q =>
        ['mcq', 'interactive', 'multiple_choice', 'multiple-choice'].includes(String(q.type || '').toLowerCase()) ||
        ('options' in q && Array.isArray(q.options) && q.options.length > 0)
      ).length);
      const awaitingReview = payload.awaitingReview === true || payload.status === 'awaiting_review';
      setGradingResult({
        earnedXP: Number(payload.earnedXP || 0),
        correctMCQ: Number(payload.correctCount ?? payload.score ?? 0),
        totalMCQ: objectiveTotal,
        scorePercent: payload.percentage === null || payload.percentage === undefined ? null : Number(payload.percentage),
        awaitingReview,
        feedback: awaitingReview
          ? 'Your answers were saved. Some responses need a reliable grading result or review, so Elora has not issued a final assessment score or mastery update.'
          : 'Your assessment was submitted and scored against the canonical questions on Elora’s server.',
      });
      sessionStorage.removeItem(storageKey);
      activeSubmissionIdRef.current = null;
      setAssignmentDrafts(prev => {
        const next = { ...prev };
        delete next[activeAssignment.id];
        return next;
      });
    } catch (error: any) {
      console.error('[LibraryPage] Assessment submission failed:', error);
      showToast(error?.message || 'Unable to submit assessment. Your draft is preserved; please retry.');
    } finally {
      setIsGrading(false);
    }
  };

  const handleAssignToClassClick = () => {
    if (!activeAssignment) return;
    setAssignModalItem(activeAssignment);
  };

  const accent = ROLE_ACCENT[role] ?? ROLE_ACCENT.student;

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const targetVideoId = params.get('videoId');
    if (targetVideoId && resources.length > 0) {
      const targetVideo = resources.find(v => getYouTubeId(v.yt_id) === targetVideoId);
      if (targetVideo) setActiveVideo(targetVideo);
    }
  }, [resources]);

  const ROLE_ACTIVE_CONTEXT: Record<string, { title: string; tags: string[] }> = {
    teacher: { title: 'Curriculum & AI Integration', tags: ['Pedagogy', 'AI Integration', 'Curriculum'] },
    student: { title: 'Deep Dive: Advanced Tech', tags: ['BioTech', '3D Printing', 'Machine Learning'] },
    parent: { title: 'Future-Ready Skills', tags: ['Entrepreneurship', 'Future Skills'] }
  };

  const activeContext = ROLE_ACTIVE_CONTEXT[role] || ROLE_ACTIVE_CONTEXT.student;

  // ─── Derive unique category tabs dynamically from tag data ─────────────────
  const categoryTabs = useMemo<string[]>(() => {
    const allTags = resources.flatMap((r) => r.tags || []);
    const unique = Array.from(new Set(allTags)).filter((t): t is string => typeof t === 'string' && t.trim().length > 0).sort();
    return ['All', ...unique];
  }, [resources]);

  // ─── Dual-axis filter: search term, category tab, AND role ────────────────
  const filteredContent = useMemo(() => {
    return resources.filter((r) => {
      if (filter === 'assignment' && r.type !== 'assignment') return false;

      // Role-based filtering: assignments without a role field are shown to all.
      // Assignments with a role field are shown only to matching roles.
      if (r.type === 'assignment' && r.role && r.role !== role) return false;

      const matchesSearch =
        searchTerm === '' ||
        r.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (r.channel || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (r.tags || []).some((t) => t.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (r.category || '').toLowerCase().includes(searchTerm.toLowerCase());

      const matchesCategory =
        activeCategory === 'All' ||
        (r.tags || []).some((t) => t.toLowerCase() === activeCategory.toLowerCase());

      return matchesSearch && matchesCategory;
    });
  }, [resources, searchTerm, activeCategory, filter, role]);

  const filterByCategory = (cats: string[]) =>
    filteredContent.filter((r) => cats.includes(r.category));

  const curatedContent = filteredContent.filter(r => (r.tags || []).some(t => activeContext.tags.includes(t)));

  // ─── Row sections per role ────────────────────────────────────────────────────
  const rowConfig: { title: string; categories: string[] }[] =
    role === 'teacher'
      ? [
          { title: 'Curriculum & Pedagogy', categories: ['foundational', 'remediation'] },
          { title: 'Advanced Tech & AI Integration', categories: ['advanced', 'enrichment'] },
        ]
      : role === 'student'
      ? [
          { title: 'Deep Dive: STEM & BioTech', categories: ['advanced'] },
          { title: 'Foundational Knowledge', categories: ['foundational', 'remediation'] },
        ]
      : [
          { title: 'Future-Ready Skills', categories: ['enrichment'] },
          { title: "Explain It Like I'm 5", categories: ['foundational'] },
        ];

  // ─── Card ─────────────────────────────────────────────────────────────────────
  const VideoCard = ({ res, accent }: { res: LibraryResource; accent: typeof ROLE_ACCENT['teacher'] }) => {
    const isAssignment = res.type === 'assignment';
    const videoId = isAssignment ? null : getYouTubeId(res.yt_id);
    const thumb = isAssignment
      ? res.thumbnail
      : videoId ? getThumbnailUrl(videoId) : undefined;
    const hasError = imgErrors[res.id];

    return (
      <div
        onClick={() => {
          if (isAssignment) {
            openAssignment(res);
          } else if (videoId) {
            setActiveVideo(res);
          }
        }}
        className={cn(
          'group relative bg-white rounded-[24px] shadow-sm hover:shadow-2xl transition-all duration-500 cursor-pointer',
          accent.hoverShadow,
          accent.borderLeft,
          !isAssignment && !videoId && 'opacity-60 cursor-not-allowed',
        )}
        role="button"
        tabIndex={0}
        aria-label={isAssignment ? `Open assignment: ${res.title}` : `Play ${res.title}`}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            if (isAssignment) openAssignment(res);
            else if (videoId) setActiveVideo(res);
          }
        }}
      >
        {/* Thumbnail */}
        <div className="relative aspect-video bg-slate-100 rounded-t-[24px] overflow-hidden">
          {thumb && !hasError ? (
            <img
              src={thumb}
              alt={res.title}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
              onError={(e) => {
                setImgErrors((prev) => ({ ...prev, [res.id]: true }));
                (e.target as HTMLImageElement).src = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360" fill="%23f1f5f9"><rect width="640" height="360" fill="%23f1f5f9"/><path d="M320 150c-16.5 0-30 13.5-30 30s13.5 30 30 30 30-13.5 30-30-13.5-30-30-30zm0 45c-8.3 0-15-6.7-15-15s6.7-15 15-15 15 6.7 15 15-6.7 15-15 15z" fill="%2394a3b8"/></svg>';
              }}
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-slate-200 via-slate-100 to-slate-200 flex items-center justify-center">
              <MonitorPlay className="w-10 h-10 text-slate-400" />
            </div>
          )}

          {/* XP Badge for assignments */}
          {isAssignment && res.xp && (
            <div className={cn("absolute top-3 right-3 px-3 py-1 text-[10px] font-extrabold uppercase tracking-widest rounded-full shadow-xl flex items-center gap-1", accent.activeTab)}>
              <Sparkles className="w-3 h-3" /> {res.xp} XP
            </div>
          )}

          {/* Glassmorphism play overlay — only for videos */}
          {!isAssignment && (
            <div
              className={cn(
                'absolute inset-0 flex items-center justify-center',
                'opacity-0 group-hover:opacity-100 transition-opacity duration-300',
                'bg-gradient-to-b from-black/10 via-black/30 to-black/50',
              )}
            >
              <div
                className={cn(
                  'flex items-center justify-center w-14 h-14 rounded-full',
                  'bg-white/20 backdrop-blur-md border border-white/40',
                  'shadow-[0_4px_24px_rgba(0,0,0,0.25)]',
                  'transition-transform duration-300 group-hover:scale-110',
                )}
              >
                <Play className="w-6 h-6 text-white fill-white ml-1" />
              </div>
            </div>
          )}

          {/* Assignment hover overlay */}
          {isAssignment && (
            <div className={cn(
              'absolute inset-0 flex items-center justify-center',
              'opacity-0 group-hover:opacity-100 transition-opacity duration-300',
              role === 'teacher' ? 'bg-gradient-to-b from-teal-900/10 via-teal-900/30 to-teal-900/60' : role === 'student' ? 'bg-gradient-to-b from-[#68507B]/10 via-[#68507B]/30 to-[#68507B]/60' : 'bg-gradient-to-b from-amber-900/10 via-amber-900/30 to-amber-900/60'
            )}>
              <div className="flex items-center gap-2 px-4 py-2 bg-white/20 backdrop-blur-md border border-white/40 rounded-full text-white text-xs font-bold shadow-lg">
                <Sparkles className="w-4 h-4" /> Start Challenge
              </div>
            </div>
          )}

          {/* Channel pill */}
          <span
            className={cn(
              'absolute top-2.5 left-2.5 text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded-full',
              isAssignment
                ? accent.activeTab
                : 'bg-black/40 backdrop-blur-sm text-white/90 border border-white/10',
            )}
          >
            {isAssignment ? 'Assignment' : res.channel}
          </span>
        </div>

        {/* Card Body */}
        <div className="p-4">
          <h4 className="text-slate-900 font-bold text-lg leading-tight line-clamp-2 mb-3">
            {res.title}
          </h4>
          <div className="flex flex-wrap gap-1.5 items-center">
            {res.tags.map((tag) => (
              <span
                key={tag}
                className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 font-medium"
              >
                {tag}
              </span>
            ))}
            {isAssignment && res.difficulty && (
              <span className={cn("text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full font-bold", accent.badge)}>
                {res.difficulty}
              </span>
            )}
          </div>
        </div>
      </div>
    );
  };

  // ─── Row ──────────────────────────────────────────────────────────────────────
  const renderRow = (title: string, resources: LibraryResource[]) => {
    // Only show the first 6 heavily curated items in the default view
    const slicedResources = resources.slice(0, 6);
    if (slicedResources.length === 0) return null;
    return (
      <section key={title} className="mb-10">
        <div className="flex items-center gap-3 mb-5">
          <h2 className="text-base font-semibold text-slate-700 tracking-tight">{title}</h2>
          <div className="h-px flex-1 bg-slate-100" />
          <span className="text-xs text-slate-400 tabular-nums">
            {resources.length} item{resources.length !== 1 ? 's' : ''} available
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {slicedResources.map((res) => (
            <VideoCard key={res.id} res={res} accent={accent} />
          ))}
        </div>
      </section>
    );
  };

  const totalResults = filteredContent.length;
  const hasResults = totalResults > 0;

  return (
    <>
      <div className={cn("flex-1 w-full min-h-0", embeddedInShell ? "h-full overflow-y-auto" : "min-h-screen")}>
        <div
          className={cn(
            'w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8',
            embeddedInShell && 'py-6',
          )}
        >
        {/* Header */}
        <div className="flex items-center gap-3 mb-6">
          <div className="p-2.5 bg-white/50 backdrop-blur border border-slate-200 rounded-xl text-slate-700 shadow-sm">
            <MonitorPlay className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-2xl font-serif font-medium text-slate-900 dark:text-white leading-none">
              Library
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              {totalResults} resource{totalResults !== 1 ? 's' : ''} available
            </p>
          </div>
        </div>

        {/* Consolidated Search & Category Tabs */}
        <div className="flex flex-col md:flex-row md:items-center gap-4 mb-8">
          {/* Search bar */}
          <div className="relative w-full md:w-80 shrink-0">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
            <input
              id="library-search"
              type="text"
              placeholder="Search by title, tag, channel..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className={cn(
                'w-full pl-10 pr-9 py-2.5 text-sm rounded-full',
                'bg-slate-50 border-transparent text-slate-800 placeholder:text-slate-400',
                'focus:bg-white focus:outline-none focus:ring-2 transition-all duration-200',
                accent.ring
              )}
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Category Tab Bar */}
          <div className="flex items-center gap-2 flex-wrap flex-1">
            <button
              onClick={() => {
                setFilter(filter === 'assignment' ? 'all' : 'assignment');
              }}
              className={cn(
                'px-3.5 py-1.5 rounded-full text-xs font-semibold tracking-wide border transition-all duration-200',
                filter === 'assignment'
                  ? accent.activeTab
                  : 'bg-white text-slate-500 border-slate-200 hover:border-slate-300 hover:text-slate-700 hover:bg-slate-50'
              )}
            >
              Assignments
            </button>
            <div className="w-px h-6 bg-slate-200 mx-1"></div>
            {categoryTabs.map((tab) => {
              const isActive = tab === activeCategory;
              return (
                <button
                  key={tab}
                  id={`library-tab-${tab.toLowerCase()}`}
                  onClick={() => setActiveCategory(tab)}
                  className={cn(
                    'px-3.5 py-1.5 rounded-full text-xs font-semibold tracking-wide border transition-all duration-200',
                    isActive
                      ? accent.activeTab
                      : 'bg-white text-slate-500 border-slate-200 hover:border-slate-300 hover:text-slate-700 hover:bg-slate-50',
                  )}
                  aria-pressed={isActive}
                >
                  {tab}
                </button>
              );
            })}
          </div>
        </div>

        {/* Honest Loading / Error / Empty States / Content Rows */}
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <RefreshCw className="w-8 h-8 text-slate-400 animate-spin mb-4" />
            <p className="text-base font-semibold text-slate-700">Loading library catalog...</p>
            <p className="text-xs text-slate-400 mt-1">Fetching resources from the server</p>
          </div>
        ) : loadError ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <div className="w-16 h-16 rounded-2xl bg-rose-50 flex items-center justify-center mb-4 text-rose-500 border border-rose-100 shadow-sm">
              <AlertCircle className="w-8 h-8" />
            </div>
            <p className="text-base font-semibold text-slate-800 mb-1">Failed to load library catalog</p>
            <p className="text-sm text-slate-500 max-w-sm mb-5">{loadError}</p>
            <button
              onClick={() => fetchLibraryCatalog()}
              className="px-4 py-2 text-xs font-semibold rounded-xl bg-slate-900 text-white hover:bg-slate-800 transition-colors flex items-center gap-2"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Retry
            </button>
          </div>
        ) : hasResults ? (
          <>
            {hasResults && searchTerm === '' && activeCategory === 'All' && curatedContent.length > 0 && (
              <div className="mb-12 bg-slate-50 p-6 rounded-[24px] border border-slate-100">
                <div className="flex items-center gap-3 mb-5">
                  <h2 className="text-lg font-bold text-slate-800 tracking-tight">{activeContext.title}</h2>
                  <span className="text-xs font-semibold px-2 py-1 rounded-full bg-slate-200 text-slate-600">Smart Curated</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {curatedContent.slice(0, 3).map(res => <VideoCard key={`curated-${res.id}`} res={res} accent={accent} />)}
                </div>
              </div>
            )}
            {rowConfig.map(({ title, categories }) =>
              renderRow(title, filterByCategory(categories)),
            )}
          </>
        ) : (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-slate-100 to-slate-50 flex items-center justify-center mb-6 shadow-inner border border-slate-100">
              <Search className="w-8 h-8 text-slate-300" />
            </div>
            <p className="text-lg font-semibold text-slate-800 mb-1">
              {searchTerm
                ? (
                  <>No resources found for <span className="text-[#68507B]">"{searchTerm}"</span></>
                )
                : activeCategory !== 'All'
                ? (
                  <>No resources in <span className="text-[#68507B]">{activeCategory}</span></>
                )
                : 'No library resources currently available.'}
            </p>
            <p className="text-sm text-slate-400 max-w-xs mt-1">
              {searchTerm
                ? 'Try adjusting your search - different keywords, a channel name, or a subject tag.'
                : activeCategory !== 'All'
                ? 'Try selecting a different category or clearing your filters.'
                : 'Check back later for newly added assignments and educational materials.'}
            </p>
            <div className="flex items-center gap-3 mt-6">
              {searchTerm && (
                <button
                  onClick={() => setSearchTerm('')}
                  className="text-sm font-semibold text-[#68507B] hover:text-[#523F62] transition-colors underline underline-offset-4"
                >
                  Clear search
                </button>
              )}
              {activeCategory !== 'All' && (
                <button
                  onClick={() => setActiveCategory('All')}
                  className="text-sm font-semibold text-slate-500 hover:text-slate-700 transition-colors underline underline-offset-4"
                >
                  Show all categories
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>

      {/* Cinematic Video Modal */}
      {activeVideo && (() => {
        const videoId = getYouTubeId(activeVideo.yt_id);
        if (!videoId) return null;
        return (
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-[#2D213F]/90 backdrop-blur-sm p-4"
            onClick={() => setActiveVideo(null)}
            role="dialog"
            aria-modal="true"
            aria-label={`Playing: ${activeVideo.title}`}
          >
            <div
              className={cn(
                'w-full max-w-5xl bg-black rounded-[32px] overflow-hidden relative ring-1 ring-white/10',
                accent.glow
              )}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Close button */}
              <button
                onClick={() => setActiveVideo(null)}
                className="absolute top-3 right-3 z-10 flex items-center justify-center w-8 h-8 rounded-full bg-black/50 hover:bg-black/80 text-white transition-colors border border-white/10"
                aria-label="Close video"
              >
                <X className="w-4 h-4" />
              </button>

              {/* 16:9 iframe */}
              <div className="relative pt-[56.25%]">
                <iframe
                  className="absolute inset-0 w-full h-full"
                  src={`https://www.youtube.com/embed/${videoId}?autoplay=1&rel=0&modestbranding=1`}
                  title="Elora Educational Player"
                  frameBorder="0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  referrerPolicy="strict-origin-when-cross-origin"
                  allowFullScreen
                />
              </div>

              {/* Metadata bar */}
              <div className="px-5 py-3 flex items-center gap-3 border-t border-white/10">
                <div className="flex-1 min-w-0">
                  <p className="text-white text-sm font-semibold truncate">{activeVideo.title}</p>
                  <p className="text-white/50 text-xs">{activeVideo.channel}</p>
                </div>
                <div className="flex flex-wrap gap-1.5 justify-end">
                  {activeVideo.tags.slice(0, 3).map((tag) => (
                    <span
                      key={tag}
                      className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/10 text-white/70 border border-white/10"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
                {/* Series progress + Next Episode button */}
                {activeVideo.series && (
                  <div className="flex items-center gap-3 ml-4 pl-4 border-l border-white/10 shrink-0">
                    <span className="text-xs text-white/50 font-medium whitespace-nowrap">
                      {activeVideo.series.title} &bull; Part {activeVideo.series.part} of {activeVideo.series.totalParts}
                    </span>
                    {activeVideo.series.nextVideoId && (
                      <button
                        onClick={() => {
                          const nextVid = resources.find(v => v.yt_id === activeVideo.series!.nextVideoId);
                          if (nextVid) setActiveVideo(nextVid);
                        }}
                        className={cn(
                          "px-4 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider text-white transition-all hover:scale-105 whitespace-nowrap",
                          accent.activeTab
                        )}
                      >
                        Next Episode ➔
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* ─── Assign-to-Class Modal ────────────────────────────────────────────── */}
      {assignModalItem && (
        <AssignToClassModal
          libraryItemId={assignModalItem.id}
          itemTitle={assignModalItem.title}
          onClose={() => setAssignModalItem(null)}
          onSuccess={(classId, className) => {
            setAssignModalItem(null);
            showToast(`"${assignModalItem?.title}" assigned to ${className}!`);
          }}
        />
      )}

      {/* ─── Multi-Step Challenge Modal ─────────────────────────────────────────── */}
      {activeAssignment && (() => {
        const questions = activeAssignment.questions ?? [];
        const totalQuestions = questions.length;
        const activeQuestion = questions[currentStep];
        const progressPct = totalQuestions > 0
          ? Math.round(((currentStep + 1) / totalQuestions) * 100)
          : 0;

        return (
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-[101] flex items-center justify-center p-6 animate-in fade-in zoom-in-95"
            onClick={() => {
              setAssignmentDrafts(prev => ({ ...prev, [activeAssignment.id]: { step: currentStep, answers } }));
              setActiveAssignment(null);
            }}
          >
            <div
              className="bg-white w-full max-w-6xl h-[85vh] rounded-[24px] shadow-2xl overflow-hidden flex flex-col border border-slate-200"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="px-6 py-4 border-b border-slate-100 flex justify-between items-center bg-slate-50 shrink-0">
                <div className="flex items-center gap-4">
                  <span className={cn("px-3 py-1 text-[10px] font-bold rounded-full uppercase tracking-wider", accent.badge)}>
                    {activeAssignment.difficulty}
                  </span>
                  {totalQuestions > 0 && (
                    <span className="px-2.5 py-1 text-[10px] font-bold rounded-full uppercase tracking-wider bg-slate-100 text-slate-500 border border-slate-200">
                      {totalQuestions} Questions
                    </span>
                  )}
                  <h2 className="text-xl font-bold text-slate-800 line-clamp-1">{activeAssignment.title}</h2>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {/* Teacher-only: Assign to Class */}
                  {role === 'teacher' && (
                    <button
                      onClick={handleAssignToClassClick}
                      className="flex items-center gap-2 px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold rounded-xl transition-all hover:-translate-y-0.5 shadow-sm hover:shadow-md"
                    >
                      <School className="w-4 h-4" />
                      Assign to Class
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setAssignmentDrafts(prev => ({ ...prev, [activeAssignment.id]: { step: currentStep, answers } }));
                      setActiveAssignment(null);
                    }}
                    className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-full transition-colors"
                    aria-label="Close challenge"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Split Body */}
              <div className="flex-1 flex overflow-hidden">
                {/* Left: Mission Briefing */}
                <div className="w-1/3 bg-slate-50/50 border-r border-slate-200 p-8 overflow-y-auto shrink-0">
                  <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4">Mission Briefing</h3>
                  <p className="text-slate-700 leading-relaxed text-sm">{activeAssignment.description}</p>
                  <div className={cn("mt-8 p-5 border rounded-2xl", role === 'teacher' ? 'bg-teal-50/50 border-teal-100' : role === 'student' ? 'bg-[#68507B]/5 border-[#68507B]/10' : 'bg-amber-50/50 border-amber-100')}>
                    <h4 className={cn("font-semibold mb-3 flex items-center gap-2 text-sm", role === 'teacher' ? 'text-teal-900' : role === 'student' ? 'text-[#68507B]' : 'text-amber-900')}>
                      <Sparkles className={cn("w-4 h-4", role === 'teacher' ? 'text-teal-600' : role === 'student' ? 'text-[#68507B]' : 'text-amber-600')} /> Reward Criteria
                    </h4>
                    <ul className={cn("text-sm space-y-3 list-none", role === 'teacher' ? 'text-teal-800' : role === 'student' ? 'text-[#68507B]' : 'text-amber-800')}>
                      <li className="flex items-start gap-2">
                        <div className={cn("w-1.5 h-1.5 rounded-full mt-1.5 shrink-0", role === 'teacher' ? 'bg-teal-400' : role === 'student' ? 'bg-[#68507B]' : 'bg-amber-400')}></div>
                        Demonstrate core material understanding
                      </li>
                      <li className="flex items-start gap-2">
                        <div className={cn("w-1.5 h-1.5 rounded-full mt-1.5 shrink-0", role === 'teacher' ? 'bg-teal-400' : role === 'student' ? 'bg-[#68507B]' : 'bg-amber-400')}></div>
                        Propose a viable real-world application
                      </li>
                      <li className="flex items-start gap-2">
                        <div className={cn("w-1.5 h-1.5 rounded-full mt-1.5 shrink-0", role === 'teacher' ? 'bg-teal-400' : role === 'student' ? 'bg-[#68507B]' : 'bg-amber-400')}></div>
                        Validated by Elora Copilot AI
                      </li>
                    </ul>
                  </div>
                  {/* XP Reward pill */}
                  <div className={cn("mt-6 flex items-center gap-2 px-4 py-3 rounded-2xl text-white", role === 'teacher' ? 'bg-gradient-to-r from-teal-600 to-emerald-600' : role === 'student' ? 'bg-gradient-to-r from-[#68507B] to-[#8E79A1]' : 'bg-gradient-to-r from-amber-500 to-orange-500')}>
                    <Sparkles className="w-5 h-5 shrink-0" />
                    <div>
                      <p className="text-xs font-semibold text-white/70">Completion Reward</p>
                      <p className="text-lg font-extrabold">{activeAssignment.xp} XP</p>
                    </div>
                  </div>
                </div>

                {/* Right: Work Studio — Multi-Step Engine */}
                <div className="w-2/3 flex flex-col bg-white h-full relative">

                  {isGrading ? (
                    <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-slate-50/50">
                      <div className="relative mb-8">
                        <div className="w-24 h-24 rounded-full border-4 border-slate-100 flex items-center justify-center bg-white shadow-xl">
                          <div className="w-16 h-16 rounded-full border-4 border-slate-200 border-t-[#68507B] animate-spin"></div>
                        </div>
                        <Sparkles className="absolute -top-2 -right-2 w-8 h-8 text-[#68507B] animate-pulse" />
                      </div>
                      <h3 className="text-2xl font-bold text-slate-800 mb-3">Submitting your work securely...</h3>
                      <p className="text-slate-500 max-w-sm mx-auto text-sm leading-relaxed">
                        Your answers are being sent to Elora for authoritative scoring. Do not close this window.
                      </p>
                    </div>
                  ) : gradingResult ? (
                    <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                      <div className="w-24 h-24 rounded-full bg-gradient-to-br from-emerald-400 to-teal-500 flex items-center justify-center mb-6 shadow-xl shadow-teal-500/20">
                        <CheckCircle2 className="w-12 h-12 text-white" />
                      </div>
                      <h3 className="text-3xl font-extrabold text-slate-800 mb-2">{gradingResult.awaitingReview ? 'Submitted for Review' : 'Assignment Complete!'}</h3>
                      <p className="text-slate-600 mb-8">{gradingResult.feedback}</p>
                      
                      <div className="flex gap-4 mb-8">
                        <div className="px-6 py-4 bg-slate-50 rounded-2xl border border-slate-200 min-w-[140px]">
                          <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-1">{gradingResult.awaitingReview ? 'Objective answers (partial)' : 'Verified score'}</p>
                          <p className="text-2xl font-black text-slate-800">
                            {gradingResult.awaitingReview
                              ? (gradingResult.totalMCQ > 0 ? <>{gradingResult.correctMCQ} <span className="text-sm font-semibold text-slate-400">/ {gradingResult.totalMCQ}</span></> : 'Awaiting review')
                              : `${gradingResult.scorePercent ?? 0}%`}
                          </p>
                        </div>
                        <div className="px-6 py-4 bg-gradient-to-br from-[#68507B]/10 to-[#8E79A1]/10 rounded-2xl border border-[#68507B]/20 min-w-[140px]">
                          <p className="text-xs font-bold text-[#68507B]/60 uppercase tracking-widest mb-1">{gradingResult.awaitingReview ? 'XP status' : 'XP Earned'}</p>
                          <p className="text-2xl font-black text-[#68507B]">{gradingResult.awaitingReview ? 'Pending' : `+${gradingResult.earnedXP}`}</p>
                        </div>
                      </div>
                      
                      <button 
                        onClick={() => {
                          setGradingResult(null);
                          activeSubmissionIdRef.current = null;
                          setActiveAssignment(null);
                          setCurrentStep(0);
                          setAnswers({});
                        }}
                        className="px-8 py-3 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-full shadow-lg transition-transform hover:-translate-y-0.5"
                      >
                        Return to Library
                      </button>
                    </div>
                  ) : totalQuestions === 0 ? (
                    /* Fallback: no questions defined */
                    <div className="flex-1 flex items-center justify-center text-slate-400 text-sm">
                      No questions configured for this assignment.
                    </div>
                  ) : (
                    <>
                      <div className="flex-1 overflow-y-auto p-8 flex flex-col">
                        {/* ─── Progress Bar ─────────────────────────────────── */}
                        <div className="mb-8">
                          <div className="flex justify-between text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">
                            <span>Question {currentStep + 1} of {totalQuestions}</span>
                            <span>{progressPct}%</span>
                          </div>
                          <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                            <div
                              className={cn(accent.progressBar, "h-full transition-all duration-300")}
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                        </div>

                        {/* ─── Active Question ──────────────────────────────── */}
                        {activeQuestion && (
                          <div className="flex-1 flex flex-col">
                            <h3 className="text-2xl font-bold text-slate-800 mb-6">{activeQuestion.prompt}</h3>

                            {/* MCQ */}
                            {activeQuestion.type === 'mcq' && (
                              <div className="space-y-3">
                                {activeQuestion.options.map(opt => (
                                  <label
                                    key={opt}
                                    className="flex items-center gap-3 p-4 border border-slate-200 rounded-xl hover:bg-slate-50 cursor-pointer transition-colors"
                                  >
                                    <input
                                      type="radio"
                                      name={activeQuestion.id}
                                      value={opt}
                                      onChange={(e) => {
                                        const newAnswers = { ...answers, [activeQuestion.id]: e.target.value };
                                        setAnswers(newAnswers);
                                        setAssignmentDrafts(prev => ({ ...prev, [activeAssignment.id]: { step: currentStep, answers: newAnswers } }));
                                      }}
                                      checked={answers[activeQuestion.id] === opt}
                                      className={cn("w-4 h-4", accent.radioClass)}
                                    />
                                    <span className="text-slate-700 font-medium">{opt}</span>
                                  </label>
                                ))}
                              </div>
                            )}

                            {/* Interactive */}
                            {activeQuestion.type === 'interactive' && (
                              <div className="space-y-4">
                                {activeQuestion.interactiveType && (
                                  <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-violet-50 border border-violet-200 text-violet-700 text-xs font-semibold rounded-full uppercase tracking-wider">
                                    <Sparkles className="w-3.5 h-3.5" />
                                    Interactive {activeQuestion.interactiveType}
                                  </div>
                                )}
                                <div className="space-y-3">
                                  {activeQuestion.options.map(opt => (
                                    <label
                                      key={opt}
                                      className="flex items-center gap-3 p-4 border border-slate-200 rounded-xl hover:bg-slate-50 cursor-pointer transition-colors"
                                    >
                                      <input
                                        type="radio"
                                        name={activeQuestion.id}
                                        value={opt}
                                        onChange={(e) => {
                                          const newAnswers = { ...answers, [activeQuestion.id]: e.target.value };
                                          setAnswers(newAnswers);
                                          setAssignmentDrafts(prev => ({ ...prev, [activeAssignment.id]: { step: currentStep, answers: newAnswers } }));
                                        }}
                                        checked={answers[activeQuestion.id] === opt}
                                        className={cn("w-4 h-4", accent.radioClass)}
                                      />
                                      <span className="text-slate-700 font-medium">{opt}</span>
                                    </label>
                                  ))}
                                </div>
                              </div>
                            )}

                            {/* Open-ended */}
                            {activeQuestion.type === 'open-ended' && (
                              <textarea
                                placeholder="Begin drafting your solution here..."
                                className={cn("flex-1 w-full p-4 bg-slate-50 border border-slate-200 rounded-xl outline-none resize-none text-base text-slate-700 leading-relaxed focus:ring-2 min-h-[180px]", accent.textareaFocus)}
                                value={answers[activeQuestion.id] || ''}
                                onChange={(e) => {
                                  const newAnswers = { ...answers, [activeQuestion.id]: e.target.value };
                                  setAnswers(newAnswers);
                                  setAssignmentDrafts(prev => ({ ...prev, [activeAssignment.id]: { step: currentStep, answers: newAnswers } }));
                                }}
                              />
                            )}

                            {/* Hint System & Teacher Answer Key */}
                            <div className="mt-8 mb-4">
                              {(showHintBtn || role === 'teacher') && activeQuestion.hint && (
                                <button onClick={() => showToast(activeQuestion.hint)} className={cn("flex items-center gap-2 text-sm font-semibold animate-in fade-in duration-500", accent.accentText, accent.accentHover)}>
                                  <Lightbulb className="w-4 h-4"/> Need a hint?
                                </button>
                              )}

                              {/* Keep the Teacher Answer Key here, safely below the hint */}
                              {role === 'teacher' && (activeQuestion.type === 'mcq' || activeQuestion.type === 'interactive') && (
                                <div className="mt-4 p-3 bg-teal-50 border border-teal-100 rounded-lg text-sm text-teal-800 flex items-center gap-2">
                                  <CheckCircle2 className="w-4 h-4"/> Correct Answer: <span className="font-bold">{activeQuestion.correctAnswer}</span>
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* ─── Fixed Footer ─────────────────────────────────── */}
                      <div className="shrink-0 p-6 border-t border-slate-100 bg-slate-50 flex justify-between items-center">
                        <div className="flex items-center gap-2 text-xs font-medium text-emerald-600">
                          <Cloud className="w-4 h-4"/> Auto-saved to drafts
                        </div>
                        <div className="flex items-center gap-4">
                          <button 
                            onClick={() => setCurrentStep(prev => Math.max(0, prev - 1))} 
                            disabled={currentStep === 0}
                            className="px-5 py-2.5 text-sm font-semibold text-slate-500 hover:text-slate-800 disabled:opacity-30 transition-colors"
                          >
                            Back
                          </button>

                          {currentStep < totalQuestions - 1 ? (
                            <button 
                              onClick={() => setCurrentStep(prev => prev + 1)} 
                              className="px-6 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-full shadow-lg transition-transform hover:-translate-y-0.5"
                            >
                              Next Question
                            </button>
                          ) : (
                            <button 
                              onClick={handleSubmitAssignment} 
                              className={cn("flex items-center gap-2 px-6 py-2.5 text-white text-sm font-semibold rounded-full shadow-lg transition-transform hover:-translate-y-0.5", accent.submitBtn)}
                            >
                              <Sparkles className="w-4 h-4"/> Submit assessment
                            </button>
                          )}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </>
  );
}
