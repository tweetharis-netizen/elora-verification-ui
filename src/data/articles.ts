// ─── Article Data Layer ───────────────────────────────────────────────────────
// Single source of truth for all public articles.
// To add a new article: append an entry to the `articles` array below.

export interface ArticleSource {
  title: string;
  authors: string;
  journal: string;
  year: number;
  url?: string;
}

export interface Article {
  slug: string;
  title: string;
  category: 'LEARNING SCIENCE' | 'AI & EDUCATION' | 'STUDENT GUIDES' | 'ARCHITECTURE & PRIVACY' | 'ACADEMIC INTEGRITY';
  description: string;
  date: string;           // ISO 8601, e.g. "2026-07-10"
  readingTime: number;    // minutes
  author: string;
  intro: string;
  sections: {
    heading: string;
    body: string;
  }[];
  sources: ArticleSource[];
  relatedSlugs: string[];
  // Optional compact evidence summary. Only include when the finding can be
  // stated accurately and without oversimplification.
  researchAtAGlance?: {
    finding: string;
    meaning: string;
    sourceIndex: number; // 0-based index into sources[]
  };
}

// ─── Article Data ─────────────────────────────────────────────────────────────

export const articles: Article[] = [
  {
    slug: 'retrieval-practice',
    title: 'Retrieval Practice: What the Research Says',
    category: 'LEARNING SCIENCE',
    description:
      'A plain-language summary of decades of research on retrieval practice — why testing yourself is one of the most effective study strategies available.',
    date: '2026-07-10',
    readingTime: 7,
    author: 'Elora Editorial Team',
    intro:
      'Most students study by rereading notes or highlighting. These feel productive, but decades of cognitive science research suggest a more effective approach: actively retrieving information from memory. This article summarises what the research has found and what that means for how students might study.',
    sections: [
      {
        heading: 'What is retrieval practice?',
        body: `Retrieval practice is the act of recalling information from memory — rather than passively re-reading it. This might look like answering practice questions, doing flashcards, writing a summary from memory, or explaining a concept aloud without looking at notes.

The "testing effect" — the finding that retrieval itself strengthens memory — has been documented in psychological research since the early twentieth century, with a major expansion of the evidence base from the 1980s onward.`,
      },
      {
        heading: 'What the research has found',
        body: `A landmark study by Roediger and Karpicke (2006) compared students who studied a passage repeatedly against students who studied it once and then attempted free recall. Students in the retrieval condition recalled significantly more material one week later, even though they had spent less total time studying.

Subsequent research has replicated this finding across:
- Age groups (from primary school through university)
- Subject areas (science, history, language, mathematics)
- Retrieval formats (multiple choice, short answer, free recall, diagram labelling)

A large-scale review by Dunlosky et al. (2013) evaluated ten commonly used study strategies and rated retrieval practice — specifically, using practice tests — as one of only two strategies with "high utility" based on the strength and breadth of available evidence. The other high-utility strategy was [spaced learning](/articles/spaced-learning).

The benefit is not simply about "practising for a test." Retrieval appears to strengthen the underlying memory trace itself — making knowledge more durable and accessible in new contexts.`,
      },
      {
        heading: 'Why retrieval works',
        body: `Cognitive scientists have proposed several mechanisms, and the evidence does not point to a single definitive explanation. One leading account, the "elaborative retrieval" hypothesis, suggests that the mental effort of searching for and reconstructing information forces the brain to integrate that knowledge more deeply with existing knowledge structures.

Another important mechanism is feedback: when students retrieve and immediately check their answer, they learn what they actually know versus what they merely thought they knew. This metacognitive signal — accurately monitoring one's own understanding — helps students direct future study more efficiently.

The difficulty of the retrieval attempt appears to matter. Research on "desirable difficulties" (Bjork, 1994) suggests that some productive struggle during learning is beneficial: tasks that feel harder in the moment often produce stronger long-term retention than tasks that feel easy.`,
      },
      {
        heading: 'How Elora applies retrieval practice principles',
        body: `Elora's [Student Copilot](/#roles) is designed to ask questions rather than simply provide answers. When a student submits work, Elora surfaces prompts that encourage the student to explain their reasoning, recall prior concepts, or apply knowledge to a new example.

This is Elora's interpretation of retrieval practice principles — not a claim that Elora replicates controlled laboratory conditions. We believe prompting active recall in the learning workflow is more valuable than providing answers on demand.`,
      },
      {
        heading: 'Practical takeaways for students',
        body: `If you want to apply retrieval practice in your own study:

1. After reading a section, close the book and write down everything you can remember.
2. Use flashcards (physical or digital) where you see a prompt and actively recall the answer before flipping.
3. Attempt practice questions before reviewing the material — even if you get them wrong.
4. Combine retrieval with [spaced learning](/articles/spaced-learning) across days rather than cramming in one sitting.

The goal is to make your brain work to find the information, not to make studying feel easy.`,
      },
    ],
    researchAtAGlance: {
      finding:
        'In a direct comparison, students who studied material once and then practised recalling it outperformed students who spent the same total time re-reading — and the advantage grew larger over a week.',
      meaning:
        'The act of retrieving information from memory — not the amount of time spent with it — is a primary driver of how well it is retained.',
      sourceIndex: 0, // Roediger & Karpicke (2006)
    },
    sources: [
      {
        title: 'The Power of Testing Memory: Basic Research and Implications for Educational Practice',
        authors: 'Roediger, H. L., & Karpicke, J. D.',
        journal: 'Perspectives on Psychological Science',
        year: 2006,
        url: 'https://doi.org/10.1111/j.1745-6924.2006.00012.x',
      },
      {
        title: 'Retrieval Practice Produces More Learning than Elaborative Studying with Concept Mapping',
        authors: 'Karpicke, J. D., & Blunt, J. R.',
        journal: 'Science',
        year: 2011,
        url: 'https://doi.org/10.1126/science.1199327',
      },
      {
        title: 'Retrieval-Based Learning: A Perspective for Enhancing Meaningful Learning',
        authors: 'Karpicke, J. D.',
        journal: 'Educational Psychology Review',
        year: 2012,
        url: 'https://doi.org/10.1007/s10648-012-9202-2',
      },
      {
        title: 'Improving Students\' Learning with Effective Study Techniques: A Decision-Making Guide for Students and Teachers',
        authors: 'Dunlosky, J., Rawson, K. A., Marsh, E. J., Nathan, M. J., & Willingham, D. T.',
        journal: 'Psychological Science in the Public Interest',
        year: 2013,
        url: 'https://doi.org/10.1177/1529100612453266',
      },
    ],
    relatedSlugs: ['spaced-learning', 'ai-in-education'],
  },

  {
    slug: 'spaced-learning',
    title: 'Spaced Learning and Long-Term Retention',
    category: 'LEARNING SCIENCE',
    description:
      'Why spreading study sessions over time leads to stronger, more durable learning — and how the spacing effect can be applied practically by students.',
    date: '2026-07-24',
    readingTime: 6,
    author: 'Elora Editorial Team',
    intro:
      'Most students study the night before a test. This "massed practice" approach can produce short-term performance, but research consistently shows it leads to rapid forgetting. Spreading study across multiple sessions — a strategy called spaced practice — produces far better long-term retention for the same total study time.',
    sections: [
      {
        heading: 'The spacing effect',
        body: `The spacing effect refers to the well-established finding that distributing study or practice over time produces better long-term learning than concentrating it into a single session of equal total duration.

Hermann Ebbinghaus documented this phenomenon in the 1880s as part of his research on the "forgetting curve" — his systematic mapping of how memory decays over time. When he allowed time to pass between study sessions — even when total study time was identical — he retained far more material over the long term.

This finding has since been replicated thousands of times across subjects, age groups, and learning contexts.`,
      },
      {
        heading: 'What the research has found',
        body: `Cepeda et al. (2006) conducted a large meta-analysis synthesising research on distributed versus massed practice. Across 254 studies, spaced practice consistently outperformed massed practice for long-term retention — often by a substantial margin.

Crucially, the optimal spacing gap depends on how long you want to remember the material. For an exam in one week, revisiting material two to three days after initial study is roughly optimal. For information you want to retain for a year, the optimal spacing interval is considerably longer — several weeks between sessions.

A comprehensive review by Dunlosky et al. (2013) evaluated ten commonly used study strategies and rated spaced practice as one of only two strategies with "high utility" — meaning the evidence for its effectiveness is strong across a broad range of students, subjects, and learning conditions. The other high-utility strategy was [retrieval practice](/articles/retrieval-practice).

Research has also found that combining spacing with [retrieval practice](/articles/retrieval-practice) creates a particularly powerful combination. Each spaced retrieval session forces the memory to be reconstructed rather than simply refreshed.`,
      },
      {
        heading: 'Why cramming feels effective',
        body: `One reason students default to cramming is that it works — in the short term. Information studied just before a test is highly available immediately afterward. Students receive positive feedback (good exam performance) that reinforces the cramming behaviour.

The problem is that this availability disappears rapidly. Without spaced re-exposure, most of the material is largely forgotten within days or weeks. Cramming optimises for performance on a specific test, not for durable learning.`,
      },
      {
        heading: 'How Elora thinks about spacing',
        body: `Elora's [learning workflows](/#features) and practice features are designed with spacing in mind. Rather than providing unlimited practice on a single topic in one session, Elora is built to resurface questions and concepts over time, encouraging students to return to material across multiple sessions.

This is our application of spacing principles — not a controlled research study. We aim to make returning to material easy and natural, reducing the friction that causes students to abandon spaced review in favour of cramming.`,
      },
      {
        heading: 'Practical advice for students',
        body: `To apply spaced practice in your own study:

1. Start studying for upcoming assessments earlier than you think necessary.
2. After an initial study session, wait at least 24 hours before revisiting the same material.
3. Each time you revisit, try to recall the key points first (combining spacing with [retrieval practice](/articles/retrieval-practice)).
4. Use a simple schedule: study on Day 1, review on Day 3, review again on Day 7, again on Day 14.

Even if your schedule only allows two or three spaced sessions before an exam, this is likely to produce better retention than a single long cramming session.`,
      },
    ],
    researchAtAGlance: {
      finding:
        'A meta-analysis of 254 studies found that spaced practice consistently outperforms massed practice for long-term retention. A separate review rated it one of only two study strategies with "high utility" across diverse students and subjects.',
      meaning:
        'When and how often you study matters as much as how long you study. Returning to material after a gap — even a short one — produces significantly more durable learning than covering the same ground in a single sitting.',
      sourceIndex: 0, // Cepeda et al. (2006)
    },
    sources: [
      {
        title: 'Distributed Practice in Verbal Recall Tasks: A Review and Quantitative Synthesis',
        authors: 'Cepeda, N. J., Pashler, H., Vul, E., Wixted, J. T., & Rohrer, D.',
        journal: 'Psychological Bulletin',
        year: 2006,
        url: 'https://doi.org/10.1037/0033-2909.132.3.354',
      },
      {
        title: 'Spacing Effects in Learning: A Temporal Riddle',
        authors: 'Benjamin, A. S., & Tullis, J. G.',
        journal: 'Memory & Cognition',
        year: 2010,
        url: 'https://doi.org/10.3758/MC.38.8.1082',
      },
      {
        title: 'Improving Students\' Learning with Effective Study Techniques: A Decision-Making Guide for Students and Teachers',
        authors: 'Dunlosky, J., Rawson, K. A., Marsh, E. J., Nathan, M. J., & Willingham, D. T.',
        journal: 'Psychological Science in the Public Interest',
        year: 2013,
        url: 'https://doi.org/10.1177/1529100612453266',
      },
    ],
    relatedSlugs: ['retrieval-practice', 'ai-in-education'],
  },

  {
    slug: 'ai-in-education',
    title: 'How AI Can Support Student Learning',
    category: 'AI & EDUCATION',
    description:
      'A grounded look at how AI tools can genuinely help students — and where the risks lie. What responsible AI-assisted learning looks like in practice.',
    date: '2026-08-05',
    readingTime: 8,
    author: 'Elora Editorial Team',
    intro:
      'Artificial intelligence is now present in most students\' lives, whether through study apps, writing assistants, or general-purpose chatbots. The question is no longer whether students will encounter AI — it is whether AI will help them learn, or help them avoid learning. This article explores both sides of that question.',
    sections: [
      {
        heading: 'The opportunity: personalised feedback at scale',
        body: `One of the most persistent challenges in education is the ratio of students to educators. A teacher with 30 students cannot provide individual, timely feedback to every student on every piece of work. This feedback gap is well-documented as a significant barrier to student progress.

AI can help close this gap. When designed carefully, AI tutoring systems can:
- Identify gaps in student understanding in real time
- Ask probing questions that prompt deeper thinking
- Provide explanations calibrated to the student's current level
- Surface relevant examples or connections to prior learning

Research on intelligent tutoring systems suggests promising results. A meta-analysis by VanLehn (2011) found that intelligent tutoring systems produced effect sizes of around 0.76 standard deviations compared to conventional classroom instruction — a substantial improvement, though considerably smaller than the gains from skilled human one-on-one tutoring.

This finding connects to what Bloom (1984) called the "2-sigma problem": the observation that individual human tutoring consistently produced roughly two standard deviation improvements in student performance compared to conventional classroom instruction. Bloom's original study involved human tutors, not AI — but it established the potential value of personalised, responsive instruction, and motivates the search for scalable approaches that can approximate those benefits.`,
      },
      {
        heading: 'The risk: AI as a shortcut around learning',
        body: `The same capability that makes AI helpful also makes it potentially harmful to learning. If a student can ask an AI to explain a concept, generate a draft essay, or solve a maths problem — and accepts that output without engaging with it — they may produce work without developing understanding.

This is not a hypothetical concern. Cognitive load theory and the principle of "desirable difficulty" (Bjork, 1994) suggest that some productive struggle is essential for learning. Removing that struggle — even with well-intentioned "help" — can undermine the formation of [durable knowledge](/articles/retrieval-practice).

There is also the issue of calibration: if AI fills in gaps so smoothly that students never know what they don't know, they may arrive at exams or real-world applications with false confidence.`,
      },
      {
        heading: 'What responsible AI-assisted learning looks like',
        body: `The key distinction is between AI that supports learning and AI that replaces it.

AI supports learning when it:
- Asks students to explain their thinking rather than doing the thinking for them
- Identifies errors and asks the student to diagnose them
- Provides feedback on process (how you approached this) not just product (here is the answer)
- Makes it easier to practise [retrieval and spaced review](/articles/spaced-learning)

AI replaces learning when it:
- Generates content the student submits as their own without engagement
- Provides answers without requiring the student to attempt the problem first
- Makes studying feel complete when it hasn't meaningfully occurred`,
      },
      {
        heading: 'How Elora approaches this',
        body: `Elora's [Teacher and Student Copilots](/#roles) are designed to ask more than they answer. When a student asks "what is the answer?", Elora is more likely to respond with a guiding question than a direct solution.

This design choice is deliberate. We believe the most valuable thing AI can do for a student is not provide information — it is to help the student find and use information themselves. That is the kind of AI assistance that is likely to transfer beyond the immediate task.

We also build in teacher visibility. Teachers using Elora can see how students are engaging with the Copilot, which creates accountability and helps educators identify where students are genuinely struggling versus avoiding effort.`,
      },
      {
        heading: 'Advice for students using AI tools',
        body: `If you use AI tools in your study:

1. Always attempt the problem yourself before asking AI for help.
2. When AI gives you an explanation, close it and try to restate it in your own words.
3. Use AI to check your reasoning after you have already done the thinking — not before.
4. Be honest with yourself about whether you understand the material or just recognise it.
5. Ask AI to quiz you, not to teach you. The [retrieval practice](/articles/retrieval-practice) will help you learn.

The goal of studying is to build capability in your own brain. AI is useful scaffolding — but the scaffold is eventually removed.`,
      },
    ],
    researchAtAGlance: {
      finding:
        'A meta-analysis of intelligent tutoring system studies found effect sizes of approximately 0.76 standard deviations compared to conventional classroom instruction — a meaningful improvement, though below the gains from skilled individual human tutoring.',
      meaning:
        'Well-designed AI tutoring tools can produce real learning gains. The key word is "designed": the benefit depends on AI prompting active thinking rather than replacing it.',
      sourceIndex: 2, // Mousavinasab et al. (2021)
    },
    sources: [
      {
        title: 'The 2 Sigma Problem: The Search for Methods of Group Instruction as Effective as One-to-One Tutoring',
        authors: 'Bloom, B. S.',
        journal: 'Educational Researcher',
        year: 1984,
        url: 'https://doi.org/10.3102/0013189X013006004',
      },
      {
        title: 'Memory and Metamemory Considerations in the Training of Human Beings',
        authors: 'Bjork, R. A.',
        journal: 'In J. Metcalfe & A. Shimamura (Eds.), Metacognition: Knowing about Knowing',
        year: 1994,
      },
      {
        title: 'Intelligent Tutoring Systems: A Comprehensive Review',
        authors: 'Mousavinasab, E., et al.',
        journal: 'Interactive Learning Environments',
        year: 2021,
        url: 'https://doi.org/10.1080/10494820.2018.1558257',
      },
      {
        title: 'The Relative Effectiveness of Human Tutoring, Intelligent Tutoring Systems, and Other Tutoring Systems',
        authors: 'VanLehn, K.',
        journal: 'Educational Psychologist',
        year: 2011,
        url: 'https://doi.org/10.1080/00461520.2011.611369',
      },
    ],
    relatedSlugs: ['retrieval-practice', 'spaced-learning'],
  },

  {
    slug: 'what-is-role-scoped-ai',
    title: 'The Role-Scoped Paradigm: Why Classrooms Need Guardrailed AI',
    category: 'ARCHITECTURE & PRIVACY',
    description: 'Deploying generic chatbots in schools introduces privacy risks and cognitive shortcuts. Educational AI requires role-scoped boundaries rooted in learning science.',
    date: '2026-09-13',
    readingTime: 3,
    author: 'Elora Editorial Team',
    intro: 'When general-purpose large language models entered classrooms, schools quickly discovered a structural mismatch. An open-ended conversational agent lacks pedagogical context: it provides direct homework answers to students, demands complex prompt engineering from teachers, and excludes parents entirely.',
    sections: [
      {
        heading: 'The Limits of Unbounded Classroom AI',
        body: 'According to the [UNESCO Guidance for Generative AI in Education and Research](https://policycommons.net/artifacts/6942367/guidance-for-generative-ai-in-education-and-research/7852269/), educational institutions face acute risks when AI tools blur boundaries between data protection, developmental suitability, and academic integrity.',
      },
      {
        heading: 'What is Role-Scoped AI?',
        body: `**Role-scoped AI** is a permission-bounded architectural model where distinct, role-specific agents operate within defined parameters tailored to the three key stakeholders in learning:

1. **The Educator Role:** Focuses on administrative synthesis—condensing assessment data, suggesting scaffolded lesson drafts, and identifying students needing intervention without exposing raw teacher notes.
2. **The Student Role:** Operates strictly as a Socratic guide. It refuses to write complete assignments, instead breaking problems into incremental steps calibrated to the learner's zone of proximal development.
3. **The Parent/Guardian Role:** Translates school progress metrics into constructive, actionable dialogue points for conferences and home support.`,
      },
      {
        heading: 'Privacy by Architecture, Not Policy',
        body: `Most consumer AI systems retain conversation logs to refine general models. In K-12 settings, this introduces major compliance hurdles.

Role-scoping enforces strict data isolation: interactions remain contained within the school's private boundary, student practice sessions are segregated from administrative logs, and sensitive classroom inputs are never used to train public models.`,
      },
    ],
    sources: [
      {
        title: 'Guidance for generative AI in education and research',
        authors: 'UNESCO',
        journal: 'UNESCO',
        year: 2023,
        url: 'https://policycommons.net/artifacts/6942367/guidance-for-generative-ai-in-education-and-research/7852269/',
      },
      {
        title: 'Artificial Intelligence and the Future of Teaching and Learning',
        authors: 'U.S. Office of Educational Technology',
        journal: 'U.S. Office of Educational Technology',
        year: 2023,
        url: 'https://tech.ed.gov/ai/',
      },
    ],
    relatedSlugs: ['retiring-the-school-dashboard', 'why-elora-wont-predict-grades', 'retrieval-practice'],
  },

  {
    slug: 'retiring-the-school-dashboard',
    title: 'Why We’re Retiring the School Dashboard',
    category: 'LEARNING SCIENCE',
    description: 'Teachers don\'t need more charts. They need actionable next steps. Here’s how we’re curing dashboard fatigue.',
    date: '2026-09-13',
    readingTime: 2,
    author: 'Elora Editorial Team',
    intro: 'Modern educational software suffers from dashboard fatigue—overwhelming educators with scattered analytics instead of clear actions. Elora replaces passive dashboards with role-scoped AI copilots that turn raw school data directly into structured summaries and lesson plans.',
    sections: [
      {
        heading: 'Data Rich, Time Poor',
        body: 'Navigating 4 to 6 different portals weekly forces educators to manage software rather than mentor students. Charts show what happened, but not what to do next.\n\nAccording to McKinsey & Company, teachers work around 50 hours per week, spending only 49% of that time directly mentoring students, with 10–13 hours lost to administrative tasks and grading. Furthermore, the OECD TALIS report found that data entry and administrative load are leading causes of educator stress globally.',
      },
      {
        heading: 'From Dashboards to Workflows',
        body: 'Elora answers direct questions: identifying who struggled with a specific concept, drafting a targeted 15-minute review, and creating constructive parent updates in minutes.',
      },
      {
        heading: 'Mentor, Don\'t Manage',
        body: 'Educational technology should be fast and quiet. Eliminating dashboard fatigue restores educator time for classroom connection.',
      },
    ],
    sources: [
      {
        title: 'How Artificial Intelligence Will Impact K–12 Teachers',
        authors: 'McKinsey & Company',
        journal: 'McKinsey & Company Insights',
        year: 2020,
        url: 'https://www.mckinsey.com/industries/education/our-insights/how-artificial-intelligence-will-impact-k-12-teachers',
      },
      {
        title: 'The Demands of Teaching: Results from TALIS',
        authors: 'OECD',
        journal: 'OECD',
        year: 2024,
        url: 'https://www.oecd.org/en/publications/2025/10/results-from-talis-2024_28fbde1d/full-report/the-demands-of-teaching_0e941e2f.html',
      },
    ],
    relatedSlugs: ['what-is-role-scoped-ai', 'why-elora-wont-predict-grades', 'spaced-learning'],
  },

  {
    slug: 'why-elora-wont-predict-grades',
    title: 'The Myth of Predictive Grading: Why Formative Feedback Outperforms Algorithms',
    category: 'ACADEMIC INTEGRITY',
    description: 'Statistical models that predict student exam outcomes reinforce bias and undermine self-efficacy. Cognitive research proves formative feedback drives actual growth.',
    date: '2026-09-13',
    readingTime: 2,
    author: 'Elora Editorial Team',
    intro: 'With the expansion of machine learning in education, algorithmic score forecasting has become a popular feature. These systems analyze historical performance to predict a student\'s likelihood of achieving a specific letter grade.',
    sections: [
      {
        heading: 'The Danger of Algorithmic Ceilings',
        body: `While marketed as early intervention, predictive grading carries severe pedagogical risks:

- **The Self-Fulfilling Prophecy:** Telling a student they have an 80% likelihood of failing dampens motivation, reducing active study time and reinforcing negative expectations.
- **Algorithmic Bias:** Historical data often reflects systemic inequities, locking learners into historical patterns rather than recognizing individual trajectory shifts.`,
      },
      {
        heading: 'The Evidence for Formative Guidance',
        body: `Decades of educational research demonstrate that student achievement improves not from score forecasting, but from high-frequency formative feedback.

In [John Hattie’s Visible Learning Synthesis of over 800 Meta-Analyses](https://visible-learning.org/hattie-ranking-influences-effect-sizes-learning-achievement/), feedback achieved an **effect size of d = 0.70**—more than double the standard rate of learning growth. However, Hattie emphasizes that feedback is only effective when it answers three specific questions:

1. **Where am I going?** (Clear learning goals)
2. **How am I going?** (Current conceptual understanding)
3. **Where to next?** (Specific, immediate next steps)

Predictive models only answer **"Where might you end up?"**—a static forecast that provides no actionable roadmap for improvement.`,
      },
      {
        heading: 'A Pedagogical Alternative',
        body: `Modern educational tools must reject predictive score generation in favor of bounded formative feedback:

- Identifying exact misconceptions at the concept level (e.g., misapplying stoichiometric ratios).
- Offering step-by-step Socratic hints without generating answers.
- Preserving summative assessment strictly as the human educator's domain.`,
      },
    ],
    sources: [
      {
        title: 'Visible Learning: A Synthesis of Over 800 Meta-Analyses Relating to Achievement',
        authors: 'John Hattie',
        journal: 'Visible Learning',
        year: 2008,
        url: 'https://visible-learning.org/hattie-ranking-influences-effect-sizes-learning-achievement/',
      },
      {
        title: 'Inside the Black Box: Raising Standards Through Classroom Assessment',
        authors: 'Black, P., & Wiliam, D.',
        journal: 'Phi Delta Kappan',
        year: 1998,
        url: 'https://www.rdc.udel.edu/wp-content/uploads/2015/04/InsideBlackBox.pdf',
      },
    ],
    relatedSlugs: ['what-is-role-scoped-ai', 'retiring-the-school-dashboard', 'cognitive-load-theory'],
  },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

export function getArticleBySlug(slug: string): Article | undefined {
  return articles.find((a) => a.slug === slug);
}

export function getRelatedArticles(slugs: string[]): Article[] {
  return slugs
    .map((s) => getArticleBySlug(s))
    .filter((a): a is Article => a !== undefined);
}

export const categoryColors: Record<Article['category'], string> = {
  'LEARNING SCIENCE': 'text-accent-green',
  'AI & EDUCATION': 'text-accent-yellow',
  'STUDENT GUIDES': 'text-accent-orange',
  'ARCHITECTURE & PRIVACY': 'text-accent-pink',
  'ACADEMIC INTEGRITY': 'text-accent-orange',
};

export const categoryBgColors: Record<Article['category'], string> = {
  'LEARNING SCIENCE': 'bg-accent-green/10 border-accent-green/20',
  'AI & EDUCATION': 'bg-accent-yellow/10 border-accent-yellow/20',
  'STUDENT GUIDES': 'bg-accent-orange/10 border-accent-orange/20',
  'ARCHITECTURE & PRIVACY': 'bg-accent-pink/10 border-accent-pink/20',
  'ACADEMIC INTEGRITY': 'bg-accent-orange/10 border-accent-orange/20',
};

export function formatDate(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}
