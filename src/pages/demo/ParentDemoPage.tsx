import React from 'react';
import ParentDashboardPage from '../ParentDashboardPage';
import { useDemoTelemetry } from '../../contexts/DemoTelemetryContext';
import { ShieldCheck, AlertTriangle } from 'lucide-react';

export default function ParentDemoPage() {
  const { socraticInterlocks, authenticityScore } = useDemoTelemetry();

  return (
    <div className="relative w-full min-h-screen flex flex-col">
      {/* The Injected Telemetry Receiver Overlay */}
      <div className="absolute top-6 right-8 z-50 flex flex-col gap-3 w-80">
        {/* Terracotta Summary Card */}
        <div className="bg-[#DB844A] text-white p-5 rounded-2xl shadow-xl border border-[#c27440] transition-all duration-500 hover:shadow-2xl hover:-translate-y-1">
          <div className="flex items-center gap-2 mb-3 opacity-90">
            <ShieldCheck size={18} />
            <h3 className="font-semibold text-sm">Active Learning Guard</h3>
          </div>
          <div className="text-4xl font-bold mb-1 tabular-nums tracking-tight">
            {socraticInterlocks}
          </div>
          <div className="text-[11px] text-white/80 uppercase tracking-widest font-mono">
            Socratic Interlocks
          </div>
        </div>

        {/* The Translation Message */}
        {authenticityScore < 100 && (
          <div className="bg-rose-50 border border-rose-200 p-4 rounded-xl shadow-lg text-rose-800 text-sm font-medium animate-in slide-in-from-top-4 fade-in duration-500">
            <div className="flex items-start gap-2.5">
              <AlertTriangle size={18} className="shrink-0 mt-0.5 text-rose-600" />
              <p className="leading-relaxed">
                Your student attempted a shortcut today, but the system intercepted it to ensure active learning.
              </p>
            </div>
          </div>
        )}
      </div>

      <div className="flex-1 opacity-60 pointer-events-none transition-opacity duration-700 blur-[1px]">
        <ParentDashboardPage isDemo={true} embeddedInShell={true} />
      </div>
    </div>
  );
}
