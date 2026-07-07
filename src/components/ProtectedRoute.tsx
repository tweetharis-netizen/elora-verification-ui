// src/components/ProtectedRoute.tsx
// ────────────────────────────────────────────────────────────────────────────
// Simple client-side route guard. No backend validation.
// If the user is not verified, they are redirected to /verify.
// ────────────────────────────────────────────────────────────────────────────

import React from 'react';
import { Navigate, Outlet, useLocation, Link } from 'react-router-dom';
import { useAuth, UserRole } from '../auth/AuthContext';
import { Lock, Loader2 } from 'lucide-react';
import { RoleSelector } from './auth/RoleSelector';
import { PrismNodeLoader } from './ui/PrismNodeLoader';
import { useState, useEffect } from 'react';

interface ProtectedRouteProps {
    children?: React.ReactNode;
    allowedRole?: UserRole;
}

export default function ProtectedRoute({ children, allowedRole }: ProtectedRouteProps) {
    // PITCH BYPASS: Let the user through if the local override is set
    if (localStorage.getItem('elora_auth_bypass') === 'true') {
        if (children) return <>{children}</>;
        return <Outlet />;
    }

    const { currentUser, isVerified, isAuthLoading, role } = useAuth();
    const location = useLocation();
    const [hasSelectedRole, setHasSelectedRole] = useState(
        () => sessionStorage.getItem('elora_session_role_selected') === 'true'
    );

    const needsRoleSelection = !!currentUser?.roles && currentUser.roles.length > 1 && !hasSelectedRole;

    const handleRoleSelect = () => {
        sessionStorage.setItem('elora_session_role_selected', 'true');
        setHasSelectedRole(true);
    };

    if (location.pathname.startsWith('/demo')) {
        if (children) return <>{children}</>;
        return <Outlet />;
    }

    if (isAuthLoading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-900 p-4" aria-busy="true">
                <PrismNodeLoader />
            </div>
        );
    }

    if (!isVerified) {
        // Not logged in → render 403 Tines-inspired UI
        return (
            <div className="min-h-screen bg-[#2D213F] flex items-center justify-center p-4">
                <div className="bg-white rounded-2xl shadow-xl max-w-md w-full text-center p-8">
                    <div className="flex justify-center mb-6">
                        <Lock className="w-16 h-16 text-gray-300" />
                    </div>
                    <h2 className="text-2xl font-bold text-gray-900 mb-2">
                        Access Restricted
                    </h2>
                    <p className="text-gray-600 mb-8">
                        You must be logged in with verified credentials to view this space.
                    </p>
                    <button
                        onClick={() => window.location.href = '/login'}
                        className="inline-block w-full px-6 py-3 bg-[#2D213F] hover:bg-[#3d2d55] text-white font-semibold rounded-lg transition-colors"
                    >
                        Return to Login
                    </button>
                </div>
            </div>
        );
    }

    if (allowedRole && role !== allowedRole) {
        // Unauthorized role for this route -> send to their correct dashboard
        const allowedRoles = ['student', 'teacher', 'parent'];
        const isAllowed = allowedRoles.includes(role || '');

        if (isVerified && !isAllowed) {
            return <Navigate to="/login" replace />;
        }

        if (isAllowed) {
            return <Navigate to={`/${role}/dashboard`} replace />;
        }
        
        return <Navigate to="/" replace />;
    }

    const content = children ? <>{children}</> : <Outlet />;

    return (
        <>
            {content}
            {needsRoleSelection && (
                <RoleSelector onSelect={handleRoleSelect} />
            )}
        </>
    );
}
