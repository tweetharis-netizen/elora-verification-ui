import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { EloraLogo } from '../components/EloraLogo';
import { API_BASE } from '../services/dataService';

type Step = 'email' | 'password' | 'success';
type FormStatus = 'idle' | 'submitting' | 'error';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ForgotPasswordPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const stateEmail = (location.state as { email?: string } | null)?.email ?? '';
  
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState(stateEmail);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  
  const [status, setStatus] = useState<FormStatus>('idle');
  const [errorMessage, setErrorMessage] = useState('');

  const normalizedEmail = useMemo(() => email.trim(), [email]);

  useEffect(() => {
    // Only use the timer for the email step transition
    if (status !== 'submitting' || step !== 'email') return;

    const timer = window.setTimeout(() => {
      setStatus('idle');
      setStep('password');
    }, 850);

    return () => window.clearTimeout(timer);
  }, [status, step]);

  const handleEmailSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!EMAIL_PATTERN.test(normalizedEmail)) {
      setStatus('error');
      setErrorMessage('Please enter a valid email address to continue.');
      return;
    }

    setErrorMessage('');
    setStatus('submitting');
  };

  const handlePasswordSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (password.length < 8) {
      setStatus('error');
      setErrorMessage('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setStatus('error');
      setErrorMessage('Passwords do not match.');
      return;
    }

    setErrorMessage('');
    setStatus('submitting');
    
    try {
      const response = await fetch(`${API_BASE}/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: normalizedEmail, newPassword: password }),
      });

      if (response.ok) {
        setStatus('idle');
        setStep('success');
      } else {
        const data = await response.json();
        setStatus('error');
        setErrorMessage(data.error || 'Failed to reset password. Please try again.');
      }
    } catch (err) {
      console.error(err);
      setStatus('error');
      setErrorMessage('Failed to connect to the server.');
    }
  };

  const handleEmailChange = (value: string) => {
    setEmail(value);
    if (status === 'error') {
      setStatus('idle');
      setErrorMessage('');
    }
  };

  const handlePasswordChange = (value: string) => {
    setPassword(value);
    if (status === 'error') {
      setStatus('idle');
      setErrorMessage('');
    }
  };

  const handleConfirmPasswordChange = (value: string) => {
    setConfirmPassword(value);
    if (status === 'error') {
      setStatus('idle');
      setErrorMessage('');
    }
  };

  return (
    <main className="min-h-screen w-full bg-elora-400 relative flex items-center justify-center p-4 lg:p-8 overflow-hidden">
      <div className="absolute inset-0 bg-grid opacity-40"></div>

      <div className="absolute top-[-10%] left-[-10%] w-96 h-96 bg-elora-200 rounded-full mix-blend-multiply filter blur-[100px] opacity-50 animate-blob"></div>
      <div className="absolute bottom-[-10%] right-[-10%] w-96 h-96 bg-elora-300 rounded-full mix-blend-multiply filter blur-[100px] opacity-50 animate-blob animation-delay-2000"></div>

      <section className="relative z-10 w-full max-w-md bg-white rounded-3xl shadow-2xl p-8 lg:p-10">
        <Link to="/" className="inline-flex items-center gap-2 text-elora-400 mb-6 hover:opacity-90 transition-opacity">
          <EloraLogo className="w-6 h-6" />
          <span className="font-serif text-2xl tracking-tight">Elora</span>
        </Link>

        {step === 'success' && (
          <div>
            <div className="w-12 h-12 rounded-full bg-[#E5F3EB] text-[#2E7A52] flex items-center justify-center mb-5">
              <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
            </div>
            <h1 className="font-serif text-3xl text-elora-400 mb-3">Password changed</h1>
            <p className="text-gray-600 leading-relaxed">
              Your password has been successfully updated. You can now use your new password to sign in to your account.
            </p>

            <button
              onClick={() => navigate('/login')}
              className="mt-8 w-full bg-elora-400 hover:bg-elora-300 text-white font-medium rounded-xl px-4 py-3.5 transition-colors shadow-sm flex justify-center items-center"
            >
              Sign in
            </button>
          </div>
        )}

        {step === 'password' && (
          <>
            <h1 className="font-serif text-3xl text-elora-400 mb-2">Change password</h1>
            <p className="text-gray-500 mb-8 text-sm">
              Enter a new password below to reset your account password for <span className="font-medium text-gray-800">{normalizedEmail}</span>.
            </p>

            <form onSubmit={handlePasswordSubmit} className="space-y-5" noValidate>
              <div>
                <label className="block text-sm font-medium text-elora-400 mb-1.5" htmlFor="new-password">
                  New password
                </label>
                <input
                  id="new-password"
                  type="password"
                  value={password}
                  onChange={(event) => handlePasswordChange(event.target.value)}
                  className="w-full border border-gray-200 rounded-xl px-4 py-3 text-gray-900 bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-elora-200 focus:border-transparent transition-all"
                  placeholder="••••••••"
                  autoComplete="new-password"
                  aria-invalid={status === 'error'}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-elora-400 mb-1.5" htmlFor="confirm-password">
                  Confirm new password
                </label>
                <input
                  id="confirm-password"
                  type="password"
                  value={confirmPassword}
                  onChange={(event) => handleConfirmPasswordChange(event.target.value)}
                  className="w-full border border-gray-200 rounded-xl px-4 py-3 text-gray-900 bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-elora-200 focus:border-transparent transition-all"
                  placeholder="••••••••"
                  autoComplete="new-password"
                  aria-invalid={status === 'error'}
                />
                {status === 'error' && (
                  <p className="text-sm text-red-600 mt-2">
                    {errorMessage}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={status === 'submitting'}
                className="w-full bg-elora-400 hover:bg-elora-300 disabled:bg-elora-300/70 disabled:cursor-not-allowed text-white font-medium rounded-xl px-4 py-3.5 transition-colors shadow-sm flex justify-center items-center mt-2"
              >
                {status === 'submitting' ? 'Updating...' : 'Update password'}
              </button>
            </form>

            <button 
              onClick={() => { setStep('email'); setStatus('idle'); setErrorMessage(''); }} 
              className="mt-6 inline-flex items-center gap-2 text-sm font-medium text-elora-200 hover:text-elora-300 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              Back
            </button>
          </>
        )}

        {step === 'email' && (
          <>
            <h1 className="font-serif text-3xl text-elora-400 mb-2">Reset your password</h1>
            <p className="text-gray-500 mb-8 text-sm">
              Enter your email address to continue resetting your password.
            </p>

            <form onSubmit={handleEmailSubmit} className="space-y-5" noValidate>
              <div>
                <label className="block text-sm font-medium text-elora-400 mb-1.5" htmlFor="forgot-email">
                  Email address
                </label>
                <input
                  id="forgot-email"
                  type="email"
                  value={email}
                  onChange={(event) => handleEmailChange(event.target.value)}
                  className="w-full border border-gray-200 rounded-xl px-4 py-3 text-gray-900 bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-elora-200 focus:border-transparent transition-all"
                  placeholder="you@example.com"
                  autoComplete="email"
                  aria-invalid={status === 'error'}
                  aria-describedby={status === 'error' ? 'forgot-email-error' : undefined}
                />
                {status === 'error' && (
                  <p id="forgot-email-error" className="text-sm text-red-600 mt-2">
                    {errorMessage}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={status === 'submitting'}
                className="w-full bg-elora-400 hover:bg-elora-300 disabled:bg-elora-300/70 disabled:cursor-not-allowed text-white font-medium rounded-xl px-4 py-3.5 transition-colors shadow-sm flex justify-center items-center"
              >
                {status === 'submitting' ? 'Continuing...' : 'Continue'}
              </button>
            </form>

            <Link to="/login" className="mt-6 inline-flex items-center gap-2 text-sm font-medium text-elora-200 hover:text-elora-300 transition-colors">
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              Back to sign in
            </Link>
          </>
        )}
      </section>
    </main>
  );
}