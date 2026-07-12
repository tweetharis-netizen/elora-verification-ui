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
import { setCurrentUser as dsSetCurrentUser, API_BASE } from '../services/dataService';
import { isDemoUserId } from '../utils/demoContext';
import { supabase } from '../lib/supabase';

// ── Types ─────────────────────────────────────────────────────────────────────

export type UserRole = 'teacher' | 'student' | 'parent';

export interface CurrentUser {
    id: string;
    name: string;
    role: UserRole;
    roles?: UserRole[];
    preferredName?: string;
    assistantName?: string;
    email?: string;
}

// ── Demo user map ─────────────────────────────────────────────────────────────
// These IDs match the in-memory DB seeded in server/db.ts.

export const DEMO_USERS: Record<UserRole, CurrentUser> = {
    teacher: {
        id: 'teacher_1',
        name: 'Mr. Michael Lee',
        role: 'teacher',
        roles: ['teacher', 'parent'],
        preferredName: 'Michael',
        assistantName: 'Elora',
    },
    student: {
        id: 'student_1',
        name: 'Jordan Lee',
        role: 'student',
        roles: ['student'],
        preferredName: 'Jordan',
        assistantName: 'Elora',
    },
    parent: {
        id: 'parent_1',
        name: 'Mr. Lee',
        role: 'parent',
        roles: ['parent', 'teacher'],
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
     * Signs in as one of the three demo users matching the given role or via backend credentials.
     * By default, persists to localStorage and syncs headers to dataService.
     * Pass persist=false for temporary/demo logins that shouldn't affect localStorage.
     */
    login: (role: UserRole, data?: Partial<CurrentUser> & { email?: string; password?: string }, persist?: boolean) => Promise<CurrentUser>;
    /** Updates the current user profile (e.g. preferredName, assistantName). */
    updateProfile: (data: Partial<CurrentUser>) => void;
    /** Switches the currently active role for users with multiple roles. */
    switchRole: (role: UserRole) => void;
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
        // PITCH BYPASS: Forcefully inject a robust mock user if bypassed
        if (localStorage.getItem('elora_auth_bypass') === 'true') {
            const email = localStorage.getItem('elora_pitch_email') || 'tweetharis@gmail.com';
            let extractedName = email.split('@')[0];
            extractedName = extractedName.charAt(0).toUpperCase() + extractedName.slice(1);
            
            const mockUser: CurrentUser = {
                id: 'founder-bypass',
                email: email,
                role: (localStorage.getItem('elora_pitch_role') as UserRole) || 'teacher',
                roles: ['teacher', 'student', 'parent'],
                name: extractedName,
                preferredName: extractedName,
                assistantName: 'Elora'
            } as any; // Cast as any because email/user_metadata aren't natively in CurrentUser but are helpful here
            dsSetCurrentUser(mockUser);
            return mockUser;
        }

        const storedUser = loadFromStorage();
        // Keep dataService auth headers in sync from first render to avoid
        // startup races where pages fetch before the effect runs.
        dsSetCurrentUser(storedUser);
        return storedUser;
    });
    const [isGuest, setIsGuest] = useState<boolean>(() => {
        if (localStorage.getItem('elora_auth_bypass') === 'true') return true;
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
        supabase.auth.getSession().then(() => {
            setIsAuthLoading(false);
        });
    }, []);

    const login = async (
        role: UserRole,
        data?: Partial<CurrentUser> & { email?: string; password?: string },
        persist = true
    ) => {
        let user: CurrentUser;

        if (data?.email && data?.password) {
            // Real login: Send payload to backend
            const response = await fetch(`${API_BASE}/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: data.email, password: data.password }),
            });

            if (!response.ok) {
                let errMsg = `Auth request failed (${response.status})`;
                try {
                    const resData = await response.json();
                    errMsg = resData.error || errMsg;
                } catch (_) {
                    try {
                        const text = await response.text();
                        if (text && text.length < 200) errMsg = text;
                    } catch (__) {}
                }
                throw new Error(errMsg);
            }

            const resUser = await response.json();
            user = {
                id: resUser.id,
                name: resUser.name || data.name || resUser.email || 'User',
                role: resUser.role || role,
                roles: resUser.roles || [resUser.role || role],
                preferredName: resUser.name || data.name || resUser.email || 'User',
                assistantName: 'Elora',
            };
        } else {
            // Demo/mock fallback
            const baseUser = DEMO_USERS[role];
            user = {
                ...baseUser,
                ...data,
                role: role,
                id: data?.id || baseUser.id,
                name: data?.name || baseUser.name,
            };
        }

        setCurrentUser(user);

        // Only persist to localStorage if persist=true (default).
        // Demo pages use persist=false to avoid polluting localStorage with demo credentials.
        if (persist) {
            localStorage.setItem(LS_KEY, JSON.stringify(user));
        }

        dsSetCurrentUser(user);
        setIsGuest(!persist || isDemoUserId(user.id));
        return user;
    };

    const updateProfile = (data: Partial<CurrentUser>) => {
        setCurrentUser((prev) => {
            if (!prev) return prev;
            const next = { ...prev, ...data };
            localStorage.setItem(LS_KEY, JSON.stringify(next));
            return next;
        });
    };

    const switchRole = (newRole: UserRole) => {
        setCurrentUser((prev) => {
            if (!prev) return prev;
            if (!prev.roles?.includes(newRole)) return prev;
            const next = { ...prev, role: newRole };
            localStorage.setItem(LS_KEY, JSON.stringify(next));
            return next;
        });
    };

    const logout = () => {
        setCurrentUser(null);
        setIsGuest(false);
        localStorage.removeItem(LS_KEY);
        localStorage.removeItem('role');
        localStorage.removeItem('elora_auth_bypass');
        localStorage.removeItem('elora_pitch_role');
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
        switchRole,
        logout,
        // backward compat alias
        mockVerify: (role: UserRole) => {
            login(role, undefined, false);
        },
    };

    if (localStorage.getItem('elora_auth_bypass') === 'true') {
        // Force render children immediately to unblock the tree
        return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
    }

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
            login: () => Promise.resolve(demoUser),
            updateProfile: () => {},
            switchRole: () => {},
            logout: () => {},
            mockVerify: () => {},
        };
    }

    if (!ctx) throw new Error('useAuth must be called inside <AuthProvider>');
    return ctx;
}
