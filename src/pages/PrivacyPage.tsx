import React, { useEffect } from 'react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import {
  Shield,
  Lock,
  ArrowLeft,
  CheckCircle2,
  Database,
  Eye,
  FileCheck,
  Server,
  UserCheck,
  HelpCircle,
  Sparkles
} from 'lucide-react';
import { Header, Footer } from '../App';

const LAST_UPDATED = 'August 6, 2026';

const sections = [
  { id: 'overview', title: '1. Overview & Commitment' },
  { id: 'data-collection', title: '2. Information We Collect' },
  { id: 'data-use', title: '3. How We Use Data' },
  { id: 'ai-privacy', title: '4. AI Prompt Logs & Model Safety' },
  { id: 'third-parties', title: '5. Third-Party Infrastructure' },
  { id: 'educational-compliance', title: '6. FERPA & COPPA Alignment' },
  { id: 'user-rights', title: '7. Your Data Rights & Deletion' },
  { id: 'security', title: '8. Security & Data Retention' },
  { id: 'contact', title: '9. DPO & Contact Info' },
];

export default function PrivacyPage() {
  useEffect(() => {
    window.scrollTo(0, 0);
    document.title = 'Privacy Policy | Elora EdTech';

    const setMeta = (name: string, content: string, property = false) => {
      const selector = property ? `meta[property="${name}"]` : `meta[name="${name}"]`;
      let el = document.querySelector<HTMLMetaElement>(selector);
      if (!el) {
        el = document.createElement('meta');
        property ? el.setAttribute('property', name) : el.setAttribute('name', name);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };

    const desc = 'Elora EdTech is committed to student and educator privacy with role-scoped data boundaries and zero public AI model training on private school data.';
    setMeta('description', desc);
    setMeta('og:title', 'Privacy Policy | Elora EdTech', true);
    setMeta('og:description', desc, true);
    setMeta('og:url', 'https://e-lora.dev/privacy', true);

    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    const originalCanonical = canonical ? canonical.getAttribute('href') : 'https://e-lora.dev/';
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', 'https://e-lora.dev/privacy');

    return () => {
      document.title = 'Elora EdTech | Intelligent Educational Platform';
      if (canonical && originalCanonical) {
        canonical.setAttribute('href', originalCanonical);
      }
    };
  }, []);

  return (
    <div className="min-h-screen bg-elora-400 text-white selection:bg-elora-100 selection:text-white">
      <Header />

      <main className="pt-20">
        {/* TOP BREADCRUMB */}
        <div className="max-w-[1400px] mx-auto px-6 pt-12">
          <Link
            to="/"
            className="inline-flex items-center text-white/40 hover:text-white/90 transition-colors text-xs font-bold uppercase tracking-widest gap-2 group"
          >
            <ArrowLeft className="w-3.5 h-3.5 transition-transform group-hover:-translate-x-1" />
            Back to homepage
          </Link>
        </div>

        {/* HERO SECTION */}
        <section className="relative py-12 md:py-16 overflow-hidden">
          <div className="absolute inset-0 bg-grid pointer-events-none opacity-40" />
          <div className="max-w-[1400px] mx-auto px-6 relative z-10">
            <motion.div
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
              className="max-w-4xl"
            >
              <div className="inline-flex items-center px-3.5 py-1.5 rounded-full border border-white/20 bg-white/5 text-[11px] font-bold uppercase tracking-wider text-white/90 mb-6 backdrop-blur-sm">
                <Shield className="w-3.5 h-3.5 mr-2 text-accent-green" />
                Data Protection & Privacy
              </div>
              <h1 className="text-4xl md:text-7xl font-sans font-medium mb-6 tracking-tight leading-[1.1]">
                Privacy <span className="font-serif italic text-accent-green">Policy</span>
              </h1>
              <p className="text-white/70 text-base md:text-xl max-w-3xl leading-relaxed font-light mb-6">
                How Elora safeguards student, teacher, and parent data across our AI-assisted educational ecosystem.
              </p>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded bg-white/10 text-xs text-white/60">
                <span>Last Updated:</span>
                <span className="text-white font-medium">{LAST_UPDATED}</span>
              </div>
            </motion.div>
          </div>
        </section>

        {/* HIGHLIGHT GUARANTEES */}
        <section className="pb-12">
          <div className="max-w-[1400px] mx-auto px-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-5 rounded-xl border border-white/10 bg-white/5 backdrop-blur-sm">
                <div className="w-8 h-8 rounded-lg bg-accent-green/20 text-accent-green flex items-center justify-center mb-3">
                  <Lock className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-semibold text-white mb-1">No Data Selling</h3>
                <p className="text-xs text-white/60 leading-relaxed">
                  We never sell user data or monetize personal student information for advertising purposes.
                </p>
              </div>

              <div className="p-5 rounded-xl border border-white/10 bg-white/5 backdrop-blur-sm">
                <div className="w-8 h-8 rounded-lg bg-[#DDB76A]/20 text-[#DDB76A] flex items-center justify-center mb-3">
                  <Sparkles className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-semibold text-white mb-1">No Public AI Training</h3>
                <p className="text-xs text-white/60 leading-relaxed">
                  Student prompt logs and classroom materials are insulated and never used to train public foundation models.
                </p>
              </div>

              <div className="p-5 rounded-xl border border-white/10 bg-white/5 backdrop-blur-sm">
                <div className="w-8 h-8 rounded-lg bg-accent-yellow/20 text-accent-yellow flex items-center justify-center mb-3">
                  <FileCheck className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-semibold text-white mb-1">Educational Alignment</h3>
                <p className="text-xs text-white/60 leading-relaxed">
                  Built to satisfy school-verified safety controls and international student privacy standards.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* MAIN BODY: TOC + LEGAL CONTENT */}
        <section className="py-12 border-t border-white/10">
          <div className="max-w-[1400px] mx-auto px-6">
            <div className="flex flex-col lg:flex-row gap-12">
              {/* STICKY SIDEBAR TABLE OF CONTENTS */}
              <aside className="lg:w-72 shrink-0">
                <div className="lg:sticky lg:top-24 p-5 rounded-xl border border-white/10 bg-white/5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-white/50 mb-4 flex items-center gap-2">
                    <Eye className="w-3.5 h-3.5 text-accent-green" /> Privacy Sections
                  </h3>
                  <nav className="space-y-1.5 text-xs">
                    {sections.map((sec) => (
                      <a
                        key={sec.id}
                        href={`#${sec.id}`}
                        className="block px-3 py-2 rounded text-white/65 hover:text-white hover:bg-white/10 transition-colors"
                      >
                        {sec.title}
                      </a>
                    ))}
                  </nav>

                  <div className="mt-6 pt-6 border-t border-white/10 text-xs text-white/50">
                    <p className="mb-2">Data Protection Officer</p>
                    <a
                      href="mailto:privacy@elora.edu.sg"
                      className="text-accent-green hover:underline font-medium"
                    >
                      privacy@elora.edu.sg →
                    </a>
                  </div>
                </div>
              </aside>

              {/* PRIVACY ARTICLES CONTENT */}
              <div className="flex-1 space-y-12 text-white/80 text-sm leading-relaxed max-w-4xl">
                {/* SECTION 1 */}
                <section id="overview" className="scroll-mt-28">
                  <h2 className="text-xl md:text-2xl font-semibold text-white mb-4 pb-2 border-b border-white/10 flex items-center gap-3">
                    <span className="w-7 h-7 rounded-md bg-white/10 text-accent-green flex items-center justify-center text-xs font-bold">1</span>
                    Overview & Educational Commitment
                  </h2>
                  <p className="mb-4">
                    Elora Learning Technologies (&quot;Elora&quot;, &quot;we&quot;, &quot;us&quot;, or &quot;our&quot;) is committed to protecting the privacy of educators, students, and parents who interact with our learning management platform.
                  </p>
                  <p>
                    This Privacy Policy outlines how we collect, store, process, and protect your information when you access Elora services across web and mobile platforms. Designed with Singapore and global educational privacy principles in mind, our infrastructure prioritizes transparency and security at every tier.
                  </p>
                </section>

                {/* SECTION 2 */}
                <section id="data-collection" className="scroll-mt-28">
                  <h2 className="text-xl md:text-2xl font-semibold text-white mb-4 pb-2 border-b border-white/10 flex items-center gap-3">
                    <span className="w-7 h-7 rounded-md bg-white/10 text-accent-green flex items-center justify-center text-xs font-bold">2</span>
                    Information We Collect
                  </h2>
                  <p className="mb-4">
                    We collect only the minimum data required to deliver high-quality, role-tailored educational support:
                  </p>
                  <ul className="list-disc pl-6 space-y-2 mb-4">
                    <li><strong>Account Information:</strong> Name, email address, role (Teacher, Student, or Parent), and optional profile avatars provided during registration.</li>
                    <li><strong>Classroom & Academic Data:</strong> Class names, subject tracks, assignment prompts, submitted answers, teacher rubrics, and feedback logs.</li>
                    <li><strong>AI Interaction Logs:</strong> Text inputs provided to Elora Copilots, uploaded problem sets/documents, and generated assistance outputs.</li>
                    <li><strong>Technical Telemetry:</strong> Anonymized browser type, operating system, IP address (truncated), and session engagement metrics used exclusively for platform reliability monitoring.</li>
                  </ul>
                </section>

                {/* SECTION 3 */}
                <section id="data-use" className="scroll-mt-28">
                  <h2 className="text-xl md:text-2xl font-semibold text-white mb-4 pb-2 border-b border-white/10 flex items-center gap-3">
                    <span className="w-7 h-7 rounded-md bg-white/10 text-accent-green flex items-center justify-center text-xs font-bold">3</span>
                    How We Use Your Data
                  </h2>
                  <p className="mb-4">We process collected data exclusively to support learning and institutional management:</p>
                  <div className="p-4 rounded-lg bg-white/5 border border-white/10 mb-4 space-y-2 text-xs">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-accent-green shrink-0" />
                      <span>Generating tailored student practice hints and step-by-step concept explanations.</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-accent-green shrink-0" />
                      <span>Assisting teachers with automated assignment drafting, rubric suggestions, and analytics.</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-accent-green shrink-0" />
                      <span>Providing parents with structured progress summaries and conversation preparation.</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-accent-green shrink-0" />
                      <span>Maintaining platform security, authenticating users, and preventing misuse.</span>
                    </div>
                  </div>
                </section>

                {/* SECTION 4 */}
                <section id="ai-privacy" className="scroll-mt-28">
                  <h2 className="text-xl md:text-2xl font-semibold text-white mb-4 pb-2 border-b border-white/10 flex items-center gap-3">
                    <span className="w-7 h-7 rounded-md bg-white/10 text-accent-green flex items-center justify-center text-xs font-bold">4</span>
                    AI Prompt Logs & Model Safety
                  </h2>
                  <div className="p-4 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-200/90 mb-4">
                    <h4 className="font-semibold text-emerald-100 mb-1 flex items-center gap-2">
                      <Shield className="w-4 h-4 text-emerald-400" /> Enterprise Isolation Guarantee
                    </h4>
                    <p className="text-xs leading-relaxed">
                      Elora routes AI queries through zero-retention enterprise API endpoints. Your uploaded files, student prompts, and teacher notes are kept isolated and are <strong>NEVER used to train, retrain, or improve public third-party foundational models</strong> (such as public OpenAI or Groq base models).
                    </p>
                  </div>
                  <p>
                    AI prompt logs are retained in encrypted database storage strictly for session continuity and optional teacher oversight within the institution&apos;s active classroom context.
                  </p>
                </section>

                {/* SECTION 5 */}
                <section id="third-parties" className="scroll-mt-28">
                  <h2 className="text-xl md:text-2xl font-semibold text-white mb-4 pb-2 border-b border-white/10 flex items-center gap-3">
                    <span className="w-7 h-7 rounded-md bg-white/10 text-accent-green flex items-center justify-center text-xs font-bold">5</span>
                    Third-Party Service Providers
                  </h2>
                  <p className="mb-4">
                    We partner with select cloud infrastructure vendors subject to strict data protection agreements:
                  </p>
                  <ul className="list-disc pl-6 space-y-2 mb-4">
                    <li><strong>Hosting & Edge CDN:</strong> Vercel Inc. for resilient frontend deployment.</li>
                    <li><strong>Bot and abuse prevention:</strong> Cloudflare Turnstile is used to verify public waitlist submissions. The server validates one-time tokens with Cloudflare’s Siteverify API.</li>
                    <li><strong>Database & Authentication:</strong> Supabase / Cloud SQL for encrypted data persistence.</li>
                    <li><strong>AI Model Acceleration:</strong> Groq, Cerebras, and OpenAI API enterprise gateways bound by strict zero-data-retention data processing addendums (DPAs).</li>
                  </ul>
                </section>

                {/* SECTION 6 */}
                <section id="educational-compliance" className="scroll-mt-28">
                  <h2 className="text-xl md:text-2xl font-semibold text-white mb-4 pb-2 border-b border-white/10 flex items-center gap-3">
                    <span className="w-7 h-7 rounded-md bg-white/10 text-accent-green flex items-center justify-center text-xs font-bold">6</span>
                    Educational Compliance (FERPA & COPPA)
                  </h2>
                  <p className="mb-4">
                    Elora is engineered to comply with recognized educational data safety standards:
                  </p>
                  <ul className="list-disc pl-6 space-y-2 mb-4">
                    <li><strong>FERPA Alignment:</strong> Student education records remain under the direct control of the participating school or district. Elora acts as a designated &quot;School Official&quot; with legitimate educational interests.</li>
                    <li><strong>COPPA Compliance:</strong> Accounts for children under 13 require verified consent from either the operating educational institution or a parent/legal guardian.</li>
                    <li><strong>Singapore PDPA Standards:</strong> Adheres to Personal Data Protection Act requirements for data access, correction, and purpose limitation.</li>
                  </ul>
                </section>

                {/* SECTION 7 */}
                <section id="user-rights" className="scroll-mt-28">
                  <h2 className="text-xl md:text-2xl font-semibold text-white mb-4 pb-2 border-b border-white/10 flex items-center gap-3">
                    <span className="w-7 h-7 rounded-md bg-white/10 text-accent-green flex items-center justify-center text-xs font-bold">7</span>
                    Your Data Rights & Deletion
                  </h2>
                  <p className="mb-4">
                    Users and institutional administrators possess full rights over their personal information:
                  </p>
                  <div className="p-4 rounded-lg bg-white/5 border border-white/10 space-y-2 text-xs">
                    <p><strong>Right to Access & Export:</strong> Request a copy of all stored profile and assignment history data.</p>
                    <p><strong>Right to Rectification:</strong> Update inaccurate account details directly via Settings or by contacting support.</p>
                    <p><strong>Right to Erasure:</strong> Request permanent deletion of student accounts and historical prompt logs by emailing <a href="mailto:privacy@elora.edu.sg" className="text-accent-green hover:underline">privacy@elora.edu.sg</a>.</p>
                  </div>
                </section>

                {/* SECTION 8 */}
                <section id="security" className="scroll-mt-28">
                  <h2 className="text-xl md:text-2xl font-semibold text-white mb-4 pb-2 border-b border-white/10 flex items-center gap-3">
                    <span className="w-7 h-7 rounded-md bg-white/10 text-accent-green flex items-center justify-center text-xs font-bold">8</span>
                    Security Standards & Retention
                  </h2>
                  <p className="mb-4">
                    We employ industry-standard safeguards to protect data against unauthorized access, loss, or disclosure:
                  </p>
                  <ul className="list-disc pl-6 space-y-2 mb-4">
                    <li>Encryption of all data in transit using TLS 1.3 and at rest using AES-256 encryption.</li>
                    <li>Role-based access controls (RBAC) ensuring students, teachers, and parents can only access authorized views.</li>
                    <li>Automated log purging policies for transient debugging data.</li>
                  </ul>
                </section>

                {/* SECTION 9 */}
                <section id="contact" className="scroll-mt-28">
                  <h2 className="text-xl md:text-2xl font-semibold text-white mb-4 pb-2 border-b border-white/10 flex items-center gap-3">
                    <span className="w-7 h-7 rounded-md bg-white/10 text-accent-green flex items-center justify-center text-xs font-bold">9</span>
                    DPO & Contact Information
                  </h2>
                  <p className="mb-4">
                    For questions regarding this Privacy Policy, data protection practices, or compliance inquiries, please contact our Data Protection Officer:
                  </p>
                  <div className="p-5 rounded-xl border border-white/10 bg-white/5">
                    <h4 className="font-semibold text-white mb-2 flex items-center gap-2">
                      <HelpCircle className="w-4 h-4 text-accent-green" /> Data Protection Office
                    </h4>
                    <div className="text-xs font-mono text-white/80 space-y-1">
                      <p>Email: privacy@elora.edu.sg</p>
                      <p>Security Officer: security@elora.app</p>
                      <p>Address: Elora Learning Technologies, Singapore</p>
                    </div>
                  </div>
                </section>
              </div>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
