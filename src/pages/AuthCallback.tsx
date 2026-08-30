import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { LoadingScreen } from '../components/LoadingScreen';

/**
 * Dedicated OAuth callback handler page.
 * Displays the minimal LoadingScreen while Supabase exchanges tokens
 * and retrieves user role, then smoothly routes to the target dashboard.
 */
export const AuthCallback: React.FC = () => {
    const { currentUser, isAuthLoading } = useAuth();
    const navigate = useNavigate();

    useEffect(() => {
        if (!isAuthLoading) {
            if (currentUser) {
                const targetRole = (currentUser.role && (currentUser.role === 'teacher' || currentUser.role === 'student' || currentUser.role === 'parent'))
                    ? currentUser.role
                    : ((localStorage.getItem('role') as any) && ['teacher', 'student', 'parent'].includes(localStorage.getItem('role') as string))
                    ? (localStorage.getItem('role') as any)
                    : null;
                localStorage.removeItem('elora_oauth_redirect_pending');
                if (targetRole) {
                    navigate(`/${targetRole}/dashboard`, { replace: true });
                } else {
                    navigate('/login', { replace: true, state: { needsRoleSelection: true } });
                }
            } else {
                navigate('/login', { replace: true });
            }
        }
    }, [currentUser, isAuthLoading, navigate]);

    return <LoadingScreen message="Signing you in..." />;
};

export default AuthCallback;
