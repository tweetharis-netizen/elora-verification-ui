import React, { useEffect } from 'react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import {
  Copyright,
  ArrowLeft,
  BookOpen,
  Code2,
  Sparkles,
  Shield,
  Globe,
  AlertTriangle,
  HelpCircle,
  Landmark,
  Layers,
  Pen,
} from 'lucide-react';
import { Header, Footer } from '../App';

const EFFECTIVE_DATE = 'August 12, 2026';
const COPYRIGHT_YEAR = '2026';

const sections = [
  { id: 'ownership', title: '1. Ownership & Scope' },
  { id: 'platform-ip', title: '2. Platform Intellectual Property' },
  { id: 'software-license', title: '3. Software License Terms' },
  { id: 'ai-generated', title: '4. AI-Generated Content' },
  { id: 'user-content', title: '5. User & Institutional Content' },
  { id: 'third-party', title: '6. Third-Party Attributions' },
  { id: 'trademarks', title: '7. Trademarks & Brand Identity' },
  { id: 'dmca', title: '8. DMCA & Infringement Claims' },
  { id: 'international', title: '9. International Protections' },
  { id: 'contact', title: '10. Copyright Inquiries' },
];

export default function CopyrightPage() {
  useEffect(() => {
    window.scrollTo(0, 0);
    document.title = 'Copyright & Attribution | Elora EdTech';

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

    const desc = 'Copyright, intellectual property notices, and attribution details for Elora EdTech.';
    setMeta('description', desc);
    setMeta('og:title', 'Copyright & Attribution | Elora EdTech', true);
    setMeta('og:description', desc, true);
    setMeta('og:url', 'https://e-lora.dev/copyright', true);

    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    const originalCanonical = canonical ? canonical.getAttribute('href') : 'https://e-lora.dev/';
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', 'https://e-lora.dev/copyright');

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
                <Copyright className="w-3.5 h-3.5 mr-2 text-accent-yellow" />
                Intellectual Property &amp; Copyright
              </div>
              <h1 className="text-4xl md:text-7xl font-sans font-medium mb-6 tracking-tight leading-[1.1]">
                Copyright <span className="font-serif italic text-accent-yellow">Notice</span>
              </h1>
              <p className="text-white/70 text-base md:text-xl max-w-3xl leading-relaxed font-light mb-6">
                All intellectual property rights in the Elora platform, its AI systems, visual identity, and software are owned by and protected under applicable laws.
              </p>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded bg-white/10 text-xs text-white/60">
                <span>Effective Date:</span>
                <span className="text-white font-medium">{EFFECTIVE_DATE}</span>
              </div>
            </motion.div>
          </div>
        </section>

        {/* HIGHLIGHT CARDS */}
        <section className="pb-12">
          <div className="max-w-[1400px] mx-auto px-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-5 rounded-xl border border-white/10 bg-white/5 backdrop-blur-sm">
                <div className="w-8 h-8 rounded-lg bg-accent-yellow/20 text-accent-yellow flex items-center justify-center mb-3">
                  <Code2 className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-semibold text-white mb-1">Proprietary Software</h3>
                <p className="text-xs text-white/60 leading-relaxed">
                  The Elora codebase, AI orchestration engine, and all associated algorithms are proprietary and all rights are reserved globally.
                </p>
              </div>

              <div className="p-5 rounded-xl border border-white/10 bg-white/5 backdrop-blur-sm">
                <div className="w-8 h-8 rounded-lg bg-[#DDB76A]/20 text-[#DDB76A] flex items-center justify-center mb-3">
                  <Sparkles className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-semibold text-white mb-1">AI Output Ownership</h3>
                <p className="text-xs text-white/60 leading-relaxed">
                  AI-generated content produced within Elora is subject to specific licensing terms that govern downstream use in educational contexts.
                </p>
              </div>

              <div className="p-5 rounded-xl border border-white/10 bg-white/5 backdrop-blur-sm">
                <div className="w-8 h-8 rounded-lg bg-accent-green/20 text-accent-green flex items-center justify-center mb-3">
                  <Shield className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-semibold text-white mb-1">User Content Rights</h3>
                <p className="text-xs text-white/60 leading-relaxed">
                  Schools, teachers, and students retain ownership of all original coursework and curriculum materials they upload to the platform.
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
                    <BookOpen className="w-3.5 h-3.5 text-accent-yellow" /> Copyright Sections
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
                    <p className="mb-2">Copyright &amp; IP Inquiries</p>
                    <a
                      href="mailto:legal@elora.app"
                      className="text-accent-yellow hover:underline font-medium"
                    >
                      legal@elora.app →
                    </a>
                  </div>
                </div>
              </aside>

              {/* COPYRIGHT ARTICLES CONTENT */}
              <div className="flex-1 space-y-12 text-white/80 text-sm leading-relaxed max-w-4xl">

                {/* SECTION 1 */}
                <section id="ownership" className="scroll-mt-28">
                  <h2 className="text-xl md:text-2xl font-semibold text-white mb-4 pb-2 border-b border-white/10 flex items-center gap-3">
                    <span className="w-7 h-7 rounded-md bg-white/10 text-accent-yellow flex items-center justify-center text-xs font-bold">1</span>
                    Ownership &amp; Scope
                  </h2>
                  <p className="mb-4">
                    Copyright &copy; {COPYRIGHT_YEAR} Elora Learning Technologies (&quot;Elora&quot;, &quot;we&quot;, &quot;us&quot;, or &quot;our&quot;). All rights reserved.
                  </p>
                  <p className="mb-4">
                    This Copyright Notice governs all original works of authorship created, maintained, or distributed by Elora, including but not limited to the Elora web platform, mobile interfaces, AI systems, software libraries, documentation, visual assets, educational content templates, and marketing materials (collectively, the &quot;Works&quot;).
                  </p>
                  <p>
                    Nothing contained herein shall be construed as granting, by implication, estoppel, or otherwise, any license or right to use any of the Works without the express written permission of Elora, except as explicitly provided in the Software License Terms below.
                  </p>
                </section>

                {/* SECTION 2 */}
                <section id="platform-ip" className="scroll-mt-28">
                  <h2 className="text-xl md:text-2xl font-semibold text-white mb-4 pb-2 border-b border-white/10 flex items-center gap-3">
                    <span className="w-7 h-7 rounded-md bg-white/10 text-accent-yellow flex items-center justify-center text-xs font-bold">2</span>
                    Platform Intellectual Property
                  </h2>
                  <p className="mb-4">
                    The following categories of intellectual property are the exclusive property of Elora and are protected under Singapore copyright law, international copyright treaties, and applicable intellectual property legislation worldwide:
                  </p>
                  <ul className="list-disc pl-6 space-y-2 mb-4">
                    <li><strong>Source Code &amp; Algorithms:</strong> All front-end and back-end source code, AI orchestration logic, prompt engineering architectures, retrieval-augmented generation (RAG) pipelines, and system-level optimizations.</li>
                    <li><strong>User Interface &amp; Design System:</strong> All UI layouts, component designs, typography configurations, color systems, icon usage, animations, and the overall visual language of the Elora platform.</li>
                    <li><strong>AI Models &amp; Fine-Tuned Weights:</strong> Any fine-tuned model weights, custom embeddings, evaluation rubrics generated internally, or prompt templates developed by Elora for educational use.</li>
                    <li><strong>Database Schemas &amp; Data Architecture:</strong> The structural design of Elora's database models, role-permission schemas, and data pipelines.</li>
                    <li><strong>Documentation &amp; Pedagogical Frameworks:</strong> All written guides, tutorial content, help articles, product documentation, and educational methodology materials authored by Elora.</li>
                    <li><strong>Marketing &amp; Brand Assets:</strong> The Elora name, wordmark, logo, taglines, promotional copy, and all materials published on Elora's website and social media channels.</li>
                  </ul>
                  <p>
                    Unauthorized reproduction, modification, distribution, transmission, republication, display, or performance of any platform IP is strictly prohibited and may result in civil and criminal liability under applicable law.
                  </p>
                </section>

                {/* SECTION 3 */}
                <section id="software-license" className="scroll-mt-28">
                  <h2 className="text-xl md:text-2xl font-semibold text-white mb-4 pb-2 border-b border-white/10 flex items-center gap-3">
                    <span className="w-7 h-7 rounded-md bg-white/10 text-accent-yellow flex items-center justify-center text-xs font-bold">3</span>
                    Software License Terms
                  </h2>
                  <p className="mb-4">
                    Subject to your compliance with these Terms and Elora's Terms of Service, Elora grants you a limited, non-exclusive, non-transferable, non-sublicensable, revocable license to access and use the Elora platform solely for its intended educational purposes.
                  </p>
                  <div className="p-4 rounded-lg bg-white/5 border border-white/10 mb-4 space-y-3 text-xs">
                    <div>
                      <p className="font-semibold text-white mb-1">You MAY:</p>
                      <ul className="list-disc pl-5 space-y-1 text-white/70">
                        <li>Access and use the platform in accordance with your assigned role (Teacher, Student, or Parent).</li>
                        <li>Download or print content generated during your lawful use of the Service for personal, non-commercial educational purposes.</li>
                        <li>Integrate Elora via approved API endpoints under a separately executed API license agreement.</li>
                      </ul>
                    </div>
                    <div>
                      <p className="font-semibold text-white mb-1">You MAY NOT:</p>
                      <ul className="list-disc pl-5 space-y-1 text-white/70">
                        <li>Copy, decompile, reverse engineer, disassemble, or attempt to derive source code from any part of the Elora platform.</li>
                        <li>Modify, adapt, translate, or create derivative works based on the platform software without express written authorization.</li>
                        <li>Remove, obscure, or alter any copyright, trademark, or proprietary rights notices embedded in the platform.</li>
                        <li>Use automated means (bots, scrapers, crawlers) to systematically extract or reproduce platform content.</li>
                        <li>Sublicense, sell, resell, transfer, assign, or commercially exploit the platform or any portion thereof.</li>
                        <li>Use the platform to build a competing product or service that replicates its core AI-assisted educational functionality.</li>
                      </ul>
                    </div>
                  </div>
                  <p>
                    This license terminates automatically upon any breach of these terms or upon the termination or expiration of your Elora account.
                  </p>
                </section>

                {/* SECTION 4 */}
                <section id="ai-generated" className="scroll-mt-28">
                  <h2 className="text-xl md:text-2xl font-semibold text-white mb-4 pb-2 border-b border-white/10 flex items-center gap-3">
                    <span className="w-7 h-7 rounded-md bg-white/10 text-accent-yellow flex items-center justify-center text-xs font-bold">4</span>
                    AI-Generated Content
                  </h2>
                  <div className="p-4 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-200/90 mb-4 flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <strong className="text-amber-100">Important Notice on AI Outputs:</strong> AI-generated content does not enjoy the same copyright protection as human-authored works under most legal systems. You are responsible for independently verifying any AI-generated material before use or reliance.
                    </div>
                  </div>
                  <p className="mb-4">
                    Content produced by Elora's AI Copilot systems — including tutoring responses, hint explanations, assignment feedback, and lesson drafts — is generated dynamically using third-party foundational models. The following copyright principles apply:
                  </p>
                  <ul className="list-disc pl-6 space-y-2 mb-4">
                    <li><strong>Platform-Driven Outputs:</strong> Where AI outputs are substantially shaped by Elora's proprietary prompt templates, system instructions, and educational frameworks, Elora asserts copyright over such structured outputs to the extent permissible by law.</li>
                    <li><strong>User-Initiated Outputs:</strong> Content generated in direct response to a user's specific query (e.g., a student asking for a concept explanation) is provided as-is for the user's personal, non-commercial educational use within the platform.</li>
                    <li><strong>No Guarantee of Originality:</strong> AI outputs may bear similarities to existing published works. Elora does not warrant that AI-generated content is free from third-party copyright claims or that it is suitable for academic submission without independent review.</li>
                    <li><strong>Academic Integrity:</strong> Direct submission of AI-generated content as one's own original academic work without appropriate disclosure may violate your institution's academic integrity policy. Elora is a learning scaffold, not a ghostwriting tool.</li>
                  </ul>
                </section>

                {/* SECTION 5 */}
                <section id="user-content" className="scroll-mt-28">
                  <h2 className="text-xl md:text-2xl font-semibold text-white mb-4 pb-2 border-b border-white/10 flex items-center gap-3">
                    <span className="w-7 h-7 rounded-md bg-white/10 text-accent-yellow flex items-center justify-center text-xs font-bold">5</span>
                    User &amp; Institutional Content
                  </h2>
                  <p className="mb-4">
                    Elora does not claim ownership of original content uploaded or created by teachers, students, schools, or educational institutions (&quot;User Content&quot;). You retain full copyright in your original works, including:
                  </p>
                  <ul className="list-disc pl-6 space-y-2 mb-4">
                    <li>Lesson plans, worksheets, rubrics, and curriculum materials authored by teachers.</li>
                    <li>Student-authored essays, problem solutions, project submissions, and creative works.</li>
                    <li>Institutional assessment frameworks, syllabi, and grading schemas uploaded by school administrators.</li>
                  </ul>
                  <div className="p-4 rounded-lg bg-white/5 border border-white/10 text-xs mb-4">
                    <p className="font-semibold text-white mb-2 flex items-center gap-2">
                      <Pen className="w-3.5 h-3.5 text-accent-yellow" /> License Grant to Elora
                    </p>
                    <p className="text-white/70">
                      By uploading User Content to the platform, you grant Elora a limited, worldwide, non-exclusive, royalty-free license to host, store, transmit, display, and process your content solely as necessary to provide and improve the Service for your institution. This license does not permit Elora to use your content for advertising, to train public AI models, or to share it with third parties outside the scope of operating the Service on your behalf.
                    </p>
                  </div>
                  <p>
                    This license terminates upon account deletion or institution off-boarding, after which your User Content will be deleted in accordance with our data retention schedule as described in the Privacy Policy.
                  </p>
                </section>

                {/* SECTION 6 */}
                <section id="third-party" className="scroll-mt-28">
                  <h2 className="text-xl md:text-2xl font-semibold text-white mb-4 pb-2 border-b border-white/10 flex items-center gap-3">
                    <span className="w-7 h-7 rounded-md bg-white/10 text-accent-yellow flex items-center justify-center text-xs font-bold">6</span>
                    Third-Party Attributions &amp; Open Source
                  </h2>
                  <p className="mb-4">
                    The Elora platform is built upon a curated set of open-source libraries and third-party services. We gratefully acknowledge the following categories of dependencies whose licenses govern their respective use:
                  </p>
                  <ul className="list-disc pl-6 space-y-2 mb-4">
                    <li><strong>Frontend Framework:</strong> React (MIT License) and associated ecosystem libraries including Framer Motion, Lucide Icons, and Recharts.</li>
                    <li><strong>Build Tooling:</strong> Vite (MIT License) and TypeScript (Apache 2.0 License).</li>
                    <li><strong>Backend Infrastructure:</strong> Node.js (MIT License), Supabase client libraries (Apache 2.0 License).</li>
                    <li><strong>AI Gateway Services:</strong> API integrations with OpenAI, Groq, and Cerebras are governed by their respective commercial API terms and data processing addendums.</li>
                    <li><strong>Fonts &amp; Icons:</strong> Typography assets sourced from Google Fonts are used under the SIL Open Font License. Lucide icon library assets are used under the ISC License.</li>
                  </ul>
                  <p>
                    Where required by applicable open-source licenses, complete license texts and copyright notices for third-party components are available upon written request to <a href="mailto:legal@elora.app" className="text-accent-yellow hover:underline">legal@elora.app</a>.
                  </p>
                </section>

                {/* SECTION 7 */}
                <section id="trademarks" className="scroll-mt-28">
                  <h2 className="text-xl md:text-2xl font-semibold text-white mb-4 pb-2 border-b border-white/10 flex items-center gap-3">
                    <span className="w-7 h-7 rounded-md bg-white/10 text-accent-yellow flex items-center justify-center text-xs font-bold">7</span>
                    Trademarks &amp; Brand Identity
                  </h2>
                  <p className="mb-4">
                    The following are trademarks, service marks, and trade dress of Elora Learning Technologies, and may not be used without prior written permission:
                  </p>
                  <div className="p-4 rounded-lg bg-white/5 border border-white/10 mb-4 space-y-2 text-xs">
                    <p className="font-medium text-white">Protected Marks include:</p>
                    <ul className="list-disc pl-5 space-y-1 text-white/70">
                      <li>The &quot;<strong>Elora</strong>&quot; name and wordmark.</li>
                      <li>The Elora logomark and associated geometric symbol.</li>
                      <li>The tagline &quot;<em>Building human-first learning management</em>&quot; and related campaign phrases.</li>
                      <li>The names &quot;<strong>Elora Copilot</strong>&quot;, &quot;<strong>Elora Studio</strong>&quot;, and any other named product modules within the platform.</li>
                    </ul>
                  </div>
                  <p className="mb-4">
                    All other trademarks, product names, company names, logos, and trade names appearing on the Elora platform are the property of their respective owners.
                  </p>
                  <p>
                    Nominative fair use of the Elora name for the purpose of accurately identifying and referencing the platform (e.g., in academic research, press coverage, or educational reviews) is permitted provided it does not imply endorsement or affiliation.
                  </p>
                </section>

                {/* SECTION 8 */}
                <section id="dmca" className="scroll-mt-28">
                  <h2 className="text-xl md:text-2xl font-semibold text-white mb-4 pb-2 border-b border-white/10 flex items-center gap-3">
                    <span className="w-7 h-7 rounded-md bg-white/10 text-accent-yellow flex items-center justify-center text-xs font-bold">8</span>
                    Copyright Infringement Claims (DMCA)
                  </h2>
                  <p className="mb-4">
                    Elora respects the intellectual property rights of third parties and expects users to do the same. If you believe that content available on or through the Elora platform infringes your copyright, you may submit a written notification to our Designated Copyright Agent containing the following information required under the Digital Millennium Copyright Act (DMCA), 17 U.S.C. § 512:
                  </p>
                  <ul className="list-disc pl-6 space-y-2 mb-4">
                    <li>A physical or electronic signature of the copyright owner or a person authorized to act on their behalf.</li>
                    <li>Identification of the copyrighted work claimed to have been infringed, or a representative list if multiple works are involved.</li>
                    <li>Identification of the material that is claimed to be infringing and its precise location on the platform sufficient for us to locate it.</li>
                    <li>Your contact information, including name, address, telephone number, and email address.</li>
                    <li>A statement that you have a good faith belief that use of the material in the manner complained of is not authorized by the copyright owner, its agent, or applicable law.</li>
                    <li>A statement, made under penalty of perjury, that the information in your notification is accurate and that you are the copyright owner or are authorized to act on the owner's behalf.</li>
                  </ul>
                  <div className="p-5 rounded-xl border border-white/10 bg-white/5 text-xs">
                    <p className="font-semibold text-white mb-2 flex items-center gap-2">
                      <Landmark className="w-3.5 h-3.5 text-accent-yellow" /> Designated Copyright Agent
                    </p>
                    <div className="font-mono text-white/80 space-y-1">
                      <p>Elora Learning Technologies</p>
                      <p>Attn: Copyright Agent</p>
                      <p>Email: <a href="mailto:legal@elora.app" className="text-accent-yellow hover:underline">legal@elora.app</a></p>
                      <p>Address: Singapore</p>
                    </div>
                    <p className="mt-3 text-white/50">
                      Please be aware that under 17 U.S.C. § 512(f), any person who knowingly materially misrepresents that material is infringing may be subject to liability.
                    </p>
                  </div>
                </section>

                {/* SECTION 9 */}
                <section id="international" className="scroll-mt-28">
                  <h2 className="text-xl md:text-2xl font-semibold text-white mb-4 pb-2 border-b border-white/10 flex items-center gap-3">
                    <span className="w-7 h-7 rounded-md bg-white/10 text-accent-yellow flex items-center justify-center text-xs font-bold">9</span>
                    International Protections
                  </h2>
                  <p className="mb-4">
                    Elora's intellectual property is protected by a multi-layered framework of international copyright law and treaty obligations:
                  </p>
                  <ul className="list-disc pl-6 space-y-2 mb-4">
                    <li><strong>Singapore Copyright Act 2021:</strong> All Works created by Elora are protected as original literary, artistic, and software works under the Singapore Copyright Act 2021 and its amendments, which provide automatic copyright protection without registration.</li>
                    <li><strong>Berne Convention:</strong> As Singapore is a signatory to the Berne Convention for the Protection of Literary and Artistic Works, Elora's copyright protections extend automatically to all 181 member countries without the need for formalities.</li>
                    <li><strong>TRIPS Agreement:</strong> Elora's rights are further reinforced under the Agreement on Trade-Related Aspects of Intellectual Property Rights (TRIPS), administered by the World Trade Organization.</li>
                    <li><strong>WIPO Internet Treaties:</strong> The WIPO Copyright Treaty (WCT) and WIPO Performances and Phonograms Treaty (WPPT) provide additional protections for Elora's software and digital content in the online environment.</li>
                    <li><strong>United States Copyright Act:</strong> Software and content distributed in the United States is additionally protected under Title 17 of the United States Code, including DMCA safe harbor provisions relevant to user-generated content.</li>
                  </ul>
                  <p>
                    Any unauthorized use of Elora's intellectual property across any jurisdiction may be pursued through applicable legal remedies, including injunctive relief, statutory damages, and recovery of legal fees.
                  </p>
                </section>

                {/* SECTION 10 */}
                <section id="contact" className="scroll-mt-28">
                  <h2 className="text-xl md:text-2xl font-semibold text-white mb-4 pb-2 border-b border-white/10 flex items-center gap-3">
                    <span className="w-7 h-7 rounded-md bg-white/10 text-accent-yellow flex items-center justify-center text-xs font-bold">10</span>
                    Copyright Inquiries &amp; Licensing
                  </h2>
                  <p className="mb-4">
                    For all matters relating to copyright, intellectual property licensing, DMCA takedown requests, open-source compliance inquiries, or requests for written permission to use Elora's protected works, please contact our Legal team:
                  </p>
                  <div className="p-5 rounded-xl border border-white/10 bg-white/5">
                    <h4 className="font-semibold text-white mb-2 flex items-center gap-2">
                      <HelpCircle className="w-4 h-4 text-accent-yellow" /> Legal &amp; Copyright Office
                    </h4>
                    <div className="text-xs font-mono text-white/80 space-y-1">
                      <p>Email: legal@elora.app</p>
                      <p>Data Protection: privacy@elora.edu.sg</p>
                      <p>Security: security@elora.app</p>
                      <p>Address: Elora Learning Technologies, Singapore</p>
                    </div>
                    <p className="mt-4 text-xs text-white/50">
                      We aim to respond to all copyright and licensing inquiries within 10 business days. For urgent DMCA matters, please include &quot;URGENT — DMCA&quot; in your email subject line.
                    </p>
                  </div>

                  <div className="mt-8 p-4 rounded-lg bg-white/5 border border-white/10 text-xs text-white/60">
                    <p>
                      This Copyright Notice was last updated on <span className="text-white font-medium">{EFFECTIVE_DATE}</span>. Elora reserves the right to amend this notice at any time to reflect changes in law, platform capabilities, or company structure. Continued use of the platform following any such update constitutes acceptance of the revised terms.
                    </p>
                  </div>

                  <div className="mt-6 flex flex-wrap gap-4 text-xs">
                    <Link to="/terms" className="text-white/50 hover:text-accent-yellow transition-colors">
                      → Terms of Service
                    </Link>
                    <Link to="/privacy" className="text-white/50 hover:text-accent-yellow transition-colors">
                      → Privacy Policy
                    </Link>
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
