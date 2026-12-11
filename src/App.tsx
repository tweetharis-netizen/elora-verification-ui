import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { Toaster } from 'react-hot-toast';
import { Menu, X, ArrowRight } from 'lucide-react';
import { Routes, Route, Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute';
import { EloraLogo } from './components/EloraLogo';
import { StepCheckerCard } from './components/StepCheckerCard';
import { useAuth } from './auth/AuthContext';
import { ThemeProvider } from './theme/ThemeProvider';
import { DemoProvider, DemoAuthProvider } from './contexts/DemoContext';
import { DemoTelemetryProvider } from './contexts/DemoTelemetryContext';
import ErrorBoundary from './components/ErrorBoundary';
import { AssignmentProvider } from './contexts/AssignmentContext';

import { LoadingScreen } from './components/LoadingScreen';
import { RouteShellFallback } from './components/NavigationProgress';

// Layout shells
import StudentShellLayout from './components/layout/StudentShellLayout';
import ParentShellLayout from './components/layout/ParentShellLayout';
import TeacherShellLayout from './components/layout/TeacherShellLayout';

// Route-level code-splitting: lazy load pages on demand
const Signup = lazy(() => import('./Signup'));
const Login = lazy(() => import('./Login'));
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage'));
const TeacherDashboardPage = lazy(() => import('./pages/TeacherDashboardPage'));
const TeacherClassroomPage = lazy(() => import('./pages/TeacherClassroomPage'));
const TeacherCopilotPage = lazy(() => import('./pages/TeacherCopilotPage'));
const TeacherAssignmentCreatePage = lazy(() => import('./pages/TeacherAssignmentCreatePage'));
const StudentCopilotPage = lazy(() => import('./pages/StudentCopilotPage'));
const StudentDashboardPage = lazy(() => import('./pages/StudentDashboardPage'));
const StudentClassroomPage = lazy(() => import('./pages/StudentClassroomPage'));
const ParentDashboardPage = lazy(() => import('./pages/ParentDashboardPage'));
const ParentClassroomPage = lazy(() => import('./pages/ParentClassroomPage'));
const ParentCopilotPage = lazy(() => import('./pages/ParentCopilotPage'));
const CalendarWorkspacePage = lazy(() => import('./pages/CalendarWorkspacePage'));
const InternalCopilotInsightsPage = lazy(() => import('./pages/InternalCopilotInsightsPage'));
const OurStoryPage = lazy(() => import('./pages/OurStoryPage'));
const TermsPage = lazy(() => import('./pages/TermsPage'));
const PrivacyPage = lazy(() => import('./pages/PrivacyPage'));
const CopyrightPage = lazy(() => import('./pages/CopyrightPage'));
const VerifyPage = lazy(() => import('./pages/VerifyPage'));
const TeacherAccessCodePage = lazy(() => import('./pages/TeacherAccessCodePage'));
const StudentGamePage = lazy(() => import('./pages/StudentGamePage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const AssignmentStudioPage = lazy(() => import('./pages/AssignmentStudioPage'));
const LibraryPage = lazy(() => import('./pages/LibraryPage'));
const DocsPage = lazy(() => import('./pages/DocsPage'));
const ArticlesPage = lazy(() => import('./pages/ArticlesPage'));
const ArticleDetailPage = lazy(() => import('./pages/ArticleDetailPage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })));
const ComingSoonPage = lazy(() => import('./pages/ComingSoonPage').then((m) => ({ default: m.ComingSoonPage })));
const OAuthDashboard = lazy(() => import('./pages/OAuthDashboard'));
const AuthCallback = lazy(() => import('./pages/AuthCallback'));

// RouteShellFallback: shown while lazy route chunks are loading.
// Shows a minimal skeleton shell (sidebar + header + content rows) so the
// page never goes white during navigation to a new route.
const RouteLoadingFallback = () => <RouteShellFallback />;

// ─── 1) Top Nav ───────────────────────────────────────────────────────────────

export const Header = () => {
  const [isOpen, setIsOpen] = useState(false);
  const location = useLocation();
  const onHome = location.pathname === '/';

  return (
    <header className="sticky top-0 left-0 right-0 z-50 border-b border-white/10 bg-elora-400/95 backdrop-blur-md">
      <div className="max-w-[1400px] mx-auto px-6 h-16 flex items-center justify-between">
        <div className="flex flex-1 items-center">
          <Link to="/" className="inline-flex items-center gap-2.5 text-white hover:opacity-90 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100 rounded">
            <EloraLogo className="w-8 h-8" />
            <span className="font-bold text-xl tracking-tight">Elora</span>
          </Link>
        </div>

        <nav aria-label="Primary navigation" className="hidden md:flex items-center justify-center gap-8 text-sm font-medium text-white/80">
          <a href={onHome ? '#how-it-works' : '/#how-it-works'} className="hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100 rounded px-1 py-0.5">How It Works</a>
          <a href={onHome ? '#subjects' : '/#subjects'} className="hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100 rounded px-1 py-0.5">Subjects</a>
          <Link to="/our-story" className="hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100 rounded px-1 py-0.5">Story</Link>
        </nav>

        <div className="hidden md:flex flex-1 justify-end items-center gap-4">
          <Link to="/login" className="text-sm font-medium text-white/85 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100 rounded px-2 py-1">
            Log in
          </Link>
          <Link
            to="/practise"
            className="bg-white text-elora-400 px-4 py-2 rounded-md text-sm font-semibold hover:bg-white/90 transition-colors shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DDB76A]"
          >
            Start practising
          </Link>
        </div>

        <button
          type="button"
          aria-label={isOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={isOpen}
          className="md:hidden text-white p-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100 rounded"
          onClick={() => setIsOpen(!isOpen)}
        >
          {isOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
        </button>
      </div>

      {/* Mobile Menu */}
      {isOpen && (
        <div className="md:hidden bg-elora-400 border-t border-white/10 px-6 py-4 space-y-3">
          <a href={onHome ? '#how-it-works' : '/#how-it-works'} onClick={() => setIsOpen(false)} className="block py-1.5 text-white/85 hover:text-white font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100 rounded">How It Works</a>
          <a href={onHome ? '#subjects' : '/#subjects'} onClick={() => setIsOpen(false)} className="block py-1.5 text-white/85 hover:text-white font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100 rounded">Subjects</a>
          <Link to="/our-story" onClick={() => setIsOpen(false)} className="block py-1.5 text-white/85 hover:text-white font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100 rounded">Story</Link>
          <div className="pt-3 border-t border-white/10 flex flex-col gap-3">
            <Link to="/login" onClick={() => setIsOpen(false)} className="block py-2 text-white/90 hover:text-white font-medium text-center border border-white/20 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100">
              Log in
            </Link>
            <Link
              to="/practise"
              onClick={() => setIsOpen(false)}
              className="block w-full bg-white text-elora-400 px-4 py-2.5 rounded-md text-sm font-semibold text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DDB76A]"
            >
              Start practising
            </Link>
          </div>
        </div>
      )}
    </header>
  );
};

// ─── 2) Hero ──────────────────────────────────────────────────────────────────

const Hero = ({
  widgetRef,
  highlightWidget,
}: {
  widgetRef: React.RefObject<HTMLDivElement | null>;
  highlightWidget: boolean;
}) => {
  return (
    <section id="hero" className="relative bg-elora-400 text-white py-16 md:py-24 border-b border-white/10 overflow-hidden">
      <div className="absolute inset-0 bg-grid pointer-events-none" />
      <div className="max-w-[1400px] mx-auto px-6 grid lg:grid-cols-12 gap-10 lg:gap-12 items-center relative z-10">
        <div className="lg:col-span-6">
          <p className="text-[#DDB76A] text-xs font-bold uppercase tracking-widest mb-4">
            SINGAPORE SECONDARY · G1–G3 &amp; O-LEVEL
          </p>
          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-sans font-semibold tracking-tight leading-[1.08] mb-5 text-white">
            Stop guessing why you lost marks.
          </h1>
          <p className="text-base sm:text-lg text-white/80 mb-8 max-w-xl leading-relaxed">
            Practise MOE Math and Science step by step, see the exact line where your working broke, and fix weak topics before your next WA.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <Link
              to="/practise"
              className="inline-flex items-center justify-center bg-white text-elora-400 px-6 py-3.5 rounded-lg font-semibold text-sm transition-all hover:bg-white/90 hover:-translate-y-0.5 shadow-md hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DDB76A]"
            >
              Start practising
            </Link>
            <Link
              to="/login"
              className="inline-flex items-center justify-center bg-transparent hover:bg-white/10 text-white px-6 py-3.5 rounded-lg font-medium text-sm transition-all border border-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100"
            >
              Log in
            </Link>
          </div>
        </div>

        <div className="lg:col-span-6">
          <StepCheckerCard cardRef={widgetRef} isHighlighted={highlightWidget} />
        </div>
      </div>
    </section>
  );
};

// ─── 3) Why Not ChatGPT? ──────────────────────────────────────────────────────

const WhyNotChatGPTSection = () => {
  const rows = [
    {
      dimension: 'Feedback',
      generic: 'Dumps the final answer',
      elora: 'Pinpoints the exact broken line',
    },
    {
      dimension: 'Marking',
      generic: 'Generic math steps',
      elora: 'SEAB-style M1 / A1 rubrics',
    },
    {
      dimension: 'Memory',
      generic: 'Starts blank every chat',
      elora: 'Tracks recurring error patterns',
    },
  ];

  return (
    <section id="how-it-works" className="bg-[#FDFBF5] text-elora-400 py-20 md:py-24 border-b border-elora-400/10">
      <div className="max-w-[1400px] mx-auto px-6">
        <div className="max-w-3xl mb-12">
          <p className="text-elora-200 text-xs font-bold uppercase tracking-widest mb-3">
            Why not ChatGPT?
          </p>
          <h2 className="text-3xl sm:text-4xl md:text-5xl font-sans font-semibold tracking-tight text-elora-400 leading-tight">
            Built for Singapore exams, not generic answers.
          </h2>
        </div>

        <div className="w-full">
          <div className="hidden md:grid md:grid-cols-12 md:gap-8 pb-3.5 border-b border-elora-400/15">
            <div className="md:col-span-3" />
            <div className="md:col-span-4 text-xs font-bold uppercase tracking-widest text-elora-300/60">
              Generic AI
            </div>
            <div className="md:col-span-5 text-xs font-bold uppercase tracking-widest text-elora-400 flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-elora-200" aria-hidden="true" />
              Elora
            </div>
          </div>

          <div className="divide-y divide-elora-400/12 border-t md:border-t-0 border-b border-elora-400/15">
            {rows.map((row) => (
              <div
                key={row.dimension}
                className="py-5 md:py-6 grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-8 md:items-baseline"
              >
                <div className="md:col-span-3 text-xs font-bold uppercase tracking-widest text-elora-200">
                  {row.dimension}
                </div>
                <div className="grid grid-cols-2 gap-5 md:contents">
                  <div className="md:col-span-4">
                    <span className="block md:hidden text-[11px] font-bold uppercase tracking-wider text-elora-300/60 mb-1">
                      Generic AI
                    </span>
                    <span className="text-sm sm:text-base text-elora-300/75 leading-relaxed">
                      {row.generic}
                    </span>
                  </div>
                  <div className="md:col-span-5">
                    <span className="block md:hidden text-[11px] font-bold uppercase tracking-wider text-elora-400 mb-1">
                      Elora
                    </span>
                    <span className="text-sm sm:text-base font-semibold text-elora-400 leading-relaxed">
                      {row.elora}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

// ─── 4) Supported Syllabuses ──────────────────────────────────────────────────

const SupportedSyllabusesSection = () => {
  const syllabuses = [
    {
      subject: 'Additional Mathematics',
      tag: 'Sec 3–4 · G3 & O-Level',
      summary: 'Quadratic inequalities & equations, surds & indices, algebraic manipulation',
    },
    {
      subject: 'Mathematics (E-Math)',
      tag: 'Sec 1–4 · G1–G3 & O-Level',
      summary: 'Linear inequalities & quadratic graphs, congruence & Pythagoras, statistics',
    },
    {
      subject: 'Physics',
      tag: 'Sec 3–4 · G3 & O-Level',
      summary: "Kinematics & motion graphs, uniformly accelerated motion, Newton's laws & forces",
    },
    {
      subject: 'Lower Secondary Science',
      tag: 'Sec 1–2 · G1–G3',
      summary: 'Plant & animal cell structure, elements, compounds & mixtures, physical & chemical changes',
    },
  ];

  return (
    <section id="subjects" className="bg-elora-300 text-white py-20 md:py-24 border-b border-white/10 relative overflow-hidden">
      <div className="absolute inset-0 bg-grid pointer-events-none opacity-30" />
      <div className="max-w-[1400px] mx-auto px-6 relative z-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
          <div className="max-w-2xl">
            <p className="text-[#DDB76A] text-xs font-bold uppercase tracking-widest mb-3">
              Supported Syllabuses
            </p>
            <h2 className="text-3xl sm:text-4xl md:text-5xl font-sans font-semibold tracking-tight text-white leading-tight">
              Focused on what actually matters.
            </h2>
          </div>
          <Link
            to="/practise"
            className="inline-flex items-center gap-2 self-start md:self-auto text-sm font-semibold text-white bg-white/10 hover:bg-white/15 border border-white/20 px-5 py-2.5 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DDB76A]"
          >
            Start practising
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="border-t border-b border-white/15 divide-y divide-white/12">
          {syllabuses.map((item) => (
            <div
              key={item.subject}
              className="py-5 md:py-6 grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-6 md:items-baseline"
            >
              <h3 className="md:col-span-4 text-lg font-semibold text-white tracking-tight">
                {item.subject}
              </h3>
              <span className="md:col-span-3 text-[11px] font-bold uppercase tracking-wider text-[#DDB76A]">
                {item.tag}
              </span>
              <p className="md:col-span-5 text-sm text-white/80 leading-relaxed">
                {item.summary}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

// ─── 5) Minimal Footer ────────────────────────────────────────────────────────

export const Footer = () => {
  return (
    <footer className="bg-elora-400 text-white/75 py-12 border-t border-white/10">
      <div className="max-w-[1400px] mx-auto px-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 pb-8 border-b border-white/10">
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 text-white hover:opacity-90 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100 rounded self-start"
          >
            <EloraLogo className="w-6 h-6 shrink-0" />
            <span className="text-sm font-medium">Elora · Built in Singapore by Shaik Haris.</span>
          </Link>

          <nav aria-label="Footer links" className="flex flex-wrap items-center gap-6 text-sm">
            <Link to="/our-story" className="hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100 rounded">
              Story
            </Link>
            <a
              href="https://github.com/tweetharis-netizen"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100 rounded"
            >
              GitHub
            </a>
            <a
              href="https://www.linkedin.com/in/shaik-haris-107b45391"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100 rounded"
            >
              LinkedIn
            </a>
            <a
              href="mailto:tweetharis@gmail.com"
              className="hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100 rounded"
            >
              tweetharis@gmail.com
            </a>
          </nav>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-white/55">
          <p>© 2026 Elora.</p>
          <div className="flex items-center gap-6">
            <Link to="/privacy" className="hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100 rounded">
              Privacy Policy
            </Link>
            <Link to="/terms" className="hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100 rounded">
              Terms of Service
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
};

// ─── Home Page ────────────────────────────────────────────────────────────────

const Home = () => {
  const widgetRef = useRef<HTMLDivElement | null>(null);
  const [highlightWidget, setHighlightWidget] = useState(false);
  const location = useLocation();

  const focusStepChecker = () => {
    const el = widgetRef.current ?? document.getElementById('step-checker');
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.focus({ preventScroll: true });
    setHighlightWidget(true);
    window.setTimeout(() => setHighlightWidget(false), 1600);
  };

  useEffect(() => {
    // Set canonical URL for homepage to avoid duplicate/alternative content issues
    const existingCanonical = document.querySelector('link[rel="canonical"]');
    if (existingCanonical) {
      existingCanonical.setAttribute('href', 'https://e-lora.dev/');
    } else {
      const canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      canonical.setAttribute('href', 'https://e-lora.dev/');
      document.head.appendChild(canonical);
    }
  }, []);

  useEffect(() => {
    if (!location.hash) return;
    const id = location.hash.replace('#', '');
    if (id === 'step-checker') {
      const timer = window.setTimeout(focusStepChecker, 80);
      return () => window.clearTimeout(timer);
    }
    const target = document.getElementById(id);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth' });
    }
  }, [location.hash]);

  return (
    <div className="min-h-screen bg-elora-400 selection:bg-elora-100 selection:text-white">
      <Header />
      <main>
        <Hero widgetRef={widgetRef} highlightWidget={highlightWidget} />
        <WhyNotChatGPTSection />
        <SupportedSyllabusesSection />
      </main>
      <Footer />
    </div>
  );
};

// ─── App / Router ─────────────────────────────────────────────────────────────

export default function App() {
  const { role, currentUser, isAuthLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  // PITCH BYPASS: Intercept any Supabase PASSWORD_RECOVERY deep-link.
  // When the user clicks a real Supabase reset-password email, Supabase
  // redirects back to the app with #access_token=...&type=recovery in the
  // URL hash. We immediately strip the hash and send them to our own
  // frontend-only /forgot-password page so the Supabase-hosted recovery UI
  // NEVER renders.
  useEffect(() => {
    const hash = window.location.hash;
    if (hash && hash.includes('type=recovery')) {
      // Clear the dangerous hash so Supabase's client SDK can't act on it
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      // Redirect to our frontend-only pitch password reset page
      window.location.replace('/forgot-password');
    }
  }, []);

  // Fallback OAuth interceptor (in case Supabase doesn't respect /auth/callback whitelist):
  useEffect(() => {
    if (!isAuthLoading && currentUser && location.pathname === '/') {
      try {
        const isPending = localStorage.getItem('elora_oauth_redirect_pending') === 'true';
        if (isPending) {
          localStorage.removeItem('elora_oauth_redirect_pending');
          const roleStr = localStorage.getItem('role');
          const targetRole = (currentUser.role && (currentUser.role === 'teacher' || currentUser.role === 'student' || currentUser.role === 'parent'))
            ? currentUser.role
            : (roleStr && ['teacher', 'student', 'parent'].includes(roleStr))
            ? roleStr
            : null;

          if (targetRole) {
            navigate(`/${targetRole}/dashboard`, { replace: true });
          } else {
            navigate('/login', { replace: true, state: { needsRoleSelection: true } });
          }
        }
      } catch (err) {
        console.error('Error handling OAuth redirect:', err);
      }
    }
  }, [currentUser, isAuthLoading, location.pathname, navigate]);

  // Show clean, minimal loading screen until initial auth state is hydrated.
  // Never show authenticated dashboard or flash wrong role/account before auth settles.
  if (isAuthLoading && !location.pathname.startsWith('/demo') && !location.pathname.startsWith('/practise')) {
    return <LoadingScreen message="Loading Elora…" />;
  }

  return (
    <ThemeProvider role={role}>
      <ErrorBoundary>
        <AssignmentProvider>
          <Toaster position="bottom-center" />
          <Suspense fallback={<RouteLoadingFallback />}>
            <Routes>
              {/* Public routes */}
              <Route path="/" element={<Home />} />
              <Route path="/auth/callback" element={<AuthCallback />} />
              <Route path="/signup" element={<Signup />} />
              <Route path="/login" element={<Login />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/verify" element={<VerifyPage />} />
              <Route path="/teacher/access-code" element={<TeacherAccessCodePage />} />
              <Route path="/access-code" element={<TeacherAccessCodePage />} />
              <Route path="/our-story" element={<OurStoryPage />} />
              <Route path="/story" element={<Navigate to="/our-story" replace />} />
              <Route path="/articles" element={<ArticlesPage />} />
              <Route path="/articles/:slug" element={<ArticleDetailPage />} />
              <Route path="/terms" element={<TermsPage />} />
              <Route path="/privacy" element={<PrivacyPage />} />
              <Route path="/copyright" element={<CopyrightPage />} />
              <Route
                path="/practise"
                element={
                  <DemoTelemetryProvider>
                    <DemoProvider>
                      <DemoAuthProvider>
                        <StudentCopilotPage />
                      </DemoAuthProvider>
                    </DemoProvider>
                  </DemoTelemetryProvider>
                }
              />
              <Route
                path="/demo/*"
                element={
                  <DemoTelemetryProvider>
                    <DemoProvider>
                      <DemoAuthProvider>
                        <Routes>
                          <Route path="teacher" element={<TeacherCopilotPage />} />
                          <Route path="student" element={<Navigate to="/practise" replace />} />
                          <Route path="parent" element={<ParentCopilotPage />} />
                        </Routes>
                      </DemoAuthProvider>
                    </DemoProvider>
                  </DemoTelemetryProvider>
                }
              />
              <Route path="/teacher" element={<ProtectedRoute allowedRole="teacher" />}>
                <Route element={<TeacherShellLayout />}>
                  <Route index element={<Navigate to="dashboard" replace />} />
                  <Route path="dashboard" element={<TeacherDashboardPage embeddedInShell />} />
                  <Route path="overview" element={<Navigate to="dashboard" replace />} />
                  <Route path="classes" element={<TeacherDashboardPage activeTab="classes" embeddedInShell />} />
                  <Route path="classes/:classId" element={<TeacherClassroomPage embeddedInShell />} />
                  <Route path="assignments" element={<TeacherDashboardPage activeTab="assignments" embeddedInShell />} />
                  <Route path="assignments/new" element={<TeacherAssignmentCreatePage />} />
                  <Route path="assignments/studio" element={<AssignmentStudioPage embeddedInShell />} />
                  <Route path="missions/new" element={<Navigate to="assignments/new" replace />} />
                  <Route path="work" element={<Navigate to="dashboard" replace />} />
                  <Route path="copilot" element={<TeacherCopilotPage embeddedInShell />} />
                  <Route path="calendar" element={<CalendarWorkspacePage role="teacher" embeddedInShell />} />
                  <Route path="library" element={<LibraryPage role="teacher" embeddedInShell />} />
                  <Route path="settings" element={<SettingsPage role="teacher" />} />
                  <Route path="reports" element={<Navigate to="dashboard#reports" replace />} />
                  <Route path="docs" element={<DocsPage />} />
                  <Route path="demo/docs" element={<DocsPage />} />
                  <Route path="demo/assignments/studio" element={<AssignmentStudioPage embeddedInShell />} />
                </Route>
              </Route>

              <Route path="/student" element={<ProtectedRoute allowedRole="student" />}>
                <Route element={<StudentShellLayout />}>
                  <Route index element={<Navigate to="dashboard" replace />} />
                  <Route path="dashboard" element={<StudentDashboardPage embeddedInShell />} />
                  <Route path="classes" element={<StudentDashboardPage activeTab="classes" embeddedInShell />} />
                  <Route path="class/:classId" element={<StudentClassroomPage />} />
                  <Route path="assignments" element={<StudentDashboardPage activeTab="assignments" embeddedInShell />} />
                  <Route path="copilot" element={<StudentCopilotPage embeddedInShell />} />
                  <Route path="calendar" element={<CalendarWorkspacePage role="student" embeddedInShell />} />
                  <Route path="library" element={<LibraryPage role="student" embeddedInShell />} />
                  <Route path="settings" element={<SettingsPage role="student" />} />
                  <Route path="docs" element={<DocsPage />} />
                  <Route path="play" element={<StudentGamePage />} />
                  <Route path="play/:packId" element={<StudentGamePage />} />
                  <Route path="assignments/:id" element={<StudentGamePage />} />

                  {/* Student Demo Routes */}
                  <Route path="demo" element={<StudentDashboardPage embeddedInShell />} />
                  <Route path="demo/dashboard" element={<StudentDashboardPage embeddedInShell />} />
                  <Route path="demo/classes" element={<StudentDashboardPage activeTab="classes" embeddedInShell />} />
                  <Route path="demo/class/:classId" element={<StudentClassroomPage />} />
                  <Route path="demo/assignments" element={<StudentDashboardPage activeTab="assignments" embeddedInShell />} />
                  <Route path="demo/copilot" element={<StudentCopilotPage embeddedInShell />} />
                  <Route path="demo/calendar" element={<CalendarWorkspacePage role="student" embeddedInShell />} />
                  <Route path="demo/library" element={<LibraryPage role="student" embeddedInShell />} />
                  <Route path="demo/settings" element={<SettingsPage role="student" />} />
                  <Route path="demo/docs" element={<DocsPage />} />
                </Route>
              </Route>

              <Route path="/parent" element={<ProtectedRoute allowedRole="parent" />}>
                <Route element={<ParentShellLayout />}>
                  <Route index element={<Navigate to="dashboard" replace />} />
                  <Route path="dashboard" element={<ParentDashboardPage embeddedInShell />} />
                  <Route path="child/:childId/class/:classId" element={<ParentClassroomPage />} />
                  <Route path="copilot" element={<ParentCopilotPage embeddedInShell />} />
                  <Route path="calendar" element={<CalendarWorkspacePage role="parent" embeddedInShell />} />
                  <Route path="library" element={<LibraryPage role="parent" embeddedInShell />} />
                  <Route path="settings" element={<SettingsPage role="parent" />} />
                  <Route path="docs" element={<DocsPage />} />
                  <Route path="demo/docs" element={<DocsPage />} />
                </Route>
              </Route>

              <Route element={<ProtectedRoute />}>
                <Route path="/internal/copilot-insights" element={<InternalCopilotInsightsPage />} />
              </Route>

              {/* Google OAuth profile view — shown after OAuth redirect */}
              <Route
                path="/oauth-dashboard"
                element={
                  <ProtectedRoute>
                    <OAuthDashboard />
                  </ProtectedRoute>
                }
              />

              {/* Legacy /dashboard → teacher dashboard (backward compat) */}
              <Route path="/dashboard" element={<Navigate to="/teacher/dashboard" replace />} />

              {/* Specific routes */}
              <Route path="/404" element={<NotFoundPage />} />
              <Route path="/coming-soon" element={<ComingSoonPage />} />

              {/* Catch-all: 404 page */}
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </AssignmentProvider>
      </ErrorBoundary>
    </ThemeProvider>
  );
}
