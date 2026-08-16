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
  category: 'LEARNING SCIENCE' | 'AI & EDUCATION' | 'STUDENT GUIDES';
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

The benefit is not simply about "practising for a test." Retrieval appears to strengthen the underlying memory trace itself — making knowledge more durable and accessible in new contexts.`,
      },
      {
        heading: 'Why retrieval works',
        body: `Cognitive scientists propose several mechanisms. One leading account, the "elaborative retrieval" hypothesis, suggests that the mental effort of searching for and reconstructing information forces the brain to integrate that knowledge more deeply with existing knowledge structures.

Another important mechanism is feedback: when students retrieve and immediately check their answer, they learn what they actually know versus what they merely thought they knew. This metacognitive signal helps them direct future study more efficiently.`,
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

Hermann Ebbinghaus documented this phenomenon in the 1880s as part of his research on the "forgetting curve." When he allowed time to pass between study sessions — even when total study time was identical — he retained far more material over the long term.

This finding has since been replicated thousands of times across subjects, age groups, and learning contexts.`,
      },
      {
        heading: 'What the research has found',
        body: `Cepeda et al. (2006) conducted a large meta-analysis synthesising research on distributed versus massed practice. Across 254 studies, spaced practice consistently outperformed massed practice for long-term retention — often by a substantial margin.

Crucially, the optimal spacing gap depends on how long you want to remember the material. For an exam in one week, revisiting material two to three days after initial study is roughly optimal. For information you want to retain for a year, the optimal spacing interval is considerably longer — several weeks between sessions.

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

Research on intelligent tutoring systems has found promising results. Bloom's 2-sigma problem — the observation that one-on-one tutoring consistently produces roughly two standard deviation improvements in student performance compared to conventional classroom instruction — suggests significant headroom for personalised feedback to improve outcomes.`,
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
    ],
    relatedSlugs: ['retrieval-practice', 'spaced-learning'],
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
};

export const categoryBgColors: Record<Article['category'], string> = {
  'LEARNING SCIENCE': 'bg-accent-green/10 border-accent-green/20',
  'AI & EDUCATION': 'bg-accent-yellow/10 border-accent-yellow/20',
  'STUDENT GUIDES': 'bg-accent-orange/10 border-accent-orange/20',
};

export function formatDate(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}
