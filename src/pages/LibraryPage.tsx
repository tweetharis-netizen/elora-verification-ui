import React, { useState, useMemo, useEffect } from 'react';
import { useAuth } from '@/auth/AuthContext';
import { mockLibraryContent, LibraryResource } from '@/data/mockLibraryContent';
import { MonitorPlay, Search, X, Play, Sparkles, School, CheckCircle2, XCircle, Lightbulb } from 'lucide-react';
import { cn } from '@/lib/utils';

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
const ROLE_ACCENT: Record<string, { ring: string; glow: string; badge: string; hoverShadow: string; activeTab: string; borderLeft: string }> = {
  teacher: {
    ring: 'focus:ring-teal-500', glow: 'shadow-[0_0_80px_rgba(20,184,166,0.3)]', badge: 'bg-teal-50 text-teal-600 border border-teal-100', hoverShadow: 'hover:shadow-teal-500/15', activeTab: 'bg-teal-600 text-white border-teal-600 shadow-sm', borderLeft: 'border-l-[4px] border-l-teal-500'
  },
  student: {
    ring: 'focus:ring-violet-500', glow: 'shadow-[0_0_80px_rgba(139,92,246,0.3)]', badge: 'bg-violet-50 text-violet-600 border border-violet-100', hoverShadow: 'hover:shadow-violet-500/15', activeTab: 'bg-violet-600 text-white border-violet-600 shadow-sm', borderLeft: 'border-l-[4px] border-l-violet-500'
  },
  parent: {
    ring: 'focus:ring-amber-500', glow: 'shadow-[0_0_80px_rgba(245,158,11,0.3)]', badge: 'bg-amber-50 text-amber-600 border border-amber-100', hoverShadow: 'hover:shadow-amber-500/15', activeTab: 'bg-amber-500 text-white border-amber-500 shadow-sm', borderLeft: 'border-l-[4px] border-l-amber-500'
  },
};

export default function LibraryPage({ role: propRole, embeddedInShell }: LibraryPageProps) {
  const { role: authRole } = useAuth();
  const role = propRole ?? authRole ?? 'student';

  const [activeVideo, setActiveVideo] = useState<LibraryResource | null>(null);
  const [activeAssignment, setActiveAssignment] = useState<LibraryResource | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeCategory, setActiveCategory] = useState('All');
  const [filter, setFilter] = useState<'all' | 'assignment'>('all');
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});
  
  // Essay submission state
  const [documentTitle, setDocumentTitle] = useState('');
  const [solutionBody, setSolutionBody] = useState('');

  // MCQ state
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [mcqSubmitted, setMcqSubmitted] = useState(false);
  const [hintIndex, setHintIndex] = useState(0);
  const [shownHints, setShownHints] = useState<string[]>([]);

  /** Reset all per-assignment state when opening a new challenge */
  const openAssignment = (item: LibraryResource) => {
    setSelectedOption(null);
    setMcqSubmitted(false);
    setHintIndex(0);
    setShownHints([]);
    setDocumentTitle('');
    setSolutionBody('');
    setActiveAssignment(item);
  };

  const handleShowHint = () => {
    if (!activeAssignment?.hints) return;
    if (hintIndex < activeAssignment.hints.length) {
      setShownHints(prev => [...prev, activeAssignment.hints![hintIndex]]);
      setHintIndex(i => i + 1);
    }
  };

  const handleSubmitMcq = () => {
    if (!selectedOption) return;
    setMcqSubmitted(true);
    if (selectedOption === activeAssignment?.correctAnswer) {
      console.log(`Correct! Awarding ${activeAssignment.xp} XP`);
    }
  };

  const handleSubmitAssignment = () => {
    console.log("Submitting:", documentTitle, solutionBody);
    alert(`Success! You earned ${activeAssignment?.xp} XP for completing: ${activeAssignment?.title}`);
    setActiveAssignment(null);
    setDocumentTitle('');
    setSolutionBody('');
  };

  const handleAssignToClass = () => {
    // Reuse your logic from the Teacher Dashboard creation wizard
    // Push the current assignment object into the global assignments state (or call your API)
    alert(`Assignment "${activeAssignment?.title}" pushed to your class dashboard.`);
    setActiveAssignment(null);
  };

  const accent = ROLE_ACCENT[role] ?? ROLE_ACCENT.student;

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const targetVideoId = params.get('videoId');
    if (targetVideoId) {
      const targetVideo = mockLibraryContent.find(v => getYouTubeId(v.yt_id) === targetVideoId);
      if (targetVideo) setActiveVideo(targetVideo);
    }
  }, []);

  const ROLE_ACTIVE_CONTEXT: Record<string, { title: string; tags: string[] }> = {
    teacher: { title: 'Curriculum & AI Integration', tags: ['Pedagogy', 'AI Integration', 'Curriculum'] },
    student: { title: 'Deep Dive: Advanced Tech', tags: ['BioTech', '3D Printing', 'Machine Learning'] },
    parent: { title: 'Future-Ready Skills', tags: ['Entrepreneurship', 'Future Skills'] }
  };

  const activeContext = ROLE_ACTIVE_CONTEXT[role] || ROLE_ACTIVE_CONTEXT.student;

  // ─── Derive unique category tabs dynamically from tag data ─────────────────
  const categoryTabs = useMemo(() => {
    const allTags = mockLibraryContent.flatMap((r) => r.tags);
    const unique = Array.from(new Set(allTags)).sort();
    return ['All', ...unique];
  }, []);

  // ─── Dual-axis filter: search term AND active category tab ─────────────────
  const filteredContent = useMemo(() => {
    return mockLibraryContent.filter((r) => {
      if (filter === 'assignment' && r.type !== 'assignment') return false;

      const matchesSearch =
        searchTerm === '' ||
        r.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
        r.channel.toLowerCase().includes(searchTerm.toLowerCase()) ||
        r.tags.some((t) => t.toLowerCase().includes(searchTerm.toLowerCase())) ||
        r.category.toLowerCase().includes(searchTerm.toLowerCase());

      const matchesCategory =
        activeCategory === 'All' ||
        r.tags.some((t) => t.toLowerCase() === activeCategory.toLowerCase());

      return matchesSearch && matchesCategory;
    });
  }, [searchTerm, activeCategory, filter]);

  const filterByCategory = (cats: string[]) =>
    filteredContent.filter((r) => cats.includes(r.category));

  const curatedContent = filteredContent.filter(r => r.tags.some(t => activeContext.tags.includes(t)));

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
          { title: 'Explain It Like I\'m 5', categories: ['foundational'] },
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
              onError={() => setImgErrors((prev) => ({ ...prev, [res.id]: true }))}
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
              role === 'teacher' ? 'bg-gradient-to-b from-teal-900/10 via-teal-900/30 to-teal-900/60' : role === 'student' ? 'bg-gradient-to-b from-violet-900/10 via-violet-900/30 to-violet-900/60' : 'bg-gradient-to-b from-amber-900/10 via-amber-900/30 to-amber-900/60'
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
            {resources.length} video{resources.length !== 1 ? 's' : ''} available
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

        {/* Content Rows / Premium Empty State */}
        {hasResults ? (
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
                  <>No resources found for <span className="text-violet-600">"{searchTerm}"</span></>
                )
                : (
                  <>No resources in <span className="text-violet-600">{activeCategory}</span></>
                )}
            </p>
            <p className="text-sm text-slate-400 max-w-xs mt-1">
              {searchTerm
                ? 'Try adjusting your search - different keywords, a channel name, or a subject tag.'
                : 'Try selecting a different category or clearing your filters.'}
            </p>
            <div className="flex items-center gap-3 mt-6">
              {searchTerm && (
                <button
                  onClick={() => setSearchTerm('')}
                  className="text-sm font-semibold text-violet-600 hover:text-violet-800 transition-colors underline underline-offset-4"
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
                          const nextVid = mockLibraryContent.find(v => v.yt_id === activeVideo.series!.nextVideoId);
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

      {/* ─── Split-Screen Challenge Modal ─────────────────────────────────────── */}
      {activeAssignment && (
        <div
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-[101] flex items-center justify-center p-6 animate-in fade-in zoom-in-95"
          onClick={() => setActiveAssignment(null)}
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
                {activeAssignment.format === 'mcq' && (
                  <span className="px-2.5 py-1 text-[10px] font-bold rounded-full uppercase tracking-wider bg-slate-100 text-slate-500 border border-slate-200">
                    MCQ
                  </span>
                )}
                <h2 className="text-xl font-bold text-slate-800 line-clamp-1">{activeAssignment.title}</h2>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {/* Teacher-only: Assign to Class */}
                {role === 'teacher' && (
                  <button
                    onClick={handleAssignToClass}
                    className="flex items-center gap-2 px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold rounded-xl transition-all hover:-translate-y-0.5 shadow-sm hover:shadow-md"
                  >
                    <School className="w-4 h-4" />
                    Assign to Class
                  </button>
                )}
                <button
                  onClick={() => setActiveAssignment(null)}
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
                <div className={cn("mt-8 p-5 border rounded-2xl", role === 'teacher' ? 'bg-teal-50/50 border-teal-100' : role === 'student' ? 'bg-violet-50/50 border-violet-100' : 'bg-amber-50/50 border-amber-100')}>
                  <h4 className={cn("font-semibold mb-3 flex items-center gap-2 text-sm", role === 'teacher' ? 'text-teal-900' : role === 'student' ? 'text-violet-900' : 'text-amber-900')}>
                    <Sparkles className={cn("w-4 h-4", role === 'teacher' ? 'text-teal-600' : role === 'student' ? 'text-violet-600' : 'text-amber-600')} /> Reward Criteria
                  </h4>
                  <ul className={cn("text-sm space-y-3 list-none", role === 'teacher' ? 'text-teal-800' : role === 'student' ? 'text-violet-800' : 'text-amber-800')}>
                    <li className="flex items-start gap-2">
                      <div className={cn("w-1.5 h-1.5 rounded-full mt-1.5 shrink-0", role === 'teacher' ? 'bg-teal-400' : role === 'student' ? 'bg-violet-400' : 'bg-amber-400')}></div>
                      Demonstrate core material understanding
                    </li>
                    <li className="flex items-start gap-2">
                      <div className={cn("w-1.5 h-1.5 rounded-full mt-1.5 shrink-0", role === 'teacher' ? 'bg-teal-400' : role === 'student' ? 'bg-violet-400' : 'bg-amber-400')}></div>
                      Propose a viable real-world application
                    </li>
                    <li className="flex items-start gap-2">
                      <div className={cn("w-1.5 h-1.5 rounded-full mt-1.5 shrink-0", role === 'teacher' ? 'bg-teal-400' : role === 'student' ? 'bg-violet-400' : 'bg-amber-400')}></div>
                      Validated by Elora Copilot AI
                    </li>
                  </ul>
                </div>
                {/* XP Reward pill */}
                <div className={cn("mt-6 flex items-center gap-2 px-4 py-3 rounded-2xl text-white", role === 'teacher' ? 'bg-gradient-to-r from-teal-600 to-emerald-600' : role === 'student' ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600' : 'bg-gradient-to-r from-amber-500 to-orange-500')}>
                  <Sparkles className="w-5 h-5 shrink-0" />
                  <div>
                    <p className="text-xs font-semibold text-white/70">Completion Reward</p>
                    <p className="text-lg font-extrabold">{activeAssignment.xp} XP</p>
                  </div>
                </div>
              </div>

              {/* Right: Work Studio — branches by format and role */}
              <div className="w-2/3 p-8 flex flex-col bg-white overflow-y-auto">

                {/* ─── MCQ ENGINE (Student role, mcq format) ────────────── */}
                {activeAssignment.format === 'mcq' && role === 'student' ? (
                  <div className="flex flex-col gap-6 h-full">
                    <div>
                      <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-3">Choose the correct answer</p>
                      <p className="text-lg font-semibold text-slate-800 mb-6 leading-snug">{activeAssignment.description}</p>
                      <div className="flex flex-col gap-3">
                        {activeAssignment.options?.map((option) => {
                          const isSelected = selectedOption === option;
                          const isCorrect = option === activeAssignment.correctAnswer;
                          let optionStyle = 'border-slate-200 bg-white hover:border-violet-300 hover:bg-violet-50/40';
                          if (mcqSubmitted) {
                            if (isCorrect) optionStyle = 'border-emerald-400 bg-emerald-50 text-emerald-800';
                            else if (isSelected && !isCorrect) optionStyle = 'border-red-400 bg-red-50 text-red-800';
                            else optionStyle = 'border-slate-100 bg-slate-50 opacity-60';
                          } else if (isSelected) {
                            optionStyle = 'border-violet-500 bg-violet-50';
                          }
                          return (
                            <label
                              key={option}
                              className={cn(
                                'flex items-center gap-3 px-4 py-3 rounded-xl border-2 cursor-pointer transition-all duration-200',
                                optionStyle,
                                mcqSubmitted && 'cursor-default'
                              )}
                            >
                              <input
                                type="radio"
                                name="mcq-option"
                                value={option}
                                checked={isSelected}
                                disabled={mcqSubmitted}
                                onChange={() => !mcqSubmitted && setSelectedOption(option)}
                                className="accent-violet-600 w-4 h-4 shrink-0"
                              />
                              <span className="text-sm font-medium flex-1">{option}</span>
                              {mcqSubmitted && isCorrect && <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />}
                              {mcqSubmitted && isSelected && !isCorrect && <XCircle className="w-5 h-5 text-red-500 shrink-0" />}
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    {/* Hints panel (student only) */}
                    {!mcqSubmitted && activeAssignment.hints && hintIndex < activeAssignment.hints.length && (
                      <div className="mt-auto">
                        <button
                          onClick={handleShowHint}
                          className="flex items-center gap-2 text-violet-600 hover:text-violet-800 text-sm font-semibold transition-colors"
                        >
                          <Lightbulb className="w-4 h-4" />
                          Need a hint? ({activeAssignment.hints.length - hintIndex} remaining)
                        </button>
                      </div>
                    )}
                    {shownHints.length > 0 && (
                      <div className="flex flex-col gap-2 mt-2">
                        {shownHints.map((hint, i) => (
                          <div key={i} className="flex items-start gap-2 px-4 py-3 bg-violet-50 border border-violet-100 rounded-xl">
                            <Lightbulb className="w-4 h-4 text-violet-400 mt-0.5 shrink-0" />
                            <p className="text-sm text-violet-800">{hint}</p>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* MCQ result feedback */}
                    {mcqSubmitted && (
                      <div className={cn(
                        'p-4 rounded-2xl border flex items-center gap-3',
                        selectedOption === activeAssignment.correctAnswer
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-red-50 border-red-200 text-red-800'
                      )}>
                        {selectedOption === activeAssignment.correctAnswer ? (
                          <><CheckCircle2 className="w-6 h-6 text-emerald-500 shrink-0" />
                          <div><p className="font-bold">Correct! +{activeAssignment.xp} XP</p><p className="text-sm opacity-80">Well done — {activeAssignment.correctAnswer} is right.</p></div></>
                        ) : (
                          <><XCircle className="w-6 h-6 text-red-500 shrink-0" />
                          <div><p className="font-bold">Not quite.</p><p className="text-sm opacity-80">The correct answer is <strong>{activeAssignment.correctAnswer}</strong>.</p></div></>
                        )}
                      </div>
                    )}

                    {/* Submit/Close actions */}
                    <div className="flex items-center justify-end gap-3 pt-2">
                      {!mcqSubmitted ? (
                        <button
                          onClick={handleSubmitMcq}
                          disabled={!selectedOption}
                          className="flex items-center gap-2 px-6 py-3 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-full shadow-lg hover:shadow-xl transition-all hover:-translate-y-0.5"
                        >
                          <Sparkles className="w-4 h-4" />
                          Submit for {activeAssignment.xp} XP
                        </button>
                      ) : (
                        <button
                          onClick={() => setActiveAssignment(null)}
                          className="px-6 py-3 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-full shadow-lg transition-all"
                        >
                          Done
                        </button>
                      )}
                    </div>
                  </div>
                ) : activeAssignment.format === 'mcq' && role !== 'student' ? (
                  <div className="flex flex-col gap-4">
                    {/* ─── TEACHER VIEW of MCQ: read-only preview ─────────────── */}
                    <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-1">Assignment Preview</p>
                    <p className="text-lg font-semibold text-slate-800 leading-snug">{activeAssignment.description}</p>
                    <div className="flex flex-col gap-2 mt-2">
                      {activeAssignment.options?.map((option) => (
                        <div key={option} className={cn(
                          'flex items-center gap-3 px-4 py-3 rounded-xl border-2 text-sm font-medium',
                          option === activeAssignment.correctAnswer
                            ? 'border-teal-400 bg-teal-50 text-teal-800'
                            : 'border-slate-100 bg-slate-50 text-slate-500'
                        )}>
                          {option === activeAssignment.correctAnswer && <CheckCircle2 className="w-4 h-4 text-teal-500 shrink-0" />}
                          {option}
                          {option === activeAssignment.correctAnswer && <span className="ml-auto text-[10px] font-bold uppercase tracking-wider text-teal-600">Correct Answer</span>}
                        </div>
                      ))}
                    </div>
                    <div className="mt-4 p-4 bg-slate-50 rounded-xl border border-slate-100">
                      <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">Hints given to students</p>
                      {activeAssignment.hints?.map((hint, i) => (
                        <p key={i} className="text-sm text-slate-600 flex items-start gap-2 mt-1"><Lightbulb className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />{hint}</p>
                      ))}
                    </div>
                  </div>
                ) : (
                  <>
                    {/* ─── ESSAY EDITOR (all roles, essay format) ───────────── */}
                    <input
                      type="text"
                      placeholder="Document Title..."
                      value={documentTitle}
                      onChange={(e) => setDocumentTitle(e.target.value)}
                      className="text-3xl font-extrabold text-slate-800 outline-none mb-6 placeholder:text-slate-200 w-full bg-transparent"
                    />
                    <textarea
                      placeholder="Begin drafting your solution here. Copilot is standing by..."
                      value={solutionBody}
                      onChange={(e) => setSolutionBody(e.target.value)}
                      className="flex-1 w-full outline-none resize-none text-base text-slate-600 leading-relaxed bg-transparent placeholder:text-slate-300 min-h-[200px]"
                    />

                    {/* Essay hints (student only) */}
                    {role === 'student' && activeAssignment.hints && hintIndex < activeAssignment.hints.length && (
                      <div className="pt-4 border-t border-slate-100 mt-4">
                        <button
                          onClick={handleShowHint}
                          className="flex items-center gap-2 text-violet-600 hover:text-violet-800 text-sm font-semibold transition-colors"
                        >
                          <Lightbulb className="w-4 h-4" />
                          Need a hint? ({activeAssignment.hints.length - hintIndex} remaining)
                        </button>
                        {shownHints.map((hint, i) => (
                          <div key={i} className="flex items-start gap-2 px-4 py-3 bg-violet-50 border border-violet-100 rounded-xl mt-2">
                            <Lightbulb className="w-4 h-4 text-violet-400 mt-0.5 shrink-0" />
                            <p className="text-sm text-violet-800">{hint}</p>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Submit Action */}
                    {role === 'student' && (
                      <div className="pt-6 flex justify-end">
                        <button onClick={handleSubmitAssignment} className="flex items-center gap-2 px-6 py-3.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-full shadow-lg hover:shadow-xl transition-all hover:-translate-y-1">
                          <Sparkles className="w-4 h-4" />
                          Submit for {activeAssignment.xp} XP
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
