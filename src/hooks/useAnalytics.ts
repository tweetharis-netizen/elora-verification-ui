import { useCallback, useEffect } from 'react';
import { useAuth } from '../auth/AuthContext';
import posthog from 'posthog-js';
import { API_BASE } from '../config/api';

export function useAnalytics() {
    const { currentUser } = useAuth();

    useEffect(() => {
        if (currentUser) {
            posthog.identify(currentUser.id, { role: currentUser.role });
        } else {
            posthog.reset();
        }
    }, [currentUser]);

    const trackEvent = useCallback(async (eventName: string, metadata: Record<string, any> = {}) => {
        if (!currentUser) return;

        // Track in PostHog
        posthog.capture(eventName, metadata);

        // Non-blocking fire-and-forget fetch
        fetch(`${API_BASE}/analytics/track`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-user-id': currentUser.id,
                'x-user-role': currentUser.role
            },
            body: JSON.stringify({
                eventName,
                userId: currentUser.id,
                role: currentUser.role,
                metadata
            })
        }).catch(err => {
            console.error('[Analytics] Failed to track event:', err);
        });
    }, [currentUser]);

    const submitFeedback = useCallback(async (messageId: string, rating: 'up' | 'down', context: string = '') => {
        if (!currentUser) return;

        // Non-blocking fire-and-forget fetch
        fetch(`${API_BASE}/analytics/feedback`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-user-id': currentUser.id,
                'x-user-role': currentUser.role
            },
            body: JSON.stringify({
                messageId,
                rating,
                context
            })
        }).catch(err => {
            console.error('[Analytics] Failed to submit feedback:', err);
        });
    }, [currentUser]);

    return {
        trackEvent,
        submitFeedback
    };
}
