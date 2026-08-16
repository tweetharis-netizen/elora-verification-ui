import React, { useEffect } from 'react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { Clock, ArrowRight, ArrowLeft, BookOpen, Brain, Zap, BarChart3, Lightbulb } from 'lucide-react';
import { Header, Footer } from '../App';
import {
  articles,
  categoryColors,
  categoryBgColors,
  formatDate,
  type Article,
} from '../data/articles';

// ─── Research Concepts ────────────────────────────────────────────────────────

const researchConcepts = [
  {
    icon: BookOpen,
    title: 'Retrieval Practice',
    summary:
      'Research has consistently found that actively recalling information from memory produces more durable learning than passive re-reading.',
    linkSlug: 'retrieval-practice',
    accent: 'text-accent-green',
    bg: 'bg-accent-green/10 border-accent-green/20',
  },
  {
    icon: Clock,
    title: 'Spaced Learning',
    summary:
      'Distributing study sessions over time — rather than massing them into a single session — leads to significantly better long-term retention.',
    linkSlug: 'spaced-learning',
    accent: 'text-accent-yellow',
    bg: 'bg-accent-yellow/10 border-accent-yellow/20',
  },
  {
    icon: Brain,
    title: 'Active Recall',
    summary:
      'Generating an answer from scratch — rather than recognising a correct answer — strengthens memory traces and improves transfer to new contexts.',
    linkSlug: 'retrieval-practice',
    accent: 'text-accent-pink',
    bg: 'bg-accent-pink/10 border-accent-pink/20',
  },
  {
    icon: Lightbulb,
    title: 'Metacognition',
    summary:
      'Students who accurately monitor their own understanding — knowing what they know and don\'t know — are better able to direct their study effort effectively.',
    linkSlug: 'retrieval-practice',
    accent: 'text-accent-orange',
    bg: 'bg-accent-orange/10 border-accent-orange/20',
  },
  {
    icon: BarChart3,
    title: 'Cognitive Load',
    summary:
      'Learning is constrained by working memory capacity. Good instructional design manages cognitive load so that effort is directed at learning — not navigating complexity.',
    linkSlug: 'ai-in-education',
    accent: 'text-accent-yellow',
    bg: 'bg-accent-yellow/10 border-accent-yellow/20',
  },
];

// ─── Article Card ─────────────────────────────────────────────────────────────

const ArticleCard = ({ article, index }: { article: Article; index: number }) => {
  return (
    <motion.article
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.5, delay: index * 0.1 }}
      className="group"
    >
      <Link
        to={`/articles/${article.slug}`}
        className="block h-full rounded-2xl border border-white/10 bg-white/5 p-7 hover:border-white/20 hover:bg-white/8 transition-all duration-300 hover:-translate-y-1 shadow-lg hover:shadow-xl"
        aria-label={`Read article: ${article.title}`}
      >
        {/* Category badge */}
        <div
          className={`inline-flex items-center px-3 py-1 rounded-full border text-[10px] font-bold uppercase tracking-widest mb-5 ${categoryBgColors[article.category]} ${categoryColors[article.category]}`}
        >
          {article.category}
        </div>

        {/* Title */}
        <h2 className="text-xl md:text-2xl font-sans font-medium tracking-tight text-white mb-3 leading-snug group-hover:text-elora-100 transition-colors">
          {article.title}
        </h2>

        {/* Description */}
        <p className="text-white/60 text-sm leading-relaxed mb-6 line-clamp-3">
          {article.description}
        </p>

        {/* Meta + CTA */}
        <div className="flex items-center justify-between text-xs text-white/40">
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              {article.readingTime} min read
            </span>
            <span>{formatDate(article.date)}</span>
          </div>
          <span className="flex items-center gap-1 text-white/50 group-hover:text-white/80 transition-colors font-medium">
            Read article
            <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
          </span>
        </div>
      </Link>
    </motion.article>
  );
};

// ─── Research Card ────────────────────────────────────────────────────────────

const ResearchCard = ({
  concept,
  index,
}: {
  concept: (typeof researchConcepts)[0];
  index: number;
}) => {
  const Icon = concept.icon;
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.5, delay: index * 0.08 }}
      className="group"
    >
      <Link
        to={`/articles/${concept.linkSlug}`}
        className="block h-full rounded-2xl border border-white/10 bg-white/5 p-6 hover:border-white/20 hover:bg-white/8 transition-all duration-300 hover:-translate-y-1"
        aria-label={`Learn about ${concept.title}`}
      >
        <div
          className={`w-10 h-10 rounded-xl flex items-center justify-center border mb-5 ${concept.bg} ${concept.accent} group-hover:scale-110 transition-transform duration-200`}
        >
          <Icon className="w-5 h-5" />
        </div>
        <h3 className="text-base font-semibold text-white mb-2 tracking-tight">{concept.title}</h3>
        <p className="text-white/55 text-sm leading-relaxed">{concept.summary}</p>
        <span className={`inline-flex items-center gap-1 text-xs font-medium mt-4 ${concept.accent} opacity-70 group-hover:opacity-100 transition-opacity`}>
          Read more <ArrowRight className="w-3 h-3" />
        </span>
      </Link>
    </motion.div>
  );
};

// ─── Articles Page ────────────────────────────────────────────────────────────

const ArticlesPage = () => {
  useEffect(() => {
    window.scrollTo(0, 0);

    // SEO: page-specific metadata
    document.title = 'Articles & Learning Science | Elora EdTech';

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
      'Research, ideas, and practical resources about how students learn, study, and use technology effectively. Grounded in cognitive and educational psychology.';

    setMeta('description', desc);
    setMeta('og:title', 'Articles & Learning Science | Elora EdTech', true);
    setMeta('og:description', desc, true);
    setMeta('og:url', 'https://e-lora.dev/articles', true);
    setMeta('og:type', 'website', true);

    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    const originalCanonical = canonical ? canonical.getAttribute('href') : 'https://e-lora.dev/';
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', 'https://e-lora.dev/articles');

    return () => {
      // Restore default title and canonical on unmount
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
            className="inline-flex items-center text-white/40 hover:text-white/80 transition-colors text-xs font-bold uppercase tracking-widest gap-2 group"
          >
            <ArrowLeft className="w-3.5 h-3.5 transition-transform group-hover:-translate-x-1" />
            Back to homepage
          </Link>
        </div>

        {/* ── Hero ── */}
        <section
          className="relative py-20 md:py-32 overflow-hidden border-b border-white/10"
          aria-labelledby="articles-hero-heading"
        >
          <div className="absolute inset-0 bg-grid pointer-events-none opacity-50" />
          <div className="max-w-[1400px] mx-auto px-6 relative z-10">
            <motion.div
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6 }}
              className="max-w-3xl"
            >
              <div className="inline-flex items-center px-4 py-1.5 rounded-full border border-white/20 bg-white/5 text-[11px] font-bold uppercase tracking-wider text-white/90 mb-8 backdrop-blur-sm">
                <BookOpen className="w-3.5 h-3.5 mr-2 text-accent-green" />
                Learning Science Hub
              </div>
              <h1
                id="articles-hero-heading"
                className="text-5xl md:text-7xl font-sans font-medium tracking-tight leading-[1.05] mb-6"
              >
                Articles &amp;{' '}
                <span className="font-serif italic text-elora-100">Learning Science</span>
              </h1>
              <p className="text-lg md:text-xl text-white/65 leading-relaxed max-w-2xl">
                Research, ideas, and practical resources about how students learn, study, and use
                technology effectively.
              </p>
            </motion.div>
          </div>
        </section>

        {/* ── Featured Articles ── */}
        <section
          className="py-20 md:py-28 border-b border-white/10"
          aria-labelledby="featured-articles-heading"
        >
          <div className="max-w-[1400px] mx-auto px-6">
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5 }}
              className="mb-14"
            >
              <p className="text-accent-orange text-xs font-bold uppercase tracking-widest mb-4">
                Latest Articles
              </p>
              <h2
                id="featured-articles-heading"
                className="text-3xl md:text-5xl font-sans font-medium tracking-tight"
              >
                Featured reading
              </h2>
            </motion.div>

            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {articles.map((article, i) => (
                <ArticleCard key={article.slug} article={article} index={i} />
              ))}
            </div>
          </div>
        </section>

        {/* ── Built on Learning Science ── */}
        <section
          className="py-20 md:py-28 relative"
          aria-labelledby="learning-science-heading"
        >
          <div className="absolute inset-0 bg-grid pointer-events-none opacity-30" />
          <div className="max-w-[1400px] mx-auto px-6 relative z-10">
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5 }}
              className="mb-6"
            >
              <p className="text-accent-green text-xs font-bold uppercase tracking-widest mb-4">
                The Research Behind Elora
              </p>
              <h2
                id="learning-science-heading"
                className="text-3xl md:text-5xl font-sans font-medium tracking-tight mb-4"
              >
                Built on{' '}
                <span className="font-serif italic text-accent-pink">learning science</span>
              </h2>
              <p className="text-white/55 text-lg max-w-2xl leading-relaxed">
                Elora's learning experience is informed by established research in cognitive and
                educational psychology. Below are five concepts that guide how we think about
                learning — and what the research has found about each.
              </p>
              <p className="text-white/40 text-sm max-w-2xl mt-3 leading-relaxed">
                These summaries describe{' '}
                <em>what independent research has found</em>. They are not claims that Elora has
                been studied in a controlled trial. We apply these principles in our design — we
                do not assert equivalence with the original research conditions.
              </p>
            </motion.div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-5 mt-12">
              {researchConcepts.map((concept, i) => (
                <ResearchCard key={concept.title} concept={concept} index={i} />
              ))}
            </div>
          </div>
        </section>

        {/* ── CTA Strip ── */}
        <section className="py-20 bg-elora-300 border-t border-white/10 relative overflow-hidden">
          <div className="absolute inset-0 bg-grid pointer-events-none opacity-20" />
          <div className="max-w-[1400px] mx-auto px-6 flex flex-col md:flex-row items-center justify-between gap-8 relative z-10">
            <div>
              <h2 className="text-2xl md:text-3xl font-sans font-medium tracking-tight mb-2">
                Ready to try a smarter way to learn?
              </h2>
              <p className="text-white/60 max-w-md leading-relaxed">
                Explore Elora's student Copilot — designed around the same principles you just read about.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-4 shrink-0">
              <Link
                to="/signup"
                className="inline-flex items-center justify-center gap-2 bg-white text-elora-400 px-7 py-3.5 rounded-xl font-semibold text-sm transition-all hover:bg-white/90 hover:-translate-y-0.5 shadow-lg hover:shadow-xl"
              >
                Create free account
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/our-story"
                className="inline-flex items-center justify-center bg-white/10 border border-white/20 hover:bg-white/15 text-white px-7 py-3.5 rounded-xl font-medium text-sm transition-all hover:-translate-y-0.5"
              >
                Our story
              </Link>
            </div>
          </div>
        </section>

      </main>

      <Footer />
    </div>
  );
};

export default ArticlesPage;
