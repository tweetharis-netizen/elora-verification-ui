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
import { setCurrentUser as dsSetCurrentUser, clearAuthToken, setAccessToken, API_BASE } from '../services/dataService';
import { isDemoUserId } from '../utils/demoContext';
import { supabase } from '../lib/supabase';
import { getTimezone } from '../lib/deviceContext';

// ── Types ─────────────────────────────────────────────────────────────────────

export type UserRole = 'teacher' | 'student' | 'parent';

export interface CurrentUser {
    id: string;
    name: string;
    role: UserRole | null;
    roles?: UserRole[];
    displayName?: string;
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

// ── Database Interceptor Helper ───────────────────────────────────────────────

/**
 * Queries the Supabase `profiles` table for the user's assigned role.
 * Returns null if the profile doesn't exist yet or has no role set.
 */
async function fetchUserProfileRole(userId: string): Promise<UserRole | null> {
    try {
        const { data, error } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', userId)
            .single();

        if (error) {
            // Note: PGRST116 (0 rows) or table not yet created returns null cleanly
            return null;
        }

        if (data?.role && (data.role === 'teacher' || data.role === 'student' || data.role === 'parent')) {
            return data.role as UserRole;
        }
        return null;
    } catch (e) {
        console.warn('[AuthContext] Failed to query profiles table for role:', e);
        return null;
    }
}

// ── Context ───────────────────────────────────────────────────────────────────

export interface AuthState {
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
    /** The current user's role (null when not logged in or during onboarding). */
    role: UserRole | null;
    /**
     * Signs in as one of the three demo users matching the given role or via backend credentials.
     * By default, persists to localStorage and syncs headers to dataService.
     * Pass persist=false for temporary/demo logins that shouldn't affect localStorage.
     */
    login: (role: UserRole, data?: Partial<CurrentUser> & { email?: string; password?: string }, persist?: boolean) => Promise<CurrentUser>;
    /** Sets and persists the user's role (e.g. from onboarding view) to Supabase profiles and local state. */
    setRole: (role: UserRole) => Promise<void>;
    /** Updates the current user profile (e.g. preferredName, assistantName). */
    updateProfile: (data: Partial<CurrentUser>) => void;
    /** Switches the currently active role for users with multiple roles. */
    switchRole: (role: UserRole) => void;
    /** Signs out, clears storage and resets dataService headers. */
    logout: () => Promise<void>;
    /**
     * Initiates Google OAuth sign-in via Supabase.
     * Redirects to Google's consent screen and returns to window.location.origin.
     * Optionally takes a roleHint to pre-assign for new users.
     */
    googleSignIn: (roleHint?: UserRole) => Promise<void>;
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

    const [supabaseUser, setSupabaseUser] = useState<SupabaseUser | null>(null);

    const [isGuest, setIsGuest] = useState<boolean>(() => {
        // Init: guest if we have a user but nothing in storage
        return !!currentUser && !localStorage.getItem(LS_KEY);
    });

    // ── Auth Settlement ────────────────────────────────────────────────────────
    // isAuthLoading is true only while Supabase getSession() is in-flight.
    // Supabase resolves from its local IndexedDB session in ~50–200ms.
    // There is no artificial minimum hold timer — it was causing a mandatory
    // 2.2-second blank screen on every page load and navigation.
    const [authSettled, setAuthSettled] = useState<boolean>(false);

    // isAuthLoading: true until Supabase has resolved the session
    const isAuthLoading = !authSettled;

    // On mount (and whenever currentUser changes), push the user into dataService
    // so all fetch helpers pick up the right headers automatically.
    useEffect(() => {
        dsSetCurrentUser(currentUser);
    }, [currentUser]);

    /**
     * Hydrates the app's CurrentUser from a Supabase OAuth user object.
     * Intercepts database `profiles` table to check for an authoritative role.
     * If no profile exists yet, uses the role selected on the login/signup screen.
     */
    async function _hydrateFromSupabaseUser(sbUser: SupabaseUser, accessToken?: string): Promise<CurrentUser> {
        const meta = sbUser.user_metadata ?? {};
        const email = sbUser.email ?? meta.email ?? '';
        const fullName = meta.full_name ?? meta.name ?? 'User';
        const avatarUrl = meta.avatar_url ?? meta.picture ?? '';

        // 1. Query the authoritative backend users table first.
        // IMPORTANT: We must pass the Supabase JWT as a Bearer token so
        // requireAuth can cryptographically verify the caller's identity.
        // Without this the endpoint returns 401 and backendRole stays null,
        // causing the system to silently fall through to stale pending_signup_role.
        let backendRole: UserRole | null = null;
        try {
            // Prefer the token passed in; fall back to the live Supabase session.
            let bearerToken = accessToken;
            if (!bearerToken) {
                const { data: sessData } = await supabase.auth.getSession();
                bearerToken = sessData?.session?.access_token ?? undefined;
            }
            const headers: Record<string, string> = { 'Content-Type': 'application/json' };
            if (bearerToken) headers['Authorization'] = `Bearer ${bearerToken}`;
            const res = await fetch(`${API_BASE}/auth/me/${sbUser.id}`, { headers });
            if (res.ok) {
                const data = await res.json();
                if (data && data.role && ['teacher', 'student', 'parent'].includes(data.role)) {
                    backendRole = data.role as UserRole;
                    console.info('[AuthContext] Authoritative backend role resolved', { userId: sbUser.id, role: backendRole });
                }
            } else {
                console.warn('[AuthContext] /auth/me returned non-ok status', { status: res.status, userId: sbUser.id });
            }
        } catch (e) {
            console.warn('[AuthContext] Failed to query backend auth/me for role:', e);
        }

        // 2. Check if the user explicitly selected a different role on the login screen
        //    (stored in sessionStorage/localStorage before the OAuth redirect).
        const pendingRole = (
            sessionStorage.getItem('pending_signup_role') ||
            localStorage.getItem('elora_selected_role')
        ) as UserRole | null;
        const isValidPendingRole = pendingRole === 'teacher' || pendingRole === 'student' || pendingRole === 'parent';

        // 3. Fallback to Supabase profiles table if backend user not found (yet)
        const profileRole: UserRole | null = await fetchUserProfileRole(sbUser.id);
        const authoritativeRole = backendRole || profileRole;

        let resolvedRole: UserRole | null = null;

        // CRITICAL LOGIC: If the user explicitly selected a role AND it differs
        // from the DB-authoritative role, we must update the DB NOW so the
        // backend middleware sees the correct role on subsequent requests.
        // This is the only way to fix the OAuth role-switch 403 bug: the
        // Supabase JWT carries no role claims of its own — the middleware
        // reads the DB every request, so we must update the DB here.
        if (isValidPendingRole && authoritativeRole && pendingRole !== authoritativeRole) {
            console.info('[AuthContext] OAuth role-switch: updating DB role', {
                userId: sbUser.id,
                currentDbRole: authoritativeRole,
                selectedRole: pendingRole,
            });
            try {
                let bearerToken = accessToken;
                if (!bearerToken) {
                    const { data: sessData } = await supabase.auth.getSession();
                    bearerToken = sessData?.session?.access_token ?? undefined;
                }
                const roleHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
                if (bearerToken) roleHeaders['Authorization'] = `Bearer ${bearerToken}`;
                const roleRes = await fetch(`${API_BASE}/auth/role`, {
                    method: 'PUT',
                    headers: roleHeaders,
                    body: JSON.stringify({ role: pendingRole }),
                });
                if (roleRes.ok) {
                    resolvedRole = pendingRole!;
                    console.info('[AuthContext] DB role updated via OAuth role-switch', { userId: sbUser.id, newRole: resolvedRole });
                } else {
                    console.warn('[AuthContext] PUT /auth/role failed, falling back to DB role', { status: roleRes.status });
                    resolvedRole = authoritativeRole;
                }
            } catch (e) {
                console.warn('[AuthContext] PUT /auth/role error, falling back to DB role:', e);
                resolvedRole = authoritativeRole;
            }
        } else if (authoritativeRole && (authoritativeRole === 'teacher' || authoritativeRole === 'student' || authoritativeRole === 'parent')) {
            // No role switch requested — use the DB role as-is.
            resolvedRole = authoritativeRole;
        } else if (isValidPendingRole) {
            // New user with no DB record yet — use the pre-OAuth selected role.
            resolvedRole = pendingRole!;
        } else if (meta.role && (meta.role === 'teacher' || meta.role === 'student' || meta.role === 'parent')) {
            resolvedRole = meta.role as UserRole;
        } else {
            const storedRole = localStorage.getItem('role') as UserRole | null;
            if (storedRole && (storedRole === 'teacher' || storedRole === 'student' || storedRole === 'parent')) {
                resolvedRole = storedRole;
            }
        }

        // 4. Sync resolved role to profiles table & clear pending state
        if (resolvedRole) {
            try {
                await supabase
                    .from('profiles')
                    .upsert({
                        id: sbUser.id,
                        role: resolvedRole,
                        full_name: fullName,
                        avatar_url: avatarUrl,
                        updated_at: new Date().toISOString(),
                    }, { onConflict: 'id' });
            } catch (e) {
                // Gracefully ignore offline/table errors
            }
            localStorage.setItem('role', resolvedRole);
            localStorage.removeItem('elora_selected_role');
            sessionStorage.removeItem('pending_signup_role');
        } else {
            // Missing/unresolved role: do NOT default to 'teacher' or 'student'
            localStorage.removeItem('role');
            localStorage.removeItem('elora_selected_role');
            sessionStorage.removeItem('pending_signup_role');
        }

        const oauthUser: CurrentUser = {
            id: sbUser.id,
            name: fullName,
            email,
            avatar_url: avatarUrl,
            role: resolvedRole,
            // Only include the resolved role — never fabricate roles the user hasn't earned.
            roles: resolvedRole ? [resolvedRole] : [],
            preferredName: fullName.split(' ')[0],
            assistantName: 'Elora',
        };

        setCurrentUser(oauthUser);
        localStorage.setItem(LS_KEY, JSON.stringify(oauthUser));
        dsSetCurrentUser(oauthUser);
        setIsGuest(false);
        return oauthUser;
    }

    // ── Supabase Auth Listener ─────────────────────────────────────────────────
    useEffect(() => {
        let isMounted = true;

        async function initAuth() {
            try {
                const { data: { session } } = await supabase.auth.getSession();
                const stored = loadFromStorage();
                const hasBackendToken = typeof localStorage !== 'undefined' && Boolean(localStorage.getItem('token') || localStorage.getItem('auth_token'));
                const isOAuthCallback = typeof window !== 'undefined' && 
                    (window.location.pathname === '/auth/callback' || 
                     window.location.search.includes('code=') || 
                     window.location.hash.includes('access_token='));
                const isPendingOAuth = typeof localStorage !== 'undefined' && 
                    localStorage.getItem('elora_oauth_redirect_pending') === 'true';
                const expectsOAuthCompletion = isOAuthCallback || isPendingOAuth;

                if (session?.user && isMounted) {
                    if (hasBackendToken && stored && stored.id !== session.user.id) {
                        // Stale Supabase session from another account while a valid backend user is active:
                        // Purge the stale Supabase session to prevent cross-account pollution.
                        console.warn('[AuthContext] Purging stale Supabase session belonging to different account', {
                            supabaseUserId: session.user.id,
                            storedUserId: stored.id,
                        });
                        await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
                        setSupabaseUser(null);
                    } else {
                        setSupabaseUser(session.user);
                        if (stored && stored.id !== session.user.id) {
                            // Prevent previous user's profile/role from flashing
                            setCurrentUser(null);
                            dsSetCurrentUser(null);
                        }
                        // Always re-hydrate: do NOT skip when stored exists.
                        // A returning user may have a pending_signup_role that
                        // differs from their stale localStorage entry.
                        await _hydrateFromSupabaseUser(session.user, session.access_token);
                    }
                } else if (!session?.user && isMounted) {
                    // Only wipe unverified non-demo state if there is NO valid backend token
                    // AND we are not in the middle of an OAuth redirect (to protect pending roles).
                    if (stored && !isDemoUserId(stored.id) && !hasBackendToken && !expectsOAuthCompletion) {
                        setSupabaseUser(null);
                        setCurrentUser(null);
                        localStorage.removeItem(LS_KEY);
                        localStorage.removeItem('role');
                        localStorage.removeItem('elora_selected_role');
                        sessionStorage.removeItem('pending_signup_role');
                        dsSetCurrentUser(null);
                    }
                }
            } catch (err) {
                console.error('[AuthContext] getSession failed:', err);
            } finally {
                if (isMounted) {
                    const isOAuthCallback = typeof window !== 'undefined' && 
                        (window.location.pathname === '/auth/callback' || 
                         window.location.search.includes('code=') || 
                         window.location.hash.includes('access_token='));
                    const isPendingOAuth = typeof localStorage !== 'undefined' && 
                        localStorage.getItem('elora_oauth_redirect_pending') === 'true';

                    if (isOAuthCallback || isPendingOAuth) {
                        // Delay settling to allow onAuthStateChange or concurrent code exchange to finish
                        setTimeout(() => {
                            if (isMounted) setAuthSettled(true);
                        }, 4000);
                    } else {
                        setAuthSettled(true);
                    }
                }
            }
        }

        initAuth();

        // Subscribe to all future auth events
        const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
            if (!isMounted) return;

            if (event === 'SIGNED_IN') {
                // Fresh login: always re-hydrate so pending_signup_role is honoured.
                // This is the only event where a role switch can legitimately happen.
                if (session?.user) {
                    setSupabaseUser(session.user);
                    const stored = loadFromStorage();
                    if (stored && stored.id !== session.user.id) {
                        setCurrentUser(null);
                        dsSetCurrentUser(null);
                    }
                    await _hydrateFromSupabaseUser(session.user, session.access_token ?? undefined);
                }
            } else if (event === 'TOKEN_REFRESHED') {
                // Mid-session token refresh: the user is already active with a resolved
                // role. We MUST NOT re-hydrate here — doing so could accidentally read
                // a stale pending_signup_role and flip the role unexpectedly.
                // Just update the stored Supabase user so future API calls use the
                // fresh token; the currentUser role is left completely untouched.
                if (session?.user) {
                    setSupabaseUser(session.user);
                }
            } else if (event === 'SIGNED_OUT') {
                setSupabaseUser(null);
                setCurrentUser(prev => {
                    if (prev && !isDemoUserId(prev.id)) {
                        dsSetCurrentUser(null);
                        return null;
                    }
                    return prev;
                });
            }

            if (isMounted) {
                setAuthSettled(true);
            }
        });

        return () => {
            isMounted = false;
            subscription.unsubscribe();
        };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // ── Rehydrate authoritative profile name from backend on mount / refresh ──
    useEffect(() => {
        if (!currentUser?.id || isDemoUserId(currentUser.id)) return;
        const fetchCanonicalProfile = async () => {
            try {
                const res = await fetch(`${API_BASE}/user/profile`, {
                    headers: {
                        'x-user-id': currentUser.id,
                        'x-user-role': currentUser.role || 'teacher',
                    }
                });
                if (res.ok) {
                    const json = await res.json();
                    if (json.ok && json.data?.name) {
                        const canonicalName = json.data.name;
                        setCurrentUser((prev) => {
                            if (!prev || (prev.name === canonicalName && (prev as any).displayName === canonicalName)) {
                                return prev;
                            }
                            const updated = {
                                ...prev,
                                name: canonicalName,
                                displayName: canonicalName,
                                preferredName: canonicalName,
                            };
                            localStorage.setItem(LS_KEY, JSON.stringify(updated));
                            dsSetCurrentUser(updated);
                            return updated;
                        });
                    }
                }
            } catch (_) {
                // Offline or server not yet running
            }
        };
        fetchCanonicalProfile();
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentUser?.id]);

    // ── Actions ────────────────────────────────────────────────────────────────

    const googleSignIn = async (roleHint?: UserRole): Promise<void> => {
        if (roleHint && (roleHint === 'teacher' || roleHint === 'student' || roleHint === 'parent')) {
            localStorage.setItem('elora_selected_role', roleHint);
            sessionStorage.setItem('pending_signup_role', roleHint);
        }
        localStorage.setItem('elora_oauth_redirect_pending', 'true');
        const { error } = await supabase.auth.signInWithOAuth({
            provider: 'google',
            options: {
                redirectTo: `${window.location.origin}/auth/callback`,
            },
        });
        if (error) throw new Error(error.message);
    };

    const setRole = async (newRole: UserRole): Promise<void> => {
        if (supabaseUser) {
            try {
                await supabase
                    .from('profiles')
                    .upsert({
                        id: supabaseUser.id,
                        role: newRole,
                        full_name: currentUser?.name || supabaseUser.user_metadata?.full_name || 'User',
                        avatar_url: currentUser?.avatar_url || supabaseUser.user_metadata?.avatar_url || '',
                        updated_at: new Date().toISOString(),
                    }, { onConflict: 'id' });
            } catch (e) {
                console.warn('[AuthContext] Failed to upsert profile in Supabase:', e);
            }
        }

        setCurrentUser((prev) => {
            if (!prev) return prev;
            const updated: CurrentUser = {
                ...prev,
                role: newRole,
                roles: Array.from(new Set([...(prev.roles || []), newRole])),
            };
            localStorage.setItem(LS_KEY, JSON.stringify(updated));
            localStorage.setItem('role', newRole);
            dsSetCurrentUser(updated);
            return updated;
        });
    };

    const login = async (
        role: UserRole,
        data?: Partial<CurrentUser> & { email?: string; password?: string },
        persist = true
    ) => {
        let user: CurrentUser;

        if (data?.email && data?.password) {
            const currentTz = getTimezone();
            // Real login: Send payload to backend
            const response = await fetch(`${API_BASE}/auth/login`, {
                method: 'POST',
                headers: { 
                    'Content-Type': 'application/json',
                    'x-timezone': currentTz,
                },
                body: JSON.stringify({ 
                    email: data.email, 
                    password: data.password,
                    timezone: currentTz,
                    // Pass the role the user selected in the login UI so the
                    // backend can update the DB record before signing the JWT.
                    // This ensures requireRole('student') passes for users who
                    // previously registered under a different role.
                    selectedRole: role,
                }),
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
            // Store the backend JWT immediately so authHeaders() sends it as
            // Authorization: Bearer on all subsequent API requests.
            // Without this, email/password users never send a Bearer token.
            user = {
                id: resUser.id,
                name: resUser.name || data.name || 'User',
                role: resUser.role || role,
                roles: resUser.roles || [resUser.role || role],
                email: resUser.email || data.email,
                preferredName: resUser.name || data.name || 'User',
                assistantName: 'Elora',
            };
            // Install the user before validating the new JWT. Otherwise
            // setAccessToken() compares it with the previous account and
            // rejects a valid login for a different user.
            setCurrentUser(user);
            if (resUser.token && typeof resUser.token === 'string') {
                setAccessToken(resUser.token);
            }
        } else {
            // Demo/mock fallback or non-password login
            const baseUser = DEMO_USERS[role];
            user = {
                ...baseUser,
                ...data,
                role: role,
                id: data?.id || baseUser.id,
                name: data?.name || baseUser.name,
                roles: data?.roles && data.roles.length > 0
                    ? data.roles
                    : (baseUser.roles && baseUser.roles.includes(role) ? baseUser.roles : [role]),
            };
        }

        setCurrentUser(user);

        // Only persist to localStorage if persist=true (default).
        // Demo pages use persist=false to avoid polluting localStorage with demo credentials.
        if (persist) {
            localStorage.setItem(LS_KEY, JSON.stringify(user));
            if (user.role) {
                localStorage.setItem('role', user.role);
            }
        }

        dsSetCurrentUser(user);
        setIsGuest(!persist || isDemoUserId(user.id));

        console.info('[AuthDebug] event: login', { userId: user.id, role: user.role });
        try {
            const { data: sessData } = await supabase.auth.getSession();
            console.info('[AuthDebug] event: post-login-session', { userId: sessData?.session?.user?.id || user.id });
        } catch (_) {
            console.info('[AuthDebug] event: post-login-session', { userId: user.id });
        }

        return user;
    };

    const updateProfile = (data: Partial<CurrentUser>) => {
        let updatedUser: CurrentUser | null = null;
        setCurrentUser((prev) => {
            if (!prev) return prev;
            const next = { ...prev, ...data };
            const canonicalName = (data as any).displayName || data.preferredName || data.name;
            if (canonicalName) {
                next.name = canonicalName;
                next.preferredName = canonicalName;
                (next as any).displayName = canonicalName;
            }
            localStorage.setItem(LS_KEY, JSON.stringify(next));
            dsSetCurrentUser(next);
            updatedUser = next;
            return next;
        });

        // Broadcast profile update event across the app for real-time reactivity
        if (typeof window !== 'undefined') {
            try {
                window.dispatchEvent(new CustomEvent('elora_user_profile_updated', { detail: updatedUser }));
            } catch (_) {}
        }

        // Persist to authoritative backend database
        if (updatedUser && (updatedUser as any).id && !isDemoUserId((updatedUser as any).id)) {
            const userToPersist = updatedUser as CurrentUser;
            const newName = (userToPersist as any).displayName || userToPersist.preferredName || userToPersist.name;
            if (newName) {
                fetch(`${API_BASE}/user/profile`, {
                    method: 'PATCH',
                    headers: {
                        'Content-Type': 'application/json',
                        'x-user-id': userToPersist.id,
                        'x-user-role': userToPersist.role || 'teacher',
                    },
                    body: JSON.stringify({ displayName: newName, name: newName }),
                }).catch((err) => {
                    console.warn('[AuthContext] Failed to persist profile update to backend:', err);
                });
            }
        }
    };

    const switchRole = (newRole: UserRole) => {
        setCurrentUser((prev) => {
            if (!prev) return prev;
            if (!prev.roles?.includes(newRole)) return prev;
            const next = { ...prev, role: newRole };
            localStorage.setItem(LS_KEY, JSON.stringify(next));
            localStorage.setItem('role', newRole);
            dsSetCurrentUser(next);
            return next;
        });
    };

    const logout = async () => {
        const previousUserId = currentUser?.id || 'none';
        const previousToken = typeof localStorage !== 'undefined'
            ? (localStorage.getItem('token') || localStorage.getItem('auth_token'))
            : null;
        console.info('[AuthDebug] event: logout', { previousUserId });

        // 1. Sign out from Supabase (try global with timeout, then force local)
        try {
            await Promise.race([
                supabase.auth.signOut(),
                new Promise((_, reject) => setTimeout(() => reject(new Error('SignOut timeout')), 1500))
            ]).catch(() => {});
            await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
        } catch (_) {}

        // 2. Clear all auth and token keys from storage (including Supabase v2 sb-* tokens)
        if (typeof localStorage !== 'undefined') {
            const keysToRemove: string[] = [];
            for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i);
                if (k && (
                    k.startsWith('sb-') ||
                    k.includes('auth-token') ||
                    k.includes('token') ||
                    k.startsWith('elora_') ||
                    k === 'role' ||
                    k === 'user' ||
                    k === 'currentUser'
                )) {
                    keysToRemove.push(k);
                }
            }
            keysToRemove.forEach(k => localStorage.removeItem(k));
        }

        if (typeof sessionStorage !== 'undefined') {
            sessionStorage.removeItem('elora_session_role_selected');
            sessionStorage.removeItem('pending_signup_role');
            sessionStorage.removeItem('elora_selected_role');
        }

        // 3. Clear backend caches for this user
        if (previousUserId !== 'none') {
            try {
                if (previousToken) {
                    await fetch(`${API_BASE}/auth/logout`, {
                        method: 'POST',
                        headers: { 'Authorization': `Bearer ${previousToken}` }
                    }).catch(() => {});
                }
            } catch (_) {}
        }

        // 4. Clear memory slots
        setCurrentUser(null);
        setSupabaseUser(null);
        setIsGuest(false);
        clearAuthToken();
        dsSetCurrentUser(null);

        // Safe diagnostic verification
        try {
            const { data: postSess } = await supabase.auth.getSession();
            console.info('[AuthDebug] event: post-logout-session', { hasSession: Boolean(postSess?.session) });
        } catch (_) {
            console.info('[AuthDebug] event: post-logout-session', { hasSession: false });
        }

        // 5. Force a full page reload to clear all in-memory React state, 
        // preventing cross-account data leaks.
        if (typeof window !== 'undefined') {
            window.location.href = '/';
        }
    };

    const value: AuthState = {
        currentUser,
        supabaseUser,
        isAuthLoading,
        isVerified: currentUser !== null,
        isGuest: isGuest,
        role: currentUser?.role ?? null,
        login,
        setRole,
        updateProfile,
        switchRole,
        logout,
        googleSignIn,
        mockVerify: (role: UserRole) => {
            login(role, undefined, false);
        },
    };

    // AuthProvider always renders its children.
    // isAuthLoading is exposed via context so ProtectedRoute and individual
    // pages can decide how to render while auth is settling.
    // Never return null here — that would block the entire shell from rendering.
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
            setRole: () => Promise.resolve(),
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
