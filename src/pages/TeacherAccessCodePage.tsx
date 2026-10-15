// src/pages/TeacherAccessCodePage.tsx
// ─────────────────────────────────────────────────────────────────────────────
// Dedicated Elora Teacher Onboarding Access Code Verification Screen
// Styled to match the rest of the Signup & Login UI with seamless branding.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { API_BASE } from '../services/dataService';
import { useAuth } from '../auth/AuthContext';

export default function TeacherAccessCodePage() {
    const navigate = useNavigate();
    const { establishSession } = useAuth();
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

    // On mount, inspect the challenge token for expiry/validity and user email.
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
                setChallengeValid(true);
            });

        return () => {
            isMounted = false;
        };
    }, [challenge]);

    // A wrong code cancels the provisional teacher signup. Send the visitor
    // back to signup rather than a sign-in screen for an account that no longer exists.
    useEffect(() => {
        if (!wrongCode) return;
        const timeout = window.setTimeout(() => navigate('/signup', {
            replace: true,
            state: {
                role: 'teacher',
                error: 'The teacher access code was incorrect, so no account was created.',
            },
        }), 2500);
        return () => window.clearTimeout(timeout);
    }, [wrongCode, navigate, userEmail]);

    // Focus the first input once the server has validated the challenge.
    useEffect(() => {
        if (challengeValid && !success && !wrongCode) {
            inputRefs.current[0]?.focus();
        }
    }, [challengeValid, success, wrongCode]);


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
                body: JSON.stringify({ challenge, code: fullCode }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                const accessError = new Error(data.error || 'Unable to verify the teacher access code.');
                (accessError as Error & { code?: string }).code = data.code;
                throw accessError;
            }

            if (!data.token || !data.id || data.role !== 'teacher') {
                throw new Error('Teacher account was activated, but we could not start your session. Please sign in.');
            }
            establishSession({
                id: data.id,
                name: data.name,
                email: data.email || userEmail,
                role: 'teacher',
                token: data.token,
            });
            setSuccess(true);
            setSuccessMsg('Access code verified! Taking you to your workspace.');
            setTimeout(() => navigate('/teacher/dashboard', { replace: true }), 500);
        } catch (err: any) {
            const message = err.message || 'Verification failed. Please try again.';
            if ((err as any)?.code === 'TEACHER_SIGNUP_REJECTED') {
                setWrongCode(true);
                setError('Wrong access code. Your teacher account was not created.');
            } else {
                setError(message);
            }
            setDigits(['', '', '', '', '']);
            if (!/wrong access code/i.test(message)) {
                console.warn('[TeacherAccessCode] Unexpected error:', message);
            }
        } finally {
            setLoading(false);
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
                    <h2 className="font-serif text-[1.7rem] text-elora-400 mb-2 leading-tight">
                        {success ? 'Workspace Unlocked' : 'Just missing one thing'}
                    </h2>
                    <p className="text-sm text-gray-500">
                        {success
                            ? 'Your teacher access code is verified. Opening your workspace now.'
                            : wrongCode
                            ? 'Wrong access code. No teacher account was created. Returning you to sign up…'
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
                            onClick={() => navigate('/teacher/dashboard', { replace: true })}
                            className="mt-2 flex w-full items-center justify-center rounded-xl bg-elora-400 px-4 py-3 text-white font-medium shadow-sm transition-colors hover:bg-elora-300"
                        >
                            Continue to Workspace
                        </button>
                    </div>
                ) : wrongCode ? (
                    <div className="space-y-4">
                        <button
                            type="button"
                            onClick={() => navigate('/signup', { replace: true, state: { role: 'teacher', error: 'The teacher access code was incorrect, so no account was created.' } })}
                            className="mt-2 flex w-full items-center justify-center rounded-xl bg-elora-400 px-4 py-3 text-white font-medium shadow-sm transition-colors hover:bg-elora-300"
                        >
                            Return to Sign Up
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
                                        disabled={loading || challengeValid === false || wrongCode}
                                        aria-label={`Access code character ${idx + 1} of 5`}
                                        className="w-12 h-14 rounded-xl border border-gray-200 bg-gray-50 text-center font-mono text-2xl font-bold text-elora-400 transition-all focus:bg-white focus:outline-none focus:ring-2 focus:ring-elora-200 focus:border-transparent disabled:opacity-50 uppercase"
                                    />
                                ))}
                            </div>
                            <p className="mt-2 text-center text-xs text-gray-400">
                                Enter the 5-character access code (Elora).
                            </p>
                        </div>

                        <button
                            type="submit"
                            disabled={loading || wrongCode || !isCodeComplete || challengeValid === false}
                            className="w-full flex items-center justify-center gap-2 rounded-xl bg-elora-400 px-4 py-3.5 text-white font-medium shadow-md transition-all hover:bg-elora-300 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-200"
                        >
                            {loading ? 'Verifying access code…' : 'Unlock Workspace'}
                        </button>

                        <p className="mt-4 text-center text-sm text-gray-500">
                            Need help?{' '}
                            <Link to="/signup" className="font-medium text-elora-200 hover:text-elora-300 transition-colors">
                                Return to sign up
                            </Link>
                        </p>
                    </form>
                )}
            </div>
        </main>
    );
}
