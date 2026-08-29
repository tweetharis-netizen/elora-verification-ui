// src/pages/OAuthDashboard.tsx
// ─────────────────────────────────────────────────────────────────────────────
// Protected dashboard shown after Google OAuth sign-in.
// Displays the user's Google profile (avatar, full name, email) in a premium
// glassmorphic card, with a "Go to workspace" button (role-aware redirect)
// and a clean "Sign Out" button.
//
// Design: deep dark-purple (#0a0514) base, teal (#14b8a6) accents,
// glassmorphic card (backdrop-blur, translucent borders), subtle micro-animations.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { LogOut, ArrowRight, Sparkles, Mail, User, ShieldCheck } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { supabase } from '../lib/supabase';
import { EloraLogo } from '../components/EloraLogo';

// ── Ambient background orbs ────────────────────────────────────────────────────

const AmbientOrbs = () => (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {/* Top-left deep teal orb */}
        <div
            className="absolute -top-32 -left-32 h-[420px] w-[420px] rounded-full opacity-30 blur-[120px]"
            style={{ background: 'radial-gradient(circle, #14b8a6 0%, transparent 70%)' }}
        />
        {/* Bottom-right purple orb */}
        <div
            className="absolute -bottom-32 -right-32 h-[520px] w-[520px] rounded-full opacity-25 blur-[140px]"
            style={{ background: 'radial-gradient(circle, #7c3aed 0%, transparent 70%)' }}
        />
        {/* Centre subtle pulse */}
        <div
            className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-[300px] w-[300px] rounded-full opacity-10 blur-[100px]"
            style={{ background: 'radial-gradient(circle, #0d9488 0%, transparent 70%)' }}
        />
        {/* Fine grid overlay */}
        <div
            className="absolute inset-0 opacity-[0.03]"
            style={{
                backgroundImage: `
                    linear-gradient(rgba(255,255,255,0.4) 1px, transparent 1px),
                    linear-gradient(90deg, rgba(255,255,255,0.4) 1px, transparent 1px)
                `,
                backgroundSize: '40px 40px',
            }}
        />
    </div>
);

// ── Avatar component with fallback initials ────────────────────────────────────

const Avatar = ({ src, name }: { src?: string; name: string }) => {
    const [imgError, setImgError] = useState(false);
    const initials = name
        .split(' ')
        .map((w) => w[0])
        .slice(0, 2)
        .join('')
        .toUpperCase();

    if (src && !imgError) {
        return (
            <img
                src={src}
                alt={`${name}'s profile picture`}
                onError={() => setImgError(true)}
                className="h-full w-full object-cover"
            />
        );
    }

    return (
        <span
            className="flex h-full w-full items-center justify-center text-2xl font-bold text-white"
            style={{ background: 'linear-gradient(135deg, #14b8a6, #7c3aed)' }}
            aria-label={initials}
        >
            {initials}
        </span>
    );
};

// ── Role badge ─────────────────────────────────────────────────────────────────

const ROLE_COLORS: Record<string, { bg: string; text: string; border: string }> = {
    teacher:  { bg: 'rgba(20,184,166,0.12)',  text: '#14b8a6', border: 'rgba(20,184,166,0.25)' },
    student:  { bg: 'rgba(124,58,237,0.12)',  text: '#a78bfa', border: 'rgba(124,58,237,0.25)' },
    parent:   { bg: 'rgba(245,158,11,0.12)',  text: '#fbbf24', border: 'rgba(245,158,11,0.25)' },
};

const RoleBadge = ({ role }: { role: string | null }) => {
    if (!role) {
        return (
            <span
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-widest"
                style={{ background: 'rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.6)', border: '1px solid rgba(255,255,255,0.15)' }}
            >
                <ShieldCheck size={11} />
                Pending Role
            </span>
        );
    }
    const colors = ROLE_COLORS[role] ?? ROLE_COLORS.teacher;
    return (
        <span
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-widest"
            style={{ background: colors.bg, color: colors.text, border: `1px solid ${colors.border}` }}
        >
            <ShieldCheck size={11} />
            {role}
        </span>
    );
};

// ── Main page ─────────────────────────────────────────────────────────────────

export default function OAuthDashboard() {
    const { currentUser, supabaseUser, logout, role } = useAuth();
    const navigate = useNavigate();
    const [isSigningOut, setIsSigningOut] = useState(false);

    const displayName  = currentUser?.name ?? supabaseUser?.user_metadata?.full_name ?? 'Friend';
    const email        = currentUser?.email ?? supabaseUser?.email ?? '';
    const avatarUrl    = currentUser?.avatar_url ?? supabaseUser?.user_metadata?.avatar_url ?? '';
    const userRole     = role;
    const dashboardPath = userRole ? `/${userRole}/dashboard` : '/onboarding';

    const handleSignOut = async () => {
        setIsSigningOut(true);
        try {
            await logout();
            navigate('/login', { replace: true });
        } catch {
            setIsSigningOut(false);
        }
    };

    return (
        <div
            className="relative min-h-screen w-full flex flex-col items-center justify-center p-4 overflow-hidden"
            style={{ background: '#0a0514' }}
        >
            <AmbientOrbs />

            {/* ── Top nav bar ──────────────────────────────────────────────── */}
            <nav className="absolute top-0 left-0 right-0 z-20 flex items-center justify-between px-6 py-4 border-b"
                 style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
                <Link to="/" className="flex items-center gap-2.5 opacity-80 hover:opacity-100 transition-opacity">
                    <EloraLogo className="w-7 h-7" />
                    <span className="font-bold text-base tracking-tight text-white">Elora EdTech</span>
                </Link>
                <button
                    id="oauth-signout-nav-btn"
                    onClick={handleSignOut}
                    disabled={isSigningOut}
                    className="flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-all duration-200 disabled:opacity-40"
                    style={{
                        color: 'rgba(255,255,255,0.55)',
                        border: '1px solid rgba(255,255,255,0.08)',
                    }}
                    aria-label="Sign out"
                >
                    <LogOut size={14} />
                    {isSigningOut ? 'Signing out…' : 'Sign out'}
                </button>
            </nav>

            {/* ── Profile card ─────────────────────────────────────────────── */}
            <motion.div
                initial={{ opacity: 0, y: 24, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                className="relative z-10 w-full max-w-[420px]"
            >
                {/* Outer glow ring */}
                <div
                    className="absolute inset-0 rounded-[2rem] blur-xl opacity-20 -z-10"
                    style={{ background: 'linear-gradient(135deg, #14b8a6, #7c3aed)' }}
                />

                {/* Card */}
                <div
                    className="relative rounded-[2rem] p-8 overflow-hidden"
                    style={{
                        background: 'rgba(255,255,255,0.04)',
                        backdropFilter: 'blur(24px)',
                        WebkitBackdropFilter: 'blur(24px)',
                        border: '1px solid rgba(255,255,255,0.09)',
                        boxShadow: '0 32px 80px rgba(0,0,0,0.6), inset 0 1px 0 rgba(255,255,255,0.07)',
                    }}
                >
                    {/* Subtle inner gradient top-edge highlight */}
                    <div
                        className="absolute top-0 left-8 right-8 h-px"
                        style={{ background: 'linear-gradient(90deg, transparent, rgba(20,184,166,0.4), transparent)' }}
                        aria-hidden="true"
                    />

                    {/* ── Verified badge ── */}
                    <div className="flex justify-center mb-6">
                        <motion.div
                            initial={{ scale: 0, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            transition={{ delay: 0.25, type: 'spring', stiffness: 260, damping: 20 }}
                            className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold"
                            style={{
                                background: 'rgba(20,184,166,0.12)',
                                color: '#14b8a6',
                                border: '1px solid rgba(20,184,166,0.25)',
                            }}
                        >
                            <Sparkles size={11} />
                            Signed in with Google
                        </motion.div>
                    </div>

                    {/* ── Avatar ── */}
                    <div className="flex justify-center mb-5">
                        <motion.div
                            initial={{ scale: 0.7, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            transition={{ delay: 0.1, type: 'spring', stiffness: 220, damping: 22 }}
                            className="relative"
                        >
                            <div
                                className="h-[88px] w-[88px] rounded-full overflow-hidden"
                                style={{ boxShadow: '0 0 0 2px rgba(20,184,166,0.35), 0 8px 32px rgba(0,0,0,0.4)' }}
                            >
                                <Avatar src={avatarUrl} name={displayName} />
                            </div>
                            {/* Role badge pinned to avatar bottom-right */}
                            <div className="absolute -bottom-1 -right-1">
                                <div
                                    className="h-6 w-6 rounded-full flex items-center justify-center text-xs"
                                    style={{
                                        background: 'rgba(20,184,166,0.9)',
                                        boxShadow: '0 2px 8px rgba(20,184,166,0.4)',
                                    }}
                                    aria-hidden="true"
                                >
                                    ✓
                                </div>
                            </div>
                        </motion.div>
                    </div>

                    {/* ── Name & role ── */}
                    <div className="text-center mb-6">
                        <h1
                            className="text-2xl font-bold tracking-tight mb-1"
                            style={{ color: 'rgba(255,255,255,0.95)' }}
                        >
                            {displayName}
                        </h1>
                        <div className="flex justify-center">
                            <RoleBadge role={userRole} />
                        </div>
                    </div>

                    {/* ── Info rows ── */}
                    <div
                        className="space-y-2.5 rounded-xl p-4 mb-6"
                        style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.06)' }}
                    >
                        {/* Email */}
                        {email && (
                            <div className="flex items-center gap-3">
                                <div
                                    className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg"
                                    style={{ background: 'rgba(20,184,166,0.1)', color: '#14b8a6' }}
                                >
                                    <Mail size={14} />
                                </div>
                                <div className="min-w-0">
                                    <p className="text-[11px] uppercase tracking-wider font-medium mb-0.5"
                                       style={{ color: 'rgba(255,255,255,0.35)' }}>Email</p>
                                    <p className="text-sm font-medium truncate"
                                       style={{ color: 'rgba(255,255,255,0.82)' }}>{email}</p>
                                </div>
                            </div>
                        )}

                        {/* Name */}
                        <div className="flex items-center gap-3">
                            <div
                                className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg"
                                style={{ background: 'rgba(124,58,237,0.12)', color: '#a78bfa' }}
                            >
                                <User size={14} />
                            </div>
                            <div className="min-w-0">
                                <p className="text-[11px] uppercase tracking-wider font-medium mb-0.5"
                                   style={{ color: 'rgba(255,255,255,0.35)' }}>Full name</p>
                                <p className="text-sm font-medium truncate"
                                   style={{ color: 'rgba(255,255,255,0.82)' }}>{displayName}</p>
                            </div>
                        </div>
                    </div>

                    {/* ── CTAs ── */}
                    <div className="space-y-3">
                        {/* Primary: Go to workspace */}
                        <motion.a
                            href={dashboardPath}
                            id="oauth-go-to-workspace-btn"
                            className="group flex w-full items-center justify-center gap-2.5 rounded-xl px-5 py-3.5 text-sm font-semibold transition-all duration-200 hover:-translate-y-px hover:shadow-lg active:translate-y-0"
                            style={{
                                background: 'linear-gradient(135deg, #14b8a6, #0d9488)',
                                color: 'white',
                                boxShadow: '0 4px 24px rgba(20,184,166,0.3)',
                            }}
                            whileHover={{ scale: 1.01 }}
                            whileTap={{ scale: 0.98 }}
                        >
                            Go to my workspace
                            <ArrowRight size={16} className="transition-transform duration-200 group-hover:translate-x-0.5" />
                        </motion.a>

                        {/* Secondary: Sign out */}
                        <button
                            id="oauth-signout-card-btn"
                            onClick={handleSignOut}
                            disabled={isSigningOut}
                            className="flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-medium transition-all duration-200 hover:-translate-y-px disabled:opacity-40 disabled:hover:translate-y-0"
                            style={{
                                color: 'rgba(255,255,255,0.5)',
                                border: '1px solid rgba(255,255,255,0.08)',
                                background: 'transparent',
                            }}
                        >
                            <LogOut size={14} />
                            {isSigningOut ? 'Signing out…' : 'Sign out'}
                        </button>
                    </div>

                    {/* Bottom inner-edge highlight */}
                    <div
                        className="absolute bottom-0 left-8 right-8 h-px"
                        style={{ background: 'linear-gradient(90deg, transparent, rgba(124,58,237,0.3), transparent)' }}
                        aria-hidden="true"
                    />
                </div>
            </motion.div>

            {/* ── Footer note ──────────────────────────────────────────────── */}
            <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.6, duration: 0.4 }}
                className="relative z-10 mt-8 text-xs text-center"
                style={{ color: 'rgba(255,255,255,0.2)' }}
            >
                Authenticated via Google OAuth · Elora EdTech
            </motion.p>
        </div>
    );
}
