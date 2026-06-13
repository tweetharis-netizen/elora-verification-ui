import React from 'react';
import { Lock } from 'lucide-react';

export type RoadmapRole = 'teacher' | 'student' | 'parent';

interface RoadmapPreviewProps {
  role: RoadmapRole;
}

export const RoadmapPreview: React.FC<RoadmapPreviewProps> = ({ role }) => {
  const getFeatures = () => {
    switch (role) {
      case 'teacher':
        return [
          { title: 'AI Grading Assistant', status: 'In Progress' },
          { title: 'Lesson Plan Co-Pilot', status: 'Planned' }
        ];
      case 'student':
        return [
          { title: 'Dynamic Skill Tree', status: 'Planned' },
          { title: 'Gamified Quests', status: 'Planned' }
        ];
      case 'parent':
        return [
          { title: 'Curated Work Showcase', status: 'Planned' }
        ];
      default:
        return [];
    }
  };

  const features = getFeatures();

  return (
    <div className="mt-8 rounded-xl border border-dashed border-slate-200 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-900/50 p-6 transition-all duration-300 hover:border-slate-300 dark:hover:border-zinc-600 group">
      <div className="flex items-center gap-2 mb-4">
        <h3 className="text-sm font-semibold tracking-wide text-slate-800 dark:text-zinc-100 uppercase">Beta Features Roadmap</h3>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {features.map((feature, idx) => (
          <div key={idx} className="flex items-center justify-between p-4 rounded-lg border border-slate-200/60 dark:border-zinc-800/60 bg-white/40 dark:bg-zinc-950/40 transition-all duration-300 group-hover:border-slate-300 dark:group-hover:border-zinc-700">
            <div className="flex items-center gap-3">
              <Lock className="w-4 h-4 text-slate-400 dark:text-zinc-500" />
              <span className="text-sm font-medium text-slate-600 dark:text-zinc-300">{feature.title}</span>
            </div>
            <span className="text-[10px] uppercase tracking-wider px-2 py-1 rounded bg-slate-200/50 dark:bg-zinc-800/50 text-slate-500 dark:text-zinc-400 font-bold">
              {feature.status}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};
