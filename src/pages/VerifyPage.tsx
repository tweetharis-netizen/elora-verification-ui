import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import { ShieldCheck, RefreshCw, ArrowRight, AlertCircle, CheckCircle2 } from 'lucide-react';
import { UserRole, useAuth } from '../auth/AuthContext';
import { API_BASE } from '../services/dataService';

export default function VerifyPage() {
    const location = useLocation();
    const navigate = useNavigate();
    const { establishSession } = useAuth();
    const state = location.state as { email?: string; role?: UserRole; message?: string } | null;
    const passedEmail = state?.email?.trim() ?? '';
    const [emailInput, setEmailInput] = useState(passedEmail);
    const email = (passedEmail || emailInput).trim().toLowerCase();
    const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
    const [loading, setLoading] = useState(false);
    const [resendLoading, setResendLoading] = useState(false);
    const [error, setError] = useState('');
    const [infoMessage] = useState(state?.message ?? '');
    const [resendMessage, setResendMessage] = useState('');
    const [resendSuccess, setResendSuccess] = useState(false);
    const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

    useEffect(() => { if (passedEmail) setEmailInput(passedEmail); }, [passedEmail]);
    useEffect(() => { if (passedEmail) inputRefs.current[0]?.focus(); }, [passedEmail]);

    const handleDigitChange = (index: number, raw: string) => {
        if (loading) return;
        setError('');
        setResendMessage('');
        const cleaned = raw.replace(/\D/g, '');
        if (cleaned.length > 1) {
            const next = [...digits];
            for (let i = 0; i < cleaned.length && index + i < 6; i++) next[index + i] = cleaned[i];
            setDigits(next);
            inputRefs.current[Math.min(index + cleaned.length, 5)]?.focus();
            return;
        }
        const next = [...digits];
        next[index] = cleaned.slice(0, 1);
        setDigits(next);
        if (next[index] && index < 5) inputRefs.current[index + 1]?.focus();
    };

    const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
        if (loading) return;
        if (e.key === 'Backspace' && !digits[index] && index > 0) {
            const next = [...digits];
            next[index - 1] = '';
            setDigits(next);
            inputRefs.current[index - 1]?.focus();
        } else if (e.key === 'ArrowLeft' && index > 0) inputRefs.current[index - 1]?.focus();
        else if (e.key === 'ArrowRight' && index < 5) inputRefs.current[index + 1]?.focus();
    };

    const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
        if (loading) return;
        e.preventDefault();
        const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
        if (!pasted) return;
        const next = ['', '', '', '', '', ''];
        for (let i = 0; i < pasted.length; i++) next[i] = pasted[i];
        setDigits(next);
        setError('');
        inputRefs.current[Math.min(pasted.length, 5)]?.focus();
    };

    const handleVerify = async (e: React.FormEvent) => {
        e.preventDefault();
        if (loading) return;
        if (!email || !/^\d{6}$/.test(digits.join(''))) {
            setError('Enter your email and the complete 6-digit code.');
            return;
        }
        setLoading(true);
        setError('');
        try {
            const response = await fetch(`${API_BASE}/auth/verify-email-otp`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, otp: digits.join('') }),
                signal: AbortSignal.timeout(15000),
            });
            const payload = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(payload.error || 'Unable to verify this code.');
            if (payload.next === 'teacher_access_code' && typeof payload.challenge === 'string') {
                navigate(`/teacher/access-code?challenge=${encodeURIComponent(payload.challenge)}`, {
                    state: { email, role: 'teacher' }, replace: true,
                });
                return;
            }
            const verifiedRole = payload.role as UserRole;
            if (!payload.token || !payload.id || !['student', 'parent'].includes(verifiedRole)) {
                throw new Error('Email was verified, but we could not start your session. Please sign in.');
            }
            establishSession({
                id: payload.id,
                name: payload.name,
                email: payload.email || email,
                role: verifiedRole,
                token: payload.token,
            });
            navigate(`/${verifiedRole}/dashboard`, { replace: true });
        } catch (err: any) {
            setError(err?.name === 'TimeoutError' || err?.name === 'AbortError'
                ? 'The verification request timed out. Please try again.'
                : (err.message || 'Unable to verify this code.'));
            setDigits(['', '', '', '', '', '']);
            inputRefs.current[0]?.focus();
        } finally {
            setLoading(false);
        }
    };

    const handleResend = async () => {
        if (!email || resendLoading) return;
        setResendLoading(true);
        setError('');
        setResendMessage('');
        setResendSuccess(false);
        try {
            const response = await fetch(`${API_BASE}/auth/resend-verification`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email }),
                signal: AbortSignal.timeout(10000),
            });
            const payload = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(payload.error || 'Unable to resend the verification code.');
            setResendSuccess(true);
            setResendMessage('A fresh verification code has been requested. Check your inbox.');
        } catch (err: any) {
            setResendMessage(err.message || 'Unable to resend the code. Please try again.');
            setResendSuccess(false);
        } finally {
            setResendLoading(false);
        }
    };

    return (
        <main className="min-h-screen w-full bg-elora-400 relative flex items-center justify-center p-4 lg:p-8 overflow-hidden">
            <div className="absolute inset-0 bg-grid opacity-40 pointer-events-none" />
            <div className="absolute top-[-10%] left-[-10%] w-96 h-96 bg-elora-200 rounded-full mix-blend-multiply filter blur-[100px] opacity-50 animate-blob pointer-events-none" />
            <div className="absolute bottom-[-10%] right-[-10%] w-96 h-96 bg-elora-300 rounded-full mix-blend-multiply filter blur-[100px] opacity-50 animate-blob animation-delay-2000 pointer-events-none" />
            <div className="relative z-10 w-full max-w-md bg-white rounded-3xl shadow-2xl p-8 lg:p-10">
                <div className="text-center mb-8">
                    <Link to="/" className="inline-block mb-6"><h1 className="font-serif text-3xl text-elora-400 tracking-tight">Elora.</h1></Link>
                    <div className="w-16 h-16 rounded-2xl bg-elora-400/10 flex items-center justify-center mx-auto mb-4"><ShieldCheck className="w-8 h-8 text-elora-400" /></div>
                    <h2 className="font-serif text-2xl text-elora-400 mb-2">Verify your email</h2>
                    <p className="text-gray-500 text-sm leading-relaxed">
                        {email ? <>Enter the 6-digit code sent to <strong className="text-gray-700">{email}</strong>.</> : 'Enter the email address you used to sign up and the 6-digit code from your inbox.'}
                    </p>
                </div>
                {!passedEmail && <div className="mb-5">
                    <label htmlFor="verification-email" className="block text-sm font-medium text-elora-400 mb-2">Email address</label>
                    <input id="verification-email" type="email" autoComplete="email" value={emailInput} onChange={(e) => setEmailInput(e.target.value)} disabled={loading} required placeholder="you@example.com" className="w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-gray-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-elora-200 disabled:opacity-50" />
                </div>}
                {infoMessage && !error && <div role="status" className="mb-5 flex items-start gap-2.5 text-sm text-blue-700 bg-blue-50 p-3.5 rounded-xl border border-blue-200"><CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /><span>{infoMessage}</span></div>}
                {error && <div role="alert" className="mb-5 flex items-start gap-2.5 text-sm text-rose-700 bg-rose-50 p-3.5 rounded-xl border border-rose-200"><AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /><span>{error}</span></div>}
                {resendMessage && <div role="status" className={`mb-5 flex items-start gap-2 text-sm p-3.5 rounded-xl border ${resendSuccess ? 'text-emerald-700 bg-emerald-50 border-emerald-200' : 'text-rose-700 bg-rose-50 border-rose-200'}`}>
                    {resendSuccess ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /> : <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />}<span>{resendMessage}</span>
                </div>}
                <form onSubmit={handleVerify} className="space-y-6">
                    <div>
                        <div className="flex items-center justify-center gap-2 sm:gap-2.5" role="group" aria-label="6-digit email verification code" onPaste={handlePaste}>
                            {digits.map((digit, index) => <input
                                key={index} ref={(el) => { inputRefs.current[index] = el; }}
                                type="text" inputMode="numeric" autoComplete={index === 0 ? 'one-time-code' : 'off'} pattern="[0-9]*" maxLength={6}
                                value={digit} onChange={(e) => handleDigitChange(index, e.target.value)} onKeyDown={(e) => handleKeyDown(index, e)} onFocus={(e) => e.target.select()} disabled={loading}
                                aria-label={`Email verification digit ${index + 1} of 6`}
                                className="w-10 h-12 sm:w-12 sm:h-14 rounded-xl border border-gray-200 bg-gray-50 text-center font-mono text-xl sm:text-2xl font-bold text-elora-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-elora-300 focus:border-transparent disabled:opacity-50"
                            />)}
                        </div>
                        <p className="mt-3 text-center text-xs text-gray-400">The code expires in 10 minutes. You can paste all 6 digits at once.</p>
                    </div>
                    <button type="submit" disabled={loading || !email || digits.length !== 6 || digits.some((d) => !/^\d$/.test(d))} className="w-full flex items-center justify-center gap-2 rounded-xl bg-elora-400 px-4 py-3.5 text-white font-medium shadow-md transition-all hover:bg-elora-300 disabled:opacity-50 disabled:cursor-not-allowed">
                        {loading ? 'Verifying email…' : <>Confirm email <ArrowRight className="w-4 h-4" /></>}
                    </button>
                </form>
                <div className="mt-6 text-center text-sm text-gray-500">Didn't receive a code?{' '}
                    <button type="button" onClick={handleResend} disabled={!email || resendLoading} className="inline-flex items-center gap-1 text-elora-200 hover:text-elora-300 font-medium disabled:opacity-50">
                        {resendLoading ? <><RefreshCw className="w-3.5 h-3.5 animate-spin" /> Sending…</> : 'Resend code'}
                    </button>
                </div>
                <p className="mt-4 text-center text-sm text-gray-500">Not your email? <Link to="/signup" className="font-medium text-elora-200 hover:text-elora-300">Back to signup</Link></p>
            </div>
        </main>
    );
}
