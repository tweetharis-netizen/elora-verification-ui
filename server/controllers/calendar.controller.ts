import { Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { db, CalendarEvent } from '../db.js';
import { isDemoContext, isValidUuid, normalizeUserId } from '../middleware/context.js';

export const createCalendarEvent = async (
    userId: string,
    title: string,
    date: string,
    eventType: 'personal' | 'assignment' | 'remediation',
    isDemo: boolean
): Promise<CalendarEvent | null> => {
    try {
        const effectiveUserId = normalizeUserId(userId) || userId;
        const event: CalendarEvent = {
            id: randomUUID(),
            userId: effectiveUserId,
            title,
            date,
            eventType,
            createdAt: new Date().toISOString()
        };

        if (isDemo || !isValidUuid(effectiveUserId)) {
            db.calendarEvents.push(event);
            return event;
        }

        let SupabaseClient: any = null;
        try {
            const { supabase } = await import('../supabase.js' as any);
            SupabaseClient = supabase;
        } catch (e) {}

        if (SupabaseClient) {
            // Note: Ensuring calendar_events table exists in Supabase.
            // If it doesn't, this will fail gracefully due to the try-catch wrapper.
            // Map TS camelCase interface to snake_case DB columns
            const dbEvent = {
                id: event.id,
                user_id: event.userId,
                title: event.title,
                date: event.date,
                event_type: event.eventType,
                created_at: event.createdAt,
                ...(event.is_pinned !== undefined && { is_pinned: event.is_pinned }),
                ...(event.alarm_config !== undefined && { alarm_config: event.alarm_config }),
            };
            const { data, error } = await SupabaseClient
                .from('calendar_events')
                .insert([dbEvent])
                .select()
                .single();
            if (error) {
                if (error.code === '42P01') {
                    console.warn('[calendar.controller] calendar_events table missing in Supabase');
                } else {
                    throw error;
                }
            }
            return data || event; // fallback to object if select fails but insert succeeds
        }
        
        return null;
    } catch (error) {
        console.error('[createCalendarEvent] Error:', error);
        return null;
    }
};

export const getCalendarEvents = async (req: Request, res: Response) => {
    try {
        const rawUserId = (req as any).user?.id || req.headers['x-user-id'] as string;
        const userId = normalizeUserId(rawUserId);
        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        if (isDemoContext(req) || !isValidUuid(userId)) {
            const events = db.calendarEvents.filter(e => e.userId === userId);
            // Sort closest upcoming first
            events.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
            return res.json(events);
        }

        let SupabaseClient: any = null;
        try {
            const { supabase } = await import('../supabase.js' as any);
            SupabaseClient = supabase;
        } catch (e) {}

        if (SupabaseClient) {
            const { data, error } = await SupabaseClient
                .from('calendar_events')
                .select('*')
                .eq('user_id', userId)
                .order('date', { ascending: true });
                
            if (error) {
                if (error.code === '42P01') {
                     // Table missing gracefully return empty array
                     return res.json([]);
                }
                throw error;
            }
            return res.json(data || []);
        }

        return res.json([]);

    } catch (error: any) {
        console.error('[getCalendarEvents] Error:', error);
        res.status(500).json({ error: 'Internal server error', details: error.message });
    }
};

export const updateCalendarEvent = async (
    userId: string,
    eventId: string,
    updates: Partial<CalendarEvent>,
    isDemo: boolean
): Promise<CalendarEvent | null> => {
    try {
        const effectiveUserId = normalizeUserId(userId) || userId;
        if (isDemo || !isValidUuid(effectiveUserId)) {
            const eventIndex = db.calendarEvents.findIndex(e => e.id === eventId && e.userId === effectiveUserId);
            if (eventIndex > -1) {
                db.calendarEvents[eventIndex] = { ...db.calendarEvents[eventIndex], ...updates };
                return db.calendarEvents[eventIndex];
            }
            return null;
        }

        let SupabaseClient: any = null;
        try {
            const { supabase } = await import('../supabase.js' as any);
            SupabaseClient = supabase;
        } catch (e) {}

        if (SupabaseClient) {
            const { data, error } = await SupabaseClient
                .from('calendar_events')
                .update(updates)
                .eq('id', eventId)
                .eq('user_id', effectiveUserId)
                .select()
                .single();

            if (error) {
                if (error.code === '42P01') {
                    console.warn('[calendar.controller] calendar_events table missing in Supabase during update');
                } else {
                    throw error;
                }
            }
            return data;
        }

        return null;
    } catch (error) {
        console.error('[updateCalendarEvent] Error:', error);
        return null;
    }
};

export const deleteCalendarEvent = async (
    userId: string,
    eventId: string,
    isDemo: boolean
): Promise<boolean> => {
    try {
        const effectiveUserId = normalizeUserId(userId) || userId;
        if (isDemo || !isValidUuid(effectiveUserId)) {
            const eventIndex = db.calendarEvents.findIndex(e => e.id === eventId && e.userId === effectiveUserId);
            if (eventIndex > -1) {
                db.calendarEvents.splice(eventIndex, 1);
                return true;
            }
            return false;
        }

        let SupabaseClient: any = null;
        try {
            const { supabase } = await import('../supabase.js' as any);
            SupabaseClient = supabase;
        } catch (e) {}

        if (SupabaseClient) {
            const { error } = await SupabaseClient
                .from('calendar_events')
                .delete()
                .eq('id', eventId)
                .eq('user_id', effectiveUserId);

            if (error) {
                if (error.code === '42P01') {
                    console.warn('[calendar.controller] calendar_events table missing in Supabase during delete');
                    return false;
                } else {
                    throw error;
                }
            }
            return true;
        }

        return false;
    } catch (error) {
        console.error('[deleteCalendarEvent] Error:', error);
        return false;
    }
};
