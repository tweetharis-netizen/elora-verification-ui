import { useCallback, useEffect } from 'react';
import { useAuth } from '../auth/AuthContext';
import posthog from 'posthog-js';

export function useAnalytics() {
    const { currentUser, token } = useAuth();

    useEffect(() => {
        if (currentUser) {
            posthog.identify(currentUser.id, { role: currentUser.role });
        } else {
            posthog.reset();
        }
    }, [currentUser]);

    const trackEvent = useCallback(async (eventName: string, metadata: Record<string, any> = {}) => {
        if (!currentUser || !token) return;

        // Track in PostHog
        posthog.capture(eventName, metadata);

        // Non-blocking fire-and-forget fetch
        fetch('/api/analytics/track', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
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
    }, [currentUser, token]);

    const submitFeedback = useCallback(async (messageId: string, rating: 'up' | 'down', context: string = '') => {
        if (!token) return;

        // Non-blocking fire-and-forget fetch
        fetch('/api/analytics/feedback', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                messageId,
                rating,
                context
            })
        }).catch(err => {
            console.error('[Analytics] Failed to submit feedback:', err);
        });
    }, [token]);

    return {
        trackEvent,
        submitFeedback
    };
}
