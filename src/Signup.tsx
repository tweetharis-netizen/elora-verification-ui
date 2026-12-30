// src/Signup.tsx
import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { useAuth, UserRole } from './auth/AuthContext';
import { API_BASE } from './services/dataService';

// Signup manages account creation and role registration.
// The selected role is passed to /verify via navigation state so VerifyPage can pre-fill it.
export default function Signup() {
  const navigate = useNavigate();
  const { currentUser, logout, googleSignIn } = useAuth();
  const [selectedRole, setSelectedRole] = useState<UserRole>('teacher');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  const handleGoogleSignIn = async () => {
    try {
      setIsGoogleLoading(true);
      setError('');
      localStorage.setItem('elora_selected_role', selectedRole);
      sessionStorage.setItem('elora_session_role_selected', 'true');
      await googleSignIn(selectedRole);
    } catch (err: any) {
      setIsGoogleLoading(false);
      setError(err?.message || 'Google sign-in failed. Please try again.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError('');
    
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    setLoading(true);
    try {
        const response = await fetch(`${API_BASE}/auth/signup`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: fullName.trim(),
                email: email.trim().toLowerCase(),
                password,
                role: selectedRole,
            }),
            signal: AbortSignal.timeout(30000),
        });

        const payload = await response.json().catch(() => ({}));

        // If the account exists but wasn't verified, redirect to verify page so
        // the user can complete their registration instead of seeing a dead-end error.
        if (!response.ok && payload?.unverified === true) {
            navigate('/verify', {
                state: {
                    email: payload.email || email.trim().toLowerCase(),
                    role: selectedRole,
                    message: 'A verification code was previously sent to this address. Enter it below, or request a new one.',
                },
            });
            return;
        }

        if (!response.ok) {
            throw new Error(payload.error || 'Signup failed. Please try again.');
        }

        // Clear a previous session only when one actually exists. A normal
        // signup should not trigger logout or disturb the existing auth flow.
        if (currentUser) {
            try {
                await logout({ redirect: false, skipRemote: true });
            } catch (_) {}
        }

        navigate('/verify', {
            state: {
                email: email.trim().toLowerCase(),
                role: selectedRole,
                message: payload?.otp_delivery_failed
                    ? 'We could not send the first verification code. Please use “Resend code” below to request a fresh one.'
                    : undefined,
            },
        });
    } catch (err: any) {
        console.error('Signup failed', err);
        if (err?.name === 'AbortError' || err?.name === 'TimeoutError') {
            setError('Signup request timed out. Please check your connection and try again.');
        } else {
            setError(err.message || 'Signup failed. Please try again.');
        }
    } finally {
        setLoading(false);
    }
  };

  return (
    <main className="min-h-screen flex flex-col lg:flex-row w-full bg-white overflow-hidden">
      {/* Left Column: Pitch & Visuals */}
      <div className="relative flex-1 bg-elora-400 flex flex-col justify-center p-8 lg:p-14 overflow-hidden min-h-[38vh] lg:min-h-screen">
        <div className="absolute inset-0 bg-grid opacity-50"></div>

        <div className="relative z-10 max-w-lg mx-auto lg:mx-0 lg:max-w-md">
          <Link to="/" className="inline-block mb-8 lg:mb-12">
            <h1 className="font-serif text-4xl lg:text-5xl text-white tracking-tight">Elora.</h1>
          </Link>

          <h2 className="font-serif text-3xl lg:text-[2.7rem] text-white leading-tight mb-10">
            Your entire classroom, <br /><span className="text-elora-100 italic">supercharged by AI.</span>
          </h2>

          <div className="hidden lg:block relative h-64 w-full perspective-1000">
            <div className="absolute top-0 left-0 w-48 bg-white/10 backdrop-blur-md border border-white/20 rounded-2xl p-4 transform -rotate-6 shadow-xl animate-float">
              <div className="w-8 h-8 rounded-full bg-accent-orange mb-3"></div>
              <div className="h-2 w-24 bg-white/50 rounded mb-2"></div>
              <div className="h-2 w-16 bg-white/30 rounded"></div>
            </div>
            <div className="absolute top-12 right-4 w-56 bg-elora-300/80 backdrop-blur-md border border-white/10 rounded-2xl p-5 transform rotate-3 shadow-2xl animate-float-delayed">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-10 h-10 rounded-lg bg-accent-green flex-shrink-0"></div>
                <div className="w-full">
                  <div className="h-2.5 w-20 bg-white/70 rounded mb-1.5"></div>
                  <div className="h-2 w-12 bg-white/40 rounded"></div>
                </div>
              </div>
              <div className="h-1.5 w-full bg-white/20 rounded-full overflow-hidden mt-4">
                <div className="h-full w-2/3 bg-accent-yellow rounded-full"></div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Column: Form */}
      <div className="flex-1 flex flex-col justify-center bg-white p-8 lg:p-12">
        <div className="w-full max-w-[420px] mx-auto">
          <h3 className="font-serif text-[1.9rem] text-elora-400 mb-2 leading-tight">Set up your Elora space</h3>
          <p className="mb-7 text-gray-500">A calm, shared home for teachers, students, and parents.</p>

          {error && (
            <div className="mb-4 text-xs font-semibold text-rose-600 bg-rose-50 p-3 rounded-xl border border-rose-200">
              {error}
            </div>
          )}

          <div className="space-y-4 mb-5">
            <button
              type="button"
              id="google-signup-btn"
              onClick={handleGoogleSignIn}
              disabled={isGoogleLoading || loading}
              className="group relative flex w-full items-center justify-center gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm font-medium text-gray-700 shadow-sm transition-all duration-200 hover:border-gray-300 hover:bg-gray-50 hover:-translate-y-px hover:shadow-md active:translate-y-0 disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:translate-y-0"
              aria-label="Continue with Google"
            >
              {isGoogleLoading ? (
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

            <div className="flex items-center gap-3">
              <div className="flex-1 h-px bg-gray-200" />
              <span className="text-xs font-medium text-gray-400 uppercase tracking-wider">or sign up with email</span>
              <div className="flex-1 h-px bg-gray-200" />
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-elora-400 mb-2">I am joining as a...</label>
              <div className="grid grid-cols-3 gap-2.5">
                {(['teacher', 'student', 'parent'] as UserRole[]).map((r) => (
                  <label key={r} className="flex-1 cursor-pointer">
                    <input
                      type="radio"
                      name="role"
                      value={r}
                      checked={selectedRole === r}
                      onChange={() => setSelectedRole(r)}
                      disabled={loading}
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
              <label className="block text-sm font-medium text-elora-400 mb-1.5" htmlFor="fullName">What should we call you?</label>
              <input
                type="text"
                id="fullName"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                disabled={loading}
                className="w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-2.5 text-gray-900 transition-all focus:bg-white focus:outline-none focus:ring-2 focus:ring-elora-200 focus:border-transparent disabled:opacity-50"
                placeholder="e.g. Alex Rivera"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-elora-400 mb-1.5" htmlFor="email">School or personal email</label>
              <input
                type="email"
                id="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={loading}
                className="w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-2.5 text-gray-900 transition-all focus:bg-white focus:outline-none focus:ring-2 focus:ring-elora-200 focus:border-transparent disabled:opacity-50"
                placeholder="you@example.com"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-elora-400 mb-1.5" htmlFor="password">Create a secure password</label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  id="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={loading}
                  className="w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-2.5 pr-11 text-gray-900 transition-all focus:bg-white focus:outline-none focus:ring-2 focus:ring-elora-200 focus:border-transparent disabled:opacity-50"
                  placeholder="8+ characters to keep your space safe"
                  required
                  minLength={8}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  disabled={loading}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-elora-400 p-1.5 rounded-lg transition-colors disabled:opacity-50"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="mt-2 flex w-full items-center justify-center rounded-xl bg-elora-400 px-4 py-3 text-white font-medium shadow-sm transition-colors hover:bg-elora-300 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? 'Creating your space…' : 'Begin my journey'}
            </button>
          </form>

          <p className="mt-4 text-center text-xs text-gray-400">
            By registering, you agree to Elora&apos;s{' '}
            <Link to="/terms" className="underline hover:text-gray-600 transition-colors">Terms of Service</Link>{' '}
            and{' '}
            <Link to="/privacy" className="underline hover:text-gray-600 transition-colors">Privacy Policy</Link>.
          </p>

          <p className="mt-4 text-center text-sm text-gray-500">
            Already have an account?{' '}
            <Link to="/login" className="font-medium text-elora-200 hover:text-elora-300 transition-colors">Sign in here</Link>
          </p>
        </div>
      </div>
    </main>
  );
}
