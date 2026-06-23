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
    <div className="mb-8">
      <h2 className="text-lg font-semibold text-slate-800 dark:text-slate-200 mb-4 mt-8">{title}</h2>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
        {resources.map((res) => (
          <div 
            key={res.id}
            onClick={() => setActiveVideo(res)}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-sm cursor-pointer hover:shadow-md transition-shadow group"
          >
            <div className="relative aspect-video bg-slate-100 rounded-lg overflow-hidden mb-4">
              <img 
                src={`https://img.youtube.com/vi/${res.yt_id}/maxresdefault.jpg`} 
                alt={res.title}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-black/20 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                <PlayCircle className="w-12 h-12 text-white/90" />
              </div>
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">{res.channel}</p>
              <h4 className="font-sans text-base font-medium text-slate-800 dark:text-slate-100 line-clamp-2 leading-tight">{res.title}</h4>
              <div className="mt-3 flex flex-wrap gap-2">
                {res.tags.map(tag => (
                  <span key={tag} className="text-[10px] font-bold uppercase tracking-wider bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 px-2 py-1 rounded">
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
