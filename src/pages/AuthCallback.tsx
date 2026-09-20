import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { LoadingScreen } from '../components/LoadingScreen';

const VALID_ROLES = ['teacher', 'student', 'parent'] as const;
type ValidRole = typeof VALID_ROLES[number];

/**
 * Dedicated OAuth callback handler page.
 * After Google OAuth, Supabase exchanges tokens and fires SIGNED_IN.
 * _hydrateFromSupabaseUser then calls PUT /api/auth/role to update the DB.
 * We must NOT navigate until that async update finishes — otherwise the
 * old DB role is used for the redirect even though the user picked a
 * different role on the login screen.
 *
 * Solution: read the intended role from localStorage/sessionStorage
 * (written by googleSignIn() before the OAuth redirect) and use THAT
 * for the redirect instead of currentUser.role which may lag behind.
 */
export const AuthCallback: React.FC = () => {
    const { currentUser, isAuthLoading } = useAuth();
    const navigate = useNavigate();
    const [waited, setWaited] = useState(false);
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        // Give the SIGNED_IN event + _hydrateFromSupabaseUser time to settle.
        // 2.5s covers: Supabase token exchange + DB query + PUT /api/auth/role.
        timerRef.current = setTimeout(() => setWaited(true), 2500);
        return () => { if (timerRef.current) clearTimeout(timerRef.current); };
    }, []);

    useEffect(() => {
        // Only navigate once auth has settled AND we've waited for DB update.
        if (isAuthLoading || !waited) return;

        // 1. The role the user explicitly picked at the login screen.
        //    Written by googleSignIn() BEFORE the OAuth redirect — always trust this.
        const storedSelectedRole = (
            sessionStorage.getItem('pending_signup_role') ||
            localStorage.getItem('elora_selected_role')
        ) as ValidRole | null;
        const isValidStored = storedSelectedRole && VALID_ROLES.includes(storedSelectedRole as ValidRole);

        // 2. Fall back to currentUser.role (resolved after DB update).
        const resolvedRole = isValidStored
            ? storedSelectedRole as ValidRole
            : (currentUser?.role && VALID_ROLES.includes(currentUser.role as ValidRole)
                ? currentUser.role as ValidRole
                : (localStorage.getItem('role') as ValidRole | null));

        // Consume the stored selection so it doesn't affect future logins.
        sessionStorage.removeItem('pending_signup_role');
        localStorage.removeItem('elora_selected_role');
        localStorage.removeItem('elora_oauth_redirect_pending');

        if (resolvedRole) {
            navigate(`/${resolvedRole}/dashboard`, { replace: true });
        } else if (currentUser) {
            navigate('/login', { replace: true, state: { needsRoleSelection: true } });
        } else {
            navigate('/login', { replace: true });
        }
    }, [currentUser, isAuthLoading, waited, navigate]);

    return <LoadingScreen message="Signing you in..." />;
};

export default AuthCallback;
