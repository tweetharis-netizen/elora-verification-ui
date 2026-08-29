// src/auth/AuthContext.tsx
// ─────────────────────────────────────────────────────────────────────────────
// Auth layer that maps role selector → demo backend user.
// CurrentUser is persisted in localStorage so a page refresh keeps you logged in.
// All API calls read headers from here via dataService.setCurrentUser().
//
// Google OAuth Extension:
//   - googleSignIn() initiates the Supabase OAuth flow.
//   - onAuthStateChange listener hydrates currentUser from Google user_metadata
//     (email, full_name, avatar_url) on SIGNED_IN / TOKEN_REFRESHED events.
//   - isAuthLoading stays true until the first onAuthStateChange fires, which
//     prevents any flash of unauthenticated content on refresh.
// ─────────────────────────────────────────────────────────────────────────────

import React, {
    createContext,
    useContext,
    useState,
    useEffect,
    ReactNode,
} from 'react';
import type { User as SupabaseUser } from '@supabase/supabase-js';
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
    /** Google avatar URL, populated after OAuth sign-in */
    avatar_url?: string;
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
    /**
     * The raw Supabase user object, populated after Google OAuth sign-in.
     * Null for email/password or demo sessions.
     */
    supabaseUser: SupabaseUser | null;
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
    logout: () => Promise<void>;
    /**
     * Initiates Google OAuth sign-in via Supabase.
     * Redirects to Google's consent screen and returns to window.location.origin.
     */
    googleSignIn: () => Promise<void>;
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
                assistantName: 'Elora',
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

    const [supabaseUser, setSupabaseUser] = useState<SupabaseUser | null>(null);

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

    // ── Supabase Auth Listener ─────────────────────────────────────────────────
    // This is the SINGLE source of truth for Supabase session state.
    // getSession() is called once to bootstrap; onAuthStateChange handles all
    // subsequent events including token refresh and OAuth callbacks.
    useEffect(() => {
        // Pitch bypass: skip Supabase hydration entirely to avoid startup delays
        if (localStorage.getItem('elora_auth_bypass') === 'true') {
            setIsAuthLoading(false);
            return;
        }

        // Bootstrap: resolve the current session synchronously before first render
        supabase.auth.getSession().then(({ data: { session } }) => {
            if (session?.user) {
                setSupabaseUser(session.user);
                // Only hydrate currentUser from OAuth if there's no existing custom-auth user
                const stored = loadFromStorage();
                if (!stored) {
                    _hydrateFromSupabaseUser(session.user);
                }
            }
            // isAuthLoading is set to false by onAuthStateChange (see below),
            // which fires immediately after getSession resolves.
        });

        // Subscribe to all future auth events
        const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
            if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
                if (session?.user) {
                    setSupabaseUser(session.user);
                    // Re-sync currentUser in case the token refreshed new metadata
                    const stored = loadFromStorage();
                    if (!stored || stored.id.startsWith('oauth_')) {
                        _hydrateFromSupabaseUser(session.user);
                    }
                }
            } else if (event === 'SIGNED_OUT') {
                setSupabaseUser(null);
                // Only clear currentUser if it was an OAuth session (not a custom-auth session)
                setCurrentUser(prev => {
                    if (prev?.id.startsWith('oauth_')) {
                        localStorage.removeItem(LS_KEY);
                        dsSetCurrentUser(null);
                        return null;
                    }
                    return prev;
                });
            }

            // isAuthLoading resolves after the first event, regardless of type
            setIsAuthLoading(false);
        });

        return () => {
            subscription.unsubscribe();
        };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    /**
     * Hydrates the app's CurrentUser from a Supabase OAuth user object.
     * Extracts email, full_name, and avatar_url from user_metadata (Google format).
     * Assigns a deterministic id prefixed with 'oauth_' to distinguish from custom-auth users.
     */
    function _hydrateFromSupabaseUser(sbUser: SupabaseUser) {
        const meta = sbUser.user_metadata ?? {};
        const email = sbUser.email ?? meta.email ?? '';
        const fullName = meta.full_name ?? meta.name ?? email.split('@')[0] ?? 'User';
        const avatarUrl = meta.avatar_url ?? meta.picture ?? '';

        // Attempt to resolve a role from metadata (may be set by Supabase trigger)
        const role: UserRole = (meta.role as UserRole) || 'teacher';

        const oauthUser: CurrentUser = {
            id: `oauth_${sbUser.id}`,
            name: fullName,
            email,
            avatar_url: avatarUrl,
            role,
            roles: [role],
            preferredName: fullName.split(' ')[0],
            assistantName: 'Elora',
        };

        setCurrentUser(oauthUser);
        localStorage.setItem(LS_KEY, JSON.stringify(oauthUser));
        dsSetCurrentUser(oauthUser);
        setIsGuest(false);
    }

    // ── Actions ────────────────────────────────────────────────────────────────

    const googleSignIn = async (): Promise<void> => {
        const { error } = await supabase.auth.signInWithOAuth({
            provider: 'google',
            options: {
                redirectTo: window.location.origin,
            },
        });
        if (error) throw new Error(error.message);
    };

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

    const logout = async () => {
        // Sign out from Supabase if we have an active OAuth session
        if (supabaseUser) {
            await supabase.auth.signOut();
        }
        setCurrentUser(null);
        setSupabaseUser(null);
        setIsGuest(false);
        localStorage.removeItem(LS_KEY);
        localStorage.removeItem('role');
        localStorage.removeItem('elora_auth_bypass');
        localStorage.removeItem('elora_pitch_role');
        dsSetCurrentUser(null);
    };

    const value: AuthState = {
        currentUser,
        supabaseUser,
        isAuthLoading,
        isVerified: currentUser !== null,
        isGuest: isGuest,
        role: currentUser?.role ?? null,
        login,
        updateProfile,
        switchRole,
        logout,
        googleSignIn,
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
            supabaseUser: null,
            isAuthLoading: false,
            isVerified: true,
            isGuest: true,
            role: role,
            login: () => Promise.resolve(demoUser),
            updateProfile: () => {},
            switchRole: () => {},
            logout: () => Promise.resolve(),
            googleSignIn: () => Promise.resolve(),
            mockVerify: () => {},
        };
    }

    if (!ctx) throw new Error('useAuth must be called inside <AuthProvider>');
    return ctx;
}
