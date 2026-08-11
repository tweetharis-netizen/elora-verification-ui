import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronLeft, ChevronRight, Plus, X, Pin, Clock, CalendarDays, Trash2, Edit2, Bookmark, CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { EloraRole } from '@/config/navigation';
import { API_BASE } from '../config/api';

interface CalendarEvent {
  id: string;
  userId: string;
  title: string;
  date: string; // ISO String
  eventType: 'personal' | 'assignment' | 'remediation';
  createdAt: string;
  is_pinned?: boolean;
  alarm_config?: any;
}

interface CalendarWorkspacePageProps {
  role: EloraRole;
  embeddedInShell?: boolean;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];
const DAYS_OF_WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function CalendarWorkspacePage({ role, embeddedInShell }: CalendarWorkspacePageProps) {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Base temporal anchor: June 2026
  const [currentDate, setCurrentDate] = useState(new Date(2026, 5, 1)); // June 1, 2026

  // UI States
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [activeEvent, setActiveEvent] = useState<CalendarEvent | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  // Form State
  const [formData, setFormData] = useState({
    title: '',
    eventType: 'personal' as 'personal' | 'assignment' | 'remediation'
  });

  useEffect(() => {
    fetchEvents();
  }, []);

  const getAuthToken = () => {
    const isDemo = window.location.pathname.includes('/demo');
    return localStorage.getItem(isDemo ? 'demo_token' : 'auth_token');
  };

  const fetchEvents = async () => {
    try {
      const res = await fetch(`${API_BASE}/calendar`, {
        headers: { 'Authorization': `Bearer ${getAuthToken()}` }
      });
      if (!res.ok) throw new Error('Failed to fetch events');
      const data = await res.json();
      setEvents(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const createEvent = async () => {
    if (!selectedDate || !formData.title.trim()) return;
    const dateIso = new Date(selectedDate);
    dateIso.setHours(9, 0, 0, 0); // Default to 9 AM

    const payload = {
      title: formData.title,
      date: dateIso.toISOString(),
      eventType: formData.eventType
    };

    // Optimistic payload ID
    const optId = `opt-${Date.now()}`;
    const newEv: CalendarEvent = {
        id: optId,
        userId: 'local',
        title: formData.title,
        date: dateIso.toISOString(),
        eventType: formData.eventType,
        createdAt: new Date().toISOString()
    };
    setEvents(prev => [...prev, newEv]);
    setIsCreating(false);
    setFormData({ title: '', eventType: 'personal' });

    try {
      const res = await fetch(`${API_BASE}/calendar/create`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${getAuthToken()}`
        },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error('Create failed');
      const savedEv = await res.json();
      setEvents(prev => prev.map(e => e.id === optId ? savedEv : e));
    } catch (err) {
      console.error(err);
      fetchEvents(); // rollback
    }
  };

  const updateEvent = async (id: string, updates: Partial<CalendarEvent>) => {
    setEvents(prev => prev.map(e => e.id === id ? { ...e, ...updates } : e));
    if (activeEvent?.id === id) {
      setActiveEvent(prev => prev ? { ...prev, ...updates } : null);
    }

    try {
      const res = await fetch(`${API_BASE}/calendar/update/${id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${getAuthToken()}`
        },
        body: JSON.stringify(updates)
      });
      if (!res.ok) {
        // Fallback to PATCH if PUT isn't supported gracefully
        const resPatch = await fetch(`${API_BASE}/calendar/${id}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${getAuthToken()}`
          },
          body: JSON.stringify(updates)
        });
        if (!resPatch.ok) throw new Error('Update failed');
      }
    } catch (err) {
      console.error(err);
      fetchEvents(); // rollback
    }
  };

  const deleteEvent = async (id: string) => {
    setEvents(prev => prev.filter(e => e.id !== id));
    setActiveEvent(null);

    try {
      const res = await fetch(`${API_BASE}/calendar/delete/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${getAuthToken()}` }
      });
      if (!res.ok) throw new Error('Delete failed');
    } catch (err) {
      console.error(err);
      fetchEvents(); // rollback
    }
  };

  const daysInMonth = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 0).getDate();
  const firstDayOfMonth = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1).getDay();

  const prevMonth = () => setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1));
  const nextMonth = () => setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1));

  // Color mappings
  const getColorClasses = (type: string) => {
    switch (type) {
      case 'remediation': return 'bg-fuchsia-100/80 text-fuchsia-800 border-fuchsia-200 hover:border-fuchsia-300';
      case 'assignment': return 'bg-emerald-100/80 text-emerald-800 border-emerald-200 hover:border-emerald-300';
      case 'personal': return 'bg-blue-100/80 text-blue-800 border-blue-200 hover:border-blue-300';
      default: return 'bg-slate-100/80 text-slate-800 border-slate-200 hover:border-slate-300';
    }
  };

  const getBgClasses = (type: string) => {
    switch (type) {
      case 'remediation': return 'bg-fuchsia-600 text-white';
      case 'assignment': return 'bg-emerald-600 text-white';
      case 'personal': return 'bg-blue-600 text-white';
      default: return 'bg-slate-600 text-white';
    }
  };

  const getEventsForDay = (day: number) => {
    return events.filter(e => {
      const ed = new Date(e.date);
      return ed.getDate() === day && 
             ed.getMonth() === currentDate.getMonth() && 
             ed.getFullYear() === currentDate.getFullYear();
    });
  };

  return (
    <div className={cn(
      "min-h-screen bg-[var(--elora-bg-body)] text-[var(--elora-text-main)]",
      embeddedInShell ? "md:p-8 p-4" : "p-4"
    )}>
      <div className="max-w-7xl mx-auto space-y-6">
        
        {/* Header */}
        <header className="flex items-center justify-center mb-6">
          <div className="flex items-center gap-4 bg-[var(--elora-surface-main)] border border-[var(--elora-border-subtle)] p-1.5 rounded-full shadow-sm">
            <button onClick={prevMonth} className="p-2 hover:bg-black/5 rounded-full transition-colors text-slate-600">
              <ChevronLeft size={20} />
            </button>
            <span className="w-32 text-center font-medium tracking-wide">
              {MONTH_NAMES[currentDate.getMonth()]} {currentDate.getFullYear()}
            </span>
            <button onClick={nextMonth} className="p-2 hover:bg-black/5 rounded-full transition-colors text-slate-600">
              <ChevronRight size={20} />
            </button>
          </div>
        </header>

        {/* Calendar Grid */}
        <div className="bg-[var(--elora-surface-main)] border border-[var(--elora-border-subtle)] rounded-3xl overflow-hidden shadow-[0_8px_40px_rgba(0,0,0,0.04)]">
          {/* Days Header */}
          <div className="grid grid-cols-7 border-b border-[var(--elora-border-subtle)] bg-slate-50/50">
            {DAYS_OF_WEEK.map(day => (
              <div key={day} className="py-3 text-center text-xs font-semibold text-slate-500 uppercase tracking-widest">
                {day}
              </div>
            ))}
          </div>
          
          {/* Grid Cells */}
          <div className="grid grid-cols-7 bg-slate-100 gap-px">
            {Array.from({ length: 42 }).map((_, index) => {
              const day = index - firstDayOfMonth + 1;
              const isCurrentMonth = day > 0 && day <= daysInMonth;
              const dayEvents = isCurrentMonth ? getEventsForDay(day) : [];
              const isSelected = selectedDate?.getDate() === day && selectedDate?.getMonth() === currentDate.getMonth();

              return (
                <div 
                  key={index}
                  onClick={() => {
                    if (isCurrentMonth) {
                      setSelectedDate(new Date(currentDate.getFullYear(), currentDate.getMonth(), day));
                      setIsCreating(true);
                      setActiveEvent(null);
                    }
                  }}
                  className={cn(
                    "min-h-[140px] bg-white p-2 transition-all duration-200",
                    isCurrentMonth ? "hover:bg-slate-50 cursor-pointer" : "opacity-30 pointer-events-none",
                    isSelected && "ring-2 ring-inset ring-slate-900 bg-slate-50"
                  )}
                >
                  {isCurrentMonth && (
                    <>
                      <div className="flex justify-between items-start mb-2">
                        <span className={cn(
                          "w-7 h-7 flex items-center justify-center rounded-full text-sm font-medium",
                          isSelected ? "bg-slate-900 text-white shadow-md" : "text-slate-600"
                        )}>
                          {day}
                        </span>
                        {isSelected && <Plus size={16} className="text-slate-400" />}
                      </div>
                      
                      <div className="space-y-1.5">
                        {dayEvents.map(event => (
                          <div
                            key={event.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveEvent(event);
                              setIsCreating(false);
                            }}
                            className={cn(
                              "px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-all truncate flex items-center gap-1.5",
                              getColorClasses(event.eventType)
                            )}
                          >
                            {event.is_pinned && <Pin size={10} className="shrink-0" />}
                            <span className="truncate">{event.title}</span>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Creation Modal / Details Overlay */}
      <AnimatePresence>
        {(isCreating || activeEvent) && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => { setIsCreating(false); setActiveEvent(null); }}
              className="fixed inset-0 bg-slate-900/30 backdrop-blur-sm z-40"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-md bg-white rounded-3xl shadow-[0_20px_60px_rgba(0,0,0,0.15)] z-50 overflow-hidden border border-slate-100"
            >
              {isCreating ? (
                // CREATE EVENT VIEW
                <div className="p-8">
                  <div className="flex justify-between items-center mb-6">
                    <div>
                      <h3 className="text-2xl font-light tracking-tight">Create Note</h3>
                      <p className="text-sm text-slate-500 mt-1">
                        {selectedDate?.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
                      </p>
                    </div>
                    <button onClick={() => setIsCreating(false)} className="p-2 hover:bg-slate-100 rounded-full transition-colors text-slate-400">
                      <X size={20} />
                    </button>
                  </div>

                  <div className="space-y-5">
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">Note Title</label>
                      <input 
                        type="text" 
                        value={formData.title}
                        onChange={e => setFormData({ ...formData, title: e.target.value })}
                        placeholder="E.g., Factorisation Review"
                        className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-transparent transition-all"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">Context Category</label>
                      <div className="grid grid-cols-3 gap-2">
                        {['personal', 'assignment', 'remediation'].map(type => (
                          <button
                            key={type}
                            onClick={() => setFormData({ ...formData, eventType: type as any })}
                            className={cn(
                              "px-3 py-2.5 rounded-xl border text-xs font-medium capitalize transition-all",
                              formData.eventType === type 
                                ? getBgClasses(type) 
                                : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                            )}
                          >
                            {type}
                          </button>
                        ))}
                      </div>
                    </div>
                    <button 
                      onClick={createEvent}
                      disabled={!formData.title.trim()}
                      className="w-full py-3.5 bg-slate-900 text-white rounded-xl font-medium tracking-wide hover:bg-slate-800 transition-colors disabled:opacity-50 mt-4"
                    >
                      Save Note
                    </button>
                  </div>
                </div>
              ) : activeEvent ? (
                // ACTIVE EVENT EDIT VIEW
                <div>
                  <div className={cn(
                    "px-8 py-6 text-white relative overflow-hidden",
                    getBgClasses(activeEvent.eventType)
                  )}>
                    <div className="absolute inset-0 opacity-20 bg-[radial-gradient(circle_at_top_right,_var(--tw-gradient-stops))] from-white via-transparent to-transparent" />
                    <div className="relative z-10 flex justify-between items-start">
                      <div className="flex items-center gap-2 px-2.5 py-1 bg-white/20 rounded-md text-xs font-bold uppercase tracking-widest backdrop-blur-sm w-fit mb-4">
                        {activeEvent.eventType}
                      </div>
                      <button onClick={() => setActiveEvent(null)} className="p-1 hover:bg-white/20 rounded-full transition-colors text-white/80">
                        <X size={20} />
                      </button>
                    </div>
                    <input 
                      type="text"
                      value={activeEvent.title}
                      onChange={(e) => updateEvent(activeEvent.id, { title: e.target.value })}
                      className="relative z-10 w-full bg-transparent text-2xl font-medium text-white placeholder-white/50 focus:outline-none focus:ring-0 mb-1"
                    />
                    <div className="relative z-10 flex items-center gap-2 text-sm text-white/80">
                      <Clock size={14} />
                      {new Date(activeEvent.date).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
                    </div>
                  </div>

                  <div className="p-8 space-y-6 bg-white">
                    <div className="grid grid-cols-2 gap-4">
                      <button
                        onClick={() => updateEvent(activeEvent.id, { is_pinned: !activeEvent.is_pinned })}
                        className={cn(
                          "flex items-center gap-3 p-4 rounded-2xl border transition-all duration-300",
                          activeEvent.is_pinned ? "bg-amber-50 border-amber-200 text-amber-700" : "bg-slate-50 border-slate-100 hover:bg-slate-100"
                        )}
                      >
                        <Pin size={20} className={activeEvent.is_pinned ? "fill-amber-500 text-amber-500" : "text-slate-500"} />
                        <div className="text-left">
                          <div className="text-sm font-semibold">{activeEvent.is_pinned ? 'Pinned' : 'Pin'}</div>
                          <div className="text-xs opacity-70">Prioritize visibility</div>
                        </div>
                      </button>

                      <div className="relative group">
                        <button className="w-full flex items-center gap-3 p-4 rounded-2xl border bg-slate-50 border-slate-100 hover:bg-slate-100 transition-all duration-300 text-slate-700">
                          <Bookmark size={20} className="text-slate-500" />
                          <div className="text-left">
                            <div className="text-sm font-semibold capitalize">Type</div>
                            <div className="text-xs opacity-70">Change Category</div>
                          </div>
                        </button>
                        
                        {/* Hover Category Selector */}
                        <div className="absolute top-full left-0 mt-2 p-2 bg-white border border-slate-200 rounded-xl shadow-xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-20 w-full">
                          {['personal', 'assignment', 'remediation'].map(t => (
                            <button
                              key={t}
                              onClick={() => updateEvent(activeEvent.id, { eventType: t as any })}
                              className={cn(
                                "w-full text-left px-3 py-2 rounded-lg text-xs font-medium capitalize mb-1 last:mb-0 transition-colors",
                                activeEvent.eventType === t ? "bg-slate-100" : "hover:bg-slate-50"
                              )}
                            >
                              {t}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="h-px w-full bg-slate-100" />

                    <button 
                      onClick={() => deleteEvent(activeEvent.id)}
                      className="w-full flex items-center justify-center gap-2 py-3.5 rounded-xl text-rose-600 font-medium hover:bg-rose-50 transition-colors border border-transparent hover:border-rose-100"
                    >
                      <Trash2 size={18} />
                      Delete Note
                    </button>
                  </div>
                </div>
              ) : null}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
