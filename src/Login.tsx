// src/Login.tsx
import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth, UserRole } from './auth/AuthContext';
import { settingsService } from './services/settingsService';
import { setAccessToken, API_BASE } from './services/dataService';
import { supabase, isSupabaseConfigured } from './lib/supabase';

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

// ── OTP digit-box component ──────────────────────────────────────────────────
function OtpBoxes({
    value,
    onChange,
    disabled,
}: {
    value: string;
    onChange: (v: string) => void;
    disabled?: boolean;
}) {
    const refs = useRef<(HTMLInputElement | null)[]>([]);
    const digits = Array.from({ length: 6 }, (_, i) => value[i] ?? '');

    const focus = (i: number) => refs.current[i]?.focus();

    const handleChange = (i: number, raw: string) => {
        const digit = raw.replace(/\D/g, '').slice(-1);
        const next = digits.map((d, idx) => (idx === i ? digit : d)).join('');
        onChange(next);
        if (digit && i < 5) focus(i + 1);
    };

    const handleKeyDown = (i: number, e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Backspace') {
            if (digits[i]) {
                const next = digits.map((d, idx) => (idx === i ? '' : d)).join('');
                onChange(next);
            } else if (i > 0) {
                focus(i - 1);
            }
        } else if (e.key === 'ArrowLeft' && i > 0) {
            focus(i - 1);
        } else if (e.key === 'ArrowRight' && i < 5) {
            focus(i + 1);
        }
    };

    const handlePaste = (e: React.ClipboardEvent) => {
        const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
        if (pasted) {
            onChange(pasted.padEnd(6, '').slice(0, 6).replace(/\s/g, ''));
            onChange(pasted);
            focus(Math.min(pasted.length, 5));
        }
        e.preventDefault();
    };

    return (
        <div className="flex gap-2 justify-between" onPaste={handlePaste}>
            {digits.map((d, i) => (
                <input
                    key={i}
                    ref={(el) => { refs.current[i] = el; }}
                    type="text"
                    inputMode="numeric"
                    maxLength={1}
                    value={d}
                    onChange={(e) => handleChange(i, e.target.value)}
                    onKeyDown={(e) => handleKeyDown(i, e)}
                    onFocus={(e) => e.target.select()}
                    disabled={disabled}
                    autoComplete={i === 0 ? 'one-time-code' : 'off'}
                    className="w-full aspect-square rounded-xl border border-gray-200 bg-gray-50 text-center text-xl font-semibold text-elora-400 transition-all focus:bg-white focus:outline-none focus:ring-2 focus:ring-elora-300 focus:border-transparent disabled:opacity-50 caret-transparent"
                    style={{ maxWidth: '3rem' }}
                />
            ))}
        </div>
    );
}

// After "login", we directly sign in as the matching demo user and navigate
// to the correct dashboard (no real verification step needed for demo accounts).
export default function Login() {
    const navigate = useNavigate();
    const { login, googleSignIn, currentUser, isAuthLoading } = useAuth();
    const location = useLocation();
    const loginRouteState = location.state as { role?: UserRole; message?: string; error?: string; email?: string } | null;
    const prefilledRole = loginRouteState?.role ?? 'teacher';
    const [selectedRole, setSelectedRole] = useState<UserRole>(prefilledRole);
    const [email, setEmail] = useState(loginRouteState?.email ?? '');
    const [password, setPassword] = useState('');
    const [error, setError] = useState(loginRouteState?.error ?? '');
    const [successMsg, setSuccessMsg] = useState(loginRouteState?.message ?? '');
    const [showPassword, setShowPassword] = useState(false);

    useEffect(() => {
        if (loginRouteState?.error) {
            setError(loginRouteState.error);
        }
        if (loginRouteState?.message) {
            setSuccessMsg(loginRouteState.message);
        }
    }, [loginRouteState]);

    // Password reset UI state — strict multi-step flow: forgot → otp → reset
    const [authMode, setAuthMode] = useState<'login' | 'forgot' | 'otp' | 'reset'>('login');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [otpCode, setOtpCode] = useState('');
    const [isForgotLoading, setIsForgotLoading] = useState(false);
    const [captchaToken, setCaptchaToken] = useState<string | null>('bypassed');

    // ── Prism Gate state ──
    const [isAuthenticating, setIsAuthenticating] = useState(false);
    // ── Google OAuth loading state ──
    const [isGoogleLoading, setIsGoogleLoading] = useState(false);

    const handleGoogleSignIn = async () => {
        try {
            setIsGoogleLoading(true);
            setError('');
            localStorage.setItem('elora_selected_role', selectedRole);
            sessionStorage.setItem('elora_session_role_selected', 'true');
            await googleSignIn(selectedRole);
            // googleSignIn() triggers a full-page redirect to Google,
            // so the loading state only shows briefly before the redirect.
        } catch (err: any) {
            setIsGoogleLoading(false);
            setError(err.message || 'Google sign-in failed. Please try again.');
        }
    };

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
        
        const normalizedEmail = email.trim().toLowerCase();

        if (password.length < 8) {
            setError('Password must be at least 8 characters long.');
            return;
        }

        const fallbackName = displayNameFromEmail(normalizedEmail);

        // ── Engage the Prism Gate immediately — before any network call ──
        setIsAuthenticating(true);

        const startTime = Date.now();

        // Bulletproof Role Capture: Always trust the UI selector first
        const targetDashboard = selectedRole ? selectedRole.toLowerCase() : 'teacher';
        const userRole = targetDashboard as UserRole;

        // ── ROLE INTENT FENCE ────────────────────────────────────────────────────
        // Seed the user's selected role into storage BEFORE any auth call so that
        // _hydrateFromSupabaseUser (fired by the SIGNED_IN event) finds it via
        // the pendingRole path and updates the DB — preventing the old DB role
        // from silently overwriting the user's selection during hydration.
        sessionStorage.setItem('pending_signup_role', userRole);
        localStorage.setItem('elora_selected_role', userRole);
        // ─────────────────────────────────────────────────────────────────────────

        try {
            // Clean slate: Flush any previous session from storage/client before authenticating as new user
            await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
            if (typeof localStorage !== 'undefined') {
                const toClean: string[] = [];
                for (let i = 0; i < localStorage.length; i++) {
                    const k = localStorage.key(i);
                    if (k && (k.startsWith('sb-') || k.includes('auth-token') || k === 'token' || k === 'auth_token')) {
                        toClean.push(k);
                    }
                }
                toClean.forEach(k => localStorage.removeItem(k));
            }

            let user: any = null;
            let userName = '';
            let supabaseToken: string | null = null;

            // 1. Attempt Supabase Auth Verification if configured
            if (isSupabaseConfigured) {
                try {
                    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
                        email: normalizedEmail,
                        password,
                    });
                    if (!authError && authData?.user && authData?.session) {
                        user = authData.user;
                        supabaseToken = authData.session.access_token || null;
                        const fallbackName = normalizedEmail.split('@')[0];
                        userName = user?.user_metadata?.preferred_name || user?.user_metadata?.name || user?.user_metadata?.full_name || fallbackName;
                    }
                } catch (_) {
                    // Supabase not available or placeholder; fall back to backend auth
                }
            }

            // Clear any lingering pitch bypass state to avoid AuthContext conflicts
            sessionStorage.setItem('elora_session_role_selected', 'true');
            
            if (user) {
                if (supabaseToken) {
                    setAccessToken(supabaseToken);
                }

                // ── AUTHORITATIVE DB ROLE UPDATE (Supabase Auth Path) ─────────────
                // When Supabase auth succeeds the SIGNED_IN event fires and
                // _hydrateFromSupabaseUser() re-reads the DB role via /auth/me.
                // If the DB role differs from userRole, hydration overwrites the
                // selection and ProtectedRoute redirects to the wrong dashboard.
                // Fix: call /auth/login with selectedRole so the backend updates
                // the DB record immediately — same reconciliation the backend-only
                // path already performs via the cleanSelectedRole logic in auth.routes.ts.
                try {
                    const backendLoginRes = await fetch(`${API_BASE}/auth/login`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            email: normalizedEmail,
                            password,
                            selectedRole: userRole,
                        }),
                    });
                    if (backendLoginRes.ok) {
                        const backendData = await backendLoginRes.json();
                        if (backendData?.token) setAccessToken(backendData.token);
                        console.info('[Login] Backend DB role synced for Supabase user', { userId: user.id, role: userRole });
                    } else {
                        console.warn('[Login] Backend role sync returned non-ok, hydration fallback will handle it', { status: backendLoginRes.status });
                    }
                } catch (syncErr) {
                    // Non-fatal: pending_signup_role already seeded above as a fallback
                    console.warn('[Login] Backend role sync failed, relying on pending_signup_role fallback:', syncErr);
                }
                // ─────────────────────────────────────────────────────────────────

                await login(userRole, {
                    id: user.id,
                    name: userName,
                    preferredName: userName,
                    email: user.email || normalizedEmail,
                    roles: [userRole],
                });
                settingsService.updateSettings(userRole, { displayName: userName });
            } else {
                // Ensure Supabase client is cleanly empty so no old session resurrects on reload
                await supabase.auth.signOut({ scope: 'local' }).catch(() => {});

                // 2. Authoritative backend authentication
                const loggedInUser = await login(userRole, {
                    email: normalizedEmail,
                    password,
                });
                if (loggedInUser?.name) {
                    settingsService.updateSettings(userRole, { displayName: loggedInUser.name });
                }

                // CRITICAL: trust the DB role returned by the backend, NOT the UI selection.
                // If a teacher mistakenly picks "Student" in the role picker, the server
                // returns "teacher" and we must redirect them to /teacher/dashboard —
                // otherwise they land on the student dashboard with a teacher JWT and hit
                // 403 Forbidden on every student-only API endpoint.
                if (loggedInUser?.role && loggedInUser.role !== userRole) {
                    console.warn(
                        `[Login] Selected role "${userRole}" does not match DB role "${loggedInUser.role}". ` +
                        `Redirecting to authoritative dashboard.`
                    );
                    localStorage.setItem('role', loggedInUser.role);
                    await new Promise((r) => setTimeout(r, Math.max(0, 1800 - (Date.now() - startTime))));
                    window.location.href = `/${loggedInUser.role}/dashboard`;
                    return;
                }
            }
            // Persist the confirmed role (matches DB for backend users).
            localStorage.setItem('role', userRole);

            // Ensure minimum loading time
            const elapsed = Date.now() - startTime;
            if (elapsed < 1800) {
                await new Promise((r) => setTimeout(r, 1800 - elapsed));
            }

            // 3. Route to the exact dashboard (Hard navigation to clear state)
            window.location.href = `/${targetDashboard}/dashboard`;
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

                        {/* ── Google OAuth Button ── shown only in login mode ────────────────── */}
                        {authMode === 'login' && (
                            <div className="space-y-4">
                                <button
                                    type="button"
                                    id="google-signin-btn"
                                    onClick={handleGoogleSignIn}
                                    disabled={isGoogleLoading || isAuthenticating}
                                    className="group relative flex w-full items-center justify-center gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm font-medium text-gray-700 shadow-sm transition-all duration-200 hover:border-gray-300 hover:bg-gray-50 hover:-translate-y-px hover:shadow-md active:translate-y-0 disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:translate-y-0"
                                    aria-label="Continue with Google"
                                >
                                    {isGoogleLoading ? (
                                        /* Inline teal spinner while redirect is pending */
                                        <svg
                                            className="h-5 w-5 animate-spin"
                                            xmlns="http://www.w3.org/2000/svg"
                                            fill="none"
                                            viewBox="0 0 24 24"
                                            aria-hidden="true"
                                        >
                                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                                        </svg>
                                    ) : (
                                        /* Official Google SVG icon */
                                        <svg
                                            className="h-5 w-5 flex-shrink-0"
                                            xmlns="http://www.w3.org/2000/svg"
                                            viewBox="0 0 488 512"
                                            aria-hidden="true"
                                        >
                                            <path
                                                d="M488 261.8C488 403.3 391.1 504 248 504 110.8 504 0 393.2 0 256S110.8 8 248 8c66.8 0 123 24.5 166.3 64.9l-67.5 64.9C258.5 52.6 94.3 116.6 94.3 256c0 86.5 69.1 156.6 153.7 156.6 98.2 0 135-70.4 140.8-106.9H248v-85.3h236.1c2.3 12.7 3.9 24.9 3.9 41.4z"
                                                fill="#4285F4"
                                            />
                                        </svg>
                                    )}
                                    <span>{isGoogleLoading ? 'Redirecting to Google…' : 'Continue with Google'}</span>
                                </button>

                                {/* ── Visual divider ── */}
                                <div className="flex items-center gap-3">
                                    <div className="flex-1 h-px bg-gray-200" />
                                    <span className="text-xs font-medium text-gray-400 uppercase tracking-wider">or sign in with email</span>
                                    <div className="flex-1 h-px bg-gray-200" />
                                </div>
                            </div>
                        )}

                        {(authMode === 'login' || authMode === 'forgot') && (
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
                                    disabled={isForgotLoading}
                                />
                            </div>
                        )}

                        {/* ── Step 2: OTP entry ─────────────────────────────────── */}
                        {authMode === 'otp' && (
                            <div className="space-y-4">
                                <p className="text-xs text-gray-500">
                                    A 6-digit reset code was sent to <strong>{email}</strong>. Enter it below.
                                </p>
                                <div>
                                    <label className="block text-sm font-medium text-elora-400 mb-1.5">
                                        Reset Code <span className="text-rose-500">*</span>
                                    </label>
                                    <OtpBoxes value={otpCode} onChange={setOtpCode} disabled={isForgotLoading} />
                                </div>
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
                                    <label className="block text-sm font-medium text-elora-400 mb-1.5" htmlFor="new-password">
                                        New Password <span className="text-rose-500">*</span>
                                    </label>
                                    <div className="relative">
                                        <input
                                            type={showPassword ? "text" : "password"}
                                            id="new-password"
                                            value={newPassword}
                                            onChange={(e) => setNewPassword(e.target.value)}
                                            className="w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-2.5 pr-11 text-gray-900 transition-all focus:bg-white focus:outline-none focus:ring-2 focus:ring-elora-200 focus:border-transparent"
                                            placeholder="Minimum 8 characters"
                                            required
                                            minLength={8}
                                            autoComplete="new-password"
                                            disabled={isForgotLoading}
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
                                    <label className="block text-sm font-medium text-elora-400 mb-1.5" htmlFor="confirm-password">
                                        Confirm Password <span className="text-rose-500">*</span>
                                    </label>
                                    <div className="relative">
                                        <input
                                            type={showPassword ? "text" : "password"}
                                            id="confirm-password"
                                            value={confirmPassword}
                                            onChange={(e) => setConfirmPassword(e.target.value)}
                                            className="w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-2.5 pr-11 text-gray-900 transition-all focus:bg-white focus:outline-none focus:ring-2 focus:ring-elora-200 focus:border-transparent"
                                            placeholder="Repeat password"
                                            required
                                            minLength={8}
                                            autoComplete="new-password"
                                            disabled={isForgotLoading}
                                        />
                                    </div>
                                </div>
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
                        {/* ── Step 1: Send OTP email ─── */}
                        {authMode === 'forgot' && (
                            <button
                                type="button"
                                disabled={isForgotLoading}
                                onClick={async (e) => {
                                    e.preventDefault();
                                    setError('');
                                    if (!email.trim()) {
                                        setError('Please enter your email address.');
                                        return;
                                    }
                    setIsForgotLoading(true);
                                    try {
                                        const res = await fetch('/api/auth/forgot-password', {
                                            method: 'POST',
                                            headers: { 'Content-Type': 'application/json' },
                                            body: JSON.stringify({ email: email.trim().toLowerCase() }),
                                        });
                                        // Parse the response body regardless of status
                                        const data = await res.json().catch(() => ({}));
                                        if (!res.ok) {
                                            // Surface the exact server error (e.g. email send failure)
                                            setError(data.error || 'Could not send reset code. Please try again.');
                                            return;
                                        }
                                        // Advance to OTP entry step only on genuine success
                                        setOtpCode('');
                                        setAuthMode('otp');
                                    } catch (err: any) {
                                        setError(err.message || 'Something went wrong.');
                                    } finally {
                                        setIsForgotLoading(false);
                                    }
                                }}
                                className="mt-3 flex w-full items-center justify-center rounded-xl bg-elora-400 px-4 py-3 text-white font-medium shadow-sm transition-colors hover:bg-elora-300 disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                                {isForgotLoading ? 'Sending code…' : 'Send Reset Code'}
                            </button>
                        )}
                        {/* ── Step 2: Verify OTP ─── */}
                        {authMode === 'otp' && (
                            <button
                                type="button"
                                disabled={isForgotLoading || otpCode.trim().length !== 6}
                                onClick={async (e) => {
                                    e.preventDefault();
                                    setError('');
                                    // Hard guard: OTP must be present and exactly 6 digits
                                    if (!otpCode.trim()) {
                                        setError('Reset code is required.');
                                        return;
                                    }
                                    if (!/^\d{6}$/.test(otpCode.trim())) {
                                        setError('Reset code must be exactly 6 digits.');
                                        return;
                                    }

                                    // Server-side verification: call /api/auth/verify-otp
                                    setIsForgotLoading(true);
                                    try {
                                        const res = await fetch('/api/auth/verify-otp', {
                                            method: 'POST',
                                            headers: { 'Content-Type': 'application/json' },
                                            body: JSON.stringify({
                                                email: email.trim().toLowerCase(),
                                                otp: otpCode.trim(),
                                            }),
                                        });
                                        const data = await res.json().catch(() => ({}));
                                        if (!res.ok) {
                                            setError(data.error || 'Invalid or expired reset code.');
                                            return;
                                        }

                                        // OTP verified by server — advance to new password screen
                                        setNewPassword('');
                                        setConfirmPassword('');
                                        setAuthMode('reset');
                                    } catch (err: any) {
                                        setError(err.message || 'Could not verify code. Please try again.');
                                    } finally {
                                        setIsForgotLoading(false);
                                    }
                                }}
                                className="mt-3 flex w-full items-center justify-center rounded-xl bg-elora-400 px-4 py-3 text-white font-medium shadow-sm transition-colors hover:bg-elora-300 disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                                {isForgotLoading ? 'Verifying…' : 'Verify Code'}
                            </button>
                        )}
                        {/* ── Step 3: Submit new password via real API ─── */}
                        {authMode === 'reset' && (
                            <button
                                type="button"
                                disabled={isForgotLoading || !otpCode.trim() || !newPassword || !confirmPassword}
                                onClick={async (e) => {
                                    e.preventDefault();
                                    setError('');
                                    // Hard guards — OTP MUST be present
                                    if (!otpCode.trim()) {
                                        setError('Reset code is required. Please go back and enter your code.');
                                        return;
                                    }
                                    if (!/^\d{6}$/.test(otpCode.trim())) {
                                        setError('Invalid reset code.');
                                        return;
                                    }
                                    if (!newPassword || newPassword.length < 8) {
                                        setError('Password must be at least 8 characters.');
                                        return;
                                    }
                                    if (newPassword !== confirmPassword) {
                                        setError('Passwords do not match.');
                                        return;
                                    }
                                    setIsForgotLoading(true);
                                    try {
                                        const res = await fetch('/api/auth/reset-password', {
                                            method: 'POST',
                                            headers: { 'Content-Type': 'application/json' },
                                            body: JSON.stringify({
                                                email: email.trim().toLowerCase(),
                                                otp: otpCode.trim(),
                                                newPassword,
                                            }),
                                        });
                                        const data = await res.json().catch(() => ({}));
                                        if (!res.ok) {
                                            setError(data.error || 'Reset failed. Please try again.');
                                            return;
                                        }
                                        // Success: only advance to success state if status is 200 ok
                                        setAuthMode('login');
                                        setOtpCode('');
                                        setNewPassword('');
                                        setConfirmPassword('');
                                        setSuccessMsg('Password reset successfully. You can now log in.');
                                    } catch (err: any) {
                                        setError(err.message || 'Something went wrong.');
                                    } finally {
                                        setIsForgotLoading(false);
                                    }
                                }}
                                className="mt-3 flex w-full items-center justify-center rounded-xl bg-elora-400 px-4 py-3 text-white font-medium shadow-sm transition-colors hover:bg-elora-300 disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                                {isForgotLoading ? 'Saving…' : 'Save New Password'}
                            </button>
                        )}
                        
                        {authMode !== 'login' && (
                            <button
                                type="button"
                                onClick={() => {
                                    setAuthMode('login');
                                    setOtpCode('');
                                    setNewPassword('');
                                    setConfirmPassword('');
                                    setError('');
                                    setSuccessMsg('');
                                }}
                                disabled={isAuthenticating || isForgotLoading}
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
