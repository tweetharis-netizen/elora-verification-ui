import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    Compass,
    TrendingUp,
    Sparkles,
    Award,
    Zap,
    Atom,
    Calculator,
    BookOpen,
    Flame,
    Layers
} from 'lucide-react';
import {
    Radar,
    RadarChart,
    PolarGrid,
    PolarAngleAxis,
    PolarRadiusAxis,
    ResponsiveContainer,
    Tooltip,
    Legend
} from 'recharts';
import { useEloraTheme } from '../../theme/ThemeProvider';

export interface SubjectGrowth {
    subject: string;
    previousWeek: number; // 0-100
    currentWeek: number;  // 0-100
    personalBest: number; // 0-100
    note: string;
    color: string;
}

export interface SelfReferentialMasteryCardProps {
    className?: string;
    data?: SubjectGrowth[];
    status?: 'loading' | 'error' | 'demo' | 'ready';
}

export const SelfReferentialMasteryCard: React.FC<SelfReferentialMasteryCardProps> = ({
    className = '',
    data = [],
    status = 'ready'
}) => {
    let themeObj;
    try {
        const ctx = useEloraTheme();
        themeObj = ctx.theme;
    } catch {
        themeObj = {
            cardBg: '#ffffff',
            cardBgMuted: '#f8fafc',
            cardBorder: '#e2e8f0',
            textPrimary: '#111827',
            textSecondary: '#475569',
            textMuted: '#64748b'
        };
    }

    const [activeTab, setActiveTab] = useState<'radar' | 'breakdown'>('radar');

    if (data.length === 0) {
        return (
            <section
                id="self-referential-mastery-card"
                className={`rounded-2xl border shadow-sm p-6 sm:p-7 ${className}`}
                style={{ backgroundColor: themeObj.cardBg, borderColor: themeObj.cardBorder }}
            >
                <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-purple-500/10 text-[#68507B] flex items-center justify-center shrink-0">
                        <Compass className="w-5 h-5" />
                    </div>
                    <div>
                        <h3 className="text-base font-bold" style={{ color: themeObj.textPrimary }}>
                            {status === 'loading' ? 'Loading learning evidence' :
                                status === 'error' ? 'Learning evidence unavailable' :
                                    status === 'demo' ? 'Demo activity' : 'Your Growth Path'}
                        </h3>
                        <p className="text-sm mt-2 leading-relaxed" style={{ color: themeObj.textSecondary }}>
                            {status === 'loading'
                                ? 'Loading your saved assessment evidence. No progress estimates are shown until the data is available.'
                                : status === 'error'
                                    ? 'Elora could not load your saved learning evidence. Refresh the dashboard to try again. No mastery estimate is being shown.'
                                    : status === 'demo'
                                        ? 'Demo activity is kept separate from verified academic progress. Sign in with a provisioned student account to see evidence-backed results.'
                                        : 'Complete meaningful practice or an assessment before Elora can show a reliable learning profile. There is not enough evidence yet to estimate mastery or growth.'}
                        </p>
                    </div>
                </div>
            </section>
        );
    }

    // Calculate personal stats
    const totalCurrent = data.reduce((acc, item) => acc + item.currentWeek, 0);
    const totalPrevious = data.reduce((acc, item) => acc + item.previousWeek, 0);
    const avgCurrent = Math.round(totalCurrent / data.length);
    const avgPrevious = Math.round(totalPrevious / data.length);
    const avgGrowthDelta = avgCurrent - avgPrevious;

    const highestGrowthItem = [...data].sort((a, b) => (b.currentWeek - b.previousWeek) - (a.currentWeek - a.previousWeek))[0];
    const personalBestItem = [...data].sort((a, b) => b.personalBest - a.personalBest)[0];

    // Format data for Recharts Radar
    const chartData = data.map(item => ({
        subject: item.subject,
        'Current Week': item.currentWeek,
        'Previous Baseline': item.previousWeek,
        'Personal Best': item.personalBest
    }));

    return (
        <section
            id="self-referential-mastery-card"
            className={`rounded-2xl border shadow-sm p-6 sm:p-7 hover:shadow-md transition-all ${className}`}
            style={{ backgroundColor: themeObj.cardBg, borderColor: themeObj.cardBorder }}
        >
            {/* CARD HEADER */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b" style={{ borderColor: themeObj.cardBorder }}>
                <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-purple-500/10 text-[#68507B] flex items-center justify-center shrink-0 mt-0.5">
                        <Compass className="w-5 h-5" />
                    </div>
                    <div>
                        <div className="flex items-center gap-2">
                            <h3 className="text-base font-bold tracking-tight" style={{ color: themeObj.textPrimary }}>
                                Your Growth Path
                            </h3>
                        </div>
                        <p className="text-[12px] font-medium mt-0.5" style={{ color: themeObj.textMuted }}>
                            Personal Mastery Baseline • Comparing Current vs. Previous Self-Baseline
                        </p>
                    </div>
                </div>

                {/* VIEW TAB SWITCHER */}
                <div className="flex items-center gap-1 p-1 rounded-xl shrink-0" style={{ backgroundColor: themeObj.cardBgMuted, border: `1px solid ${themeObj.cardBorder}` }}>
                    <button
                        type="button"
                        onClick={() => setActiveTab('radar')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                            activeTab === 'radar'
                                ? 'bg-white text-[#68507B] shadow-sm'
                                : 'text-slate-500 hover:text-slate-800'
                        }`}
                    >
                        <Compass className="w-3.5 h-3.5" />
                        Radar View
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveTab('breakdown')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                            activeTab === 'breakdown'
                                ? 'bg-white text-[#68507B] shadow-sm'
                                : 'text-slate-500 hover:text-slate-800'
                        }`}
                    >
                        <Layers className="w-3.5 h-3.5" />
                        Subject Baselines
                    </button>
                </div>
            </div>

            {/* KEY PERSONAL STATS HIGHLIGHTS (Self-Referential Only: No rankings or class averages) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 my-6">
                <div className="p-3.5 rounded-xl border flex items-center justify-between" style={{ backgroundColor: themeObj.cardBgMuted, borderColor: themeObj.cardBorder }}>
                    <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider block" style={{ color: themeObj.textMuted }}>
                            Self-Growth Delta
                        </span>
                        <div className="flex items-baseline gap-1.5 mt-0.5">
                            <span className="text-xl font-extrabold text-emerald-600">
                                +{avgGrowthDelta}%
                            </span>
                            <span className="text-[11px] text-slate-500 font-medium">vs last week</span>
                        </div>
                    </div>
                    <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                        <TrendingUp className="w-4 h-4" />
                    </div>
                </div>

                <div className="p-3.5 rounded-xl border flex items-center justify-between" style={{ backgroundColor: themeObj.cardBgMuted, borderColor: themeObj.cardBorder }}>
                    <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider block" style={{ color: themeObj.textMuted }}>
                            Top Momentum Axis
                        </span>
                        <div className="flex items-baseline gap-1.5 mt-0.5">
                            <span className="text-base font-bold text-slate-900 truncate">
                                {highestGrowthItem.subject}
                            </span>
                            <span className="text-[11px] font-bold text-purple-700">
                                (+{highestGrowthItem.currentWeek - highestGrowthItem.previousWeek}%)
                            </span>
                        </div>
                    </div>
                    <div className="w-8 h-8 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
                        <Zap className="w-4 h-4" />
                    </div>
                </div>

                <div className="p-3.5 rounded-xl border flex items-center justify-between" style={{ backgroundColor: themeObj.cardBgMuted, borderColor: themeObj.cardBorder }}>
                    <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider block" style={{ color: themeObj.textMuted }}>
                            Personal Best Ceiling
                        </span>
                        <div className="flex items-baseline gap-1.5 mt-0.5">
                            <span className="text-xl font-extrabold text-amber-600">
                                {personalBestItem.personalBest}%
                            </span>
                            <span className="text-[11px] text-slate-500 font-medium truncate">({personalBestItem.subject})</span>
                        </div>
                    </div>
                    <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                        <Award className="w-4 h-4" />
                    </div>
                </div>
            </div>

            {/* TAB CONTENT: RADAR VS BREAKDOWN */}
            <AnimatePresence mode="wait">
                {activeTab === 'radar' ? (
                    <motion.div
                        key="radar-tab"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.2 }}
                        className="space-y-4"
                    >
                        <div className="w-full pt-2" style={{ width: '100%', height: '280px', minHeight: '280px' }}>
                            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
                                <RadarChart cx="50%" cy="50%" outerRadius="75%" data={chartData}>
                                    <PolarGrid stroke="#e2e8f0" strokeDasharray="3 3" />
                                    <PolarAngleAxis
                                        dataKey="subject"
                                        tick={{ fill: '#334155', fontSize: 12, fontWeight: 700 }}
                                    />
                                    <PolarRadiusAxis
                                        angle={30}
                                        domain={[0, 100]}
                                        tick={{ fill: '#94a3b8', fontSize: 9, fontWeight: 600 }}
                                    />
                                    <Radar
                                        name="Previous Baseline"
                                        dataKey="Previous Baseline"
                                        stroke="#0EA5E9"
                                        fill="#0EA5E9"
                                        fillOpacity={0.2}
                                        strokeWidth={2}
                                        strokeDasharray="4 4"
                                    />
                                    <Radar
                                        name="Current Week"
                                        dataKey="Current Week"
                                        stroke="#68507B"
                                        fill="#68507B"
                                        fillOpacity={0.45}
                                        strokeWidth={2.5}
                                    />
                                    <Radar
                                        name="Personal Best"
                                        dataKey="Personal Best"
                                        stroke="#F59E0B"
                                        fill="transparent"
                                        strokeWidth={1.5}
                                        strokeDasharray="2 2"
                                    />
                                    <Tooltip
                                        contentStyle={{
                                            borderRadius: '12px',
                                            border: 'none',
                                            boxShadow: '0 10px 25px -5px rgb(0 0 0 / 0.12)',
                                            padding: '10px 14px',
                                            backgroundColor: '#ffffff'
                                        }}
                                        itemStyle={{ fontSize: '12px', fontWeight: 700 }}
                                        labelStyle={{ fontSize: '11px', color: '#64748b', fontWeight: 800, textTransform: 'uppercase', marginBottom: '4px' }}
                                    />
                                    <Legend
                                        wrapperStyle={{ paddingTop: '12px', fontSize: '11px', fontWeight: 600 }}
                                    />
                                </RadarChart>
                            </ResponsiveContainer>
                        </div>
                    </motion.div>
                ) : (
                    <motion.div
                        key="breakdown-tab"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.2 }}
                        className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2"
                    >
                        {data.map(item => {
                            const delta = item.currentWeek - item.previousWeek;
                            const distanceToBest = item.personalBest - item.currentWeek;

                            return (
                                <div
                                    key={item.subject}
                                    className="p-4 rounded-xl border transition-all hover:border-purple-200"
                                    style={{ backgroundColor: themeObj.cardBgMuted, borderColor: themeObj.cardBorder }}
                                >
                                    <div className="flex items-center justify-between mb-2">
                                        <div className="flex items-center gap-2">
                                            <div
                                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                                style={{ backgroundColor: item.color }}
                                            />
                                            <span className="text-sm font-bold text-slate-900">{item.subject}</span>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <span className="text-[11px] font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200/50">
                                                +{delta}% growth
                                            </span>
                                        </div>
                                    </div>

                                    <div className="space-y-2 my-3">
                                        {/* Current Week Bar */}
                                        <div>
                                            <div className="flex justify-between text-[11px] font-medium text-slate-600 mb-1">
                                                <span>Current Week</span>
                                                <span className="font-bold text-slate-900">{item.currentWeek}%</span>
                                            </div>
                                            <div className="h-2 w-full bg-slate-200/80 rounded-full overflow-hidden">
                                                <div
                                                    className="h-full rounded-full transition-all duration-500"
                                                    style={{ width: `${item.currentWeek}%`, backgroundColor: item.color }}
                                                />
                                            </div>
                                        </div>

                                        {/* Baseline comparison */}
                                        <div className="flex justify-between text-[10px] text-slate-500 pt-1">
                                            <span>Previous Baseline: <strong className="text-slate-700">{item.previousWeek}%</strong></span>
                                            <span>Personal Best Target: <strong className="text-amber-700">{item.personalBest}%</strong></span>
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-1.5 text-[11px] text-slate-600 font-medium pt-2 border-t border-slate-200/60">
                                        <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                        <span className="truncate">{item.note}</span>
                                    </div>
                                </div>
                            );
                        })}
                    </motion.div>
                )}
            </AnimatePresence>


        </section>
    );
};

export default SelfReferentialMasteryCard;
