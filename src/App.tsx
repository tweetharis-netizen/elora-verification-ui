import React, { useState, useEffect, lazy, Suspense } from 'react';
import { Toaster } from 'react-hot-toast';
import { motion } from 'framer-motion';
import {
  CheckCircle2, Clock, Users, BookOpen, MessageSquare, BarChart3, Shield,
  Sparkles, Menu, X, ChevronRight, ChevronDown, Mail, GraduationCap, Heart,
  Copy, ExternalLink, Check
} from 'lucide-react';
import { Routes, Route, Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute';
import { API_BASE } from './services/dataService';
import { EloraLogo } from './components/EloraLogo';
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
const StudentGamePage = lazy(() => import('./pages/StudentGamePage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const AssignmentStudioPage = lazy(() => import('./pages/AssignmentStudioPage'));
const LibraryPage = lazy(() => import('./pages/LibraryPage'));
const DocsPage = lazy(() => import('./pages/DocsPage'));
const ArticlesPage = lazy(() => import('./pages/ArticlesPage'));
const ArticleDetailPage = lazy(() => import('./pages/ArticleDetailPage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })));
const OAuthDashboard = lazy(() => import('./pages/OAuthDashboard'));
const AuthCallback = lazy(() => import('./pages/AuthCallback'));

// RouteShellFallback: shown while lazy route chunks are loading.
// Shows a minimal skeleton shell (sidebar + header + content rows) so the
// page never goes white during navigation to a new route.
const RouteLoadingFallback = () => <RouteShellFallback />;

// ─── Homepage components ──────────────────────────────────────────────────────


export const Header = () => {
  const [isOpen, setIsOpen] = useState(false);
  const location = useLocation();
  const onHome = location.pathname === '/';

  return (
    <header className="absolute top-0 left-0 right-0 z-50 border-b border-white/10 bg-elora-400/80 backdrop-blur-md">
      <div className="max-w-[1400px] mx-auto px-6 h-16 flex items-center justify-between">
        <div className="flex flex-1 items-center gap-2 cursor-pointer text-white">
          <Link to="/" className="flex items-center gap-2.5 hover:opacity-90 transition-opacity">
            <EloraLogo className="w-8 h-8" />
            <span className="font-bold text-xl tracking-tight">Elora <span className="text-elora-100 font-normal text-sm">EdTech</span></span>
          </Link>
        </div>

        <nav className="hidden md:flex items-center justify-center gap-8 text-sm font-medium text-white/80">
          <a href={onHome ? '#features' : '/#features'} className="hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100 rounded">Platform</a>
          <a href={onHome ? '#roles' : '/#roles'} className="hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100 rounded">Roles</a>
          <Link to="/articles" className="hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100 rounded">Articles</Link>
          <Link to="/our-story" className="hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100 rounded">Story</Link>
        </nav>

        <div className="hidden md:flex flex-1 justify-end items-center gap-4">
          <Link to="/login" className="text-sm font-medium text-white/80 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100 rounded">Log in</Link>
          <Link to="/signup" className="bg-white text-elora-400 px-4 py-2 rounded-md text-sm font-medium hover:bg-white/90 transition-colors shadow-sm hover:shadow block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100">
            Create account
          </Link>
        </div>

        <button className="md:hidden text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100 rounded" onClick={() => setIsOpen(!isOpen)}>
          {isOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
        </button>
      </div>

      {/* Mobile Menu */}
      {isOpen && (
        <div className="md:hidden bg-elora-400 border-b border-white/10 px-6 py-4 space-y-4">
          <a href={onHome ? '#features' : '/#features'} onClick={() => setIsOpen(false)} className="block text-white/80 hover:text-white font-medium">Platform</a>
          <a href={onHome ? '#roles' : '/#roles'} onClick={() => setIsOpen(false)} className="block text-white/80 hover:text-white font-medium">Roles</a>
          <Link to="/articles" onClick={() => setIsOpen(false)} className="block text-white/80 hover:text-white font-medium">Articles</Link>
          <Link to="/our-story" onClick={() => setIsOpen(false)} className="block text-white/80 hover:text-white font-medium">Story</Link>
          <div className="pt-4 border-t border-white/10 flex flex-col gap-3">
            <Link to="/login" onClick={() => setIsOpen(false)} className="block text-white/80 hover:text-white font-medium text-center">Log in</Link>
            <Link to="/signup" onClick={() => setIsOpen(false)} className="block w-full bg-white text-elora-400 px-4 py-2 rounded-md text-sm font-medium text-center">
              Create account
            </Link>
          </div>
        </div>
      )}
    </header>
  );
};

// ─── 1) Hero ──────────────────────────────────────────────────────────────────

const Hero = () => {
  return (
    <section id="hero" className="relative bg-elora-400 text-white pt-32 pb-24 border-b border-white/10 overflow-hidden min-h-[90vh] flex items-center">
      <div className="absolute inset-0 bg-grid pointer-events-none"></div>
      <div className="max-w-[1400px] mx-auto px-6 grid lg:grid-cols-2 gap-12 items-center relative z-10 w-full">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease: "easeOut" }}
        >
          <h1 className="text-5xl md:text-7xl font-sans font-medium tracking-tight leading-[1.05] mb-6">
            The intelligent <br />
            <span className="font-serif italic text-elora-100">platform</span> for education
          </h1>
          <p className="text-lg text-white/70 mb-8 max-w-xl leading-relaxed">
            Connect classrooms and restore calm to the learning experience. Elora brings teachers, students, and parents together with role-scoped workflows and clear insights—reducing administrative load so educators can focus on mentoring.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <a
              href="#roles"
              className="bg-white text-elora-400 px-8 py-3 rounded-lg font-medium transition-all hover:-translate-y-0.5 shadow-md hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100"
            >
              Explore role demos
            </a>
            <Link
              to="/our-story"
              className="flex items-center justify-center bg-transparent hover:bg-white/5 text-white px-8 py-3 rounded-lg font-medium transition-all hover:-translate-y-0.5 border border-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100"
            >
              Our Story
            </Link>
          </div>
        </motion.div>

        {/* Hero Tiles Cluster */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3, duration: 0.8 }}
          className="relative h-[500px] w-full hidden lg:block perspective-1000"
        >
          {/* Tile 1: Leaderboard */}
          <motion.div
            initial={{ opacity: 0, y: 20, rotateX: 10 }}
            animate={{ opacity: 1, y: 0, rotateX: 0 }}
            transition={{ duration: 0.5, delay: 0.1, ease: "easeOut" }}
            className="absolute top-10 right-10 w-64 bg-white rounded-xl border border-elora-400/10 shadow-2xl p-5 text-elora-400 z-20 hover:-translate-y-2 transition-transform duration-300"
          >
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-elora-400/10">
              <h3 className="font-semibold text-sm">Class 3E Leaderboard</h3>
              <span className="text-[10px] uppercase tracking-wider bg-accent-green/20 text-accent-green px-2 py-1 rounded font-bold">Live</span>
            </div>
            <div className="space-y-3">
              {[
                { name: 'Alex M.', score: '2,450 XP', rank: 1 },
                { name: 'Priya K.', score: '2,310 XP', rank: 2 },
                { name: 'Sam T.', score: '2,100 XP', rank: 3 },
              ].map((student, i) => (
                <div key={i} className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-3">
                    <span className="text-elora-100 font-mono text-xs font-medium w-4">{student.rank}</span>
                    <span className="font-medium">{student.name}</span>
                  </div>
                  <span className="text-elora-200 font-mono text-xs bg-elora-100/10 px-2 py-1 rounded">{student.score}</span>
                </div>
              ))}
            </div>
          </motion.div>

          {/* Tile 2: Assignments */}
          <motion.div
            initial={{ opacity: 0, y: 20, rotateX: 10 }}
            animate={{ opacity: 1, y: 0, rotateX: 0 }}
            transition={{ duration: 0.5, delay: 0.2, ease: "easeOut" }}
            className="absolute top-48 left-0 w-72 bg-white rounded-xl border border-elora-400/10 shadow-2xl p-5 text-elora-400 z-30 hover:-translate-y-2 transition-transform duration-300"
          >
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-elora-400/10">
              <h3 className="font-semibold text-sm">Active Assignments</h3>
              <BookOpen className="w-4 h-4 text-elora-100" />
            </div>
            <div className="space-y-3">
              <div className="flex items-start gap-3 p-3 rounded-lg bg-elora-100/5 border border-elora-100/20">
                <CheckCircle2 className="w-4 h-4 text-accent-green mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-medium">Biology Quiz</p>
                  <p className="text-xs text-elora-200 mt-1">24/30 submitted</p>
                </div>
              </div>
              <div className="flex items-start gap-3 p-3 rounded-lg border border-elora-400/10">
                <Clock className="w-4 h-4 text-accent-orange mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-medium">History Essay</p>
                  <p className="text-xs text-elora-200 mt-1">Due in 2 days</p>
                </div>
              </div>
            </div>
          </motion.div>

          {/* Tile 3: Chart */}
          <motion.div
            initial={{ opacity: 0, y: 20, rotateX: 10 }}
            animate={{ opacity: 1, y: 0, rotateX: 0 }}
            transition={{ duration: 0.5, delay: 0.3, ease: "easeOut" }}
            className="absolute bottom-4 right-24 w-80 bg-white rounded-xl border border-elora-400/10 shadow-2xl p-5 text-elora-400 z-10 hover:-translate-y-2 transition-transform duration-300"
          >
            <div className="flex items-center justify-between mb-6">
              <h3 className="font-semibold text-sm">Weekly Engagement</h3>
              <span className="text-[10px] font-bold uppercase tracking-wider text-accent-green bg-accent-green/10 px-2 py-1 rounded">+12% vs last week</span>
            </div>
            <div className="h-32 w-full min-w-[280px] overflow-hidden flex items-end justify-between px-2 pt-2">
              <svg viewBox="0 0 280 128" className="w-full h-full" preserveAspectRatio="none">
                <rect x="18" y={128 - (40 / 100) * 128} width="32" height={(40 / 100) * 128} rx="4" fill="var(--color-elora-100)" />
                <rect x="74" y={128 - (65 / 100) * 128} width="32" height={(65 / 100) * 128} rx="4" fill="var(--color-elora-100)" />
                <rect x="130" y={128 - (85 / 100) * 128} width="32" height={(85 / 100) * 128} rx="4" fill="var(--color-accent-pink)" />
                <rect x="186" y={128 - (55 / 100) * 128} width="32" height={(55 / 100) * 128} rx="4" fill="var(--color-elora-100)" />
                <rect x="242" y={128 - (90 / 100) * 128} width="32" height={(90 / 100) * 128} rx="4" fill="var(--color-elora-100)" />
              </svg>
            </div>
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
};

// ─── 2) Tour ──────────────────────────────────────────────────────────────────

const PerspectivesSection = () => {
  const perspectives = [
    {
      title: 'Teacher',
      subtitle: 'Co-Pilot',
      icon: Users,
      color: 'text-accent-orange',
      bg: 'bg-accent-orange/20',
      border: 'border-accent-orange/20',
      bullets: [
        'Draft unit plans and lesson outlines in minutes.',
        'Identify where students need support without drowning in raw data.',
        'Draft clear, constructive parent updates ready for quick review.',
      ],
      link: '/demo/teacher',
      cta: 'Enter Teacher Demo'
    },
    {
      title: 'Student',
      subtitle: 'Guide',
      icon: BookOpen,
      color: 'text-accent-green',
      bg: 'bg-accent-green/20',
      border: 'border-accent-green/20',
      bullets: [
        'Ask questions and receive explanations calibrated to your level.',
        'Reinforce understanding with step-by-step guided practice.',
        'Review bite-sized summaries to consolidate what you have learned.',
      ],
      link: '/demo/student',
      cta: 'Enter Student Demo'
    },
    {
      title: 'Parent',
      subtitle: 'Advocate',
      icon: Shield,
      color: 'text-accent-pink',
      bg: 'bg-accent-pink/20',
      border: 'border-accent-pink/20',
      bullets: [
        'Prepare meaningful questions for parent-teacher conferences.',
        'Turn academic concerns into actionable next steps at home.',
        'Understand classroom progress without navigating complex dashboards.',
      ],
      link: '/demo/parent',
      cta: 'Enter Parent Demo'
    },
  ];

  return (
    <section id="roles" className="bg-elora-400 text-white py-32 border-b border-white/10 relative overflow-hidden">
      <div className="absolute inset-0 bg-grid pointer-events-none opacity-40"></div>
      <div className="max-w-[1400px] mx-auto px-6 relative z-10">
        <div className="text-center max-w-3xl mx-auto mb-20">
          <p className="text-[#DDB76A] text-xs font-bold uppercase tracking-widest mb-4">One Platform</p>
          <h2 className="text-4xl md:text-5xl font-sans font-medium mb-6 tracking-tight">
            One platform. <span className="font-serif italic text-accent-pink">Three perspectives.</span>
          </h2>
          <p className="text-white/70 text-lg leading-relaxed">
            Choose a profile below to learn more about the end-to-end flow exactly as it's used in the classroom.
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-8 perspective-1000">
          {perspectives.map((p, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, y: 30, rotateX: 8 }}
              whileInView={{ opacity: 1, y: 0, rotateX: 0 }}
              viewport={{ once: true, margin: '-80px' }}
              transition={{ duration: 0.5, delay: i * 0.12 }}
              className="group relative p-8 rounded-3xl bg-white/5 border border-white/10 hover:bg-white/10 transition-all shadow-xl hover:-translate-y-2 duration-300 flex flex-col min-h-[430px]"
            >
              <div className="absolute top-6 right-6 text-[10px] font-bold uppercase tracking-widest text-white/30">
                {p.subtitle}
              </div>
              <div className={`w-12 h-12 ${p.bg} ${p.color} rounded-xl flex items-center justify-center mb-6 border ${p.border} group-hover:scale-110 transition-transform`}>
                <p.icon className="w-6 h-6" />
              </div>
              <h3 className="text-2xl font-medium mb-3 text-white">{p.title}</h3>
              <ul className="text-white/60 text-sm leading-relaxed mb-10 flex-grow space-y-2">
                {p.bullets.map((bullet, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="mt-[7px] h-1.5 w-1.5 rounded-full bg-white/60 shrink-0" />
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>
              
              <Link
                to={p.link}
                className="inline-flex items-center gap-1.5 text-neutral-400 hover:text-white transition-colors duration-200 font-bold text-sm mt-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100 rounded"
              >
                {p.cta} <ChevronRight className="w-4 h-4 shrink-0" />
              </Link>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
};

// ─── 4) Features ──────────────────────────────────────────────────────────────

const ProductUISection = () => {
  return (
    <section id="features" className="bg-elora-100 text-elora-400 py-32 border-b border-elora-400/10 relative overflow-hidden">
      <div className="absolute inset-0 bg-grid-dark pointer-events-none opacity-20"></div>
      <div className="max-w-[1400px] mx-auto px-6 relative z-10">
        <div className="grid lg:grid-cols-2 gap-16 items-center">
          <div>
            <p className="text-elora-300 text-xs font-bold uppercase tracking-widest mb-4 opacity-60">Platform</p>
            <h2 className="text-4xl md:text-5xl font-sans font-medium mb-6 tracking-tight">
              Copilot workflows that turn <span className="font-serif italic text-white">school data into action.</span>
            </h2>
            <p className="text-elora-400/80 text-lg mb-8">
              Elora provides dedicated AI copilots for teachers, students, and parents. It transforms raw classroom information into clear, constructive next steps for every stakeholder.
            </p>
            <ul className="space-y-4 mb-8">
              {[
                'Teacher Copilot: Converts raw assessment data into actionable student summaries and lesson drafts.',
                'Student Copilot: Guides active practice and step-by-step explanations tailored to student understanding.',
                'Parent Copilot: Translates school progress into structured questions and practical support strategies.',
              ].map((item, i) => (
                <li key={i} className="flex items-center gap-3 font-medium">
                  <div className="w-6 h-6 rounded-full bg-elora-200 flex items-center justify-center text-white">
                    <CheckCircle2 className="w-3 h-3" />
                  </div>
                  {item}
                </li>
              ))}
            </ul>
            <p className="text-elora-400/70 text-sm mb-8">
              Role-scoped interactions provide visibility into learning progress while keeping student data private and secure.
            </p>
            <a
              href="#pilot"
              className="inline-block bg-elora-400 text-white px-6 py-3 rounded-lg font-medium transition-all hover:-translate-y-0.5 shadow-md hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-300"
            >
              See how it works
            </a>
          </div>

          <div className="relative h-[450px] w-full perspective-1000">
            {/* Chat Tile */}
            <motion.div
              initial={{ opacity: 0, x: 20, rotateY: -10 }}
              whileInView={{ opacity: 1, x: 0, rotateY: 0 }}
              viewport={{ once: true, margin: "-100px" }}
              transition={{ duration: 0.5 }}
              className="absolute top-0 right-0 w-80 bg-white rounded-xl border border-elora-400/10 shadow-2xl p-5 z-20 hover:-translate-y-2 transition-transform duration-300"
            >
              <div className="flex items-center gap-3 mb-4 pb-3 border-b border-elora-400/10">
                <div className="w-8 h-8 rounded-full bg-accent-pink/20 flex items-center justify-center">
                  <MessageSquare className="w-4 h-4 text-accent-pink" />
                </div>
                <div>
                  <h3 className="font-semibold text-sm">Elora Assistant</h3>
                  <p className="text-xs text-elora-100">Online</p>
                </div>
              </div>
              <div className="space-y-3 text-sm">
                <div className="bg-[#f8f9fa] p-3 rounded-lg rounded-tl-none border border-elora-400/5 w-5/6 text-elora-400/80">
                  Can you draft a progress report for Alex M.?
                </div>
                <div className="bg-elora-100/10 p-3 rounded-lg rounded-tr-none border border-elora-100/20 w-5/6 ml-auto font-medium">
                  Drafting report... Alex has improved by 15% in Science this term.
                </div>
              </div>
            </motion.div>

            {/* Status Tile */}
            <motion.div
              initial={{ opacity: 0, x: -20, rotateY: 10 }}
              whileInView={{ opacity: 1, x: 0, rotateY: 0 }}
              viewport={{ once: true, margin: "-100px" }}
              transition={{ duration: 0.5, delay: 0.2 }}
              className="absolute bottom-10 left-0 w-72 bg-white rounded-xl border border-elora-400/10 shadow-2xl p-6 z-10 hover:-translate-y-2 transition-transform duration-300"
            >
              <h3 className="font-semibold text-sm mb-5">System Status</h3>
              <div className="space-y-5">
                <div>
                  <div className="flex justify-between text-xs mb-2">
                    <span className="font-medium">Syncing SIS Data</span>
                    <span className="text-accent-green font-mono">98%</span>
                  </div>
                  <div className="h-2 w-full bg-elora-400/5 rounded-full overflow-hidden">
                    <div className="h-full bg-accent-green w-[98%] rounded-full"></div>
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-2">
                    <span className="font-medium">Generating Insights</span>
                    <span className="text-accent-orange font-mono">45%</span>
                  </div>
                  <div className="h-2 w-full bg-elora-400/5 rounded-full overflow-hidden">
                    <div className="h-full bg-accent-orange w-[45%] rounded-full"></div>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </div>
    </section>
  );
};

const FAQItem = ({ question, answer, index }: { question: string; answer: string; index: number }) => {
  const [isOpen, setIsOpen] = useState(false);
  const accentColors = ['text-accent-orange', 'text-accent-green', 'text-accent-pink', 'text-[#DDB76A]', 'text-accent-orange', 'text-accent-green'];
  const accentBgs = ['bg-accent-orange/20', 'bg-accent-green/20', 'bg-accent-pink/20', 'bg-[#DDB76A]/20', 'bg-accent-orange/20', 'bg-accent-green/20'];
  const accentBorders = ['border-accent-orange/20', 'border-accent-green/20', 'border-accent-pink/20', 'border-[#DDB76A]/20', 'border-accent-orange/20', 'border-accent-green/20'];
  const color = accentColors[index % accentColors.length];
  const bg = accentBgs[index % accentBgs.length];
  const border = accentBorders[index % accentBorders.length];
  const answerId = `faq-answer-${index}`;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.4, delay: index * 0.08 }}
      className={`group rounded-2xl border ${isOpen ? 'border-white/20 bg-white/10' : 'border-white/10 bg-white/5'} transition-all duration-300 overflow-hidden hover:bg-white/10 hover:border-white/20`}
    >
      <button
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        aria-controls={answerId}
        className="w-full p-6 flex items-start justify-between text-left gap-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-elora-100 focus-visible:ring-inset rounded-2xl"
      >
        <div className="flex items-start gap-4">
          <div className={`w-7 h-7 ${bg} ${color} rounded-lg flex items-center justify-center border ${border} shrink-0 mt-0.5 group-hover:scale-110 transition-transform`}>
            <span className="text-xs font-bold">{String(index + 1).padStart(2, '0')}</span>
          </div>
          <span className={`font-medium text-base md:text-lg ${isOpen ? 'text-white' : 'text-white/90'} transition-colors`}>{question}</span>
        </div>
        <motion.div
          animate={{ rotate: isOpen ? 45 : 0 }}
          transition={{ duration: 0.2 }}
          className={`w-6 h-6 rounded-full ${isOpen ? 'bg-white/20' : 'bg-white/10'} flex items-center justify-center shrink-0 mt-0.5 transition-colors`}
        >
          <span className="text-white text-sm leading-none">+</span>
        </motion.div>
      </button>
      <motion.div
        id={answerId}
        initial={false}
        animate={{ height: isOpen ? 'auto' : 0, opacity: isOpen ? 1 : 0 }}
        transition={{ duration: 0.3, ease: 'easeInOut' }}
        className="overflow-hidden"
      >
        <div className="px-6 pb-6 pl-[4.25rem] text-white/70 leading-relaxed text-sm md:text-base">
          {answer}
        </div>
      </motion.div>
    </motion.div>
  );
};

const FAQSection = () => {
  const [copied, setCopied] = useState(false);

  const handleCopyEmail = () => {
    navigator.clipboard.writeText('tweetharis@gmail.com');
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const faqs = [
    {
      question: "Is my data shared or used to train public AI models?",
      answer: "No. Elora is built with strict privacy controls. Student, teacher, and parent spaces are entirely role-scoped — data is never shared across different conversations or users. We do not use your sensitive content to train public AI models."
    },
    {
      question: "Can Elora predict my grades or exam scores?",
      answer: "Elora focuses on high-quality feedback, guidance, and learning support. To maintain academic integrity, Elora is explicitly programmed not to predict grades or exam scores."
    },
    {
      question: "How does Elora adapt to each student's learning style?",
      answer: "Elora uses bounded feedback signals — like how you respond to explanations and how long you engage — to adjust the style and depth of its responses. This adaptation never compromises your privacy or data security."
    },
    {
      question: "Who can see student conversations with Elora?",
      answer: "Only the student and authorised staff within that school account can access conversation summaries. Parents and teachers see structured insights, not raw chat logs, and no data crosses between school accounts."
    },
    {
      question: "Is Elora suitable for primary school students?",
      answer: "Yes. Elora's language models are tuned to adjust complexity based on the assigned year level, and all guardrails apply uniformly regardless of age group."
    },
    {
      question: "How do I get my school started on Elora?",
      answer: "Join the pilot programme by entering your email in the section below. Our team will reach out within two business days to walk you through onboarding, integrations, and pricing."
    }
  ];

  return (
    <section className="bg-elora-400 text-white py-32 border-b border-white/10 relative overflow-hidden">
      <div className="absolute inset-0 bg-grid pointer-events-none opacity-30" />
      <div className="max-w-[1400px] mx-auto px-6 relative z-10">

        {/* Header */}
        <div className="text-center max-w-3xl mx-auto mb-20">
          <p className="text-[#DDB76A] text-xs font-bold uppercase tracking-widest mb-4">Got questions?</p>
          <h2 className="text-4xl md:text-5xl font-sans font-medium mb-6 tracking-tight">
            Frequently <span className="font-serif italic text-accent-pink">asked.</span>
          </h2>
          <p className="text-white/70 text-lg leading-relaxed">
            Everything you need to know about Elora — safety, privacy, and getting started.
          </p>
        </div>

        {/* FAQ Grid */}
        <div className="grid md:grid-cols-2 gap-4 mb-20 items-start">
          {faqs.map((faq, i) => (
            <FAQItem key={i} question={faq.question} answer={faq.answer} index={i} />
          ))}
        </div>

        {/* Direct Email CTA */}
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-80px' }}
          className="max-w-2xl mx-auto rounded-3xl border border-white/10 bg-white/5 p-8 md:p-10 text-center relative overflow-hidden group hover:border-white/20 transition-all duration-300 shadow-xl"
        >
          <div className="w-12 h-12 bg-accent-pink/20 text-accent-pink rounded-2xl flex items-center justify-center border border-accent-pink/20 mx-auto mb-6 group-hover:scale-110 transition-transform">
            <Mail className="w-6 h-6" />
          </div>
          <p className="text-[#DDB76A] text-xs font-bold uppercase tracking-widest mb-2">Still curious?</p>
          <h3 className="text-2xl md:text-3xl font-sans font-medium tracking-tight mb-4 text-white">Have a question not answered here?</h3>
          <p className="text-white/70 text-sm md:text-base max-w-md mx-auto mb-8 leading-relaxed">
            Reach out directly and our team will get back to you within 24 hours.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3.5 mb-6">
            <a
              href="https://mail.google.com/mail/?view=cm&fs=1&to=tweetharis@gmail.com&su=Question%20about%20Elora"
              target="_blank"
              rel="noopener noreferrer"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 bg-white text-elora-400 px-6 py-3.5 rounded-xl font-semibold text-sm transition-all hover:bg-white/90 hover:-translate-y-0.5 shadow-lg hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100"
            >
              <span>Open in Gmail Web</span>
              <ExternalLink className="w-4 h-4 shrink-0" />
            </a>

            <a
              href="mailto:tweetharis@gmail.com?subject=Question%20about%20Elora"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-white/10 text-white px-6 py-3.5 rounded-xl font-medium text-sm border border-white/10 hover:bg-white/20 transition-all hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100"
            >
              <span>Default App (Outlook / Mail)</span>
              <ChevronRight className="w-4 h-4 shrink-0" />
            </a>
          </div>

          <div className="pt-4 border-t border-white/10 flex items-center justify-center gap-2 text-xs text-white/60">
            <span>Direct address: <strong className="text-white font-mono">tweetharis@gmail.com</strong></span>
            <button
              onClick={handleCopyEmail}
              className="inline-flex items-center gap-1 bg-white/10 hover:bg-white/20 text-white px-2.5 py-1 rounded-md transition-colors text-[11px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100"
            >
              {copied ? (
                <>
                  <Check className="w-3 h-3 text-accent-green" />
                  <span className="text-accent-green">Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3 text-white/70" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>
        </motion.div>

      </div>
    </section>
  );
};



// ─── 5) Pilot ─────────────────────────────────────────────────────────────────

const PilotProgramSection = () => {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>('bypassed');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || loading) return;

    setLoading(true);
    try {
      const response = await fetch(`${API_BASE}/waitlist`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email: email.trim(), captchaToken }),
      });

      if (response.ok) {
        setStatus('success');
      } else {
        const data = await response.json();
        alert(data.error || 'Something went wrong. Please try again.');
      }
    } catch (err) {
      console.error(err);
      alert('Failed to connect to the server. Please check your internet and try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section id="pilot" className="bg-elora-400 text-white py-32 border-b border-white/10 relative overflow-hidden">
      <div className="absolute inset-0 bg-grid pointer-events-none opacity-30"></div>
      <div className="max-w-4xl mx-auto px-6 relative z-10 text-center">
        {status === 'success' ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white/10 backdrop-blur-xl rounded-3xl p-16 border border-white/20 shadow-[0_0_50px_rgba(141,118,154,0.15)] relative overflow-hidden"
          >
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-[#DDB76A] to-transparent opacity-50"></div>
            <div className="w-24 h-24 bg-accent-green/20 rounded-full flex items-center justify-center mx-auto mb-8 ring-8 ring-accent-green/5">
              <CheckCircle2 className="w-12 h-12 text-accent-green" />
            </div>
            <h3 className="text-4xl font-serif italic mb-6">You're on the list!</h3>
            <p className="text-white/80 text-lg max-w-sm mx-auto leading-relaxed">
              We've received your interest. Shaik will reach out shortly to discuss bringing Elora to your classroom.
            </p>
            <div className="mt-10 pt-10 border-t border-white/10">
              <p className="text-white/40 text-[10px] font-bold uppercase tracking-[0.2em]">Singapore Pilot Program 2027</p>
            </div>
          </motion.div>
        ) : (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5 }}
            className="space-y-8"
          >
          {/* Verified Badge */}
          <div className="flex justify-center">
            <div className="inline-flex items-center px-4 py-1.5 rounded-full border border-white/20 bg-white/5 text-[11px] font-bold uppercase tracking-wider text-white/90 backdrop-blur-sm">
              <CheckCircle2 className="w-3.5 h-3.5 mr-2 text-accent-green" />
              Verified Education Partner
            </div>
          </div>

          <div>
            <p className="text-[#DDB76A] text-xs font-bold uppercase tracking-widest mb-4">Singapore Pilot</p>
            <h2 className="text-4xl md:text-6xl font-sans font-medium tracking-tight leading-tight mb-6">
              The Elora <span className="font-serif italic text-accent-pink">Pilot</span> Program.
            </h2>
            <p className="text-white/70 text-lg max-w-2xl mx-auto leading-relaxed">
              I'm looking for 5 innovative classrooms in Singapore to help shape the future of Elora. Join a community moving away from <span className="font-serif italic">dashboard fatigue</span> and toward human-first learning.
            </p>
          </div>

          <div className="grid sm:grid-cols-3 gap-6 max-w-2xl mx-auto text-left">
            {[
              { icon: GraduationCap, label: '5 Classrooms', sub: 'Singapore-based schools' },
              { icon: Heart, label: 'Human-first', sub: 'Mentor, don\'t manage' },
              { icon: Sparkles, label: 'Shape Elora', sub: 'Direct product input' },
            ].map((item, i) => (
              <div key={i} className="flex items-start gap-3 p-4 rounded-2xl bg-white/5 border border-white/10">
                <item.icon className="w-5 h-5 text-[#DDB76A] mt-0.5 shrink-0" />
                <div>
                  <p className="font-semibold text-sm">{item.label}</p>
                  <p className="text-white/50 text-xs mt-0.5">{item.sub}</p>
                </div>
              </div>
            ))}
          </div>

          {/* Waitlist Form */}
          <div className="max-w-md mx-auto pt-4">
            <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
              <div className="flex-1 relative group">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/40 group-focus-within:text-white/60 transition-colors" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="your@school.edu.sg"
                  required
                  className="w-full pl-10 pr-4 py-3.5 rounded-xl bg-white/10 border border-white/20 text-white placeholder-white/30 focus:outline-none focus:border-white/50 focus:bg-white/15 transition-all text-sm shadow-inner"
                />
              </div>
              <button
                type="submit"
                disabled={loading || !captchaToken}
                className="bg-white text-elora-400 px-8 py-3.5 rounded-xl font-bold text-sm uppercase tracking-widest hover:bg-[#DDB76A] hover:text-[#28193D] transition-all hover:-translate-y-1 shadow-[0_10px_20px_rgba(0,0,0,0.1)] active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100"
              >
                {loading ? 'Joining...' : 'Join the Pilot'}
              </button>
            </form>
            <p className="text-white/30 text-[10px] uppercase tracking-widest mt-4 text-center">No commitment required. We respect your privacy.</p>
          </div>
        </motion.div>
        )}
      </div>
    </section>
  );
};

// ─── 6) Story / Founder ───────────────────────────────────────────────────────

const FounderSection = () => {
  return (
    <section id="story" className="py-40 bg-elora-300 text-white relative border-t border-white/10">
      <div className="max-w-4xl mx-auto px-6 text-center">
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="space-y-8"
        >
          <p className="text-[#DDB76A] text-xs font-bold uppercase tracking-widest">Built with a Vision</p>
          <h2 className="text-4xl md:text-6xl font-sans font-medium tracking-tight leading-tight">Why Elora exists</h2>
          <div className="w-20 h-px bg-white/20 mx-auto"></div>
          <p className="text-white/70 text-base max-w-2xl mx-auto leading-relaxed">
            Elora started from a simple frustration: teachers drowning in dashboards instead of spending time with students.
          </p>
          <p className="text-white/60 text-sm max-w-2xl mx-auto leading-relaxed">
            Read the full story to see how that frustration became a multi-role Copilot for teachers, students, and parents.
          </p>
          <p className="text-white/40 text-xs font-bold uppercase tracking-widest">
            — <a href="https://www.linkedin.com/in/shaik-haris-107b45391/" target="_blank" rel="noopener noreferrer" className="hover:underline hover:text-white transition-colors">Shaik Haris</a>, Founder & CEO of Elora
          </p>

          <div className="pt-4">
            <Link
              to="/our-story"
              className="inline-flex items-center gap-2 px-8 py-4 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-white/90 text-sm font-bold uppercase tracking-widest transition-all hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100"
            >
              Read the full story
              <ChevronRight className="w-4 h-4" />
            </Link>
          </div>
        </motion.div>
      </div>
    </section>
  );
};

// ─── 7) Final CTA ─────────────────────────────────────────────────────────────

const FinalCTA = () => {
  return (
    <section id="cta" className="bg-elora-300 text-white py-40 relative overflow-hidden">
      <div className="absolute inset-0 bg-grid pointer-events-none opacity-50"></div>
      <div className="max-w-4xl mx-auto px-6 text-center relative z-10">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          whileInView={{ opacity: 1, scale: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5 }}
        >
          <h2 className="text-4xl md:text-6xl font-sans font-medium mb-8 tracking-tight">
            Education as it <br className="hidden md:block" />
            <span className="font-serif italic text-accent-pink">should be.</span>
          </h2>
          <p className="text-white/70 text-lg mb-12 max-w-xl mx-auto leading-relaxed">
            Start with the role that matters most to you: Teacher, Student, or Parent, and expand into the rest when you are ready.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-6">
            <Link
              to="/signup"
              className="flex items-center justify-center w-full sm:w-auto bg-white text-elora-400 hover:bg-white/90 px-10 py-4 rounded-xl font-bold transition-all hover:-translate-y-1 shadow-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100"
            >
              Get Started for Free
            </Link>
            <Link
              to="/our-story"
              className="flex items-center justify-center w-full sm:w-auto bg-white/5 border border-white/20 hover:bg-white/10 text-white px-10 py-4 rounded-xl font-medium transition-all hover:-translate-y-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-elora-100"
            >
              Read Our Vision
            </Link>
          </div>
        </motion.div>
      </div>
    </section>
  );
};

// ─── Footer ───────────────────────────────────────────────────────────────────

export const Footer = () => {
  return (
    <footer className="bg-elora-400 text-white/60 py-16 border-t border-white/10">
      <div className="max-w-[1400px] mx-auto px-6 grid grid-cols-2 md:grid-cols-4 gap-10 mb-16">
        <div>
          <h4 className="text-white font-medium mb-5">Product</h4>
          <ul className="space-y-3 text-sm">
            <li><a href="#features" className="hover:text-white transition-colors">Platform</a></li>
            <li><a href="#roles" className="hover:text-white transition-colors">Roles</a></li>
            <li><a href="#pilot" className="hover:text-white transition-colors">Pilot Program</a></li>
          </ul>
        </div>
        <div>
          <h4 className="text-white font-medium mb-5">Company</h4>
          <ul className="space-y-3 text-sm">
            <li><Link to="/our-story" className="hover:text-white transition-colors">Our Story</Link></li>
            <li><Link to="/articles" className="hover:text-white transition-colors">Articles</Link></li>
            <li>
              <a
                href="https://www.linkedin.com/in/shaik-haris-107b45391"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-white transition-colors"
              >
                LinkedIn
              </a>
            </li>
            <li>
              <a
                href="https://github.com/tweetharis-netizen"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-white transition-colors"
              >
                GitHub
              </a>
            </li>
          </ul>
        </div>
        <div>
          <h4 className="text-white font-medium mb-5">Access</h4>
          <ul className="space-y-3 text-sm">
            <li><Link to="/login" state={{ role: 'teacher' }} className="hover:text-white transition-colors">Teacher Login</Link></li>
            <li><Link to="/login" state={{ role: 'student' }} className="hover:text-white transition-colors">Student Login</Link></li>
            <li><Link to="/login" state={{ role: 'parent' }} className="hover:text-white transition-colors">Parent Login</Link></li>
          </ul>
        </div>
        <div>
          <div className="flex items-center gap-2.5 text-white mb-4">
            <EloraLogo className="w-7 h-7" />
            <span className="font-bold text-lg tracking-tight">Elora EdTech</span>
          </div>
          <p className="text-xs text-white/40 leading-relaxed">
            Building human-first educational technology for teachers, students, and parents.
          </p>
        </div>
      </div>
      <div className="max-w-[1400px] mx-auto px-6 pt-8 border-t border-white/10 flex flex-col md:flex-row items-center justify-between text-xs">
        <div className="flex items-center gap-2.5 text-white mb-4 md:mb-0">
          <EloraLogo className="w-6 h-6" />
          <span className="font-bold text-lg tracking-tight">Elora EdTech</span>
        </div>
        <div className="flex items-center gap-6">
          <Link to="/privacy" className="hover:text-white transition-colors">Privacy Policy</Link>
          <Link to="/terms" className="hover:text-white transition-colors">Terms of Service</Link>
          <Link to="/copyright" className="hover:text-white transition-colors">Copyright</Link>
          <p>© 2026 Elora. All rights reserved.</p>
        </div>
      </div>
    </footer>
  );
};

// ─── Home Page ────────────────────────────────────────────────────────────────

const Home = () => {
  return (
    <div className="min-h-screen bg-elora-400 selection:bg-elora-100 selection:text-white">
      <Header />
      <main>
        <Hero />
        <PerspectivesSection />
        <ProductUISection />
        <FAQSection />
        <PilotProgramSection />
        <FounderSection />
        <FinalCTA />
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

  // Google OAuth post-login redirect interceptor:
  // When user returns from Google OAuth or when OAuth completes:
  // If user is authenticated and lands on `/` (or has OAuth callback markers in URL),
  // immediately redirect them to their selected / existing role dashboard!
  const isOAuthReturn =
    typeof window !== 'undefined' &&
    (window.location.hash.includes('access_token=') ||
      window.location.search.includes('code=') ||
      localStorage.getItem('elora_oauth_redirect_pending') === 'true');

  useEffect(() => {
    if (!isAuthLoading && currentUser) {
      if (isOAuthReturn || (location.pathname === '/' && localStorage.getItem('elora_oauth_redirect_pending') === 'true')) {
        localStorage.removeItem('elora_oauth_redirect_pending');
        const targetRole = (currentUser.role && (currentUser.role === 'teacher' || currentUser.role === 'student' || currentUser.role === 'parent'))
          ? currentUser.role
          : ((localStorage.getItem('role') as any) && ['teacher', 'student', 'parent'].includes(localStorage.getItem('role') as string))
          ? (localStorage.getItem('role') as any)
          : null;

        if (targetRole) {
          // Clean URL hash/params
          if (window.location.hash.includes('access_token=') || window.location.search.includes('code=')) {
            window.history.replaceState(null, '', `/${targetRole}/dashboard`);
          }
          navigate(`/${targetRole}/dashboard`, { replace: true });
        } else {
          navigate('/login', { replace: true, state: { needsRoleSelection: true } });
        }
      }
    }
  }, [currentUser, isAuthLoading, isOAuthReturn, location.pathname, navigate]);

  // Show clean, minimal loading screen until initial auth state is hydrated.
  // Never show authenticated dashboard or flash wrong role/account before auth settles.
  if (isAuthLoading && !location.pathname.startsWith('/demo')) {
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
              <Route path="/our-story" element={<OurStoryPage />} />
              <Route path="/articles" element={<ArticlesPage />} />
              <Route path="/articles/:slug" element={<ArticleDetailPage />} />
              <Route path="/terms" element={<TermsPage />} />
              <Route path="/privacy" element={<PrivacyPage />} />
              <Route path="/copyright" element={<CopyrightPage />} />
              <Route
                path="/demo/*"
                element={
                  <DemoTelemetryProvider>
                    <DemoProvider>
                      <DemoAuthProvider>
                        <Routes>
                          <Route path="teacher" element={<TeacherCopilotPage />} />
                          <Route path="student" element={<StudentCopilotPage />} />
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

              {/* Specific 404 route */}
              <Route path="/404" element={<NotFoundPage />} />

              {/* Catch-all: 404 page */}
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </AssignmentProvider>
      </ErrorBoundary>
    </ThemeProvider>
  );
}
