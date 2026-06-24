import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { EloraLogo } from '../components/EloraLogo';

export default function ForgotPasswordPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const stateEmail = (location.state as { email?: string } | null)?.email ?? '';
  
  const [step, setStep] = useState<'email' | 'password'>('email');
  const [email, setEmail] = useState(stateEmail);
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState('');

  const handleNext = (e: React.FormEvent) => {
    e.preventDefault();
    if (email.trim()) {
      setStep('password');
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (newPassword) {
      // Save locally to match the local storage interceptor on the login page
      localStorage.setItem(`elora_pitch_pass_${email.trim().toLowerCase()}`, newPassword);
    }
    // Navigate straight back to login
    navigate('/login');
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

        <h1 className="font-serif text-3xl text-elora-400 mb-2">Reset your password</h1>
        <p className="text-gray-500 mb-8 text-sm">
          {step === 'email' 
            ? "Enter your email address to continue the password recovery process." 
            : "Choose a new password for your account."}
        </p>

        {error && (
          <div className="mb-4 text-xs font-semibold text-rose-600 bg-rose-50 p-3 rounded-xl border border-rose-200">
            {error}
          </div>
        )}

        {step === 'email' ? (
          <form onSubmit={handleNext} className="space-y-5">
            <div>
              <label className="block text-sm font-medium text-elora-400 mb-1.5" htmlFor="forgot-email">
                Email address
              </label>
              <input
                id="forgot-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full border border-gray-200 rounded-xl px-4 py-3 text-gray-900 bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-elora-200 focus:border-transparent transition-all"
                placeholder="you@example.com"
                autoComplete="email"
              />
            </div>

            <button
              type="submit"
              className="w-full bg-elora-400 hover:bg-elora-300 text-white font-medium rounded-xl px-4 py-3.5 transition-colors shadow-sm flex justify-center items-center"
            >
              Next
            </button>
          </form>
        ) : (
          <form onSubmit={handleSave} className="space-y-5">
            <div>
              <label className="block text-sm font-medium text-elora-400 mb-1.5" htmlFor="new-password">
                New Password
              </label>
              <input
                id="new-password"
                type="password"
                required
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  if (error) setError('');
                }}
                className="w-full border border-gray-200 rounded-xl px-4 py-3 text-gray-900 bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-elora-200 focus:border-transparent transition-all"
                placeholder="••••••••"
              />
            </div>

            <button
              type="submit"
              className="w-full bg-elora-400 hover:bg-elora-300 text-white font-medium rounded-xl px-4 py-3.5 transition-colors shadow-sm flex justify-center items-center"
            >
              Save New Password
            </button>
          </form>
        )}

        <div className="mt-6 flex justify-between items-center">
          {step === 'password' && (
            <button
              type="button"
              onClick={() => setStep('email')}
              className="inline-flex items-center gap-2 text-sm font-medium text-elora-200 hover:text-elora-300 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>
          )}
          <Link to="/login" className="inline-flex items-center gap-2 text-sm font-medium text-elora-200 hover:text-elora-300 transition-colors ml-auto">
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Back to sign in
          </Link>
        </div>
      </section>
    </main>
  );
}