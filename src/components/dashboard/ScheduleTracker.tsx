import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Calendar, Clock, Sparkles, BookOpen, ChevronRight } from 'lucide-react';
import * as dataService from '../../services/dataService';
import { API_BASE } from '../../config/api';

export interface CalendarEvent {
    id: string;
    userId: string;
    title: string;
    date: string;
    eventType: 'personal' | 'assignment' | 'remediation';
    createdAt: string;
}

interface ScheduleTrackerProps {
    userId: string;
    className?: string;
}

export const ScheduleTracker: React.FC<ScheduleTrackerProps> = ({ userId, className = '' }) => {
    const [events, setEvents] = useState<CalendarEvent[]>([]);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        let mounted = true;
        const fetchEvents = async () => {
            try {
                // In a real scenario, this would use a proper API client.
                // Assuming dataService has an apiGet method or we use fetch.
                const response = await fetch(`${API_BASE}/calendar`, {
                    headers: { 'x-user-id': userId, 'x-user-role': 'student' }
                });
                
                if (!response.ok) throw new Error('Failed to fetch calendar');
                const data = await response.json();
                
                if (mounted) {
                    const parsedEvents = Array.isArray(data) ? data : [];
                    if (parsedEvents.length > 0) {
                        try { localStorage.setItem('elora_calendar_events', JSON.stringify(parsedEvents)); } catch {}
                    }
                    setEvents(parsedEvents);
                }
            } catch (err) {
                console.warn('[ScheduleTracker] Soft network error loading schedule, checking local cache:', err);
                try {
                    const cached = localStorage.getItem('elora_calendar_events');
                    if (cached && mounted) {
                        const parsed = JSON.parse(cached);
                        if (Array.isArray(parsed) && parsed.length > 0) {
                            setEvents(parsed);
                            return;
                        }
                    }
                } catch { /* ignore cache parse error */ }
                if (mounted) setEvents([]);
            } finally {
                if (mounted) setIsLoading(false);
            }
        };

        fetchEvents();
        return () => { mounted = false; };
    }, [userId]);

    const getIcon = (type: string) => {
        switch (type) {
            case 'remediation': return <Sparkles className="w-4 h-4 text-purple-400" />;
            case 'assignment': return <BookOpen className="w-4 h-4 text-teal-400" />;
            default: return <Clock className="w-4 h-4 text-slate-400" />;
        }
    };

    const getNodeStyle = (type: string) => {
        switch (type) {
            case 'remediation':
                return 'bg-purple-50 border-purple-200 shadow-[0_0_15px_rgba(168,85,247,0.3)]';
            case 'assignment':
                return 'bg-teal-50 border-teal-200';
            default:
                return 'bg-slate-50 border-slate-200';
        }
    };

    const getLineStyle = (type: string) => {
        switch (type) {
            case 'remediation': return 'bg-purple-400';
            case 'assignment': return 'bg-teal-400';
            default: return 'bg-slate-300';
        }
    };

    return (
        <section className={`bg-white/80 backdrop-blur-xl border border-slate-200/60 rounded-2xl p-6 shadow-sm ${className}`}>
            <div className="flex items-center gap-3 mb-6">
                <div className="w-8 h-8 rounded-lg bg-[#FAF9F6] border border-slate-200 flex items-center justify-center">
                    <Calendar className="w-4 h-4 text-slate-600" />
                </div>
                <div>
                    <h3 className="text-sm font-semibold tracking-tight text-slate-800">Rolling Chrono-Timeline</h3>
                    <p className="text-xs text-slate-500">Your upcoming semantic schedule</p>
                </div>
            </div>

            <div className="relative pl-4 mt-8">
                {/* Vertical Tracker Line */}
                <div className="absolute left-[11px] top-2 bottom-2 w-[2px] bg-gradient-to-b from-slate-200 via-slate-200 to-transparent" />

                <AnimatePresence mode="popLayout">
                    {isLoading ? (
                        <div className="space-y-6">
                            {[1, 2, 3].map(i => (
                                <div key={`skeleton-${i}`} className="relative pl-6 animate-pulse">
                                    <div className="absolute left-[-17px] top-1 w-[14px] h-[14px] rounded-full bg-slate-200 border-2 border-white" />
                                    <div className="h-4 bg-slate-200 rounded w-24 mb-2" />
                                    <div className="h-3 bg-slate-100 rounded w-48" />
                                </div>
                            ))}
                        </div>
                    ) : events.length === 0 ? (
                        <motion.div 
                            initial={{ opacity: 0 }} 
                            animate={{ opacity: 1 }} 
                            className="text-center py-6 text-sm text-slate-500"
                        >
                            No upcoming events. Check back later!
                        </motion.div>
                    ) : (
                        <div className="space-y-8">
                            {events.map((event, index) => (
                                <motion.div
                                    key={event.id}
                                    initial={{ opacity: 0, x: -10 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    transition={{ delay: index * 0.1 }}
                                    className="relative pl-8 group"
                                >
                                    {/* Geometric Prism Node */}
                                    <div className={`absolute left-[-16px] top-[2px] w-[14px] h-[14px] rounded-sm rotate-45 border-2 border-white transition-transform duration-300 group-hover:scale-125 ${getLineStyle(event.eventType)}`} />
                                    
                                    <div className={`p-3 rounded-xl border transition-all duration-300 hover:shadow-md ${getNodeStyle(event.eventType)}`}>
                                        <div className="flex items-center gap-2 mb-1">
                                            {getIcon(event.eventType)}
                                            <span className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                                                {new Date(event.date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}
                                            </span>
                                        </div>
                                        <h4 className="text-sm font-medium text-slate-800 flex items-center justify-between">
                                            {event.title}
                                            <ChevronRight className="w-4 h-4 text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity" />
                                        </h4>
                                    </div>
                                </motion.div>
                            ))}
                        </div>
                    )}
                </AnimatePresence>
            </div>
        </section>
    );
};
