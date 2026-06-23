import React from 'react';
import { useAuth } from '@/auth/AuthContext';
import { mockLibraryContent, LibraryResource } from '@/data/mockLibraryContent';
import { PlayCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

interface LibraryPageProps {
  role?: 'teacher' | 'student' | 'parent';
  embeddedInShell?: boolean;
}

export default function LibraryPage({ role: propRole, embeddedInShell }: LibraryPageProps) {
  const { role: authRole } = useAuth();
  const role = propRole || authRole || 'student';

  const renderRow = (title: string, resources: LibraryResource[], roleColor: string) => (
    <div className="mb-10">
      <h3 className="font-serif italic text-2xl mb-4 text-slate-800">{title}</h3>
      <div className="flex overflow-x-auto gap-6 pb-6 scrollbar-hide">
        {resources.map((res) => (
          <div 
            key={res.id}
            className={cn(
              "w-80 flex-shrink-0 bg-white/80 backdrop-blur-xl border border-slate-200 rounded-2xl overflow-hidden shadow-sm hover:shadow-2xl transition-all duration-300 transform hover:-translate-y-1 cursor-pointer group",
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
        {renderRow("Recommended for You", mockLibraryContent, "hover:ring-2 hover:ring-teal-400")}
        {renderRow("Advanced Mastery", [...mockLibraryContent].reverse(), "hover:ring-2 hover:ring-teal-400")}
      </>
    );
  } else if (role === 'teacher') {
    rows = (
      <>
        {renderRow("Class-Wide Remediation", mockLibraryContent, "hover:ring-2 hover:ring-amethyst-400")}
        {renderRow("Lesson Plan Resources", [...mockLibraryContent].reverse(), "hover:ring-2 hover:ring-amethyst-400")}
      </>
    );
  } else if (role === 'parent') {
    rows = (
      <>
        {renderRow("Explain it Like I'm 5", mockLibraryContent, "hover:ring-2 hover:ring-amber-400")}
        {renderRow("Dinner Table Starters", [...mockLibraryContent].reverse(), "hover:ring-2 hover:ring-amber-400")}
      </>
    );
  }

  return (
    <div className={cn("min-h-screen bg-[#fcfcfc] p-8 md:p-12", embeddedInShell && "p-6 md:p-8")}>
      <div className="max-w-7xl mx-auto">
        <header className="mb-12">
          <h1 className="text-4xl md:text-5xl font-serif italic text-slate-900 tracking-tight">The Prism Library</h1>
          <p className="mt-4 text-slate-500 text-lg">Curated, high-quality STEM resources matched to your learning path.</p>
        </header>

        {rows}
      </div>
    </div>
  );
}
