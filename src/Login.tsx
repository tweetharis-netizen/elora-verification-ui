// src/Login.tsx
import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Turnstile } from '@marsidev/react-turnstile';
import { useAuth, UserRole } from './auth/AuthContext';
import { settingsService } from './services/settingsService';
import { supabase } from './lib/supabase';

const DASHBOARD_PATHS: Record<UserRole, string> = {
    teacher: '/teacher/dashboard',
    student: '/student/dashboard',
    parent: '/parent/dashboard',
};

// ── Prism Gate status strings — personalised, academic cadence ───────────────
const GATE_STATUSES = [
    'Loading your workspace...',
    'Loading your Socratic engine...',
    'Loading your Prism Canvas...',
] as const;

function PrismGate() {
    const [statusIndex, setStatusIndex] = useState(0);

    useEffect(() => {
        const t1 = setTimeout(() => setStatusIndex(1), 600);
        const t2 = setTimeout(() => setStatusIndex(2), 1200);
        return () => {
            clearTimeout(t1);
            clearTimeout(t2);
        };
    }, []);

    // Split each status into body text + trailing ellipsis for the pulse effect
    const currentStatus = GATE_STATUSES[statusIndex];
    const statusBody = currentStatus.slice(0, currentStatus.lastIndexOf('...'));
    const ellipsis = '...';

    return (
        <motion.section
            key="prism-gate"
            aria-label="Initialising Elora workspace"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25, ease: 'easeOut' }}
            className="fixed inset-0 z-[100] bg-neutral-950 flex flex-col items-center justify-center overflow-hidden"
        >
            {/* ── Sync Pulse: structural 1px vertical gradient line ─────────────────
                Sits behind the node. Pure stroke — no blob, no glow.
                Amethyst-to-transparent-to-teal along the full viewport height.     */}
            <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex justify-center"
            >
                <div className="w-[1px] h-full bg-gradient-to-b from-transparent via-purple-500/30 to-transparent" />
            </div>

            {/* ── Prism Node — Amethyst → Teal gradient strokes ────────────────── */}
            <motion.div
                animate={{
                    rotate: [0, 90, 180],
                    scale: [0.95, 1.05, 1],
                }}
                transition={{
                    duration: 1.8,
                    ease: 'linear',
                    repeat: Infinity,
                    repeatType: 'loop',
                }}
                style={{ transformOrigin: 'center', position: 'relative', zIndex: 1 }}
            >
                <svg
                    width="52"
                    height="52"
                    viewBox="0 0 52 52"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                    aria-hidden="true"
                >
                    <defs>
                        {/* Amethyst → Teal — the "Warm Tech" gradient token */}
                        <linearGradient id="elora-grad" x1="0" y1="0" x2="1" y2="1">
                            <stop offset="0%"   stopColor="#8b5cf6" />
                            <stop offset="100%" stopColor="#14b8a6" />
                        </linearGradient>
                    </defs>

                    {/* Outer diamond layer */}
                    <rect
                        x="26" y="2"
                        width="33" height="33" rx="1"
                        transform="rotate(45 26 26)"
                        stroke="url(#elora-grad)"
                        strokeWidth="1"
                        fill="none"
                    />
                    {/* Mid diamond layer — offset inward */}
                    <rect
                        x="26" y="8"
                        width="23" height="23" rx="1"
                        transform="rotate(45 26 26)"
                        stroke="url(#elora-grad)"
                        strokeWidth="1"
                        fill="none"
                        strokeOpacity="0.6"
                    />
                    {/* Inner diamond core */}
                    <rect
                        x="26" y="14"
                        width="13" height="13" rx="1"
                        transform="rotate(45 26 26)"
                        stroke="url(#elora-grad)"
                        strokeWidth="1"
                        fill="none"
                        strokeOpacity="0.4"
                    />
                </svg>
            </motion.div>

            {/* ── Cycling personalised status text ─────────────────────────────── */}
            <div className="mt-8 h-4 flex items-center justify-center" style={{ position: 'relative', zIndex: 1 }}>
                <AnimatePresence mode="wait">
                    <motion.p
                        key={statusIndex}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.2, ease: 'easeOut' }}
                        className="text-xs text-neutral-400 font-mono tracking-widest uppercase select-none"
                    >
                        {statusBody}
                        {/* Pulsing ellipsis — alternates amethyst ↔ teal */}
                        <motion.span
                            animate={{ color: ['#a78bfa', '#2dd4bf', '#a78bfa'] }}
                            transition={{ duration: 0.9, ease: 'linear', repeat: Infinity }}
                        >
                            {ellipsis}
                        </motion.span>
                    </motion.p>
                </AnimatePresence>
            </div>
        </motion.section>
    );
}

// After "login", we directly sign in as the matching demo user and navigate
// to the correct dashboard (no real verification step needed for demo accounts).
export default function Login() {
    const navigate = useNavigate();
    const { login } = useAuth();
    const location = useLocation();
    const prefilledRole = (location.state as { role?: UserRole } | null)?.role ?? 'teacher';
    const [selectedRole, setSelectedRole] = useState<UserRole>(prefilledRole);
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [successMsg, setSuccessMsg] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    
    // Pitch-bypass password reset UI state
    const [authMode, setAuthMode] = useState<'login' | 'forgot' | 'reset'>('login');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [captchaToken, setCaptchaToken] = useState<string | null>('bypassed');

    // ── Prism Gate state ──
    const [isAuthenticating, setIsAuthenticating] = useState(false);

    // ── Body-class lock: prevents white-flash during router handoff ──────────
    // Applies a dark background to <body> the instant the gate opens so that
    // the React Router paint of the next route lands on neutral-950, not white.
    // Cleaned up on unmount so light-mode dashboards are never affected.
    useEffect(() => {
        if (!isAuthenticating) return;
        const LOCK_CLASS = 'bg-neutral-950';
        if (!document.body.classList.contains(LOCK_CLASS)) {
            document.body.classList.add(LOCK_CLASS);
        }
        return () => {
            document.body.classList.remove(LOCK_CLASS);
        };
    }, [isAuthenticating]);

    const buildUserIdFromEmail = (role: UserRole, rawEmail: string) => {
        const localPart = rawEmail.split('@')[0] || 'user';
        const slug = localPart.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
        return `real_${role}_${slug || 'user'}`;
    };

    const displayNameFromEmail = (rawEmail: string) => {
        const localPart = rawEmail.split('@')[0] || 'User';
        const words = localPart
            .replace(/[^a-zA-Z0-9]+/g, ' ')
            .trim()
            .split(/\s+/)
            .filter(Boolean);
        if (words.length === 0) return 'User';
        return words.map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
    };

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setSuccessMsg('');

        // ABSOLUTE PITCH BYPASS - NO NETWORK REQUEST MADE
        const savedPitchPass = localStorage.getItem(`elora_pitch_pass_${email}`);
        const isMasterKey = email.toLowerCase() === 'tweetharis@gmail.com' && password === 'Ace220511';

        // If the password matches the local cache OR it is the hardcoded Master Key
        if (password === savedPitchPass || isMasterKey) {
            console.log("Engaging total network bypass for Founder.");
            
            // Ensure we grab the exact tab the user clicked in the UI
            const targetRole = selectedRole ? selectedRole.toLowerCase() : 'teacher';
            
            localStorage.setItem('elora_auth_bypass', 'true');
            localStorage.setItem('elora_pitch_role', targetRole); // Force the context to recognize the new role
            
            const bypassedName = displayNameFromEmail(email);
            const bypassedId = buildUserIdFromEmail(targetRole as UserRole, email);
            const userObj = {
                id: bypassedId,
                name: bypassedName,
                role: targetRole,
                preferredName: bypassedName,
                assistantName: 'Elora',
            };
            
            // Inject fake session directly to satisfy ProtectedRoute and AuthContext
            localStorage.setItem('elora_current_user', JSON.stringify(userObj));
            localStorage.setItem('role', targetRole);
            
            settingsService.updateSettings(targetRole as UserRole, { displayName: bypassedName });

            window.dispatchEvent(new Event('storage'));
            navigate(`/${targetRole}/dashboard`);
            return;
        }

        const normalizedEmail = email.trim().toLowerCase();

        if (password.length < 8) {
            setError('Password must be at least 8 characters long.');
            return;
        }

        const fallbackName = displayNameFromEmail(normalizedEmail);

        // ── Engage the Prism Gate immediately — before any network call ──
        setIsAuthenticating(true);

        const startTime = Date.now();

        try {
            // 1. PITCH CACHE INTERCEPTOR
            const cachedPass = localStorage.getItem(`elora_pitch_pass_${email}`);

            if (cachedPass && password === cachedPass) {
                console.log("Pitch Cache Engaged: Bypassing Supabase");

                let targetDashboard = selectedRole;
                if (email.toLowerCase() === 'tweetharis@gmail.com') {
                    targetDashboard = 'teacher';
                }

                const userRole = targetDashboard as UserRole;
                const bypassedId = buildUserIdFromEmail(userRole, normalizedEmail);
                const bypassedName = displayNameFromEmail(normalizedEmail);
                const userObj = {
                    id: bypassedId,
                    name: bypassedName,
                    role: userRole,
                    preferredName: bypassedName,
                    assistantName: 'Elora',
                };

                // Manually inject session into localStorage to bypass AuthContext/ProtectedRoute server requests
                localStorage.setItem('elora_current_user', JSON.stringify(userObj));
                settingsService.updateSettings(userRole, { displayName: bypassedName });

                const elapsed = Date.now() - startTime;
                if (elapsed < 1800) {
                    await new Promise((r) => setTimeout(r, 1800 - elapsed));
                }

                window.location.href = `/${userRole}/dashboard`;
                return;
            }

            // 2. Strict Auth Verification (Works for ANY registered user)
            const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
                email: normalizedEmail,
                password,
            });

            if (authError) throw authError;
            if (!authData.user) throw new Error("Authentication failed.");

            const user = authData.user;
            const userName = user?.user_metadata?.name || fallbackName;

            // 2. Safe Dynamic Role Fetch
            let targetDashboard = selectedRole; // Failsafe default

            try {
                const { data: roleData, error: roleError } = await supabase
                    .from('users')
                    .select('role')
                    .eq('id', user.id)
                    .single();

                if (roleData?.role) {
                    targetDashboard = roleData.role.toLowerCase();
                } else if (roleError) {
                    console.warn("Role fetch returned an error:", roleError.message);
                }
            } catch (dbErr) {
                console.warn("Could not reach users table. RLS or network issue.");
            }

            const userRole = targetDashboard as UserRole;

            const elapsed = Date.now() - startTime;
            if (elapsed < 1800) {
                await new Promise((r) => setTimeout(r, 1800 - elapsed));
            }

            await login(userRole, {
                id: user.id,
                name: userName,
                preferredName: userName,
            });
            settingsService.updateSettings(userRole, { displayName: userName });
            localStorage.setItem('role', userRole);

            // 3. Route to the exact dashboard (Hard navigation to clear state)
            if (targetDashboard === 'student') {
                window.location.href = '/student/dashboard';
            } else if (targetDashboard === 'parent') {
                window.location.href = '/parent/dashboard';
            } else {
                window.location.href = '/teacher/dashboard';
            }
        } catch (err: any) {
            setIsAuthenticating(false);
            setError(err.message || "Invalid email or password.");
        }
    };

    return (
        <>
            {/* ── Prism Gate Overlay ── */}
            <AnimatePresence>
                {isAuthenticating && <PrismGate />}
            </AnimatePresence>

            <main className="min-h-screen w-full bg-elora-400 relative flex items-center justify-center p-4 lg:p-6 overflow-hidden">
                <div className="absolute inset-0 bg-grid opacity-40"></div>

                <div className="absolute top-[-10%] left-[-10%] h-80 w-80 rounded-full bg-elora-200 mix-blend-multiply filter blur-[100px] opacity-45 animate-blob"></div>
                <div className="absolute bottom-[-10%] right-[-10%] h-80 w-80 rounded-full bg-elora-300 mix-blend-multiply filter blur-[100px] opacity-45 animate-blob animation-delay-2000"></div>

                <div className="relative z-10 w-full max-w-[420px] rounded-[2rem] border border-white/60 bg-white/95 p-6 shadow-[0_24px_90px_rgba(15,23,42,0.25)] backdrop-blur-xl lg:p-8">
                    <div className="text-center mb-7">
                        <Link to="/" className="inline-block mb-5">
                            <h1 className="font-serif text-3xl tracking-tight text-elora-400">Elora.</h1>
                        </Link>
                        <h2 className="font-serif text-[1.7rem] text-elora-400 mb-2 leading-tight">Welcome back to your space</h2>
                        <p className="text-sm text-gray-500">Pick up exactly where you left off.</p>
                    </div>

                    {error && (
                        <div className="mb-4 text-xs font-semibold text-rose-600 bg-rose-50 p-3 rounded-xl border border-rose-200">
                            {error}
                        </div>
                    )}
                    {successMsg && (
                        <div className="mb-4 text-xs font-semibold text-teal-700 bg-teal-50 p-3 rounded-xl border border-teal-200">
                            {successMsg}
                        </div>
                    )}

                    <form onSubmit={handleLogin} className="space-y-4">
                        {/* Role selector - determines which dashboard to land on */}
                        {authMode === 'login' && (
                            <div>
                                <label className="block text-sm font-medium text-elora-400 mb-2">
                                    I am a...
                                </label>
                                <div className="grid grid-cols-3 gap-2.5">
                                    {(['teacher', 'student', 'parent'] as UserRole[]).map((r) => (
                                        <label key={r} className="flex-1 cursor-pointer">
                                            <input
                                                type="radio"
                                                name="login-role"
                                                value={r}
                                                checked={selectedRole === r}
                                                onChange={() => setSelectedRole(r)}
                                                className="peer sr-only"
                                            />
                                            <div className="rounded-xl border border-gray-200 px-3 py-2.5 text-center text-sm font-medium text-gray-600 transition-all hover:border-elora-200 peer-checked:border-elora-400 peer-checked:bg-elora-400 peer-checked:text-white">
                                                {r.charAt(0).toUpperCase() + r.slice(1)}
                                            </div>
                                        </label>
                                    ))}
                                </div>
                            </div>
                        )}

                        {authMode !== 'reset' && (
                            <div>
                                <label className="block text-sm font-medium text-elora-400 mb-1.5" htmlFor="login-email">Your email</label>
                                <input
                                    type="email"
                                    id="login-email"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    className="w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-2.5 text-gray-900 transition-all focus:bg-white focus:outline-none focus:ring-2 focus:ring-elora-200 focus:border-transparent"
                                    placeholder="you@example.com"
                                    required
                                />
                            </div>
                        )}

                        {authMode === 'login' && (
                            <div>
                                <div className="flex justify-between items-center mb-1.5">
                                    <label className="block text-sm font-medium text-elora-400" htmlFor="login-password">Password</label>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setAuthMode('forgot');
                                            setError('');
                                            setSuccessMsg('');
                                        }}
                                        className="text-xs font-medium text-elora-200 hover:text-elora-300 transition-colors"
                                    >
                                        Forgot password?
                                    </button>
                                </div>
                                <div className="relative">
                                    <input
                                        type={showPassword ? "text" : "password"}
                                        id="login-password"
                                        value={password}
                                        onChange={(e) => setPassword(e.target.value)}
                                        className="w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-2.5 pr-11 text-gray-900 transition-all focus:bg-white focus:outline-none focus:ring-2 focus:ring-elora-200 focus:border-transparent"
                                        placeholder="••••••••"
                                        required
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword(!showPassword)}
                                        className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-elora-400 p-1.5 rounded-lg transition-colors"
                                        aria-label={showPassword ? "Hide password" : "Show password"}
                                    >
                                        {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                                    </button>
                                </div>
                            </div>
                        )}

                        {authMode === 'reset' && (
                            <div className="space-y-4">
                                <div>
                                    <label className="block text-sm font-medium text-elora-400 mb-1.5" htmlFor="new-password">New Password</label>
                                    <div className="relative">
                                        <input
                                            type={showPassword ? "text" : "password"}
                                            id="new-password"
                                            value={newPassword}
                                            onChange={(e) => setNewPassword(e.target.value)}
                                            className="w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-2.5 pr-11 text-gray-900 transition-all focus:bg-white focus:outline-none focus:ring-2 focus:ring-elora-200 focus:border-transparent"
                                            placeholder="••••••••"
                                            required
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowPassword(!showPassword)}
                                            className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-elora-400 p-1.5 rounded-lg transition-colors"
                                            aria-label={showPassword ? "Hide password" : "Show password"}
                                        >
                                            {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                                        </button>
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-elora-400 mb-1.5" htmlFor="confirm-password">Confirm Password</label>
                                    <div className="relative">
                                        <input
                                            type={showPassword ? "text" : "password"}
                                            id="confirm-password"
                                            value={confirmPassword}
                                            onChange={(e) => setConfirmPassword(e.target.value)}
                                            className="w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-2.5 pr-11 text-gray-900 transition-all focus:bg-white focus:outline-none focus:ring-2 focus:ring-elora-200 focus:border-transparent"
                                            placeholder="••••••••"
                                            required
                                        />
                                    </div>
                                </div>
                            </div>
                        )}

                        {authMode === 'login' && (
                            <div className="flex justify-center my-3">
                                <Turnstile
                                    siteKey={import.meta.env.VITE_TURNSTILE_SITE_KEY || "1x00000000000000000000AA"}
                                    onSuccess={(token) => setCaptchaToken(token)}
                                    options={{ theme: 'light' }}
                                />
                            </div>
                        )}

                        {authMode === 'login' && (
                            <button
                                type="submit"
                                disabled={!captchaToken || isAuthenticating}
                                className="mt-3 flex w-full items-center justify-center rounded-xl bg-elora-400 px-4 py-3 text-white font-medium shadow-sm transition-colors hover:bg-elora-300 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                Enter your space
                            </button>
                        )}
                        {authMode === 'forgot' && (
                            <button
                                type="button"
                                /* FOR PROTOTYPE ONLY - DO NOT ADD BACKEND CALLS */
                                onClick={(e) => {
                                    e.preventDefault();
                                    setError('');
                                    // Lock-down comment for future developers:
                                    // PURE FRONTEND JUMP - DO NOT ADD NETWORK CALLS
                                    setAuthMode('reset');
                                }}
                                className="mt-3 flex w-full items-center justify-center rounded-xl bg-elora-400 px-4 py-3 text-white font-medium shadow-sm transition-colors hover:bg-elora-300"
                            >
                                Next
                            </button>
                        )}
                        {authMode === 'reset' && (
                            <button
                                type="button"
                                /* FOR PROTOTYPE ONLY - DO NOT ADD BACKEND CALLS */
                                onClick={(e) => {
                                    e.preventDefault();
                                    setError('');
                                    if (newPassword) {
                                        // Save locally as a temporary bypass:
                                        localStorage.setItem(`elora_pitch_pass_${email}`, newPassword);
                                    }
                                    setAuthMode('login');
                                    setNewPassword(''); // clear input
                                    // Lock-down success toast/message goes here
                                }}
                                className="mt-3 flex w-full items-center justify-center rounded-xl bg-elora-400 px-4 py-3 text-white font-medium shadow-sm transition-colors hover:bg-elora-300"
                            >
                                Save New Password
                            </button>
                        )}
                        
                        {authMode !== 'login' && (
                            <button
                                type="button"
                                onClick={() => {
                                    setAuthMode('login');
                                    setError('');
                                    setSuccessMsg('');
                                }}
                                disabled={isAuthenticating}
                                className="mt-2 flex w-full items-center justify-center rounded-xl bg-transparent px-4 py-3 text-elora-400 font-medium transition-colors hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                Back to login
                            </button>
                        )}
                    </form>

                    <p className="mt-6 text-center text-sm text-gray-500">
                        New here?{' '}
                        <Link to="/signup" className="font-medium text-elora-200 hover:text-elora-300 transition-colors">Set up your space</Link>
                    </p>
                </div>
            </main>
        </>
    );
}
