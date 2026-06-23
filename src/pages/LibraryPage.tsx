import React, { useState } from 'react';
import { useAuth } from '@/auth/AuthContext';
import { mockLibraryContent, LibraryResource } from '@/data/mockLibraryContent';
import { PlayCircle, X, MonitorPlay } from 'lucide-react';
import { cn } from '@/lib/utils';

interface LibraryPageProps {
  role?: 'teacher' | 'student' | 'parent';
  embeddedInShell?: boolean;
}

export default function LibraryPage({ role: propRole, embeddedInShell }: LibraryPageProps) {
  const { role: authRole } = useAuth();
  const role = propRole || authRole || 'student';
  const [activeVideo, setActiveVideo] = useState<LibraryResource | null>(null);

  const filterByCategory = (categories: string[]) => 
    mockLibraryContent.filter(res => categories.includes(res.category));

  const renderRow = (title: string, resources: LibraryResource[], roleColor: string) => (
    <div className="mb-10">
      <h3 className="font-serif italic text-2xl mb-4 text-slate-800">{title}</h3>
      <div className="flex overflow-x-auto gap-6 pb-6 scrollbar-hide">
        {resources.map((res) => (
          <div 
            key={res.id}
            onClick={() => setActiveVideo(res)}
            className={cn(
              "w-72 flex-shrink-0 bg-white/80 dark:bg-gray-800/80 backdrop-blur-xl border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden shadow-sm hover:shadow-2xl transition-all duration-300 transform hover:-translate-y-1 cursor-pointer group",
              roleColor
            )}
          >
            <div className="relative aspect-video bg-slate-100 overflow-hidden">
              <img 
                src={`https://img.youtube.com/vi/${res.yt_id}/maxresdefault.jpg`} 
                alt={res.title}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-black/20 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                <PlayCircle className="w-12 h-12 text-white/90" />
              </div>
            </div>
            <div className="p-5">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">{res.channel}</p>
              <h4 className="font-sans text-lg font-medium text-slate-800 line-clamp-2 leading-tight">{res.title}</h4>
              <div className="mt-4 flex flex-wrap gap-2">
                {res.tags.map(tag => (
                  <span key={tag} className="text-[10px] font-bold uppercase tracking-wider bg-slate-100 text-slate-500 px-2 py-1 rounded">
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  let rows = null;
  if (role === 'student') {
    rows = (
      <>
        {renderRow("Recommended for You", filterByCategory(['remediation']), "hover:ring-2 hover:ring-teal-500")}
        {renderRow("Deep Dive STEM", filterByCategory(['enrichment', 'advanced']), "hover:ring-2 hover:ring-teal-500")}
      </>
    );
  } else if (role === 'teacher') {
    rows = (
      <>
        {renderRow("Class-Wide Remediation", filterByCategory(['remediation']), "hover:ring-2 hover:ring-amethyst-500")}
        {renderRow("Lesson Plan Resources", filterByCategory(['foundational']), "hover:ring-2 hover:ring-amethyst-500")}
      </>
    );
  } else if (role === 'parent') {
    rows = (
      <>
        {renderRow("Explain it Like I'm 5", filterByCategory(['foundational']), "hover:ring-2 hover:ring-amber-500")}
        {renderRow("Dinner Table Starters", filterByCategory(['enrichment']), "hover:ring-2 hover:ring-amber-500")}
      </>
    );
  }

  return (
    <>
      <div className={cn("flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8", embeddedInShell && "py-6")}>
        <div className="flex items-center gap-3 mb-8">
          <div className="p-2.5 bg-white/50 backdrop-blur border border-slate-200 rounded-xl text-slate-700 shadow-sm">
            <MonitorPlay className="w-5 h-5" />
          </div>
          <h1 className="text-2xl font-serif font-medium text-slate-900 dark:text-white">Library</h1>
        </div>

        {rows}
      </div>

      {activeVideo && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/95 backdrop-blur-3xl p-4 sm:p-8">
          <button 
            onClick={() => setActiveVideo(null)}
            className="absolute top-8 right-8 text-white/50 hover:text-white transition-colors"
          >
            <X className="w-8 h-8" />
          </button>
          <div className={cn(
            "w-full max-w-5xl aspect-video rounded-2xl overflow-hidden border border-white/10",
            role === 'teacher' ? 'shadow-[0_0_80px_rgba(139,92,246,0.3)]' : 
            role === 'student' ? 'shadow-[0_0_80px_rgba(45,212,191,0.3)]' : 
            'shadow-[0_0_80px_rgba(251,191,36,0.3)]'
          )}>
            <iframe
              className="w-full h-full"
              src={`https://www.youtube.com/embed/${activeVideo.yt_id}?autoplay=1`}
              title={activeVideo.title}
              allow="autoplay; fullscreen"
            ></iframe>
          </div>
        </div>
      )}
    </>
  );
}
