// src/components/ProtectedRoute.tsx
// ────────────────────────────────────────────────────────────────────────────
// Simple client-side route guard. No backend validation.
// If the user is not verified, they are redirected to /verify.
// ────────────────────────────────────────────────────────────────────────────

import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth, UserRole } from '../auth/AuthContext';
import { LoadingScreen } from './LoadingScreen';

interface ProtectedRouteProps {
    children?: React.ReactNode;
    allowedRole?: UserRole;
    allowedRoles?: UserRole[];
}

export default function ProtectedRoute({ children, allowedRole, allowedRoles }: ProtectedRouteProps) {
    const { currentUser, isAuthLoading, role, switchRole } = useAuth();
    const location = useLocation();

    const effectiveRole: UserRole | null =
        role && (role === 'teacher' || role === 'student' || role === 'parent')
            ? role
            : currentUser?.role && (currentUser.role === 'teacher' || currentUser.role === 'student' || currentUser.role === 'parent')
            ? currentUser.role
            : null;

    // Check user roles list for multi-role support / canonical accounts
    const userRoles: UserRole[] = currentUser?.roles && currentUser.roles.length > 0
        ? currentUser.roles
        : (effectiveRole ? [effectiveRole] : []);

    // Automatically synchronize active role when directly navigating to an authorized role route
    const isTransitioningRole = Boolean(
        !location.pathname.startsWith('/demo') &&
        !isAuthLoading &&
        currentUser &&
        allowedRole &&
        role !== allowedRole &&
        userRoles.includes(allowedRole)
    );

    React.useEffect(() => {
        if (!location.pathname.startsWith('/demo') && allowedRole && role !== allowedRole && userRoles.includes(allowedRole)) {
            switchRole(allowedRole);
        }
    }, [allowedRole, role, switchRole, userRoles, location.pathname]);

    if (location.pathname.startsWith('/demo')) {
        if (children) return <>{children}</>;
        return <Outlet />;
    }

    if (isAuthLoading) {
        return <LoadingScreen />;
    }

    if (!currentUser || !effectiveRole) {
        return <Navigate to="/login" state={{ from: location }} replace />;
    }

    // Determine if the current role is permitted (supports both single allowedRole and allowedRoles array)
    const permittedRoles: UserRole[] = allowedRoles
        ? allowedRoles
        : allowedRole
        ? [allowedRole]
        : [];

    if (permittedRoles.length > 0) {
        const isPermitted = permittedRoles.some(r => userRoles.includes(r) || r === effectiveRole);
        if (!isPermitted) {
            return <Navigate to={`/${effectiveRole}/dashboard`} replace />;
        }
    }

    if (isTransitioningRole) {
        return <LoadingScreen message="Switching role..." />;
    }

    const content = children ? <>{children}</> : <Outlet />;

    return <>{content}</>;
}
