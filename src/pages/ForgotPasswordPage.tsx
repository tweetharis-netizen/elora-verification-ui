import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';

type Step = 'email' | 'otp';

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  // Step 1: Request OTP email via the real backend
  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.trim()) {
      setError('Please enter your email address.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });
      // Always returns 200 for enumeration safety — just advance the step.
      if (!res.ok) throw new Error('Request failed. Please try again.');
      setStep('otp');
    } catch (err: any) {
      setError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  // Step 2: Submit OTP + new password to the real backend
  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    // Hard client-side guards — mirrors the backend validation
    if (!otp.trim()) {
      setError('Reset code is required.');
      return;
    }
    if (otp.trim().length !== 6 || !/^\d{6}$/.test(otp.trim())) {
      setError('Reset code must be exactly 6 digits.');
      return;
    }
    if (!newPassword) {
      setError('New password is required.');
      return;
    }
    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          otp: otp.trim(),
          newPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Password reset failed. Please try again.');
      }
      // Success — redirect to login
      navigate('/login', { state: { passwordResetSuccess: true } });
    } catch (err: any) {
      setError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex items-center justify-center min-h-screen bg-[#2D213F]">
      <div className="bg-white p-8 rounded-xl shadow-2xl max-w-md w-full">
        <h2 className="text-2xl font-bold mb-2 text-center text-gray-800">
          {step === 'email' ? 'Reset your password' : 'Enter your reset code'}
        </h2>
        <p className="text-sm text-gray-500 text-center mb-6">
          {step === 'email'
            ? "Enter your email and we'll send you a 6-digit code."
            : `We sent a 6-digit code to ${email}. Enter it below along with your new password.`}
        </p>

        {error && (
          <div className="mb-4 text-xs font-semibold text-rose-600 bg-rose-50 p-3 rounded-lg border border-rose-200">
            {error}
          </div>
        )}

        {/* ── Step 1: Email ── */}
        {step === 'email' && (
          <form onSubmit={handleRequestOtp}>
            <label className="block text-sm font-medium mb-2 text-gray-700">
              Email address
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full p-3 border border-gray-300 rounded-lg mb-4 text-black focus:outline-none focus:ring-2 focus:ring-[#2D213F]"
              placeholder="you@example.com"
              required
              disabled={loading}
              autoComplete="email"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-[#2D213F] text-white p-3 rounded-lg font-semibold hover:bg-[#3d2d55] transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {loading ? 'Sending…' : 'Send Reset Code'}
            </button>
          </form>
        )}

        {/* ── Step 2: OTP + New Password ── */}
        {step === 'otp' && (
          <form onSubmit={handleResetPassword}>
            <label className="block text-sm font-medium mb-2 text-gray-700">
              6-Digit Reset Code <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
              className="w-full p-3 border border-gray-300 rounded-lg mb-4 text-black text-center tracking-widest text-xl focus:outline-none focus:ring-2 focus:ring-[#2D213F]"
              placeholder="000000"
              required
              disabled={loading}
              autoComplete="one-time-code"
            />
            <label className="block text-sm font-medium mb-2 text-gray-700">
              New Password <span className="text-rose-500">*</span>
            </label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full p-3 border border-gray-300 rounded-lg mb-4 text-black focus:outline-none focus:ring-2 focus:ring-[#2D213F]"
              placeholder="Minimum 8 characters"
              required
              minLength={8}
              disabled={loading}
              autoComplete="new-password"
            />
            <label className="block text-sm font-medium mb-2 text-gray-700">
              Confirm New Password <span className="text-rose-500">*</span>
            </label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full p-3 border border-gray-300 rounded-lg mb-4 text-black focus:outline-none focus:ring-2 focus:ring-[#2D213F]"
              placeholder="Repeat password"
              required
              minLength={8}
              disabled={loading}
              autoComplete="new-password"
            />
            <button
              type="submit"
              disabled={loading || !otp.trim() || !newPassword || !confirmPassword}
              className="w-full bg-[#2D213F] text-white p-3 rounded-lg font-semibold hover:bg-[#3d2d55] transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {loading ? 'Resetting…' : 'Reset Password'}
            </button>
            <button
              type="button"
              onClick={() => { setStep('email'); setOtp(''); setNewPassword(''); setConfirmPassword(''); setError(''); }}
              className="mt-3 w-full text-center text-sm text-gray-500 hover:text-gray-700 transition-colors"
              disabled={loading}
            >
              ← Resend code
            </button>
          </form>
        )}

        <button
          type="button"
          onClick={() => navigate('/login')}
          className="mt-4 w-full text-center text-sm text-[#2D213F] hover:underline"
          disabled={loading}
        >
          Back to Login
        </button>
      </div>
    </div>
  );
}