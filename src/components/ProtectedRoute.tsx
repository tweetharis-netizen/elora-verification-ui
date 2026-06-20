// src/components/ProtectedRoute.tsx
// ────────────────────────────────────────────────────────────────────────────
// Simple client-side route guard. No backend validation.
// If the user is not verified, they are redirected to /verify.
// ────────────────────────────────────────────────────────────────────────────

import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth, UserRole } from '../auth/AuthContext';

interface ProtectedRouteProps {
    children?: React.ReactNode;
    allowedRole?: UserRole;
}

export default function ProtectedRoute({ children, allowedRole }: ProtectedRouteProps) {
    const { isVerified, isAuthLoading, role } = useAuth();
    const location = useLocation();

    if (location.pathname.startsWith('/demo')) {
        if (children) return <>{children}</>;
        return <Outlet />;
    }

    if (isAuthLoading) {
        return (
            <div className="min-h-screen w-full bg-[#FDFBF5]" aria-busy="true" />
        );
    }

    if (!isVerified) {
        // Not logged in → send to /login
        return <Navigate to="/login" replace />;
    }

    if (allowedRole && role !== allowedRole) {
        // Unauthorized role for this route -> send to home page
        return <Navigate to="/" replace />;
    }

    if (children) {
        return <>{children}</>;
    }

    return <Outlet />;
}
