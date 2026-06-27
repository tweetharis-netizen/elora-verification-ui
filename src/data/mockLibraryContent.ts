export interface LibraryResource {
  id: string;
  title: string;
  /** 'video' (default) or 'assignment' */
  type?: 'video' | 'assignment';
  channel: string;
  category: string;
  tags: string[];
  yt_id: string;
  series?: { title: string; part: number; totalParts: number; nextVideoId: string | null };
  // ─── Assignment-specific fields ───────────────────────────────────────────
  difficulty?: 'Beginner' | 'Foundational' | 'Intermediate' | 'Advanced';
  xp?: number;
  thumbnail?: string;
  description?: string;
  /** Assignment format: open-ended essay or multiple-choice question */
  format?: 'essay' | 'mcq';
  /** MCQ answer options (for format === 'mcq') */
  options?: string[];
  /** The correct answer string (must match one of options) */
  correctAnswer?: string;
  /** Progressive hints shown one at a time on request */
  hints?: string[];
}

const baseVideos: LibraryResource[] = [
  {
    id: "res-series-1",
    title: "But what is a neural network? | Chapter 1, Deep learning",
    channel: "3Blue1Brown",
    category: "advanced",
    tags: ["Math", "Computer Science", "AI"],
    yt_id: "aircAruvnKk",
    series: { title: "Deep Learning", part: 1, totalParts: 4, nextVideoId: "IHZwWFHWa-w" }
  },
  {
    id: "res-series-2",
    title: "Gradient descent, how neural networks learn | Chapter 2",
    channel: "3Blue1Brown",
    category: "advanced",
    tags: ["Math", "Computer Science", "AI"],
    yt_id: "IHZwWFHWa-w",
    series: { title: "Deep Learning", part: 2, totalParts: 4, nextVideoId: "Ilg3gGewQ5U" }
  },
  {
    id: "res-series-3",
    title: "What is backpropagation really doing? | Chapter 3",
    channel: "3Blue1Brown",
    category: "advanced",
    tags: ["Math", "Computer Science", "AI"],
    yt_id: "Ilg3gGewQ5U",
    series: { title: "Deep Learning", part: 3, totalParts: 4, nextVideoId: "tIeHLnjs5U8" }
  },
  {
    id: "res-series-4",
    title: "Backpropagation calculus | Chapter 4",
    channel: "3Blue1Brown",
    category: "advanced",
    tags: ["Math", "Computer Science", "AI"],
    yt_id: "tIeHLnjs5U8",
    series: { title: "Deep Learning", part: 4, totalParts: 4, nextVideoId: null }
  },
  {
    id: "res-2",
    title: "Math's Fatal Flaw",
    channel: "Veritasium",
    category: "enrichment",
    tags: ["Math", "Logic"],
    yt_id: "HeQX2HjkcNo"
  },
  {
    id: "res-3",
    title: "Newton's Laws: Crash Course Physics #5",
    channel: "CrashCourse",
    category: "remediation",
    tags: ["Physics", "Science"],
    yt_id: "kKKM8Y-u7ds"
  },
  {
    id: "res-4",
    title: "The Immune System Explained I – Bacteria Infection",
    channel: "Kurzgesagt",
    category: "foundational",
    tags: ["Biology", "Health"],
    yt_id: "lXfEK8G8CUI"
  },
  {
    id: "res-5",
    title: "Ecology: Crash Course History of Science #38",
    channel: "CrashCourse",
    category: "remediation",
    tags: ["Ecology", "Science", "History"],
    yt_id: "Yvt0_U5x1gQ"
  },
  {
    id: "res-6",
    title: "Early Computing: Crash Course Computer Science #1",
    channel: "CrashCourse",
    category: "foundational",
    tags: ["Computer Science", "History"],
    yt_id: "O5nskjZ_GoI"
  },
  {
    id: "res-7",
    title: "Black Holes Explained – From Birth to Death",
    channel: "Kurzgesagt",
    category: "enrichment",
    tags: ["Space", "Physics"],
    yt_id: "e-P5IFTqB98"
  },
  {
    id: "res-8",
    title: "How the heart works",
    channel: "TED-Ed",
    category: "foundational",
    tags: ["Biology", "Health"],
    yt_id: "ruM4Xxhx32U"
  },
  {
    id: "res-9",
    title: "Genetic Engineering Will Change Everything Forever – CRISPR",
    channel: "Kurzgesagt",
    category: "advanced",
    tags: ["BioTech", "Science", "Genetics"],
    yt_id: "jAhjPd4uNFY"
  },
  {
    id: "res-10",
    title: "How to Start a Startup: Lecture 1",
    channel: "Y Combinator",
    category: "enrichment",
    tags: ["Entrepreneurship", "Future Skills"],
    yt_id: "CBYhVcO4WgI"
  },
  {
    id: "res-11",
    title: "Attention in neural networks, visually explained",
    channel: "3Blue1Brown",
    category: "remediation",
    tags: ["AI Integration", "Computer Science"],
    yt_id: "eMlx5fFNoYc"
  },
  {
    id: "res-12",
    title: "How Machines Learn",
    channel: "CGP Grey",
    category: "foundational",
    tags: ["Machine Learning", "AI"],
    yt_id: "R9OHn5ZF4Uo"
  }
];

// Multiply the seed data 25 times to create volume for the prototype pitch
const generatedVideos: LibraryResource[] = Array.from({ length: 25 }).flatMap((_, generationIndex) =>
  baseVideos.map((video, videoIndex) => ({
    ...video,
    id: `res-${generationIndex}-${videoIndex}`,
    // Optionally append a volume number to the title to show the search engine working across a massive dataset
    title: generationIndex === 0 ? video.title : `${video.title} (Vol. ${generationIndex + 1})`
  }))
);

// ─── Gamified Assignment Items ────────────────────────────────────────────────
const assignmentItems: LibraryResource[] = [
  // ─── MCQ Assignments ──────────────────────────────────────────────────
  {
    id: 'assign-mcq-1',
    title: 'Cellular Respiration Basics',
    type: 'assignment',
    format: 'mcq',
    channel: 'Elora Challenge',
    category: 'foundational',
    tags: ['Biology', 'Health', 'Science'],
    yt_id: '',
    difficulty: 'Foundational',
    xp: 50,
    thumbnail: 'https://images.unsplash.com/photo-1530026405186-ed1f139313f8?q=80&w=800&auto=format&fit=crop',
    description: 'Test your knowledge of cellular respiration. Which organelle is primarily responsible for producing ATP through aerobic respiration?',
    options: ['Mitochondria', 'Nucleus', 'Ribosome', 'Chloroplast'],
    correctAnswer: 'Mitochondria',
    hints: [
      'Think about where the majority of energy (ATP) is produced in a eukaryotic cell.',
      'It is often called the powerhouse of the cell.',
    ],
  },
  {
    id: 'assign-mcq-2',
    title: 'Newton\'s Third Law in Action',
    type: 'assignment',
    format: 'mcq',
    channel: 'Elora Challenge',
    category: 'foundational',
    tags: ['Physics', 'Science'],
    yt_id: '',
    difficulty: 'Foundational',
    xp: 50,
    thumbnail: 'https://images.unsplash.com/photo-1635070041078-e363dbe005cb?q=80&w=800&auto=format&fit=crop',
    description: 'A rocket launches by expelling gas downward. Which law of motion best explains why the rocket moves upward?',
    options: ['Newton\'s First Law', 'Newton\'s Second Law', 'Newton\'s Third Law', 'Law of Gravitation'],
    correctAnswer: 'Newton\'s Third Law',
    hints: [
      'Consider what happens to every action in classical mechanics.',
      'For every action, there is an equal and opposite ____.',
    ],
  },
  {
    id: 'assign-mcq-3',
    title: 'Machine Learning Fundamentals: Supervised vs Unsupervised',
    type: 'assignment',
    format: 'mcq',
    channel: 'Elora Challenge',
    category: 'advanced',
    tags: ['Machine Learning', 'AI', 'Computer Science'],
    yt_id: '',
    difficulty: 'Intermediate',
    xp: 100,
    thumbnail: 'https://images.unsplash.com/photo-1555949963-ff9fe0c870eb?q=80&w=800&auto=format&fit=crop',
    description: 'Which of the following machine learning tasks is an example of unsupervised learning?',
    options: ['Email spam classification', 'Image recognition with labels', 'Customer segmentation by purchasing behavior', 'Predicting house prices from historical data'],
    correctAnswer: 'Customer segmentation by purchasing behavior',
    hints: [
      'Unsupervised learning does not use labeled training data.',
      'Think about grouping items without knowing in advance what the groups should be.',
    ],
  },
  // ─── Open-Essay Assignments ──────────────────────────────────────────────
  {
    id: 'assign-1',
    title: 'Sustainable Nanocellulose Composites in Automotive Manufacturing',
    type: 'assignment',
    format: 'essay',
    channel: 'Elora Challenge',
    category: 'advanced',
    tags: ['Advanced Materials', 'BioTech', 'Engineering'],
    yt_id: '',
    difficulty: 'Advanced',
    xp: 500,
    thumbnail: 'https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?q=80&w=800&auto=format&fit=crop',
    description: 'Design a lightweight, bio-based replacement for traditional plastics using nanocellulose composite technology. Your solution must address structural integrity, cost efficiency, and end-of-life recyclability for use in automotive body panels.',
    hints: ['Consider the mechanical properties required for automotive panels.', 'Research the lifecycle impact of bio-based composites vs. petroleum plastics.'],
  },
  {
    id: 'assign-2',
    title: 'AI Ethics Audit: Bias Detection in Educational Recommendation Systems',
    type: 'assignment',
    format: 'essay',
    channel: 'Elora Challenge',
    category: 'advanced',
    tags: ['AI', 'Computer Science', 'Ethics'],
    yt_id: '',
    difficulty: 'Intermediate',
    xp: 350,
    thumbnail: 'https://images.unsplash.com/photo-1677442136019-21780ecad995?q=80&w=800&auto=format&fit=crop',
    description: 'Conduct a structured audit of a hypothetical AI-powered learning recommendation engine. Identify potential sources of algorithmic bias, propose mitigation strategies, and draft an ethics policy brief suitable for a school board audience.',
    hints: ['Start by defining what fairness means in the context of educational AI.', 'Consider demographic parity, equal opportunity, and individual fairness as frameworks.'],
  },
  {
    id: 'assign-3',
    title: 'Cellular Automata & The Game of Life',
    type: 'assignment',
    format: 'essay',
    channel: 'Elora Challenge',
    category: 'foundational',
    tags: ['Computer Science', 'Math', 'Logic'],
    yt_id: '',
    difficulty: 'Beginner',
    xp: 150,
    thumbnail: 'https://images.unsplash.com/photo-1518770660439-4636190af475?q=80&w=800&auto=format&fit=crop',
    description: "Implement Conway's Game of Life and analyze the emergent behavior of simple cellular automata rules. Design a starting seed that results in a stable oscillator.",
    hints: ["Search for 'still life' patterns in Conway's Game of Life.", 'A blinker is a simple period-2 oscillator — try starting there.'],
  },
];

export const mockLibraryContent: LibraryResource[] = [...assignmentItems, ...generatedVideos];
