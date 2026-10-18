import React, { useEffect } from 'react';
import { motion } from 'framer-motion';
import { Link, useParams, Navigate } from 'react-router-dom';
import { Clock, ArrowLeft, ArrowRight, ExternalLink, BookOpen, FlaskConical } from 'lucide-react';
import { Header, Footer } from '../App';
import {
  getArticleBySlug,
  getRelatedArticles,
  categoryColors,
  categoryBgColors,
  formatDate,
} from '../data/articles';

// ─── Article Detail Page ──────────────────────────────────────────────────────

// Helper to parse markdown links [text](url) and **bold** safely without dependencies
function renderFormattedText(text: string) {
  const linkParts: (string | React.ReactNode)[] = [];
  const linkRegex = /\[([^\]]+)\]\(([^)]+)\)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = linkRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      linkParts.push(text.substring(lastIndex, match.index));
    }
    const [ , linkText, linkUrl ] = match;
    if (linkUrl.startsWith('/')) {
      linkParts.push(
        <Link
          key={`l-${match.index}`}
          to={linkUrl}
          className="text-elora-100 underline decoration-elora-100/40 underline-offset-4 hover:text-white hover:decoration-white transition-colors"
        >
          {linkText}
        </Link>
      );
    } else {
      linkParts.push(
        <a
          key={`l-${match.index}`}
          href={linkUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-elora-100 underline decoration-elora-100/40 underline-offset-4 hover:text-white hover:decoration-white transition-colors"
        >
          {linkText}
        </a>
      );
    }
    lastIndex = linkRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    linkParts.push(text.substring(lastIndex));
  }

  const finalParts: (string | React.ReactNode)[] = [];
  linkParts.forEach((part, index) => {
    if (typeof part === 'string') {
      const boldRegex = /\*\*([^*]+)\*\*/g;
      let bLastIndex = 0;
      let bMatch: RegExpExecArray | null;
      while ((bMatch = boldRegex.exec(part)) !== null) {
        if (bMatch.index > bLastIndex) {
          finalParts.push(part.substring(bLastIndex, bMatch.index));
        }
        finalParts.push(<strong key={`b-${index}-${bMatch.index}`} className="font-semibold text-white/90">{bMatch[1]}</strong>);
        bLastIndex = boldRegex.lastIndex;
      }
      if (bLastIndex < part.length) {
        finalParts.push(part.substring(bLastIndex));
      }
    } else {
      finalParts.push(part);
    }
  });

  return finalParts.length > 0 ? finalParts : text;
}

// ─── Research at a Glance ─────────────────────────────────────────────────────

const ResearchAtAGlance = ({
  finding,
  meaning,
  sourceLabel,
}: {
  finding: string;
  meaning: string;
  sourceLabel: string;
}) => (
  <motion.aside
    initial={{ opacity: 0, y: 10 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.5, delay: 0.25 }}
    aria-label="Research at a Glance"
    className="my-10 rounded-2xl border border-white/10 bg-white/5 p-6 space-y-4"
  >
    <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-white/40">
      <FlaskConical className="w-3.5 h-3.5" />
      Research at a Glance
    </div>
    <div className="grid sm:grid-cols-2 gap-5">
      <div className="space-y-1">
        <p className="text-[10px] font-bold uppercase tracking-widest text-white/30">Finding</p>
        <p className="text-sm text-white/75 leading-relaxed">{finding}</p>
      </div>
      <div className="space-y-1">
        <p className="text-[10px] font-bold uppercase tracking-widest text-white/30">What this means</p>
        <p className="text-sm text-white/75 leading-relaxed">{meaning}</p>
      </div>
    </div>
    <p className="text-[11px] text-white/30 border-t border-white/10 pt-3">
      Source: {sourceLabel}
    </p>
  </motion.aside>
);

// ─── Article Detail Page ──────────────────────────────────────────────────────

const ArticleDetailPage = () => {
  const { slug } = useParams<{ slug: string }>();
  const article = slug ? getArticleBySlug(slug) : undefined;

  useEffect(() => {
    window.scrollTo(0, 0);

    if (!article) return;

    // 1. Update document title
    const originalTitle = document.title;
    document.title = `${article.title} | Elora EdTech`;

    // 2. Update meta description
    let metaDesc = document.querySelector('meta[name="description"]');
    const originalDesc = metaDesc ? metaDesc.getAttribute('content') : '';
    if (metaDesc) {
      metaDesc.setAttribute('content', article.description);
    } else {
      metaDesc = document.createElement('meta');
      metaDesc.setAttribute('name', 'description');
      metaDesc.setAttribute('content', article.description);
      document.head.appendChild(metaDesc);
    }

    // 3. Set canonical URL for article page to prevent duplicate content issues
    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    const originalCanonical = canonical ? canonical.getAttribute('href') : 'https://e-lora.dev/';
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', `https://e-lora.dev/articles/${article.slug}`);

    // 3. Format sources into Schema citation URLs if present
    const citations = Array.isArray(article.sources)
      ? article.sources.map((s: any) => (typeof s === 'string' ? s : s.url || s.title))
      : [];

    // 4. Construct unified JSON-LD schema (Article + Breadcrumbs)
    const schemaData = {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "Article",
          "@id": `https://e-lora.dev/articles/${article.slug}#article`,
          "headline": article.title,
          "description": article.description,
          "datePublished": article.date || "2026-09-13",
          "dateModified": article.date || "2026-09-13",
          "author": {
            "@type": "Person",
            "name": "Shaik Haris"
          },
          "publisher": {
            "@type": "Organization",
            "name": "Elora EdTech",
            "url": "https://e-lora.dev/",
            "logo": {
              "@type": "ImageObject",
              "url": "https://e-lora.dev/favicon-512x512.png"
            }
          },
          "mainEntityOfPage": {
            "@type": "WebPage",
            "@id": `https://e-lora.dev/articles/${article.slug}`
          },
          ...(citations.length > 0 && { "citation": citations })
        },
        {
          "@type": "BreadcrumbList",
          "@id": `https://e-lora.dev/articles/${article.slug}#breadcrumb`,
          "itemListElement": [
            {
              "@type": "ListItem",
              "position": 1,
              "name": "Home",
              "item": "https://e-lora.dev/"
            },
            {
              "@type": "ListItem",
              "position": 2,
              "name": "Articles",
              "item": "https://e-lora.dev/#articles"
            },
            {
              "@type": "ListItem",
              "position": 3,
              "name": article.title,
              "item": `https://e-lora.dev/articles/${article.slug}`
            }
          ]
        }
      ]
    };

    // 5. Inject or update the script tag in document.head
    let scriptTag = document.getElementById('dynamic-article-schema') as HTMLScriptElement;
    if (!scriptTag) {
      scriptTag = document.createElement('script');
      scriptTag.id = 'dynamic-article-schema';
      scriptTag.type = 'application/ld+json';
      document.head.appendChild(scriptTag);
    }
    scriptTag.textContent = JSON.stringify(schemaData);

    // Cleanup when navigating away or unmounting
    return () => {
      document.title = originalTitle;
      if (metaDesc && originalDesc) {
        metaDesc.setAttribute('content', originalDesc);
      }
      if (canonical && originalCanonical) {
        canonical.setAttribute('href', originalCanonical);
      }
      const existingScript = document.getElementById('dynamic-article-schema');
      if (existingScript) {
        existingScript.remove();
      }
    };
  }, [article]);

  // Unknown slug → 404
  if (slug && !article) {
    return <Navigate to="/404" replace />;
  }

  if (!article) return null;

  const related = getRelatedArticles(article.relatedSlugs);
  const rag = article.researchAtAGlance;
  const ragSource = rag != null && rag.sourceIndex >= 0 && rag.sourceIndex < article.sources.length ? article.sources[rag.sourceIndex] : undefined;

  return (
    <div className="min-h-screen bg-elora-400 text-white selection:bg-elora-100 selection:text-white">
      <Header />

      <main className="pt-20">

        {/* ── Breadcrumb Navigation ── */}
        <div className="max-w-[1400px] mx-auto px-6 pt-8 pb-0">
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-xs text-white/50">
            <Link
              to="/"
              className="hover:text-white transition-colors font-medium"
            >
              Home
            </Link>
            <span aria-hidden="true" className="text-white/20">/</span>
            <Link
              to="/articles"
              className="hover:text-white transition-colors font-medium"
            >
              Articles
            </Link>
            <span aria-hidden="true" className="text-white/20">/</span>
            <span className="text-white/35 font-medium">{article.category}</span>
            <span aria-hidden="true" className="text-white/20">/</span>
            <span aria-current="page" className="text-white/80 font-medium truncate max-w-[200px] sm:max-w-xs md:max-w-md">
              {article.title}
            </span>
          </nav>
        </div>

        {/* ── Article Hero ── */}
        <section className="relative py-14 md:py-20 overflow-hidden border-b border-white/10">
          <div className="absolute inset-0 bg-grid pointer-events-none opacity-40" />
          <div className="max-w-3xl mx-auto px-6 relative z-10">
            <motion.div
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6 }}
            >
              {/* Category */}
              <div
                className={`inline-flex items-center px-3 py-1 rounded-full border text-[10px] font-bold uppercase tracking-widest mb-6 ${categoryBgColors[article.category]} ${categoryColors[article.category]}`}
              >
                {article.category}
              </div>

              {/* Title */}
              <h1 className="text-4xl md:text-6xl font-sans font-medium tracking-tight leading-[1.1] mb-6 text-white">
                {article.title}
              </h1>

              {/* Description */}
              <p className="text-lg md:text-xl text-white/65 leading-relaxed mb-8">
                {article.description}
              </p>

              {/* Meta */}
              <div className="flex flex-wrap items-center gap-6 text-sm text-white/40 border-t border-white/10 pt-6">
                <span className="flex items-center gap-1.5">
                  <Clock className="w-4 h-4" />
                  {article.readingTime} min read
                </span>
                <time dateTime={article.date}>{formatDate(article.date)}</time>
                <span>{article.author}</span>
              </div>
            </motion.div>
          </div>
        </section>

        {/* ── Article Body ── */}
        <section className="py-14 md:py-20">
          <div className="max-w-3xl mx-auto px-6">

            {/* Introduction */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.15 }}
            >
              <p className="text-white/80 text-lg md:text-xl leading-relaxed mb-12 font-light border-l-2 border-elora-100/40 pl-6">
                {renderFormattedText(article.intro)}
              </p>
            </motion.div>

            {/* Research at a Glance (optional) */}
            {rag && (
              <ResearchAtAGlance
                finding={rag.finding}
                meaning={rag.meaning}
                sourceLabel={ragSource ? `${ragSource.authors} (${ragSource.year}). ${ragSource.journal}.` : ''}
              />
            )}

            {/* Sections */}
            <div className="space-y-14">
              {article.sections.map((section, i) => (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, y: 15 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: '-60px' }}
                  transition={{ duration: 0.5 }}
                >
                  <h2 className="text-xl md:text-2xl font-sans font-semibold tracking-tight text-white mb-4">
                    {section.heading}
                  </h2>
                  <div className="text-white/65 text-base leading-[1.85] space-y-4">
                    {section.body.split('\n\n').map((paragraph, pi) => {
                      const isList =
                        paragraph.trim().startsWith('-') || paragraph.trim().startsWith('1.');
                      if (isList) {
                        const items = paragraph
                          .split('\n')
                          .filter((l) => l.trim().length > 0)
                          .map((l) => l.replace(/^[-\d]+\.?\s*/, '').trim());
                        const isOrdered = paragraph.trim().startsWith('1.');
                        return isOrdered ? (
                          <ol key={pi} className="list-decimal list-outside ml-5 space-y-2">
                            {items.map((item, ii) => (
                              <li key={ii}>{renderFormattedText(item)}</li>
                            ))}
                          </ol>
                        ) : (
                          <ul key={pi} className="list-disc list-outside ml-5 space-y-2">
                            {items.map((item, ii) => (
                              <li key={ii}>{renderFormattedText(item)}</li>
                            ))}
                          </ul>
                        );
                      }
                      return <p key={pi}>{renderFormattedText(paragraph)}</p>;
                    })}
                  </div>
                </motion.div>
              ))}
            </div>

            {/* ── Sources ── */}
            {article.sources.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5 }}
                className="mt-16 pt-10 border-t border-white/10"
              >
                <h2 className="text-sm font-bold uppercase tracking-widest text-white/40 mb-6">
                  Research Sources
                </h2>
                <ol className="space-y-5">
                  {article.sources.map((source, i) => (
                    <li
                      key={i}
                      className="flex gap-4 text-sm text-white/50 leading-relaxed"
                    >
                      <span className="shrink-0 text-white/25 font-mono text-xs mt-0.5">
                        [{i + 1}]
                      </span>
                      <div>
                        <span className="text-white/70 font-medium">
                          {source.authors} ({source.year}).
                        </span>{' '}
                        <em>{source.title}.</em>{' '}
                        <span>{source.journal}.</span>
                        {source.url && (
                          <a
                            href={source.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 ml-2 text-elora-100 hover:text-white transition-colors text-xs"
                            aria-label={`Open source: ${source.title}`}
                          >
                            doi <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
              </motion.div>
            )}
          </div>
        </section>

        {/* ── Related Articles ── */}
        {related.length > 0 && (
          <section className="py-16 md:py-20 border-t border-white/10" aria-labelledby="related-heading">
            <div className="max-w-[1400px] mx-auto px-6">
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5 }}
                className="mb-10"
              >
                <p className="text-accent-orange text-xs font-bold uppercase tracking-widest mb-3">
                  Continue Reading
                </p>
                <h2 id="related-heading" className="text-2xl md:text-3xl font-sans font-medium tracking-tight">
                  Related articles
                </h2>
              </motion.div>

              <div className="grid md:grid-cols-2 gap-5">
                {related.map((rel, i) => (
                  <motion.article
                    key={rel.slug}
                    initial={{ opacity: 0, y: 15 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{ duration: 0.5, delay: i * 0.1 }}
                    className="group"
                  >
                    <Link
                      to={`/articles/${rel.slug}`}
                      className="flex flex-col h-full rounded-2xl border border-white/10 bg-white/5 p-6 hover:border-white/20 hover:bg-white/8 transition-all duration-300 hover:-translate-y-1"
                      aria-label={`Read article: ${rel.title}`}
                    >
                      <div
                        className={`inline-flex items-center self-start px-3 py-1 rounded-full border text-[10px] font-bold uppercase tracking-widest mb-4 ${categoryBgColors[rel.category]} ${categoryColors[rel.category]}`}
                      >
                        {rel.category}
                      </div>
                      <h3 className="text-lg font-semibold text-white tracking-tight mb-2 group-hover:text-elora-100 transition-colors">
                        {rel.title}
                      </h3>
                      <p className="text-white/50 text-sm leading-relaxed mb-4 flex-1 line-clamp-2">
                        {rel.description}
                      </p>
                      <span className="flex items-center gap-1 text-xs text-white/40 group-hover:text-white/70 transition-colors font-medium mt-auto">
                        <Clock className="w-3 h-3" />
                        {rel.readingTime} min read
                        <ArrowRight className="w-3 h-3 ml-auto transition-transform group-hover:translate-x-0.5" />
                      </span>
                    </Link>
                  </motion.article>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* ── Bottom Nav ── */}
        <section className="py-14 border-t border-white/10">
          <div className="max-w-[1400px] mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-6">
            <Link
              to="/articles"
              className="inline-flex items-center gap-2 text-white/50 hover:text-white transition-colors text-sm font-medium group"
            >
              <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-1" />
              All articles
            </Link>
            <div className="flex items-center gap-4">
              <Link
                to="/signup"
                className="inline-flex items-center gap-2 bg-white text-elora-400 px-6 py-3 rounded-xl font-semibold text-sm transition-all hover:bg-white/90 hover:-translate-y-0.5 shadow-md hover:shadow-lg"
              >
                Try Elora free
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/our-story"
                className="inline-flex items-center gap-2 bg-white/10 border border-white/20 hover:bg-white/15 text-white px-6 py-3 rounded-xl font-medium text-sm transition-all hover:-translate-y-0.5"
              >
                <BookOpen className="w-4 h-4" />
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

export default ArticleDetailPage;
