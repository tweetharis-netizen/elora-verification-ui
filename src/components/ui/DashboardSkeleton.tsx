// src/components/ui/DashboardSkeleton.tsx
// ─────────────────────────────────────────────────────────────────────────────
// Role-aware dashboard skeleton components.
// Rendered while real data is loading so the shell appears immediately and
// content fills in without a white flash or blank page.
// ─────────────────────────────────────────────────────────────────────────────

import React from 'react';

// ── Shared primitives ─────────────────────────────────────────────────────────

const SkeletonLine: React.FC<{ className?: string; delay?: number }> = ({ className = '', delay = 0 }) => (
  <div
    className={`rounded-lg bg-current opacity-[0.08] animate-pulse ${className}`}
    style={{ animationDelay: `${delay}ms` }}
  />
);

const SkeletonCard: React.FC<{ className?: string; delay?: number }> = ({ className = '', delay = 0 }) => (
  <div
    className={`rounded-2xl border border-white/5 bg-white/[0.04] animate-pulse ${className}`}
    style={{ animationDelay: `${delay}ms` }}
  />
);

// ── Teacher Dashboard Skeleton ────────────────────────────────────────────────

export const TeacherDashboardSkeleton: React.FC = () => (
  <div className="w-full px-4 sm:px-6 py-6 space-y-6 text-white">
    {/* Greeting */}
    <div className="space-y-2">
      <SkeletonLine className="h-7 w-48" />
      <SkeletonLine className="h-4 w-72" delay={60} />
    </div>

    {/* Metric cards */}
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {[...Array(4)].map((_, i) => (
        <SkeletonCard key={i} className="h-28" delay={i * 60} />
      ))}
    </div>

    {/* Two-column section */}
    <div className="grid lg:grid-cols-2 gap-4">
      <div className="space-y-3">
        <SkeletonLine className="h-5 w-36" />
        {[...Array(4)].map((_, i) => (
          <SkeletonCard key={i} className="h-14" delay={i * 50} />
        ))}
      </div>
      <div className="space-y-3">
        <SkeletonLine className="h-5 w-36" />
        {[...Array(4)].map((_, i) => (
          <SkeletonCard key={i} className="h-14" delay={i * 50} />
        ))}
      </div>
    </div>
  </div>
);

// ── Student Dashboard Skeleton ────────────────────────────────────────────────

export const StudentDashboardSkeleton: React.FC = () => (
  <div className="w-full px-4 sm:px-6 py-6 space-y-6 text-white">
    {/* Greeting */}
    <div className="space-y-2">
      <SkeletonLine className="h-7 w-52" />
      <SkeletonLine className="h-4 w-64" delay={60} />
    </div>

    {/* Quick stats */}
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
      {[...Array(3)].map((_, i) => (
        <SkeletonCard key={i} className="h-24" delay={i * 60} />
      ))}
    </div>

    {/* Assignments list */}
    <div className="space-y-3">
      <SkeletonLine className="h-5 w-40" />
      {[...Array(5)].map((_, i) => (
        <SkeletonCard key={i} className="h-16" delay={i * 50} />
      ))}
    </div>
  </div>
);

// ── Parent Dashboard Skeleton ─────────────────────────────────────────────────

export const ParentDashboardSkeleton: React.FC = () => (
  <div className="w-full px-4 sm:px-6 py-6 space-y-6 text-white">
    {/* Greeting */}
    <div className="space-y-2">
      <SkeletonLine className="h-7 w-48" />
      <SkeletonLine className="h-4 w-60" delay={60} />
    </div>

    {/* Child overview */}
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      {[...Array(2)].map((_, i) => (
        <SkeletonCard key={i} className="h-40" delay={i * 80} />
      ))}
    </div>

    {/* Recent activity */}
    <div className="space-y-3">
      <SkeletonLine className="h-5 w-36" />
      {[...Array(4)].map((_, i) => (
        <SkeletonCard key={i} className="h-14" delay={i * 50} />
      ))}
    </div>
  </div>
);

// ── Generic inline skeleton for sections ─────────────────────────────────────

export const SectionLoadingSkeleton: React.FC<{ rows?: number }> = ({ rows = 4 }) => (
  <div className="space-y-3 py-2 text-white">
    {[...Array(rows)].map((_, i) => (
      <SkeletonCard key={i} className="h-14" delay={i * 50} />
    ))}
  </div>
);

export default TeacherDashboardSkeleton;
