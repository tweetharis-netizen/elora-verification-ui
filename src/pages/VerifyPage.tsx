// src/pages/VerifyPage.tsx
// ────────────────────────────────────────────────────────────────────────────
// Mock verification page.
// In a real app this would confirm an email/phone code from the backend.
// Here it simply calls mockVerify() and navigates to the correct dashboard.
//
// Role is pre-filled from signup navigation state (location.state.role).
// If the user arrives directly (e.g. from /login), they can pick their role
// from the selector shown on screen.
// ────────────────────────────────────────────────────────────────────────────

import React, { useState } from 'react';
import { useLocation, Link } from 'react-router-dom';
import { UserRole } from '../auth/AuthContext';
import { ShieldCheck, Mail } from 'lucide-react';
import { settingsService } from '../services/settingsService';

import { API_BASE } from '../services/dataService';

const ROLE_LABELS: Record<UserRole, string> = {
    teacher: 'Teacher',
    student: 'Student',
    parent: 'Parent',
};

const DASHBOARD_PATHS: Record<UserRole, string> = {
    teacher: '/dashboard/teacher',
    student: '/dashboard/student',
    parent: '/dashboard/parent',
};

export default function VerifyPage() {
    const location = useLocation();
    const [resendStatus, setResendStatus] = useState<'' | 'loading' | 'success' | 'error'>('');
    const [resendMessage, setResendMessage] = useState('');

    const state = location.state as { email?: string } | null;
    const passedEmail = state?.email?.trim() ?? '';

    const handleResend = async () => {
        if (!passedEmail || resendStatus === 'loading') return;
        setResendStatus('loading');
        try {
            const response = await fetch(`${API_BASE}/auth/resend-verification`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: passedEmail }),
            });
            if (!response.ok) {
                const data = await response.json();
                throw new Error(data.error || 'Failed to resend link');
            }
            setResendStatus('success');
            setResendMessage('Verification link sent!');
        } catch (err: any) {
            setResendStatus('error');
            setResendMessage(err.message || 'Error resending link');
        }
    };



    return (
        <main className="min-h-screen w-full bg-elora-400 relative flex items-center justify-center p-4 lg:p-8 overflow-hidden">
            {/* Background decorations */}
            <div className="absolute inset-0 bg-grid opacity-40" />
            <div className="absolute top-[-10%] left-[-10%] w-96 h-96 bg-elora-200 rounded-full mix-blend-multiply filter blur-[100px] opacity-50 animate-blob" />
            <div className="absolute bottom-[-10%] right-[-10%] w-96 h-96 bg-elora-300 rounded-full mix-blend-multiply filter blur-[100px] opacity-50 animate-blob animation-delay-2000" />

            <div className="relative z-10 w-full max-w-md bg-white rounded-3xl shadow-2xl p-8 lg:p-10">
                {/* Logo */}
                <div className="text-center mb-8">
                    <Link to="/" className="inline-block mb-6">
                        <h1 className="font-serif text-3xl text-elora-400 tracking-tight">Elora.</h1>
                    </Link>

                    {/* Icon */}
                    <div className="w-16 h-16 rounded-2xl bg-elora-400/10 flex items-center justify-center mx-auto mb-4">
                        <ShieldCheck className="w-8 h-8 text-elora-400" />
                    </div>

                    <h2 className="font-serif text-2xl text-elora-400 mb-2">
                        Verify your email
                    </h2>
                    <p className="text-gray-500 text-sm leading-relaxed">
                        {passedEmail ? (
                            <>Check your inbox at <strong>{passedEmail}</strong> for a verification link.</>
                        ) : (
                            'Check your inbox for a verification link.'
                        )}
                    </p>
                </div>

                <div className="flex items-center gap-3 bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 mb-6">
                    <Mail className="w-4 h-4 text-elora-200 shrink-0" />
                    <span className="text-sm text-gray-500">
                        {passedEmail ? `Sent to ${passedEmail}` : 'Email sent'}
                    </span>
                </div>

                {resendMessage && (
                    <div className={`mb-4 text-xs font-semibold p-3 rounded-xl border ${resendStatus === 'success' ? 'text-accent-green bg-accent-green/10 border-accent-green/20' : 'text-rose-600 bg-rose-50 border-rose-200'}`}>
                        {resendMessage}
                    </div>
                )}

                <p className="mt-6 text-center text-xs text-gray-400">
                    Didn't get the email?{' '}
                    <button 
                        onClick={handleResend}
                        disabled={resendStatus === 'loading'}
                        className="text-elora-200 hover:text-elora-300 font-medium transition-colors disabled:opacity-50"
                    >
                        {resendStatus === 'loading' ? 'Resending...' : 'Resend link'}
                    </button>
                </p>

            </div>
        </main>
    );
}
