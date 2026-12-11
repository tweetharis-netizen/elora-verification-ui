import { useState, useEffect } from 'react';

const SIDEBAR_STATE_KEY = 'elora_sidebar_open';

export function useSidebarState(
    initialState = true,
    options?: { persist?: boolean }
) {
    const persist = options?.persist ?? true;
    const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(() => {
        if (persist) {
            try {
                const stored = localStorage.getItem(SIDEBAR_STATE_KEY);
                if (stored !== null) {
                    return stored === 'true';
                }
            } catch (e) {
                console.warn('localStorage access failed:', e);
            }
            if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                return false;
            }
        }
        return initialState;
    });

    useEffect(() => {
        if (!persist) return;
        try {
            localStorage.setItem(SIDEBAR_STATE_KEY, isSidebarOpen.toString());
        } catch (e) {
            console.warn('localStorage access failed:', e);
        }
    }, [isSidebarOpen, persist]);

    return [isSidebarOpen, setIsSidebarOpen] as const;
}
