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
import { NotFoundPage } from '../pages/NotFoundPage';
import { LoadingScreen } from './LoadingScreen';

interface ProtectedRouteProps {
    children?: React.ReactNode;
    allowedRole?: UserRole;
    allowedRoles?: UserRole[];
}

export default function ProtectedRoute({ children, allowedRole, allowedRoles }: ProtectedRouteProps) {
    // PITCH BYPASS: Let the user through if the local override is set
    if (localStorage.getItem('elora_auth_bypass') === 'true') {
        if (children) return <>{children}</>;
        return <Outlet />;
    }

    const { currentUser, isAuthLoading, role } = useAuth();
    const location = useLocation();
    const [hasSelectedRole, setHasSelectedRole] = useState(
        () => sessionStorage.getItem('elora_session_role_selected') === 'true'
    );

    const needsRoleSelection = !hasSelectedRole;

    const handleRoleSelect = (selectedRole: UserRole) => {
        sessionStorage.setItem('elora_session_role_selected', 'true');
        setHasSelectedRole(true);
    };

    if (location.pathname.startsWith('/demo')) {
        if (children) return <>{children}</>;
        return <Outlet />;
    }

    if (isAuthLoading) {
        return <LoadingScreen />;
    }

    if (!currentUser) {
        return <Navigate to="/login" state={{ from: location }} replace />;
    }

    const effectiveRole: UserRole | null =
        role && (role === 'teacher' || role === 'student' || role === 'parent')
            ? role
            : currentUser.role && (currentUser.role === 'teacher' || currentUser.role === 'student' || currentUser.role === 'parent')
            ? currentUser.role
            : null;

    // Intercept with role selection screen if role has not been confirmed for this session or is missing
    if (!effectiveRole || needsRoleSelection) {
        return <RoleSelector onSelect={handleRoleSelect} />;
    }

    // Determine if the current role is permitted (supports both single allowedRole and allowedRoles array)
    const permittedRoles: UserRole[] = allowedRoles
        ? allowedRoles
        : allowedRole
        ? [allowedRole]
        : [];

    if (permittedRoles.length > 0 && !permittedRoles.includes(effectiveRole)) {
        // Unauthorized role for this route -> send to their correct dashboard
        return <Navigate to={`/${effectiveRole}/dashboard`} replace />;
    }

    const content = children ? <>{children}</> : <Outlet />;

    return <>{content}</>;
}
