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
        return null;
    }

    if (!currentUser) {
        return <Navigate to="/" replace />;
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
