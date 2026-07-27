import React, { useState, useEffect } from 'react';
import { Play, MessageSquarePlus, X, Check } from 'lucide-react';
import { getAuthHeaders, API_BASE } from '../../services/dataService';

interface TelemetryEntry {
    id: string;
    studentId: string;
    studentName: string;
    prompt: string;
    timestamp: string;
}

export function FrictionAlerts() {
    const [telemetry, setTelemetry] = useState<TelemetryEntry[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedStudent, setSelectedStudent] = useState<{id: string, name: string} | null>(null);
    const [overrideText, setOverrideText] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [toastMessage, setToastMessage] = useState<string | null>(null);

    useEffect(() => {
        const fetchTelemetry = async () => {
            try {
                let headers: Record<string, string> = { 'Content-Type': 'application/json' };
                try {
                    headers = getAuthHeaders();
                } catch (e) {
                    const token = localStorage.getItem('token') || localStorage.getItem('supabase.auth.token');
                    if (token && token !== 'null' && token !== 'undefined') {
                        headers['Authorization'] = `Bearer ${token}`;
                    }
                }
                const res = await fetch(`${API_BASE}/teacher/telemetry`, {
                    headers
                });
                if (res.ok) {
                    const data = await res.json();
                    setTelemetry(data);
                }
            } catch (err) {
                console.error('Failed to fetch telemetry:', err);
            } finally {
                setLoading(false);
            }
        };

        fetchTelemetry();
        // Poll every 30 seconds for live feel
        const interval = setInterval(fetchTelemetry, 30000);
        return () => clearInterval(interval);
    }, []);

    const handleInterveneSubmit = async () => {
        if (!selectedStudent || !overrideText.trim()) return;
        setSubmitting(true);
        try {
            let headers: Record<string, string> = { 'Content-Type': 'application/json' };
            try {
                headers = getAuthHeaders();
            } catch (e) {
                const token = localStorage.getItem('token') || localStorage.getItem('supabase.auth.token');
                if (token && token !== 'null' && token !== 'undefined') {
                    headers['Authorization'] = `Bearer ${token}`;
                }
            }
            const res = await fetch(`${API_BASE}/teacher/intervene`, {
                method: 'POST',
                headers,
                body: JSON.stringify({
                    studentId: selectedStudent.id,
                    overrideText
                })
            });
            if (res.ok) {
                setSelectedStudent(null);
                setOverrideText('');
                setToastMessage(`Hint sent to ${selectedStudent.name}'s Copilot.`);
                setTimeout(() => setToastMessage(null), 3000);
            }
        } catch (error) {
            console.error('Failed to submit override:', error);
        } finally {
            setSubmitting(false);
        }
    };

    if (loading && telemetry.length === 0) {
        return (
            <div className="card-editorial p-6 border-l-4 border-l-elora-teal/50">
                <h3 className="text-xl font-bold font-serif text-slate-800 dark:text-slate-100 mb-2">
                    Live Friction Alerts
                </h3>
                <div className="animate-pulse h-12 bg-slate-100/50 dark:bg-slate-800/50 rounded mt-4"></div>
            </div>
        );
    }

    if (telemetry.length === 0) {
        return (
            <div className="card-editorial p-6 border-l-4 border-l-elora-teal/50">
                <h3 className="text-xl font-bold font-serif text-slate-800 dark:text-slate-100 mb-2">
                    Live Friction Alerts
                </h3>
                <p className="text-sm text-slate-500 italic mt-2">No active friction detected. The classroom is smooth sailing.</p>
            </div>
        );
    }

    return (
        <div className="relative card-editorial p-6 border-l-4 border-l-elora-teal/50">
            <h3 className="text-xl font-bold font-serif text-slate-800 dark:text-slate-100 mb-4 flex items-center gap-2">
                Live Friction Alerts
                <span className="w-2 h-2 rounded-full bg-elora-purple animate-luminous-breath"></span>
            </h3>
            
            {toastMessage && (
                <div className="absolute top-4 right-4 bg-teal-50 border border-teal-200 text-teal-800 text-sm px-3 py-1.5 rounded-md flex items-center gap-2 shadow-sm animate-fade-in z-10">
                    <Check className="w-4 h-4 text-teal-600" />
                    {toastMessage}
                </div>
            )}

            <div className="flex flex-col gap-3">
                {telemetry.map(t => (
                    <div key={t.id} className="flex items-center justify-between p-3 rounded-lg bg-white/40 dark:bg-slate-900/40 border border-slate-200/50 dark:border-slate-700/50 hover:bg-white/60 dark:hover:bg-slate-900/60 transition-colors shadow-sm">
                        <div className="flex flex-col gap-1 overflow-hidden pr-4">
                            <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                                {t.studentName}
                            </span>
                            <span className="text-sm text-slate-600 dark:text-slate-400 truncate font-mono">
                                "{t.prompt}"
                            </span>
                        </div>
                        <button 
                            onClick={() => setSelectedStudent({id: t.studentId, name: t.studentName})}
                            className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-elora-purple/10 hover:text-elora-purple transition-colors text-slate-500 dark:text-slate-400 text-xs font-semibold"
                        >
                            <MessageSquarePlus className="w-3.5 h-3.5" />
                            Intervene
                        </button>
                    </div>
                ))}
            </div>

            {selectedStudent && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/20 backdrop-blur-sm animate-in fade-in duration-200">
                    <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 w-full max-w-md overflow-hidden card-editorial relative">
                        <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                            <h4 className="text-lg font-bold font-serif text-slate-800 dark:text-slate-100">
                                Guide {selectedStudent.name}
                            </h4>
                            <button 
                                onClick={() => { setSelectedStudent(null); setOverrideText(''); }}
                                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>
                        <div className="p-5 flex flex-col gap-4">
                            <p className="text-sm text-slate-600 dark:text-slate-400">
                                Copilot will weave your hint naturally into its next response to the student.
                            </p>
                            <textarea
                                value={overrideText}
                                onChange={(e) => setOverrideText(e.target.value)}
                                placeholder="E.g., Try using the quadratic formula instead of factoring."
                                className="w-full h-24 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-elora-purple/50 resize-none"
                            />
                            <div className="flex justify-end pt-2">
                                <button
                                    onClick={handleInterveneSubmit}
                                    disabled={submitting || !overrideText.trim()}
                                    className="px-5 py-2 rounded-xl bg-elora-purple text-white font-semibold text-sm hover:bg-elora-purple/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm"
                                >
                                    {submitting ? 'Sending...' : 'Send to Copilot'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
