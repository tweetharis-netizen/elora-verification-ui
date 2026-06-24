// src/components/ProtectedRoute.tsx
// ────────────────────────────────────────────────────────────────────────────
// Simple client-side route guard. No backend validation.
// If the user is not verified, they are redirected to /verify.
// ────────────────────────────────────────────────────────────────────────────

import React from 'react';
import { Navigate, Outlet, useLocation, Link } from 'react-router-dom';
import { useAuth, UserRole } from '../auth/AuthContext';
import { Lock, Loader2 } from 'lucide-react';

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

    const { isVerified, isAuthLoading, role } = useAuth();
    const location = useLocation();

    if (location.pathname.startsWith('/demo')) {
        if (children) return <>{children}</>;
        return <Outlet />;
    }

    if (isAuthLoading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-900 p-4" aria-busy="true">
                <Loader2 className="w-12 h-12 text-blue-600 animate-spin" />
            </div>
        );
    }

    if (!isVerified) {
        // Not logged in → render 403 inline
        return (
            <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-900 p-4">
                <div className="max-w-md w-full bg-white dark:bg-slate-800 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 p-8 text-center">
                    <div className="flex justify-center mb-6">
                        <Lock className="w-16 h-16 text-slate-400 animate-pulse" />
                    </div>
                    <h2 className="text-2xl font-semibold text-slate-900 dark:text-white mb-4">
                        Access Restricted. Please log in to view this secure environment.
                    </h2>
                    <Link
                        to="/"
                        className="inline-block px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg transition-colors"
                    >
                        Return to Login
                    </Link>
                </div>
            </div>
        );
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
