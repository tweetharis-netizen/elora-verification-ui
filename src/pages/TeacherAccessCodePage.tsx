// src/pages/TeacherAccessCodePage.tsx
// ─────────────────────────────────────────────────────────────────────────────
// Dedicated Elora Teacher Onboarding Access Code Verification Screen
// Styled to match the rest of the Signup & Login UI with seamless branding.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams, Link, useLocation } from 'react-router-dom';
import { API_BASE } from '../services/dataService';

const TEACHER_ACCESS_CODE = 'ELORA';

export default function TeacherAccessCodePage() {
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const location = useLocation();
    const challenge = searchParams.get('challenge')?.trim() || '';
    const locationState = location.state as { email?: string } | null;

    const [digits, setDigits] = useState<string[]>(['', '', '', '', '']);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState(false);
    const [successMsg, setSuccessMsg] = useState('');
    const [userEmail, setUserEmail] = useState(locationState?.email || '');
    const [wrongCode, setWrongCode] = useState(false);

    const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

    // On mount, if a challenge token is present fetch email from server and check activation status
    useEffect(() => {
        if (!challenge) {
            // No challenge token — allow direct access in simple mode
            setTimeout(() => inputRefs.current[0]?.focus(), 100);
            return;
        }

        let isMounted = true;
        fetch(`${API_BASE}/auth/teacher/challenge-info?challenge=${encodeURIComponent(challenge)}`)
            .then(async (res) => {
                const data = await res.json().catch(() => ({}));
                if (!isMounted) return;
                if (res.ok && data.valid) {
                    if (data.email) setUserEmail(data.email);
                    if (data.status === 'activated') {
                        setSuccess(true);
                        setSuccessMsg('Your account has already been activated! You can sign in now.');
                    } else {
                        setTimeout(() => inputRefs.current[0]?.focus(), 100);
                    }
                } else {
                    // Challenge expired/invalid — fall back to simple mode (still allow entry)
                    setError('Your activation link may have expired, but you can still enter your access code.');
                    setTimeout(() => inputRefs.current[0]?.focus(), 100);
                }
            })
            .catch(() => {
                if (!isMounted) return;
                // Offline / server error — allow entry anyway
                setTimeout(() => inputRefs.current[0]?.focus(), 100);
            });

        return () => {
            isMounted = false;
        };
    }, [challenge]);

    // Auto-redirect back to sign in after 2500ms when wrong code is entered
    useEffect(() => {
        if (!wrongCode) return;
        const timeout = window.setTimeout(() => navigate('/login', {
            replace: true,
            state: {
                role: 'teacher',
                email: userEmail,
                error: 'Wrong access code. You are not allowed access.',
            },
        }), 2500);
        return () => window.clearTimeout(timeout);
    }, [wrongCode, navigate, userEmail]);



    const handleDigitChange = (index: number, rawVal: string) => {
        if (loading || success || wrongCode) return;
        
        setError('');

        const cleaned = rawVal.replace(/[^a-zA-Z0-9]/g, '').slice(-1).toUpperCase();
        const next = [...digits];
        next[index] = cleaned;
        setDigits(next);

        if (cleaned && index < 4) {
            inputRefs.current[index + 1]?.focus();
        }
    };

    const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
        if (loading || success || wrongCode) return;

        if (e.key === 'Backspace') {
            if (digits[index]) {
                const next = [...digits];
                next[index] = '';
                setDigits(next);
            } else if (index > 0) {
                const next = [...digits];
                next[index - 1] = '';
                setDigits(next);
                inputRefs.current[index - 1]?.focus();
            }
        } else if (e.key === 'ArrowLeft' && index > 0) {
            inputRefs.current[index - 1]?.focus();
        } else if (e.key === 'ArrowRight' && index < 4) {
            inputRefs.current[index + 1]?.focus();
        }
    };

    const handlePaste = (e: React.ClipboardEvent) => {
        if (loading || success || wrongCode) return;
        e.preventDefault();
        setError('');

        const pasted = e.clipboardData
            .getData('text')
            .trim()
            .toUpperCase()
            .replace(/[^a-zA-Z0-9]/g, '')
            .slice(0, 5);

        if (!pasted) return;

        const next = ['', '', '', '', ''];
        for (let i = 0; i < pasted.length; i++) {
            next[i] = pasted[i];
        }
        setDigits(next);

        const targetFocus = Math.min(pasted.length, 4);
        inputRefs.current[targetFocus]?.focus();
    };

    const isCodeComplete = digits.every((d) => d.length === 1);

    const handleSubmit = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        if (loading || success || wrongCode || !isCodeComplete) return;

        const fullCode = digits.join('').toUpperCase();
        setLoading(true);
        setError('');

        // Always check the code client-side first
        if (fullCode !== TEACHER_ACCESS_CODE) {
            setLoading(false);
            setWrongCode(true);
            setError('Wrong access code. Access denied.');
            setDigits(['', '', '', '', '']);
            return;
        }

        // Code is correct — if we have a server challenge, notify the server to activate
        if (challenge) {
            try {
                const res = await fetch(`${API_BASE}/auth/teacher/access-code`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ challenge, code: fullCode }),
                });
                const data = await res.json().catch(() => ({}));
                if (!res.ok) {
                    // Server activation failed (e.g. expired challenge) but code was correct
                    console.warn('[TeacherAccessCode] Server activation issue:', data.error);
                }
            } catch (err) {
                // Non-fatal: offline or server error — code matched, proceed anyway
                console.warn('[TeacherAccessCode] Server call failed, proceeding:', err);
            }
        }

        setLoading(false);
        setSuccess(true);
        setSuccessMsg('Access code verified! You get to go through.');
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
                    <h2 className="font-serif text-[1.7rem] text-elora-400 mb-2 leading-tight">
                        {success ? 'Workspace Unlocked' : 'Just missing one thing'}
                    </h2>
                    <p className="text-sm text-gray-500">
                        {success
                            ? 'Your teacher access code is verified. You can now sign in.'
                            : wrongCode
                            ? 'Wrong access code. You are not allowed access. Bringing you back to sign in…'
                            : "It looks like you're missing one thing: an access code. Enter it below to unlock your teacher workspace."}
                    </p>
                </div>

                {error && (
                    <div className="mb-4 text-xs font-semibold text-rose-600 bg-rose-50 p-3 rounded-xl border border-rose-200">
                        {error}
                    </div>
                )}
                {success && (
                    <div className="mb-4 text-xs font-semibold text-teal-700 bg-teal-50 p-3 rounded-xl border border-teal-200">
                        {successMsg || 'Access code verified! You get to go through.'}
                    </div>
                )}

                {success ? (
                    <div className="space-y-4">
                        <button
                            type="button"
                            onClick={() => navigate('/login?verified=true', { replace: true, state: { role: 'teacher', email: userEmail, message: 'Teacher workspace verified! Sign in to get started.' } })}
                            className="mt-2 flex w-full items-center justify-center rounded-xl bg-elora-400 px-4 py-3 text-white font-medium shadow-sm transition-colors hover:bg-elora-300"
                        >
                            Continue to Sign In
                        </button>
                    </div>
                ) : wrongCode ? (
                    <div className="space-y-4">
                        <button
                            type="button"
                            onClick={() => navigate('/login', { replace: true, state: { role: 'teacher', email: userEmail, error: 'Wrong access code. You are not allowed access.' } })}
                            className="mt-2 flex w-full items-center justify-center rounded-xl bg-elora-400 px-4 py-3 text-white font-medium shadow-sm transition-colors hover:bg-elora-300"
                        >
                            Return to Sign In
                        </button>
                    </div>
                ) : (
                    <form onSubmit={handleSubmit} className="space-y-4">
                        <div>
                            <label className="block text-sm font-medium text-elora-400 mb-2.5 text-center">
                                Teacher access code
                            </label>
                            <div
                                role="group"
                                aria-label="Five character teacher access code"
                                onPaste={handlePaste}
                                className="flex gap-2.5 justify-center"
                            >
                                {digits.map((digit, idx) => (
                                    <input
                                        key={idx}
                                        ref={(el) => { inputRefs.current[idx] = el; }}
                                        type="text"
                                        inputMode="text"
                                        autoCapitalize="characters"
                                        autoComplete="off"
                                        spellCheck="false"
                                        maxLength={1}
                                        value={digit}
                                        onChange={(e) => handleDigitChange(idx, e.target.value)}
                                        onKeyDown={(e) => handleKeyDown(idx, e)}
                                        onFocus={(e) => e.target.select()}
                                        disabled={loading || wrongCode}
                                        aria-label={`Access code character ${idx + 1} of 5`}
                                        className="w-12 h-14 rounded-xl border border-gray-200 bg-gray-50 text-center font-mono text-2xl font-bold text-elora-400 transition-all focus:bg-white focus:outline-none focus:ring-2 focus:ring-elora-200 focus:border-transparent disabled:opacity-50 uppercase"
                                    />
                                ))}
                            </div>
                            <p className="mt-2 text-center text-xs text-gray-400">
                                Enter the 5-character educator access code.
                            </p>
                        </div>

                        <button
                            type="submit"
                            disabled={loading || wrongCode || !isCodeComplete}
                            className="w-full flex items-center justify-center gap-2 rounded-xl bg-elora-400 px-4 py-3.5 text-white font-medium shadow-md transition-all hover:bg-elora-300 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-200"
                        >
                            {loading ? 'Verifying access code…' : 'Unlock Workspace'}
                        </button>

                        <p className="mt-4 text-center text-sm text-gray-500">
                            Need help?{' '}
                            <Link to="/login" className="font-medium text-elora-200 hover:text-elora-300 transition-colors">
                                Return to sign in
                            </Link>
                        </p>
                    </form>
                )}
            </div>
        </main>
    );
}
