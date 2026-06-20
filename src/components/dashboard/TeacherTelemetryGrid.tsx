// src/components/dashboard/TeacherTelemetryGrid.tsx
// ─────────────────────────────────────────────────────────────────────────────
// Composition Velocity Dashboard — hyper-dense data grid for teacher review.
// Renders per-student authenticity metrics derived from Prism Canvas telemetry.
//
// Design contract:
//  - Monochromatic base (stark white / neutral-50 / neutral-900)
//  - Sub-pixel 1px borders on every row — NO table element
//  - CSS Grid layout (`grid-cols-5`)
//  - Amethyst (#7c3aed) ONLY for anomaly / review-required indicator
//  - Typography: text-xs font-mono tracking-tight text-neutral-500
// ─────────────────────────────────────────────────────────────────────────────

import React, { useEffect, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react';
import { getAuthHeaders, API_BASE } from '../../services/dataService';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface CompositionMetrics {
  studentId: string;
  studentName: string;
  authenticityScore: number;      // 0–100
  socraticInterlocks: number;     // count
  pasteEvents: number;            // count
  activeMinutes: number;          // estimated active minutes
  status: 'Verified' | 'Review Required';
}

interface CompositionResponse {
  assignmentId: string;
  isDemo: boolean;
  students: CompositionMetrics[];
  generatedAt: string;
}

interface TeacherTelemetryGridProps {
  /** Assignment to scope the metrics to. Defaults to 'demo' which always returns rich data. */
  assignmentId?: string;
  /** If true, header is collapsed and component is rendered in an inline card mode. */
  compact?: boolean;
  /** Optional demo data to inject directly (skips network request) */
  demoData?: CompositionResponse;
}

// ── Skeleton row ──────────────────────────────────────────────────────────────

const SkeletonRow = () => (
  <div
    className="grid grid-cols-5 gap-0 items-center"
    style={{ borderBottom: '1px solid #f0f0f0', minHeight: 40 }}
  >
    {[60, 40, 30, 30, 50].map((w, i) => (
      <div key={i} className="px-4 py-2.5">
        <div
          className="h-2.5 rounded-sm animate-pulse"
          style={{
            width: `${w}%`,
            background: 'linear-gradient(90deg, #f5f5f5 25%, #ebebeb 50%, #f5f5f5 75%)',
            backgroundSize: '200% 100%',
            animation: 'shimmer 1.4s ease-in-out infinite',
          }}
        />
      </div>
    ))}
  </div>
);

// ── Authenticity bar ──────────────────────────────────────────────────────────

const AuthenticityBar = ({ score }: { score: number }) => {
  const color =
    score >= 75 ? '#737373'          // neutral-500 — verified
    : score >= 50 ? '#a3a3a3'        // neutral-400 — marginal
    : '#7c3aed';                      // amethyst — anomaly

  return (
    <div className="flex items-center gap-2.5">
      <span
        className="text-xs font-mono tabular-nums"
        style={{ color, minWidth: 32, letterSpacing: '-0.01em' }}
      >
        {score}
      </span>
      <div
        className="flex-1 rounded-sm overflow-hidden"
        style={{ height: 3, background: '#f5f5f5', maxWidth: 80 }}
      >
        <div
          style={{
            width: `${score}%`,
            height: '100%',
            background: color,
            transition: 'width 0.6s ease-out',
          }}
        />
      </div>
    </div>
  );
};

// ── Status cell ───────────────────────────────────────────────────────────────

const StatusCell = ({ status }: { status: 'Verified' | 'Review Required' }) => {
  if (status === 'Review Required') {
    return (
      <span
        className="inline-flex items-center gap-1 text-xs font-mono"
        style={{ color: '#7c3aed' }}
      >
        <AlertTriangle className="w-3 h-3" />
        Review
      </span>
    );
  }

  return (
    <span
      className="inline-flex items-center gap-1 text-xs font-mono"
      style={{ color: '#737373' }}
    >
      <CheckCircle2 className="w-3 h-3" />
      Verified
    </span>
  );
};

// ── Grid header ───────────────────────────────────────────────────────────────

const GridHeader = () => (
  <div
    className="grid grid-cols-5 gap-0 items-center"
    style={{ borderBottom: '1px solid #e5e5e5' }}
  >
    {['Student', 'Authenticity %', 'Socratic Interlocks', 'Active Time', 'Status'].map(
      (label) => (
        <div
          key={label}
          className="px-4 py-2"
          style={{ color: '#a3a3a3', fontSize: '0.65rem', fontFamily: 'var(--font-mono, monospace)', letterSpacing: '0.08em', textTransform: 'uppercase' }}
        >
          {label}
        </div>
      )
    )}
  </div>
);

// ── Grid row ──────────────────────────────────────────────────────────────────

const GridRow = ({ student, index }: { student: CompositionMetrics; index: number }) => {
  const isReview = student.status === 'Review Required';

  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.12, delay: index * 0.04 }}
      className="grid grid-cols-5 gap-0 items-center group"
      style={{
        borderBottom: '1px solid #f5f5f5',
        minHeight: 44,
        background: 'transparent',
        transition: 'background 0.1s',
      }}
      onMouseEnter={(e) => {
        (e.currentTarget as HTMLDivElement).style.background = '#fafafa';
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLDivElement).style.background = 'transparent';
      }}
    >
      {/* Col 1: Student name */}
      <div className="px-4 py-2.5">
        <span
          className="text-xs font-mono"
          style={{
            color: isReview ? '#525252' : '#525252',
            letterSpacing: '-0.01em',
          }}
        >
          {student.studentName}
        </span>
      </div>

      {/* Col 2: Authenticity % */}
      <div className="px-4 py-2.5">
        <AuthenticityBar score={student.authenticityScore} />
      </div>

      {/* Col 3: Socratic interlocks */}
      <div className="px-4 py-2.5">
        <span
          className="inline-flex items-center justify-center text-xs font-mono tabular-nums rounded-full px-2 py-0.5"
          style={{
            border: '1px solid #e5e5e5',
            color: student.socraticInterlocks > 0 ? '#525252' : '#d4d4d4',
            minWidth: 24,
          }}
        >
          {student.socraticInterlocks}
        </span>
      </div>

      {/* Col 4: Active time */}
      <div className="px-4 py-2.5">
        <span
          className="text-xs font-mono tabular-nums"
          style={{ color: '#737373' }}
        >
          {student.activeMinutes}m
        </span>
      </div>

      {/* Col 5: Status */}
      <div className="px-4 py-2.5">
        <StatusCell status={student.status} />
      </div>
    </motion.div>
  );
};

// ── Main component ────────────────────────────────────────────────────────────

export function TeacherTelemetryGrid({
  assignmentId = 'demo',
  compact = false,
  demoData,
}: TeacherTelemetryGridProps) {
  const [data, setData] = useState<CompositionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshedAt, setRefreshedAt] = useState<Date | null>(null);

  const fetch = useCallback(async () => {
    if (demoData) {
      setLoading(false);
      setData(demoData);
      setRefreshedAt(new Date());
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const headers = getAuthHeaders();
      const res = await window.fetch(
        `${API_BASE}/analytics/composition/${encodeURIComponent(assignmentId)}`,
        { method: 'GET', headers }
      );

      if (!res.ok) {
        throw new Error(`Server returned ${res.status}`);
      }

      const json: CompositionResponse = await res.json();
      setData(json);
      setRefreshedAt(new Date());
    } catch (err: unknown) {
      // Graceful fallback — never show a broken page
      setError(err instanceof Error ? err.message : 'Failed to load composition metrics');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [assignmentId, demoData]);

  useEffect(() => {
    void fetch();
  }, [fetch]);

  const reviewCount = data?.students.filter((s) => s.status === 'Review Required').length ?? 0;
  const verifiedCount = data?.students.filter((s) => s.status === 'Verified').length ?? 0;

  return (
    <section>
      {/* ── Section header ── */}
      {!compact && (
        <div
          className="flex items-center justify-between mb-3"
          style={{ paddingBottom: 8, borderBottom: '1px solid #e5e5e5' }}
        >
          <div className="flex items-center gap-3">
            <div>
              <p
                className="text-xs font-mono uppercase tracking-widest"
                style={{ color: '#a3a3a3', letterSpacing: '0.08em' }}
              >
                Composition Velocity
              </p>
              <div className="flex items-center gap-3 mt-1">
                {!loading && data && (
                  <>
                    <span
                      className="text-xs font-mono"
                      style={{ color: '#737373' }}
                    >
                      {verifiedCount} verified
                    </span>
                    {reviewCount > 0 && (
                      <>
                        <span style={{ color: '#d4d4d4', fontSize: 10 }}>·</span>
                        <span
                          className="text-xs font-mono"
                          style={{ color: '#7c3aed' }}
                        >
                          {reviewCount} flagged
                        </span>
                      </>
                    )}
                    {data.isDemo && (
                      <>
                        <span style={{ color: '#d4d4d4', fontSize: 10 }}>·</span>
                        <span
                          className="text-xs font-mono"
                          style={{ color: '#d4d4d4' }}
                        >
                          demo data
                        </span>
                      </>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>

          <button
            onClick={() => void fetch()}
            disabled={loading}
            className="flex items-center gap-1.5 transition-colors focus:outline-none disabled:opacity-40"
            style={{
              color: '#a3a3a3',
              fontSize: '0.7rem',
              fontFamily: 'var(--font-mono, monospace)',
              letterSpacing: '0.04em',
            }}
            aria-label="Refresh composition data"
          >
            <RefreshCw
              className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`}
            />
            {refreshedAt
              ? `Updated ${refreshedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
              : 'Refresh'}
          </button>
        </div>
      )}

      {/* ── Grid container ── */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #e5e5e5',
          borderRadius: 6,
          overflow: 'hidden',
        }}
      >
        <GridHeader />

        {/* Shimmer skeleton rows */}
        {loading && (
          <div>
            {Array.from({ length: 5 }).map((_, i) => (
              <SkeletonRow key={i} />
            ))}
          </div>
        )}

        {/* Error state */}
        {!loading && error && (
          <div
            className="px-4 py-6 text-center"
            style={{ borderBottom: '1px solid #f5f5f5' }}
          >
            <p
              className="text-xs font-mono"
              style={{ color: '#a3a3a3' }}
            >
              {error}
            </p>
            <button
              onClick={() => void fetch()}
              className="mt-2 text-xs font-mono underline focus:outline-none"
              style={{ color: '#737373' }}
            >
              Retry
            </button>
          </div>
        )}

        {/* Data rows */}
        {!loading && !error && data && (
          <AnimatePresence initial={false}>
            {data.students.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <p
                  className="text-xs font-mono"
                  style={{ color: '#d4d4d4' }}
                >
                  No submissions yet for this assignment.
                </p>
              </div>
            ) : (
              data.students.map((student, index) => (
                <GridRow
                  key={student.studentId}
                  student={student}
                  index={index}
                />
              ))
            )}
          </AnimatePresence>
        )}
      </div>

      {/* ── Legend ── */}
      {!loading && !error && (
        <div
          className="flex items-center gap-4 mt-2.5"
          style={{ paddingLeft: 2 }}
        >
          <div className="flex items-center gap-1.5">
            <div
              className="w-2 h-2 rounded-sm"
              style={{ background: '#737373' }}
            />
            <span
              className="text-xs font-mono"
              style={{ color: '#d4d4d4', fontSize: '0.6rem' }}
            >
              Organic composition
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <div
              className="w-2 h-2 rounded-sm"
              style={{ background: '#7c3aed' }}
            />
            <span
              className="text-xs font-mono"
              style={{ color: '#d4d4d4', fontSize: '0.6rem' }}
            >
              Anomaly detected
            </span>
          </div>
        </div>
      )}

      <style>{`
        @keyframes shimmer {
          0% { background-position: 200% 0; }
          100% { background-position: -200% 0; }
        }
      `}</style>
    </section>
  );
}

export default TeacherTelemetryGrid;
