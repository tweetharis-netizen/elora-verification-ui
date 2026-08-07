import { useState, useCallback, useEffect } from 'react';

// ── Minimal thread shape the hook needs ───────────────────────────────────────
// Both StudentCopilotConversation and TeacherCopilotConversation satisfy this,
// and the Parent local thread shape also satisfies it.
export interface CopilotThread {
    id: string;
    title?: string | null;
    isPinned?: boolean;
    createdAt: string;
    updatedAt: string;
}

// ── Options accepted by the hook ──────────────────────────────────────────────
export interface UseCopilotThreadsOptions<T extends CopilotThread> {
    /** Role label used for the localStorage pin key: 'student' | 'teacher' | 'parent' */
    role: string;
    /** Fallback title shown when there is no active thread */
    emptyTitle?: string;
    /**
     * Called after optimistic deletion. Async — rollback is triggered on throw.
     * Pass `undefined` for local-only mode (Parent).
     */
    apiDeleteThread?: (id: string) => Promise<void>;
    /**
     * Called after optimistic rename. Async — rollback is triggered on throw.
     * Pass `undefined` for local-only mode (Parent).
     */
    apiRenameThread?: (id: string, title: string) => Promise<void>;
    /**
     * Called after optimistic pin toggle. Async — rollback is triggered on throw.
     * Pass `undefined` to fall back to localStorage-only persistence (Parent).
     */
    apiPinThread?: (id: string, pinned: boolean) => Promise<void>;
    /**
     * Called when the active thread changes after a delete so the page can
     * load messages for the newly-selected thread.
     */
    onActiveThreadChange?: (newActiveId: string | null, newTitle: string) => void;
}

// ── Hook return shape ─────────────────────────────────────────────────────────
export interface UseCopilotThreadsReturn<T extends CopilotThread> {
    threads: T[];
    setThreads: React.Dispatch<React.SetStateAction<T[]>>;
    activeThreadId: string | null;
    setActiveThreadId: (id: string | null) => void;
    activeConversationTitle: string;
    setActiveConversationTitle: (title: string) => void;
    handleDeleteThread: (id: string) => Promise<void>;
    handleRenameThread: (id: string, title: string) => Promise<void>;
    handlePinThread: (id: string, pinned: boolean) => Promise<void>;
    /**
     * Swaps a local/temporary thread in state with the newly created server thread object.
     * Replaces localId in threads array and updates activeThreadId to serverThread.id if active.
     */
    swapLocalThread: (localId: string | null, serverThread: T) => void;
    /**
     * Returns `true` if a new chat can be started (caller proceeds with backend
     * call), or `false` if the current thread is empty (prevents phantom accumulation).
     */
    canStartNewChat: (hasMessages: boolean) => boolean;
}

// ── Hook implementation ───────────────────────────────────────────────────────

export function useCopilotThreads<T extends CopilotThread>({
    role,
    emptyTitle = 'Active Thread',
    apiDeleteThread,
    apiRenameThread,
    apiPinThread,
    onActiveThreadChange,
}: UseCopilotThreadsOptions<T>): UseCopilotThreadsReturn<T> {

    const [threads, setThreads] = useState<T[]>([]);
    const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
    const [activeConversationTitle, setActiveConversationTitle] = useState<string>(emptyTitle);

    // ── Anti-Ghost State Validation ───────────────────────────────────────────
    useEffect(() => {
        if (activeThreadId && threads.length > 0 && !threads.find(t => t.id === activeThreadId)) {
            setActiveThreadId(null);
        }
    }, [activeThreadId, threads]);

    // ── swapLocalThread ───────────────────────────────────────────────────────
    const swapLocalThread = useCallback((localId: string | null, serverThread: T) => {
        setThreads((prev) => {
            const localThread = prev.find((t) => t.id === localId);
            const preservedTitle = serverThread.title || localThread?.title || activeConversationTitle;
            const updatedThread = { ...serverThread, title: preservedTitle };

            const exists = prev.some((t) => t.id === serverThread.id);
            if (exists) {
                return prev.map((t) => (t.id === serverThread.id ? updatedThread : t)).filter((t) => t.id !== localId);
            }
            return [updatedThread, ...prev.filter((t) => t.id !== localId)];
        });

        if (!activeThreadId || activeThreadId === localId) {
            setActiveThreadId(serverThread.id);
        }
        if (serverThread.title) {
            setActiveConversationTitle(serverThread.title);
        }
    }, [activeThreadId, activeConversationTitle]);

    // ── handleDeleteThread ────────────────────────────────────────────────────
    const handleDeleteThread = useCallback(async (id: string) => {
        // Capture snapshot before mutation for rollback
        const snapshot = threads.slice();
        const wasActive = id === activeThreadId;
        const remaining = threads.filter((t) => t.id !== id);

        let nextId: string | null = null;
        let nextTitle: string = emptyTitle;
        if (wasActive && remaining.length > 0) {
            nextId = remaining[0].id;
            nextTitle = remaining[0].title?.trim() || emptyTitle;
        }

        // Optimistic remove
        setThreads(remaining as T[]);
        if (wasActive) {
            setActiveThreadId(nextId);
            setActiveConversationTitle(nextId ? nextTitle : emptyTitle);
            onActiveThreadChange?.(nextId, nextId ? nextTitle : emptyTitle);
        }

        if (apiDeleteThread && !id.startsWith('local-') && !id.startsWith('temp-')) {
            try {
                await apiDeleteThread(id);
            } catch (error) {
                console.error('[useCopilotThreads] Delete failed — rolling back:', error);
                setThreads(snapshot as T[]);
                if (wasActive) {
                    setActiveThreadId(id);
                    const restoredTitle = snapshot.find((t) => t.id === id)?.title?.trim() || emptyTitle;
                    setActiveConversationTitle(restoredTitle);
                    onActiveThreadChange?.(id, restoredTitle);
                }
            }
        }
    }, [threads, activeThreadId, emptyTitle, apiDeleteThread, onActiveThreadChange]);

    // ── handleRenameThread ────────────────────────────────────────────────────
    /**
     * Returns true if the thread ID is a client-side local/temp ID that has
     * not yet been persisted to the server.  Firing an HTTP PATCH for these
     * causes a guaranteed 404 because no DB row exists yet.
     */
    const isLocalThreadId = (threadId: string): boolean =>
        threadId.startsWith('local-') || threadId.startsWith('temp-');

    const handleRenameThread = useCallback(async (id: string, newTitle: string) => {
        const originalThread = threads.find((t) => t.id === id);
        const originalTitle = originalThread?.title?.trim() || emptyTitle;
        const wasActive = id === activeThreadId;

        // Optimistic update — always applied immediately regardless of sync state
        setThreads((prev) =>
            prev.map((t) =>
                t.id === id
                    ? ({ ...t, title: newTitle, updatedAt: new Date().toISOString() } as T)
                    : t
            )
        );
        if (wasActive) setActiveConversationTitle(newTitle);

        // ── Local ID Guard ───────────────────────────────────────────────────
        // Do NOT fire an HTTP call for local-* / temp-* threads.
        // These threads have not been persisted to the server yet (no DB row),
        // so a PATCH would always return 404 and roll back the title.
        // The updated title will be carried to the server in the conversation
        // creation payload when the first message is sent.
        if (isLocalThreadId(id)) {
            console.debug(`[useCopilotThreads] Skipping server PATCH for local thread "${id}" — title updated in local state only.`);
            return;
        }

        if (apiRenameThread) {
            try {
                await apiRenameThread(id, newTitle);
            } catch (error) {
                console.error('[useCopilotThreads] Rename failed — rolling back:', error);
                setThreads((prev) =>
                    prev.map((t) =>
                        t.id === id
                            ? ({
                                ...t,
                                title: originalTitle,
                                updatedAt: originalThread?.updatedAt ?? new Date().toISOString(),
                              } as T)
                            : t
                    )
                );
                if (wasActive) setActiveConversationTitle(originalTitle);
            }
        }
    }, [threads, activeThreadId, emptyTitle, apiRenameThread]);

    // ── handlePinThread ───────────────────────────────────────────────────────
    const handlePinThread = useCallback(async (id: string, pinned: boolean) => {
        const snapshot = threads.slice();

        // Optimistic toggle
        setThreads((prev) =>
            prev.map((t) => (t.id === id ? ({ ...t, isPinned: pinned } as T) : t))
        );

        // Persist pin to localStorage (fixes VULN-011 — always write, never just read)
        try {
            const storageKey = `${role}_pinned_threads`;
            const existing: string[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
            const updated = pinned
                ? [...new Set([...existing, id])]
                : existing.filter((pinnedId) => pinnedId !== id);
            localStorage.setItem(storageKey, JSON.stringify(updated));
        } catch (e) {
            console.error('[useCopilotThreads] localStorage pin write failed:', e);
        }

        if (apiPinThread) {
            try {
                await apiPinThread(id, pinned);
            } catch (error) {
                console.error('[useCopilotThreads] Pin sync failed — rolling back:', error);
                setThreads(snapshot as T[]);
                // Revert localStorage too
                try {
                    const storageKey = `${role}_pinned_threads`;
                    const existing: string[] = JSON.parse(localStorage.getItem(storageKey) || '[]');
                    const reverted = !pinned
                        ? [...new Set([...existing, id])]
                        : existing.filter((pinnedId) => pinnedId !== id);
                    localStorage.setItem(storageKey, JSON.stringify(reverted));
                } catch (_) { /* ignore */ }
            }
        }
    }, [threads, role, apiPinThread]);

    // ── canStartNewChat ───────────────────────────────────────────────────────
    const canStartNewChat = useCallback((hasMessages: boolean): boolean => {
        // No active thread → always allow creating one
        if (!activeThreadId) return true;
        // Active thread exists → only allow if it already has messages
        return hasMessages;
    }, [activeThreadId]);

    return {
        threads,
        setThreads,
        activeThreadId,
        setActiveThreadId,
        activeConversationTitle,
        setActiveConversationTitle,
        handleDeleteThread,
        handleRenameThread,
        handlePinThread,
        swapLocalThread,
        canStartNewChat,
    };
}

