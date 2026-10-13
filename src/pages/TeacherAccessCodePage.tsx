// src/pages/TeacherAccessCodePage.tsx
// ─────────────────────────────────────────────────────────────────────────────
// Dedicated Elora Teacher Onboarding Access Code Verification Screen
// Five individual character boxes, keyboard/paste accessible, mobile-optimized.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { ShieldCheck, CheckCircle2, ArrowRight, Lock, AlertCircle } from 'lucide-react';
import { API_BASE } from '../services/dataService';

export default function TeacherAccessCodePage() {
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const challenge = searchParams.get('challenge')?.trim() || '';

    const [digits, setDigits] = useState<string[]>(['', '', '', '', '']);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState(false);
    const [successMsg, setSuccessMsg] = useState('');
    const [userEmail, setUserEmail] = useState('');
    const [challengeValid, setChallengeValid] = useState<boolean | null>(null);
    const [wrongCode, setWrongCode] = useState(false);

    const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

    // On mount, inspect the challenge token for expiry/validity and user email
    useEffect(() => {
        if (!challenge) {
            setChallengeValid(false);
            setError('Missing activation challenge. Please check your verification link or sign in.');
            return;
        }

        let isMounted = true;
        fetch(`${API_BASE}/auth/teacher/challenge-info?challenge=${encodeURIComponent(challenge)}`)
            .then(async (res) => {
                const data = await res.json().catch(() => ({}));
                if (!isMounted) return;
                if (res.ok && data.valid) {
                    setChallengeValid(true);
                    if (data.email) setUserEmail(data.email);
                    if (data.status === 'activated') {
                        setSuccess(true);
                        setSuccessMsg('Your account has already been activated! You can sign in now.');
                    }
                } else {
                    setChallengeValid(false);
                    setError(data.error || 'Activation challenge has expired or is invalid. Please request a new verification email.');
                }
            })
            .catch(() => {
                if (!isMounted) return;
                // If offline / server not responding to check, allow typing challenge
                setChallengeValid(true);
            });

        return () => {
            isMounted = false;
        };
    }, [challenge]);

    useEffect(() => {
        if (!wrongCode) return;
        const timeout = window.setTimeout(() => navigate('/login', {
            replace: true,
            state: {
                role: 'teacher',
                email: userEmail,
                error: 'Wrong access code. Teacher access has not been activated.',
            },
        }), 2500);
        return () => window.clearTimeout(timeout);
    }, [wrongCode, navigate, userEmail]);

    // Focus first input box when challenge is confirmed valid
    useEffect(() => {
        if (challengeValid && !success) {
            inputRefs.current[0]?.focus();
        }
    }, [challengeValid, success]);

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

        if (!challenge) {
            setError('Activation challenge missing. Please re-open the verification link from your email.');
            return;
        }

        const fullCode = digits.join('');
        setLoading(true);
        setError('');

        try {
            const res = await fetch(`${API_BASE}/auth/teacher/access-code`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    challenge,
                    code: fullCode,
                }),
            });

            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(data.error || 'Access code verification failed. Please check your code and try again.');
            }

            setSuccess(true);
            setSuccessMsg(data.message || 'Teacher account activated successfully!');
        } catch (err: any) {
            const message = err.message || 'Verification failed. Please try again.';
            if (/invalid access code/i.test(message)) {
                setWrongCode(true);
                setError('Wrong access code. Returning you to sign in.');
            } else {
                setError(message);
                setDigits(['', '', '', '', '']);
                inputRefs.current[0]?.focus();
            }
        } finally {
            setLoading(false);
        }
    };

    return (
        <main className="min-h-screen w-full bg-elora-400 relative flex items-center justify-center p-4 lg:p-8 overflow-hidden">
            {/* Ambient background decoration */}
            <div className="absolute inset-0 bg-grid opacity-40 pointer-events-none" />
            <div className="absolute top-[-10%] left-[-10%] w-96 h-96 bg-elora-200 rounded-full mix-blend-multiply filter blur-[100px] opacity-40 animate-blob pointer-events-none" />
            <div className="absolute bottom-[-10%] right-[-10%] w-96 h-96 bg-elora-300 rounded-full mix-blend-multiply filter blur-[100px] opacity-40 animate-blob animation-delay-2000 pointer-events-none" />

            <div className="relative z-10 w-full max-w-md bg-white rounded-3xl shadow-2xl p-8 lg:p-10 transition-all">
                {/* Logo & Header */}
                <div className="text-center mb-6">
                    <Link to="/" className="inline-block mb-4">
                        <h1 className="font-serif text-3xl text-elora-400 tracking-tight">Elora.</h1>
                    </Link>

                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-elora-100/30 text-elora-400 text-xs font-semibold uppercase tracking-wider mb-3">
                        <Lock className="w-3 h-3 text-elora-300" />
                        Educator Workspace Activation
                    </div>

                    <h2 className="font-serif text-2xl text-elora-400 mb-2 leading-tight">
                        {success ? 'Workspace Activated!' : 'Enter your access code'}
                    </h2>
                    
                    <p className="text-gray-500 text-sm leading-relaxed">
                        {success
                            ? 'Your credentials have been verified. You now have full access to class creation, Socratic teaching tools, and grading.'
                            : userEmail
                            ? <>Activating teacher account for <strong className="text-gray-700">{userEmail}</strong>. Enter the 5-character educator access code.</>
                            : 'Enter the 5-character educator access code to complete your teacher onboarding.'}
                    </p>
                </div>

                {/* Status / Error Announcement */}
                <div aria-live="polite" className="sr-only">
                    {error || (success && successMsg)}
                </div>

                {error && (
                    <div className="mb-6 flex items-start gap-2.5 text-xs font-medium text-rose-700 bg-rose-50 p-3.5 rounded-xl border border-rose-200">
                        <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
                        <span>{error}</span>
                    </div>
                )}

                {/* Form or Success State */}
                {success ? (
                    <div className="space-y-6 text-center">
                        <div className="w-16 h-16 rounded-2xl bg-accent-green/10 flex items-center justify-center mx-auto text-accent-green">
                            <CheckCircle2 className="w-9 h-9" />
                        </div>

                        <div className="bg-emerald-50/80 border border-emerald-100 rounded-2xl p-4 text-emerald-800 text-sm">
                            {successMsg || 'Your teacher workspace is ready. You can now sign in with your email and password.'}
                        </div>

                        <button
                            type="button"
                            onClick={() => navigate('/login?verified=true', { state: { role: 'teacher', email: userEmail } })}
                            className="w-full flex items-center justify-center gap-2 rounded-xl bg-elora-400 px-4 py-3.5 text-white font-medium shadow-md transition-all hover:bg-elora-300 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-200"
                        >
                            <span>Sign in to Dashboard</span>
                            <ArrowRight className="w-4 h-4" />
                        </button>
                    </div>
                ) : (
                    <form onSubmit={handleSubmit} className="space-y-6">
                        {/* 5-Box Access Code Input Component */}
                        <div>
                            <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500 mb-3 text-center">
                                5-Character Educator Code
                            </label>

                            <div
                                role="group"
                                aria-label="Five character teacher access code"
                                onPaste={handlePaste}
                                className="flex gap-2.5 sm:gap-3 justify-center"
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
                                        disabled={loading || challengeValid === false || wrongCode}
                                        aria-label={`Access code character ${idx + 1} of 5`}
                                        className="w-12 h-14 sm:w-14 sm:h-16 rounded-xl border border-gray-200 bg-gray-50 text-center font-mono text-2xl font-bold text-elora-400 transition-all focus:bg-white focus:outline-none focus:ring-2 focus:ring-elora-300 focus:border-transparent disabled:opacity-40 disabled:cursor-not-allowed uppercase"
                                    />
                                ))}
                            </div>

                            <p className="mt-3 text-center text-xs text-gray-400">
                                Case-insensitive. You can type or paste the code directly.
                            </p>
                        </div>

                        {/* Submit Button */}
                        <button
                            type="submit"
                            disabled={loading || wrongCode || !isCodeComplete || challengeValid === false}
                            className="w-full flex items-center justify-center gap-2 rounded-xl bg-elora-400 px-4 py-3.5 text-white font-medium shadow-md transition-all hover:bg-elora-300 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-200"
                        >
                            {loading ? (
                                <span>Verifying code...</span>
                            ) : (
                                <>
                                    <span>Activate Teacher Workspace</span>
                                    <ArrowRight className="w-4 h-4" />
                                </>
                            )}
                        </button>

                        <div className="pt-2 text-center text-xs text-gray-400 space-y-2">
                            <p>
                                Need help or lost your code?{' '}
                                <Link to="/login" className="text-elora-200 hover:text-elora-300 font-medium underline">
                                    Return to sign in
                                </Link>
                            </p>
                        </div>
                    </form>
                )}
            </div>
        </main>
    );
}
