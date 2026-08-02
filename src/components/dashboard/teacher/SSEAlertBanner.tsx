import React, { useEffect, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { supabase } from '../../../lib/supabase';

interface AlertMessage {
    id: string;
    student_id: string;
    alert_type: string;
    message: string;
    severity: 'low' | 'medium' | 'high' | 'critical';
}

export function SSEAlertBanner() {
    const [alert, setAlert] = useState<AlertMessage | null>(null);
    const [isVisible, setIsVisible] = useState(false);

    useEffect(() => {
        let eventSource: EventSource | null = null;

        const connectSSE = async () => {
            try {
                const { data } = await supabase.auth.getSession();
                const token = data.session?.access_token;
                if (!token) return;

                // Since standard EventSource doesn't support custom headers, we pass the token in the URL.
                eventSource = new EventSource(`/api/alerts/stream?token=${token}`);

                eventSource.onmessage = (event) => {
                    try {
                        const payload = JSON.parse(event.data);
                        if (payload && payload.message) {
                            setAlert(payload);
                            setIsVisible(true);
                            
                            // Auto-hide after 8 seconds
                            setTimeout(() => {
                                setIsVisible(false);
                            }, 8000);
                        }
                    } catch (e) {
                        console.error('Error parsing SSE alert', e);
                    }
                };
            } catch (err) {
                console.error('Failed to connect SSE', err);
            }
        };

        connectSSE();

        return () => {
            if (eventSource) {
                eventSource.close();
            }
        };
    }, []);

    if (!alert || !isVisible) return null;

    const severityColors = {
        low: 'bg-blue-50 border-blue-200 text-blue-800 dark:bg-blue-900/50 dark:border-blue-800 dark:text-blue-300',
        medium: 'bg-yellow-50 border-yellow-200 text-yellow-800 dark:bg-yellow-900/50 dark:border-yellow-800 dark:text-yellow-300',
        high: 'bg-orange-50 border-orange-200 text-orange-800 dark:bg-orange-900/50 dark:border-orange-800 dark:text-orange-300',
        critical: 'bg-red-50 border-red-200 text-red-800 dark:bg-red-900/50 dark:border-red-800 dark:text-red-300',
    };

    const colorClass = severityColors[alert.severity || 'medium'] || severityColors.medium;

    return (
        <div className="fixed bottom-6 right-6 z-50 animate-in slide-in-from-bottom-5 fade-in duration-300">
            <div className={`flex items-start gap-3 p-4 rounded-xl border shadow-lg backdrop-blur-sm max-w-sm w-full ${colorClass}`}>
                <div className="shrink-0 mt-0.5">
                    <AlertCircle size={20} />
                </div>
                <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold capitalize mb-1">
                        New {alert.alert_type} Alert
                    </p>
                    <p className="text-sm opacity-90 line-clamp-2">
                        {alert.message}
                    </p>
                </div>
                <button 
                    onClick={() => setIsVisible(false)}
                    className="shrink-0 p-1 opacity-70 hover:opacity-100 transition-opacity rounded-md hover:bg-black/5 dark:hover:bg-white/10"
                >
                    <X size={16} />
                </button>
            </div>
        </div>
    );
}
