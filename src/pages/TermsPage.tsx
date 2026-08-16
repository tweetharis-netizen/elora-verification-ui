import React, { useEffect } from 'react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import {
  FileText,
  Shield,
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  Scale,
  Sparkles,
  UserCheck,
  HelpCircle
} from 'lucide-react';
import { Header, Footer } from '../App';

const LAST_UPDATED = 'August 6, 2026';

const sections = [
  { id: 'acceptance', title: '1. Acceptance of Terms' },
  { id: 'eligibility', title: '2. Eligibility & Accounts' },
  { id: 'acceptable-use', title: '3. Acceptable Use & AI Guidelines' },
  { id: 'intellectual-property', title: '4. Intellectual Property Rights' },
  { id: 'ai-disclaimer', title: '5. AI Content & Liability Disclaimer' },
  { id: 'termination', title: '6. Account Termination' },
  { id: 'governing-law', title: '7. Governing Law & Jurisdiction' },
  { id: 'contact', title: '8. Modifications & Contact' },
];

export default function TermsPage() {
  useEffect(() => {
    window.scrollTo(0, 0);
    document.title = 'Terms of Service | Elora EdTech';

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

    const desc = 'Review the Terms of Service for Elora EdTech, covering platform eligibility, acceptable use, and educational guidelines.';
    setMeta('description', desc);
    setMeta('og:title', 'Terms of Service | Elora EdTech', true);
    setMeta('og:description', desc, true);
    setMeta('og:url', 'https://e-lora.dev/terms', true);

    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    const originalCanonical = canonical ? canonical.getAttribute('href') : 'https://e-lora.dev/';
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', 'https://e-lora.dev/terms');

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
                <Scale className="w-3.5 h-3.5 mr-2 text-[#DDB76A]" />
                Legal Framework
              </div>
              <h1 className="text-4xl md:text-7xl font-sans font-medium mb-6 tracking-tight leading-[1.1]">
                Terms of <span className="font-serif italic text-accent-orange">Service</span>
              </h1>
              <p className="text-white/70 text-base md:text-xl max-w-3xl leading-relaxed font-light mb-6">
                Governing your use of Elora’s AI-powered educational management platform for teachers, students, and parents.
              </p>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded bg-white/10 text-xs text-white/60">
                <span>Last Updated:</span>
                <span className="text-white font-medium">{LAST_UPDATED}</span>
              </div>
            </motion.div>
          </div>
        </section>

        {/* HIGHLIGHT BOXES */}
        <section className="pb-12">
          <div className="max-w-[1400px] mx-auto px-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-5 rounded-xl border border-white/10 bg-white/5 backdrop-blur-sm">
                <div className="w-8 h-8 rounded-lg bg-accent-orange/20 text-accent-orange flex items-center justify-center mb-3">
                  <UserCheck className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-semibold text-white mb-1">Role-Based Conduct</h3>
                <p className="text-xs text-white/60 leading-relaxed">
                  Tailored rights and obligations designed explicitly for teachers, students, and parent guardians.
                </p>
              </div>

              <div className="p-5 rounded-xl border border-white/10 bg-white/5 backdrop-blur-sm">
                <div className="w-8 h-8 rounded-lg bg-[#DDB76A]/20 text-[#DDB76A] flex items-center justify-center mb-3">
                  <Sparkles className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-semibold text-white mb-1">Ethical AI Boundaries</h3>
                <p className="text-xs text-white/60 leading-relaxed">
                  AI outputs are designed as supportive learning scaffolds, not substitutes for accredited grading or human judgment.
                </p>
              </div>

              <div className="p-5 rounded-xl border border-white/10 bg-white/5 backdrop-blur-sm">
                <div className="w-8 h-8 rounded-lg bg-accent-green/20 text-accent-green flex items-center justify-center mb-3">
                  <Shield className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-semibold text-white mb-1">Data Ownership</h3>
                <p className="text-xs text-white/60 leading-relaxed">
                  Schools and users retain full ownership of their original educational coursework and intellectual materials.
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
                    <FileText className="w-3.5 h-3.5 text-accent-orange" /> Table of Contents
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
                    <p className="mb-2">Need legal clarification?</p>
                    <a
                      href="mailto:legal@elora.app"
                      className="text-accent-orange hover:underline font-medium"
                    >
                      Contact Legal Team →
                    </a>
                  </div>
                </div>
              </aside>

              {/* LEGAL ARTICLES CONTENT */}
              <div className="flex-1 space-y-12 text-white/80 text-sm leading-relaxed max-w-4xl">
                {/* SECTION 1 */}
                <section id="acceptance" className="scroll-mt-28">
                  <h2 className="text-xl md:text-2xl font-semibold text-white mb-4 pb-2 border-b border-white/10 flex items-center gap-3">
                    <span className="w-7 h-7 rounded-md bg-white/10 text-accent-orange flex items-center justify-center text-xs font-bold">1</span>
                    Acceptance of Terms
                  </h2>
                  <p className="mb-4">
                    By accessing or using the Elora platform, website, mobile interfaces, or associated services (collectively, the &quot;Service&quot;), you agree to be bound by these Terms of Service (&quot;Terms&quot;). If you are using the Service on behalf of a school, educational institution, or district, you represent and warrant that you have the authority to bind that entity to these Terms.
                  </p>
                  <p>
                    If you do not agree to these Terms, you may not access or use the Service. We reserve the right to update these Terms at any time, with revised versions posted on this page along with an updated &quot;Last Updated&quot; timestamp.
                  </p>
                </section>

                {/* SECTION 2 */}
                <section id="eligibility" className="scroll-mt-28">
                  <h2 className="text-xl md:text-2xl font-semibold text-white mb-4 pb-2 border-b border-white/10 flex items-center gap-3">
                    <span className="w-7 h-7 rounded-md bg-white/10 text-accent-orange flex items-center justify-center text-xs font-bold">2</span>
                    Eligibility & Account Registration
                  </h2>
                  <p className="mb-4">
                    Elora provides specialized interfaces for three distinct roles: <strong>Teachers</strong>, <strong>Students</strong>, and <strong>Parents/Guardians</strong>.
                  </p>
                  <ul className="list-disc pl-6 space-y-2 mb-4">
                    <li><strong>Teacher Accounts:</strong> Reserved for certified educators or authorized school administrators. Teachers are responsible for maintaining class rosters and reviewing AI-generated content before assigning it to students.</li>
                    <li><strong>Student Accounts:</strong> Student access is granted either via school-provided credentials or parent authorization. Minor students may only access the platform in accordance with applicable educational consent guidelines.</li>
                    <li><strong>Parent Accounts:</strong> Designed to provide parents and guardians with visibility into student progress, upcoming deadlines, and structured teacher communication prompts.</li>
                  </ul>
                  <p>
                    You are responsible for keeping your login credentials confidential and for all activities occurring under your account. Promptly notify us at <a href="mailto:security@elora.app" className="text-accent-orange hover:underline">security@elora.app</a> if you suspect unauthorized account access.
                  </p>
                </section>

                {/* SECTION 3 */}
                <section id="acceptable-use" className="scroll-mt-28">
                  <h2 className="text-xl md:text-2xl font-semibold text-white mb-4 pb-2 border-b border-white/10 flex items-center gap-3">
                    <span className="w-7 h-7 rounded-md bg-white/10 text-accent-orange flex items-center justify-center text-xs font-bold">3</span>
                    Acceptable Use & AI Guidelines
                  </h2>
                  <p className="mb-4">
                    Elora integrates generative AI tools to assist learning, feedback, and lesson preparation. Users agree to adhere strictly to our educational conduct standards:
                  </p>

                  <div className="p-4 rounded-lg bg-white/5 border border-white/10 mb-4 space-y-3">
                    <div className="flex items-start gap-3">
                      <CheckCircle2 className="w-4 h-4 text-accent-green shrink-0 mt-0.5" />
                      <div>
                        <strong className="text-white">Academic Integrity:</strong> Students must use Elora Copilots as interactive tutoring assistants to understand concepts, not to generate work for direct submission without independent effort.
                      </div>
                    </div>
                    <div className="flex items-start gap-3">
                      <CheckCircle2 className="w-4 h-4 text-accent-green shrink-0 mt-0.5" />
                      <div>
                        <strong className="text-white">Prohibited Content:</strong> You may not input, generate, or share content that is illegal, defamatory, abusive, sexually explicit, or infringes on third-party intellectual property.
                      </div>
                    </div>
                    <div className="flex items-start gap-3">
                      <CheckCircle2 className="w-4 h-4 text-accent-green shrink-0 mt-0.5" />
                      <div>
                        <strong className="text-white">Rate Limits & System Integrity:</strong> Automated scraping, botting, reverse engineering of prompt logic, or attempting to exceed usage limits is strictly prohibited.
                      </div>
                    </div>
                  </div>
                </section>

                {/* SECTION 4 */}
                <section id="intellectual-property" className="scroll-mt-28">
                  <h2 className="text-xl md:text-2xl font-semibold text-white mb-4 pb-2 border-b border-white/10 flex items-center gap-3">
                    <span className="w-7 h-7 rounded-md bg-white/10 text-accent-orange flex items-center justify-center text-xs font-bold">4</span>
                    Intellectual Property Rights
                  </h2>
                  <p className="mb-4">
                    <strong>Elora IP:</strong> All code, algorithms, user interface designs, logos, trademarks, and documentation constituting the Elora platform are the exclusive property of Elora and its licensors.
                  </p>
                  <p className="mb-4">
                    <strong>User Content:</strong> Teachers, students, and schools retain full ownership of the original text, curriculum materials, and coursework uploaded to the platform (&quot;User Content&quot;).
                  </p>
                  <p>
                    By submitting User Content to Elora, you grant us a worldwide, non-exclusive, royalty-free license solely for the purpose of operating, rendering, and delivering the Service to you and your authorized educational institution.
                  </p>
                </section>

                {/* SECTION 5 */}
                <section id="ai-disclaimer" className="scroll-mt-28">
                  <h2 className="text-xl md:text-2xl font-semibold text-white mb-4 pb-2 border-b border-white/10 flex items-center gap-3">
                    <span className="w-7 h-7 rounded-md bg-white/10 text-accent-orange flex items-center justify-center text-xs font-bold">5</span>
                    AI Content & Liability Disclaimer
                  </h2>
                  <div className="p-4 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-200/90 mb-4 flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <strong className="text-amber-100">Notice on Artificial Intelligence:</strong> AI outputs are generated probabilistically and may occasionally contain errors, inaccuracies, or incomplete explanations. Elora is an educational scaffold, not a replacement for professional human judgment.
                    </div>
                  </div>
                  <p className="mb-4">
                    TO THE MAXIMUM EXTENT PERMITTED BY APPLICABLE LAW, ELORA IS PROVIDED &quot;AS IS&quot; AND &quot;AS AVAILABLE&quot; WITHOUT WARRANTIES OF ANY KIND, WHETHER EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO FITNESS FOR A PARTICULAR PURPOSE, ACCURACY OF AI RESPONSES, OR UNINTERRUPTED AVAILABILITY.
                  </p>
                  <p>
                    IN NO EVENT SHALL ELORA OR ITS SUPPLIERS BE LIABLE FOR ANY INDIRECT, INCIDENTAL, CONSEQUENTIAL, OR PUNITIVE DAMAGES ARISING FROM YOUR USE OF OR INABILITY TO USE THE PLATFORM.
                  </p>
                </section>

                {/* SECTION 6 */}
                <section id="termination" className="scroll-mt-28">
                  <h2 className="text-xl md:text-2xl font-semibold text-white mb-4 pb-2 border-b border-white/10 flex items-center gap-3">
                    <span className="w-7 h-7 rounded-md bg-white/10 text-accent-orange flex items-center justify-center text-xs font-bold">6</span>
                    Account Termination & Suspension
                  </h2>
                  <p className="mb-4">
                    We reserve the right to suspend or terminate account access for users who breach these Terms, engage in unauthorized system abuse, or violate educational conduct policies.
                  </p>
                  <p>
                    Upon termination, your right to access the Service will immediately cease. Users or institutions may request export of their stored educational records prior to deletion in accordance with our Privacy Policy.
                  </p>
                </section>

                {/* SECTION 7 */}
                <section id="governing-law" className="scroll-mt-28">
                  <h2 className="text-xl md:text-2xl font-semibold text-white mb-4 pb-2 border-b border-white/10 flex items-center gap-3">
                    <span className="w-7 h-7 rounded-md bg-white/10 text-accent-orange flex items-center justify-center text-xs font-bold">7</span>
                    Governing Law & Jurisdiction
                  </h2>
                  <p className="mb-4">
                    These Terms shall be governed by and construed in accordance with the laws of the Republic of Singapore, without regard to its conflict of law provisions.
                  </p>
                  <p>
                    Any dispute, controversy, or claim arising out of or relating to these Terms or the breach, termination, or invalidity thereof shall be submitted to the exclusive jurisdiction of the courts of Singapore.
                  </p>
                </section>

                {/* SECTION 8 */}
                <section id="contact" className="scroll-mt-28">
                  <h2 className="text-xl md:text-2xl font-semibold text-white mb-4 pb-2 border-b border-white/10 flex items-center gap-3">
                    <span className="w-7 h-7 rounded-md bg-white/10 text-accent-orange flex items-center justify-center text-xs font-bold">8</span>
                    Modifications & Contact Information
                  </h2>
                  <p className="mb-4">
                    We may revise these Terms periodically to reflect updates in regulatory requirements, platform features, or institutional feedback. Notice of material changes will be provided via email or in-app notifications.
                  </p>
                  <div className="p-5 rounded-xl border border-white/10 bg-white/5">
                    <h4 className="font-semibold text-white mb-2 flex items-center gap-2">
                      <HelpCircle className="w-4 h-4 text-accent-orange" /> Legal Support
                    </h4>
                    <p className="text-xs text-white/60 mb-3">
                      For legal inquiries, contract review requests, or terms clarification:
                    </p>
                    <div className="text-xs font-mono text-white/80 space-y-1">
                      <p>Email: legal@elora.app</p>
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
