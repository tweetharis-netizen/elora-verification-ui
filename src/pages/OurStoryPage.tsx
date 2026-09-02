import React, { useEffect } from 'react';
import { motion } from 'motion/react';
import { Link } from 'react-router-dom';
import {
  Sparkles,
  Target,
  Shield,
  Heart,
  Zap,
  CheckCircle2,
  Users,
  Smile,
  BookOpen,
  ArrowLeft,
  Layout,
  FileText,
  Clock
} from 'lucide-react';
import { Header, Footer } from '../App';

const OurStoryPage = () => {
  // Scroll to top and set SEO metadata on mount
  useEffect(() => {
    window.scrollTo(0, 0);

    document.title = 'Our Story | Elora EdTech';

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

    const desc =
      'The story behind Elora EdTech: why we built a multi-role educational copilot to reduce dashboard fatigue and restore calm to classroom learning.';

    setMeta('description', desc);
    setMeta('og:title', 'Our Story | Elora EdTech', true);
    setMeta('og:description', desc, true);
    setMeta('og:url', 'https://e-lora.dev/our-story', true);
    setMeta('og:type', 'website', true);

    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    const originalCanonical = canonical ? canonical.getAttribute('href') : 'https://e-lora.dev/';
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', 'https://e-lora.dev/our-story');

    // AEO: FAQPage schema
    const faqScript = document.createElement('script');
    faqScript.type = 'application/ld+json';
    faqScript.id = 'elora-faq-schema';
    faqScript.text = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [{
        '@type': 'Question',
        name: 'How does Elora handle interactive assignments?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Elora uses AI to provide real-time feedback on student assignments, integrating directly into role-based dashboards for educators.',
        },
      }],
    });
    document.head.appendChild(faqScript);

    return () => {
      document.title = 'Elora EdTech | Intelligent Educational Platform';
      if (canonical && originalCanonical) {
        canonical.setAttribute('href', originalCanonical);
      }
      document.getElementById('elora-faq-schema')?.remove();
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
            className="inline-flex items-center text-white/40 hover:text-white/80 transition-colors text-xs font-bold uppercase tracking-widest gap-2 group"
          >
            <ArrowLeft className="w-3.5 h-3.5 transition-transform group-hover:-translate-x-1" />
            Back to homepage
          </Link>
        </div>

        {/* HERO SECTION */}
        <section className="relative py-16 md:py-24 overflow-hidden">
          <div className="absolute inset-0 bg-grid pointer-events-none opacity-50"></div>
          <div className="max-w-[1400px] mx-auto px-6 relative z-10">
            <motion.div
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6 }}
              className="max-w-4xl"
            >
              <div className="inline-flex items-center px-4 py-1.5 rounded-full border border-white/20 bg-white/5 text-[11px] font-bold uppercase tracking-wider text-white/90 mb-8 backdrop-blur-sm">
                <CheckCircle2 className="w-3.5 h-3.5 mr-2 text-accent-green" />
                Verified Education Partner
              </div>
              <h1 className="text-5xl md:text-8xl font-sans font-medium mb-8 tracking-tighter leading-[1.05]">
                Where teachers, students, and parents <br />
                <span className="font-serif italic text-accent-pink">finally speak the same language.</span>
              </h1>
              <p className="text-white/80 text-lg md:text-2xl max-w-3xl leading-relaxed font-light">
                Learning should not be a black box. Elora is a multi-role Copilot for teachers, students, and parents.
              </p>
              <p className="text-white/65 text-base md:text-lg max-w-3xl leading-relaxed mt-5">
                Today, it sits on top of role-specific classroom workflows so each person can move from confusion to clear next steps.
              </p>
            </motion.div>
          </div>
        </section>

        {/* WHY NOW SECTION */}
        <section className="py-24 bg-elora-400 border-b border-white/10 relative">
          <div className="max-w-[1400px] mx-auto px-6 relative z-10">
            <div className="mb-16">
              <p className="text-accent-orange text-xs font-bold uppercase tracking-widest mb-4">The Challenge</p>
              <h2 className="text-3xl md:text-5xl font-sans font-medium tracking-tight mb-6">
                Learning dashboards weren’t built for trust.
              </h2>
              <p className="text-white/50 text-lg max-w-2xl font-light">
                Most current tools focus on data capture, not human clarity. Between overwhelming interfaces and silent portals, the connection between school and home is often lost.
              </p>
            </div>

            <div className="grid md:grid-cols-3 gap-6">
              {[
                {
                  icon: Layout,
                  title: 'Overwhelming Dashboards',
                  desc: 'Endless charts and complex metrics that often hide the real human progress happening in the classroom.',
                  mechanism: 'Teacher Copilot turns raw data into simple summaries and suggested next steps.',
                  color: 'text-accent-pink'
                },
                {
                  icon: FileText,
                  title: 'Ignored Parent Portals',
                  desc: 'Static, outdated reports and buried information that leave families guessing about their child’s growth.',
                  mechanism: 'Parent Copilot prepares structured conversations instead of expecting parents to decode dashboards.',
                  color: 'text-accent-orange'
                },
                {
                  icon: Clock,
                  title: 'Administrative Overload',
                  desc: 'Teachers spending more time navigating clunky software and inputting data than actually teaching.',
                  mechanism: 'Teacher Copilot helps with unit planning and triage so admin work does not swallow planning time.',
                  color: 'text-accent-yellow'
                }
              ].map((item, i) => (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, y: 15 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: i * 0.1 }}
                  className="p-8 rounded-3xl bg-white/5 border border-white/5 space-y-4"
                >
                  <item.icon className={`w-6 h-6 ${item.color}`} />
                  <h3 className="text-xl font-medium">{item.title}</h3>
                  <p className="text-white/50 text-sm leading-relaxed">{item.desc}</p>
                  <p className="text-white/80 text-sm leading-relaxed">{item.mechanism}</p>
                </motion.div>
              ))}
            </div>
          </div>
        </section>

        {/* FOUR PILLARS */}
        <section className="py-24 bg-elora-300 border-b border-white/10 relative">
          <div className="absolute inset-0 bg-grid-dark pointer-events-none opacity-20"></div>
          <div className="max-w-[1400px] mx-auto px-6 relative z-10">
            <div className="mb-16">
              <p className="text-accent-yellow text-xs font-bold uppercase tracking-widest mb-4">The Foundation</p>
              <h2 className="text-3xl md:text-5xl font-sans font-medium tracking-tight">Why we built Elora</h2>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-8">
              {[
                {
                  icon: Shield,
                  title: 'Trust',
                  desc: 'We never predict grades. Every conversation is role-scoped to reduce cross-context data exposure.',
                  color: 'text-accent-green',
                  bg: 'bg-accent-green/10'
                },
                {
                  icon: Sparkles,
                  title: 'Clarity',
                  desc: 'We summarize complex school data into human-readable guidance instead of flooding families with dashboards.',
                  color: 'text-accent-yellow',
                  bg: 'bg-accent-yellow/10'
                },
                {
                  icon: Heart,
                  title: 'Human-first',
                  desc: 'For serious or sensitive issues, Elora points people back to teachers, counselors, and parents for human support.',
                  color: 'text-accent-pink',
                  bg: 'bg-accent-pink/10'
                },
                {
                  icon: Zap,
                  title: 'Calm',
                  desc: 'Your feedback helps Elora adjust how it explains and how long it responds.',
                  color: 'text-accent-orange',
                  bg: 'bg-accent-orange/10'
                }
              ].map((pill, i) => (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, y: 15 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: i * 0.1 }}
                  className="p-8 rounded-3xl bg-elora-400 border border-white/5 space-y-4 hover:border-white/10 transition-colors"
                >
                  <div className={`w-12 h-12 rounded-2xl ${pill.bg} flex items-center justify-center border border-white/5`}>
                    <pill.icon className={`w-6 h-6 ${pill.color}`} />
                  </div>
                  <h3 className="text-xl font-medium">{pill.title}</h3>
                  <p className="text-white/60 text-sm leading-relaxed">
                    {pill.desc}
                  </p>
                </motion.div>
              ))}
            </div>
          </div>
        </section>

        {/* THE ELORA EXPERIENCE */}
        <section className="py-32 bg-elora-400 relative overflow-hidden">
          <div className="max-w-[1400px] mx-auto px-6 relative z-10">
            <div className="text-center mb-20">
              <h2 className="text-4xl md:text-6xl font-sans font-medium mb-6 tracking-tight">
                Built for every <span className="font-serif italic text-accent-pink">perspective.</span>
              </h2>
            </div>

            <div className="grid md:grid-cols-3 gap-8">
              {[
                {
                  role: 'Teachers',
                  icon: Users,
                  text: 'Draft term plans, triage which students are behind, and generate respectful parent updates you can quickly edit.',
                  tag: 'Co-Pilot'
                },
                {
                  role: 'Students',
                  icon: BookOpen,
                  text: 'Practice questions, ask for explanations when you are stuck, and get short recaps in your own words.',
                  tag: 'Guide'
                },
                {
                  role: 'Parents',
                  icon: Smile,
                  text: 'Prepare questions before meetings, clarify school communications, and turn concerns into realistic action plans.',
                  tag: 'Advocate'
                }
              ].map((card, i) => (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, scale: 0.98 }}
                  whileInView={{ opacity: 1, scale: 1 }}
                  viewport={{ once: true }}
                  transition={{ delay: i * 0.1, duration: 0.4 }}
                  className="relative p-10 rounded-[2.5rem] bg-elora-300 border border-white/10 overflow-hidden group hover:bg-elora-200 transition-colors"
                >
                  <div className="absolute top-8 right-8 text-[10px] font-bold uppercase tracking-widest text-white/30">
                    {card.tag}
                  </div>
                  <div className="mb-6 inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-white/5 border border-white/10 group-hover:scale-110 transition-transform">
                    <card.icon className="w-7 h-7 text-white" />
                  </div>
                  <h3 className="text-2xl font-serif italic mb-4">{card.role}</h3>
                  <p className="text-white/70 leading-relaxed font-light">
                    {card.text}
                  </p>
                </motion.div>
              ))}
            </div>

            {/* Early Tester / Community Section */}
            <motion.div
              initial={{ opacity: 0 }}
              whileInView={{ opacity: 1 }}
              viewport={{ once: true }}
              transition={{ delay: 0.6, duration: 0.8 }}
              className="mt-24 flex flex-col items-center text-center"
            >
              <span className="text-[10px] font-bold text-purple-300/50 uppercase tracking-widest mb-6">Backed by our Community</span>
              
              <div className="bg-white/5 border border-white/10 rounded-2xl p-8 max-w-2xl flex flex-col items-center relative overflow-hidden backdrop-blur-sm">
                {/* Top Contributor Showcase: Adila Khan */}
                <div className="flex items-center gap-6 bg-white/10 px-8 py-5 rounded-3xl border border-white/20 shadow-2xl shadow-purple-900/30 w-full max-w-lg mb-6">
                  <div className="w-20 h-20 shrink-0 rounded-full bg-gradient-to-br from-accent-pink to-accent-orange flex items-center justify-center shadow-lg border-4 border-white/10 overflow-hidden">
                    <img src="/adila.png" alt="Adila Khan" className="w-full h-full object-cover object-center" />
                  </div>
                  <div className="text-left">
                    <div className="text-2xl font-bold text-white flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                      Adila Khan
                      <span className="bg-accent-pink/20 text-accent-pink text-[11px] px-3 py-1 rounded-full uppercase tracking-widest border border-accent-pink/30 font-bold w-fit">
                        Top Contributor
                      </span>
                    </div>
                  </div>
                </div>

                <div className="w-full max-w-lg pt-4 border-t border-white/10 flex flex-wrap justify-center gap-4">
                  {[
                    { name: 'Hayven Chan', initials: 'HC', image: '/hayven.png', color: 'from-purple-500/50 to-accent-pink/50' },
                    { name: 'Keith Chow', initials: 'KC', image: '/keith.png', color: 'from-cyan-500/50 to-blue-500/50' },
                    { name: 'Pavel', initials: 'P', color: 'from-accent-orange/50 to-accent-yellow/50' },
                    { name: 'M. Arnesh', initials: 'MA', color: 'from-accent-green/50 to-teal-500/50' },
                    { name: 'Cayden Lau', initials: 'CL', color: 'from-blue-500/50 to-purple-500/50' },
                  ].map((contributor) => (
                    <div key={contributor.name} className="flex items-center gap-3 bg-white/5 px-4 py-2 rounded-2xl border border-white/10 hover:bg-white/10 transition-colors">
                      <div className={`w-10 h-10 shrink-0 rounded-full bg-gradient-to-br ${contributor.color} flex items-center justify-center shadow-sm border border-white/10 text-white font-bold text-sm overflow-hidden relative`}>
                        {contributor.image ? (
                          <img 
                            src={contributor.image} 
                            alt={contributor.name} 
                            className="w-full h-full object-cover object-center" 
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).style.display = 'none';
                            }}
                          />
                        ) : null}
                        <span className="absolute inset-0 flex items-center justify-center -z-10">{contributor.initials}</span>
                      </div>
                      <div className="text-left">
                        <div className="text-sm font-bold text-white">{contributor.name}</div>
                        <div className="text-[10px] text-white/50 uppercase tracking-widest font-semibold mt-0.5">Contributor</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        {/* OUR PROMISE */}
        <section className="py-40 bg-elora-300 relative border-t border-white/10">
          <div className="max-w-4xl mx-auto px-6 text-center">
            <motion.div
              initial={{ opacity: 0, y: 15 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className="space-y-8"
            >
              <p className="text-accent-yellow text-xs font-bold uppercase tracking-widest">Our Promise</p>
              <h2 className="text-4xl md:text-6xl font-sans font-medium tracking-tight leading-tight">
                A calmer way to understand <br />
                <span className="font-serif italic text-accent-pink">learning, together.</span>
              </h2>
              <div className="w-20 h-px bg-white/20 mx-auto"></div>
              <p className="text-white/70 text-base max-w-2xl mx-auto leading-relaxed">
                As a student in Singapore, I saw how often the people who care most are separated by tools that are hard to read and hard to trust. Elora began as an attempt to close that gap.
              </p>
              <p className="text-white/70 text-base max-w-2xl mx-auto leading-relaxed">
                We pay close attention to thumbs and reason signals like too long, not my level, and not accurate so Elora improves over time. That adaptation stays bounded and safety-first, without uncontrolled retraining on sensitive content.
              </p>
              <p className="text-white/40 text-xs font-bold uppercase tracking-widest">
                — <a href="https://www.linkedin.com/in/shaik-haris-107b45391/" target="_blank" rel="noopener noreferrer" className="hover:underline hover:text-white transition-colors">Shaik Haris</a>, Founder & CEO of Elora
              </p>


            </motion.div>
          </div>
        </section>
      </main>

      <div className="flex justify-center mt-24 mb-12">
        <Link
          to="/"
          className="inline-flex items-center px-8 py-4 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-white/90 text-sm font-bold uppercase tracking-widest transition-all hover:scale-105 active:scale-95"
        >
          Return to homepage
        </Link>
      </div>

      <Footer />
    </div>
  );
};

export default OurStoryPage;

