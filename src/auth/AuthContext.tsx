// src/auth/AuthContext.tsx
// ─────────────────────────────────────────────────────────────────────────────
// Auth layer that maps role selector → demo backend user.
// CurrentUser is persisted in localStorage so a page refresh keeps you logged in.
// All API calls read headers from here via dataService.setCurrentUser().
// ─────────────────────────────────────────────────────────────────────────────

import React, {
    createContext,
    useContext,
    useState,
    useEffect,
    ReactNode,
} from 'react';
import { setCurrentUser as dsSetCurrentUser } from '../services/dataService';
import { isDemoUserId } from '../utils/demoContext';

// ── Types ─────────────────────────────────────────────────────────────────────

export type UserRole = 'teacher' | 'student' | 'parent';

export interface CurrentUser {
    id: string;
    name: string;
    role: UserRole;
    preferredName?: string;
    assistantName?: string;
}

// ── Demo user map ─────────────────────────────────────────────────────────────
// These IDs match the in-memory DB seeded in server/db.ts.

export const DEMO_USERS: Record<UserRole, CurrentUser> = {
    teacher: {
        id: 'teacher_1',
        name: 'Mr. Michael Lee',
        role: 'teacher',
        preferredName: 'Michael',
        assistantName: 'Elora',
    },
    student: {
        id: 'student_1',
        name: 'Jordan Lee',
        role: 'student',
        preferredName: 'Jordan',
        assistantName: 'Elora',
    },
    parent: {
        id: 'parent_1',
        name: 'Mr. Lee',
        role: 'parent',
        preferredName: 'Lee',
        assistantName: 'Elora',
    },
};

const LS_KEY = 'elora_current_user';

function loadFromStorage(): CurrentUser | null {
    try {
        const raw = localStorage.getItem(LS_KEY);
        return raw ? (JSON.parse(raw) as CurrentUser) : null;
    } catch {
        return null;
    }
}

// ── Context ───────────────────────────────────────────────────────────────────

interface AuthState {
    /** The currently signed-in user, or null if not logged in. */
    currentUser: CurrentUser | null;
    /** True while auth state is hydrating on initial app load. */
    isAuthLoading: boolean;
    /** True when a user is logged in. Convenience alias for !!currentUser. */
    isVerified: boolean;
    /** True if the user is in a temporary "guest/demo" session (not persisted). */
    isGuest: boolean;
    /** The current user's role (null when not logged in). */
    role: UserRole | null;
    /**
     * Signs in as one of the three demo users matching the given role.
     * By default, persists to localStorage and syncs headers to dataService.
     * Pass persist=false for temporary/demo logins that shouldn't affect localStorage.
     */
    login: (role: UserRole, data?: Partial<CurrentUser>, persist?: boolean) => void;
    /** Updates the current user profile (e.g. preferredName, assistantName). */
    updateProfile: (data: Partial<CurrentUser>) => void;
    /** Signs out, clears storage and resets dataService headers. */
    logout: () => void;
    /**
     * @deprecated Use login() instead. Kept for backward compatibility
     * with any call-sites that still use mockVerify().
     */
    mockVerify: (role: UserRole) => void;
}

export const AuthContext = createContext<AuthState | null>(null);

// ── Provider ──────────────────────────────────────────────────────────────────

export function AuthProvider({ children }: { children: ReactNode }) {
    const [currentUser, setCurrentUser] = useState<CurrentUser | null>(() => {
        const storedUser = loadFromStorage();
        // Keep dataService auth headers in sync from first render to avoid
        // startup races where pages fetch before the effect runs.
        dsSetCurrentUser(storedUser);
        return storedUser;
    });
    const [isGuest, setIsGuest] = useState<boolean>(() => {
        // Init: guest if we have a user but nothing in storage
        return !!currentUser && !localStorage.getItem(LS_KEY);
    });
    const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);

    // On mount (and whenever currentUser changes), push the user into dataService
    // so all fetch helpers pick up the right headers automatically.
    useEffect(() => {
        dsSetCurrentUser(currentUser);
    }, [currentUser]);

    // Explicit hydration boundary so routes can distinguish
    // "auth unknown" from "not authenticated".
    useEffect(() => {
        setIsAuthLoading(false);
    }, []);

    const login = (role: UserRole, data?: Partial<CurrentUser>, persist = true) => {
        const baseUser = DEMO_USERS[role];
        const user: CurrentUser = {
            ...baseUser,
            ...data,
            role: role,
            id: data?.id || baseUser.id,
            name: data?.name || baseUser.name,
        };
        setCurrentUser(user);

        // Only persist to localStorage if persist=true (default).
        // Demo pages use persist=false to avoid polluting localStorage with demo credentials.
        if (persist) {
            localStorage.setItem(LS_KEY, JSON.stringify(user));
        }

        dsSetCurrentUser(user);
        setIsGuest(!persist || isDemoUserId(user.id));
    };

    const updateProfile = (data: Partial<CurrentUser>) => {
        setCurrentUser((prev) => {
            if (!prev) return prev;
            const next = { ...prev, ...data };
            localStorage.setItem(LS_KEY, JSON.stringify(next));
            return next;
        });
    };

    const logout = () => {
        setCurrentUser(null);
        setIsGuest(false);
        localStorage.removeItem(LS_KEY);
        dsSetCurrentUser(null);
    };

    const value: AuthState = {
        currentUser,
        isAuthLoading,
        isVerified: currentUser !== null,
        isGuest: isGuest,
        role: currentUser?.role ?? null,
        login,
        updateProfile,
        logout,
        // backward compat alias
        mockVerify: login,
    };

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
}

// ── Hook ──────────────────────────────────────────────────────────────────────

/** Convenience hook – throws if used outside <AuthProvider>. */
export function useAuth(): AuthState {
    const ctx = useContext(AuthContext);
    const isDemoRoute = typeof window !== 'undefined' && window.location.pathname.startsWith('/demo');
    
    if (isDemoRoute) {
        const roleMatch = window.location.pathname.match(/^\/demo\/(teacher|student|parent)/);
        const role = (roleMatch?.[1] as UserRole) || 'teacher';
        const demoUser = DEMO_USERS[role] || DEMO_USERS.teacher;

        return {
            currentUser: demoUser,
            isAuthLoading: false,
            isVerified: true,
            isGuest: true,
            role: role,
            login: () => {},
            updateProfile: () => {},
            logout: () => {},
            mockVerify: () => {},
        };
    }

    if (!ctx) throw new Error('useAuth must be called inside <AuthProvider>');
    return ctx;
}
