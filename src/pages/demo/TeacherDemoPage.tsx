import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { useDemoState } from '../../contexts/DemoContext';
import { useDemoTelemetry } from '../../contexts/DemoTelemetryContext';
import { TeacherTelemetryGrid } from '../../components/dashboard/TeacherTelemetryGrid';

export default function TeacherDemoPage() {
  const { teacherGrid, simulatePlagiarism } = useDemoState();
  const { authenticityScore } = useDemoTelemetry();

  const handleSimulatePlagiarism = () => {
    simulatePlagiarism();
  };

  const demoData = {
    assignmentId: 'demo',
    isDemo: true,
    students: teacherGrid.map(s => {
      // Map the live context score to the primary demo student (Jordan Vance)
      if (s.studentId === 'student_2') {
        return {
          ...s,
          authenticityScore: authenticityScore,
          status: authenticityScore < 50 ? 'Review Required' as const : s.status,
          pasteEvents: authenticityScore < 50 ? s.pasteEvents + 1 : s.pasteEvents
        };
      }
      return s;
    }),
    generatedAt: new Date().toISOString()
  };

  const isAnomaly = authenticityScore < 50;

  return (
    <div className="max-w-6xl mx-auto p-8 w-full min-h-screen">
      {/* Page Header */}
      <div className="pb-5 border-b border-neutral-200 mb-6 flex flex-col sm:flex-row sm:justify-between sm:items-end gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Composition Velocity
          </h1>
          <p className="text-xs text-neutral-500 mt-1 font-mono uppercase tracking-wide">
            TELEMETRY STREAM // VERIFICATION SYSTEM ACTIVE
          </p>
        </div>
        
        <div className="flex items-center">
          <button
            onClick={handleSimulatePlagiarism}
            className="bg-[#14b8a6] hover:bg-[#119d8d] text-white text-xs font-semibold px-4 py-2 rounded-lg flex items-center gap-1.5 cursor-pointer transition-all shadow-sm shrink-0"
          >
            <AlertTriangle size={13} className="text-white" />
            Simulate Plagiarism
          </button>
        </div>
      </div>

      {/* Real TeacherTelemetryGrid Component Injection */}
      <div className={isAnomaly ? "animate-pulse ring-2 ring-amethyst-500 rounded-lg transition-all duration-500" : "transition-all duration-500"}>
        <TeacherTelemetryGrid demoData={demoData} />
      </div>
    </div>
  );
}
