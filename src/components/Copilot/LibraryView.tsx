import React from 'react';
import { BookOpen, Video, FileText, Play } from 'lucide-react';

export type LibraryResult = {
  id: string;
  title: string;
  type: 'video' | 'worksheet' | 'assignment';
  description: string;
  thumbnailUrl?: string;
  preview?: string;
};

export const LibraryView: React.FC<{ results: LibraryResult[] }> = ({ results }) => {
  if (!results || results.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col gap-4 mt-2">
      <div className="flex items-center gap-2 text-slate-700 dark:text-[var(--elora-text-strong)] mb-2">
        <BookOpen size={18} className="text-elora-primary" />
        <h3 className="font-semibold text-sm">Global Library Matches</h3>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {results.map((item) => (
          <div
            key={item.id}
            className="flex flex-col border border-slate-200 dark:border-[var(--elora-border-subtle)] rounded-xl overflow-hidden bg-white dark:bg-[var(--elora-surface-alt)] shadow-sm hover:shadow-md transition-shadow cursor-pointer"
          >
            {item.type === 'video' && item.thumbnailUrl ? (
              <div className="relative w-full h-32 bg-slate-100 dark:bg-slate-800">
                <img
                  src={item.thumbnailUrl}
                  alt={item.title}
                  className="object-cover w-full h-full"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360" fill="%23f1f5f9"><rect width="640" height="360" fill="%23f1f5f9"/><path d="M320 150c-16.5 0-30 13.5-30 30s13.5 30 30 30 30-13.5 30-30-13.5-30-30-30zm0 45c-8.3 0-15-6.7-15-15s6.7-15 15-15 15 6.7 15 15-6.7 15-15 15z" fill="%2394a3b8"/></svg>';
                  }}
                />
                <div className="absolute inset-0 flex items-center justify-center bg-black/20 hover:bg-black/40 transition-colors">
                  <div className="bg-white/90 rounded-full p-2">
                    <Play size={20} className="text-slate-800" fill="currentColor" />
                  </div>
                </div>
              </div>
            ) : (
              <div className="relative w-full h-12 bg-slate-50 dark:bg-slate-800/50 flex items-center px-4 border-b border-slate-100 dark:border-[var(--elora-border-subtle)]">
                {item.type === 'worksheet' || item.type === 'assignment' ? (
                  <FileText size={18} className="text-elora-secondary" />
                ) : null}
              </div>
            )}
            
            <div className="p-4 flex flex-col flex-1">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full">
                  {item.type}
                </span>
              </div>
              <h4 className="font-medium text-sm text-slate-900 dark:text-[var(--elora-text-strong)] mb-1">
                {item.title}
              </h4>
              <p className="text-xs text-slate-500 dark:text-[var(--elora-text-muted)] line-clamp-2">
                {item.description}
              </p>
              
              {item.preview && (
                <div className="mt-3 p-2 bg-slate-50 dark:bg-slate-900/50 rounded-lg text-xs font-mono text-slate-600 dark:text-slate-400 border border-slate-100 dark:border-slate-800 whitespace-pre-wrap line-clamp-3">
                  {item.preview}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
