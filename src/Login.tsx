// src/Login.tsx
import React, { useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { Turnstile } from '@marsidev/react-turnstile';
import { useAuth, UserRole } from './auth/AuthContext';
import { settingsService } from './services/settingsService';
import { API_BASE } from './services/dataService';

const DASHBOARD_PATHS: Record<UserRole, string> = {
    teacher: '/dashboard/teacher',
    student: '/dashboard/student',
    parent: '/dashboard/parent',
};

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
    const [showPassword, setShowPassword] = useState(false);
    const [captchaToken, setCaptchaToken] = useState<string | null>('bypassed');

    const seededDemoEmails: Record<UserRole, string> = {
        teacher: 'teacher@elora.com',
        student: 'student@elora.com',
        parent: 'parent@elora.com',
    };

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

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');

        if (password.length < 8) {
            setError('Password must be at least 8 characters long.');
            return;
        }

        const normalizedEmail = email.trim().toLowerCase();
        const fallbackName = displayNameFromEmail(normalizedEmail);

        try {
            const response = await fetch(`${API_BASE}/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    email: normalizedEmail,
                    password,
                    role: selectedRole,
                    captchaToken,
                }),
            });

            if (!response.ok) {
                let errMsg = `Auth request failed (${response.status})`;
                try {
                    const data = await response.json();
                    errMsg = data.error || errMsg;
                } catch (_) {
                    try {
                        const text = await response.text();
                        if (text && text.length < 200) {
                            errMsg = text;
                        }
                    } catch (__) {}
                }
                throw new Error(errMsg);
            }

            const user = await response.json();
            login(selectedRole, {
                id: user.id,
                name: user.name || fallbackName,
                preferredName: user.name || fallbackName,
            });
            settingsService.updateSettings(selectedRole, { displayName: user.name || fallbackName });
            navigate(DASHBOARD_PATHS[selectedRole], { replace: true });
        } catch (err: any) {
            setError(err.message || 'Authentication failed. Please check your credentials.');
        }
    };

    return (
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

                <form onSubmit={handleSubmit} className="space-y-4">
                    {/* Role selector - determines which dashboard to land on */}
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

                    <div>
                        <div className="flex justify-between items-center mb-1.5">
                            <label className="block text-sm font-medium text-elora-400" htmlFor="login-password">Password</label>
                            <Link
                                to="/forgot-password"
                                state={email.trim() ? { email: email.trim() } : undefined}
                                className="text-xs font-medium text-elora-200 hover:text-elora-300 transition-colors"
                            >
                                Forgot password?
                            </Link>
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

                    <div className="flex justify-center my-3">
                        <Turnstile
                            siteKey={import.meta.env.VITE_TURNSTILE_SITE_KEY || "1x00000000000000000000AA"}
                            onSuccess={(token) => setCaptchaToken(token)}
                            options={{ theme: 'light' }}
                        />
                    </div>

                    <button
                        type="submit"
                        disabled={!captchaToken}
                        className="mt-3 flex w-full items-center justify-center rounded-xl bg-elora-400 px-4 py-3 text-white font-medium shadow-sm transition-colors hover:bg-elora-300 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        Enter your space
                    </button>
                </form>

                <p className="mt-6 text-center text-sm text-gray-500">
                    New here?{' '}
                    <Link to="/signup" className="font-medium text-elora-200 hover:text-elora-300 transition-colors">Set up your space</Link>
                </p>
            </div>
        </main>
    );
}
