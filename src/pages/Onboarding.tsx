// src/pages/Onboarding.tsx
// ─────────────────────────────────────────────────────────────────────────────
// Onboarding role selection screen for Google OAuth & new users.
// Tines / Linear inspired dark glassmorphic design:
// Deep dark purple (#0a0514), teal accents (#14b8a6), rich glowing cards.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
    GraduationCap,
    BookOpen,
    Shield,
    Sparkles,
    ArrowRight,
    CheckCircle2,
    LogOut,
    Bot,
    Gamepad2,
    HeartHandshake,
    Layers,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth, UserRole } from '../auth/AuthContext';
import { EloraLogo } from '../components/EloraLogo';

// ── Ambient Background with Animated Glows & Grid ────────────────────────────

const AmbientBackdrop = () => (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {/* Top-left deep teal orb */}
        <div
            className="absolute -top-40 -left-40 h-[500px] w-[500px] rounded-full opacity-25 blur-[140px]"
            style={{ background: 'radial-gradient(circle, #14b8a6 0%, transparent 70%)' }}
        />
        {/* Bottom-right amethyst purple orb */}
        <div
            className="absolute -bottom-40 -right-40 h-[600px] w-[600px] rounded-full opacity-30 blur-[160px]"
            style={{ background: 'radial-gradient(circle, #7c3aed 0%, transparent 70%)' }}
        />
        {/* Centre subtle pulse */}
        <div
            className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-[350px] w-[350px] rounded-full opacity-15 blur-[120px]"
            style={{ background: 'radial-gradient(circle, #0d9488 0%, transparent 70%)' }}
        />
        {/* Fine architectural grid */}
        <div
            className="absolute inset-0 opacity-[0.04]"
            style={{
                backgroundImage: `
                    linear-gradient(rgba(255,255,255,0.3) 1px, transparent 1px),
                    linear-gradient(90deg, rgba(255,255,255,0.3) 1px, transparent 1px)
                `,
                backgroundSize: '48px 48px',
            }}
        />
    </div>
);

// ── Role Metadata ─────────────────────────────────────────────────────────────

interface RoleOption {
    id: UserRole;
    title: string;
    tagline: string;
    description: string;
    icon: React.ComponentType<{ className?: string }>;
    accentColor: string;
    accentBg: string;
    accentBorder: string;
    badge: string;
    features: string[];
}

const ROLES: RoleOption[] = [
    {
        id: 'teacher',
        title: 'Teacher',
        tagline: 'Educator & Mentor',
        description: 'Design interactive curriculum, launch AI-powered assignment studios, and track student growth with cognitive telemetry.',
        icon: GraduationCap,
        accentColor: '#14b8a6', // Teal
        accentBg: 'rgba(20, 184, 166, 0.12)',
        accentBorder: 'rgba(20, 184, 166, 0.3)',
        badge: 'EDUCATOR WORKSPACE',
        features: [
            'Interactive Studio & Arcade Creator',
            'AI Copilot for Unit & Lesson Planning',
            'Cognitive Gap Analysis & Telemetry',
        ],
    },
    {
        id: 'student',
        title: 'Student',
        tagline: 'Learner & Explorer',
        description: 'Conquer gamified learning missions, ask Socratic AI for hints without spoilers, and level up your mastery with instant feedback.',
        icon: BookOpen,
        accentColor: '#a78bfa', // Amethyst / Violet
        accentBg: 'rgba(167, 139, 250, 0.12)',
        accentBorder: 'rgba(167, 139, 250, 0.3)',
        badge: 'STUDENT PORTAL',
        features: [
            'Playable Arcade Missions & Quizzes',
            'Socratic AI Tutor with Step-by-Step Hints',
            'Skill Masteries & Achievement XP',
        ],
    },
    {
        id: 'parent',
        title: 'Parent',
        tagline: 'Supporter & Advocate',
        description: 'Get transparent summaries of your child’s progress, actionable learning strategies for home, and prep for parent-teacher conferences.',
        icon: Shield,
        accentColor: '#fbbf24', // Amber / Gold
        accentBg: 'rgba(251, 191, 36, 0.12)',
        accentBorder: 'rgba(251, 191, 36, 0.3)',
        badge: 'FAMILY INSIGHTS',
        features: [
            'Plain-Language Academic Summaries',
            'Conference Prep & Conversation Starters',
            'Curated Home Practice Recommendations',
        ],
    },
];

export default function Onboarding() {
    const { currentUser, supabaseUser, setRole, logout } = useAuth();
    const navigate = useNavigate();
    const [submittingRole, setSubmittingRole] = useState<UserRole | null>(null);
    const [hoveredRole, setHoveredRole] = useState<UserRole | null>(null);

    const userName = currentUser?.name || supabaseUser?.user_metadata?.full_name || 'there';
    const userEmail = currentUser?.email || supabaseUser?.email;

    const handleRoleSelection = async (selectedRole: UserRole) => {
        if (submittingRole) return;
        setSubmittingRole(selectedRole);

        try {
            await setRole(selectedRole);
            toast.success(`Role set to ${selectedRole.charAt(0).toUpperCase() + selectedRole.slice(1)}! Redirecting...`, {
                icon: '✨',
                style: {
                    background: '#0e081c',
                    color: '#ffffff',
                    border: '1px solid rgba(20, 184, 166, 0.3)',
                },
            });

            // Smooth redirect handoff
            setTimeout(() => {
                navigate(`/${selectedRole}/dashboard`, { replace: true });
            }, 600);
        } catch (err: any) {
            console.error('[Onboarding] Error setting role:', err);
            toast.error(err.message || 'Failed to assign role. Please try again.');
            setSubmittingRole(null);
        }
    };

    const handleSignOut = async () => {
        try {
            await logout();
            navigate('/login', { replace: true });
        } catch (err) {
            console.error('[Onboarding] Logout error:', err);
        }
    };

    return (
        <div
            className="relative min-h-screen w-full flex flex-col items-center justify-between p-6 md:p-12 overflow-x-hidden selection:bg-teal-500/30 selection:text-teal-200"
            style={{ background: '#0a0514' }}
        >
            <AmbientBackdrop />

            {/* ── Top Navigation / Brand Header ───────────────────────────────── */}
            <header className="w-full max-w-6xl flex items-center justify-between z-20 pb-4">
                <div className="flex items-center gap-3">
                    <EloraLogo className="w-8 h-8" />
                    <span className="font-bold text-lg tracking-tight text-white flex items-center gap-1.5">
                        Elora <span className="text-teal-400 font-normal text-sm">Onboarding</span>
                    </span>
                </div>

                <div className="flex items-center gap-4">
                    {userEmail && (
                        <div className="hidden sm:flex flex-col text-right">
                            <span className="text-xs font-medium text-white/90 truncate max-w-[200px]">
                                {userName}
                            </span>
                            <span className="text-[11px] font-mono text-white/40 truncate max-w-[200px]">
                                {userEmail}
                            </span>
                        </div>
                    )}
                    <button
                        onClick={handleSignOut}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white/60 hover:text-white bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] transition-all duration-200"
                    >
                        <LogOut size={13} />
                        <span>Sign out</span>
                    </button>
                </div>
            </header>

            {/* ── Main Content Container ──────────────────────────────────────── */}
            <main className="w-full max-w-6xl my-auto py-8 z-10 flex flex-col items-center">
                {/* Intro Heading */}
                <motion.div
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.5, ease: 'easeOut' }}
                    className="text-center max-w-2xl mb-12"
                >
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-teal-500/10 border border-teal-500/25 text-teal-400 text-xs font-semibold uppercase tracking-wider mb-4 shadow-[0_0_20px_rgba(20,184,166,0.15)]">
                        <Sparkles size={12} className="animate-pulse" />
                        <span>Account Setup</span>
                    </div>

                    <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white mb-4">
                        Welcome, <span className="bg-gradient-to-r from-teal-400 via-purple-300 to-indigo-300 bg-clip-text text-transparent">{userName}</span>
                    </h1>
                    <p className="text-base sm:text-lg text-white/60 leading-relaxed">
                        Select your primary role to configure your personalized AI copilots, workspaces, and dashboards.
                    </p>
                </motion.div>

                {/* 3-Column Glassmorphic Role Grid */}
                <div className="w-full grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
                    {ROLES.map((role, idx) => {
                        const Icon = role.icon;
                        const isSubmitting = submittingRole === role.id;
                        const isDisabled = submittingRole !== null;
                        const isHovered = hoveredRole === role.id;

                        return (
                            <motion.button
                                key={role.id}
                                id={`role-card-${role.id}`}
                                onClick={() => handleRoleSelection(role.id)}
                                onMouseEnter={() => setHoveredRole(role.id)}
                                onMouseLeave={() => setHoveredRole(null)}
                                disabled={isDisabled}
                                initial={{ opacity: 0, y: 24 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.45, delay: idx * 0.1, ease: 'easeOut' }}
                                whileHover={{ y: -4, scale: 1.01 }}
                                whileTap={{ scale: 0.98 }}
                                className={`group relative text-left rounded-3xl p-8 transition-all duration-300 flex flex-col justify-between overflow-hidden border ${
                                    isHovered
                                        ? 'border-teal-500/50 bg-teal-950/10 shadow-[0_20px_50px_rgba(20,184,166,0.15)]'
                                        : 'border-purple-500/20 bg-purple-900/10 hover:border-teal-500/40 hover:bg-purple-900/20 shadow-2xl'
                                }`}
                                style={{
                                    backdropFilter: 'blur(20px)',
                                    WebkitBackdropFilter: 'blur(20px)',
                                }}
                            >
                                {/* Subtle top edge highlight */}
                                <div
                                    className="absolute top-0 left-6 right-6 h-px transition-opacity duration-300"
                                    style={{
                                        background: `linear-gradient(90deg, transparent, ${role.accentColor}80, transparent)`,
                                        opacity: isHovered ? 1 : 0.4,
                                    }}
                                    aria-hidden="true"
                                />

                                <div>
                                    {/* Role Badge & Icon Header */}
                                    <div className="flex items-center justify-between mb-6">
                                        <div
                                            className="w-14 h-14 rounded-2xl flex items-center justify-center border transition-transform duration-300 group-hover:scale-110"
                                            style={{
                                                background: role.accentBg,
                                                borderColor: role.accentBorder,
                                                color: role.accentColor,
                                            }}
                                        >
                                            <Icon className="w-7 h-7" />
                                        </div>
                                        <span
                                            className="text-[10px] font-bold uppercase tracking-widest px-3 py-1 rounded-full border font-mono"
                                            style={{
                                                background: 'rgba(255, 255, 255, 0.03)',
                                                borderColor: 'rgba(255, 255, 255, 0.1)',
                                                color: 'rgba(255, 255, 255, 0.6)',
                                            }}
                                        >
                                            {role.badge}
                                        </span>
                                    </div>

                                    {/* Title & Tagline */}
                                    <h2 className="text-2xl font-bold text-white mb-1 tracking-tight flex items-center gap-2">
                                        {role.title}
                                    </h2>
                                    <p
                                        className="text-xs font-semibold tracking-wide uppercase mb-4"
                                        style={{ color: role.accentColor }}
                                    >
                                        {role.tagline}
                                    </p>

                                    {/* Description */}
                                    <p className="text-sm text-white/70 leading-relaxed mb-6">
                                        {role.description}
                                    </p>

                                    {/* Feature Pills */}
                                    <div className="space-y-2.5 mb-8 pt-4 border-t border-white/[0.06]">
                                        {role.features.map((feature, fIdx) => (
                                            <div key={fIdx} className="flex items-start gap-2.5 text-xs text-white/80">
                                                <CheckCircle2
                                                    size={14}
                                                    className="mt-0.5 shrink-0"
                                                    style={{ color: role.accentColor }}
                                                />
                                                <span>{feature}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                {/* Call to action button footer */}
                                <div className="pt-4 border-t border-white/[0.06] w-full">
                                    <div
                                        className={`w-full py-3.5 px-5 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-all duration-300 ${
                                            isHovered
                                                ? 'bg-teal-500 text-neutral-950 shadow-[0_4px_20px_rgba(20,184,166,0.4)]'
                                                : 'bg-white/10 text-white group-hover:bg-teal-500 group-hover:text-neutral-950'
                                        }`}
                                    >
                                        {isSubmitting ? (
                                            <div className="flex items-center gap-2">
                                                <div className="w-4 h-4 rounded-full border-2 border-neutral-950 border-t-transparent animate-spin" />
                                                <span>Configuring workspace...</span>
                                            </div>
                                        ) : (
                                            <>
                                                <span>Continue as {role.title}</span>
                                                <ArrowRight
                                                    size={16}
                                                    className="transition-transform duration-200 group-hover:translate-x-1"
                                                />
                                            </>
                                        )}
                                    </div>
                                </div>
                            </motion.button>
                        );
                    })}
                </div>
            </main>

            {/* ── Submitting Global Overlay ───────────────────────────────────── */}
            <AnimatePresence>
                {submittingRole && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 flex items-center justify-center backdrop-blur-md"
                        style={{ background: 'rgba(10, 5, 20, 0.85)' }}
                    >
                        <div className="flex flex-col items-center gap-4 p-8 rounded-3xl bg-white/[0.04] border border-teal-500/30 shadow-2xl">
                            <div
                                className="w-12 h-12 rounded-full border-2 border-transparent animate-spin"
                                style={{
                                    borderTopColor: '#14b8a6',
                                    borderRightColor: 'rgba(20, 184, 166, 0.2)',
                                }}
                                aria-hidden="true"
                            />
                            <div className="text-center">
                                <h3 className="text-base font-bold text-white mb-1">
                                    Setting up your {submittingRole} workspace
                                </h3>
                                <p className="text-xs text-teal-400/80 font-mono tracking-wider uppercase">
                                    Syncing permissions with Socratic engines...
                                </p>
                            </div>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* ── Footer ──────────────────────────────────────────────────────── */}
            <footer className="w-full max-w-6xl flex items-center justify-between text-xs text-white/40 pt-4 z-10">
                <span>© 2026 Elora EdTech. All rights reserved.</span>
                <span className="font-mono text-[11px]">Role-scoped permissions active</span>
            </footer>
        </div>
    );
}
