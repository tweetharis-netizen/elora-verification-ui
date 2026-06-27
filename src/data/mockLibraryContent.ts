// ─── Question types ────────────────────────────────────────────────────────────
export interface McqQuestion {
  id: string;
  type: 'mcq';
  prompt: string;
  options: string[];
  correctAnswer: string;
  hint?: string;
}

export interface OpenEndedQuestion {
  id: string;
  type: 'open-ended';
  prompt: string;
  hint?: string;
}

export type AssignmentQuestion = McqQuestion | OpenEndedQuestion;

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
  /** Mixed-format question array (MCQ and/or open-ended) */
  questions?: AssignmentQuestion[];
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
  // ─── Mixed-format: Biology + Application ──────────────────────────────────
  {
    id: 'assign-mcq-1',
    title: 'Cellular Respiration Basics',
    type: 'assignment',
    channel: 'Elora Challenge',
    category: 'foundational',
    tags: ['Biology', 'Health', 'Science'],
    yt_id: '',
    difficulty: 'Foundational',
    xp: 150,
    thumbnail: 'https://images.unsplash.com/photo-1530026405186-ed1f139313f8?q=80&w=800&auto=format&fit=crop',
    description: 'Test your knowledge of cellular respiration with a mix of multiple-choice and open-ended questions.',
    questions: [
      {
        id: 'q1',
        type: 'mcq',
        prompt: 'Which organelle is primarily responsible for producing ATP through aerobic respiration?',
        options: ['Mitochondria', 'Nucleus', 'Ribosome', 'Chloroplast'],
        correctAnswer: 'Mitochondria',
        hint: 'It is often called the powerhouse of the cell.',
      },
      {
        id: 'q2',
        type: 'mcq',
        prompt: 'What is the primary input molecule broken down during glycolysis?',
        options: ['ATP', 'Glucose', 'Pyruvate', 'NADH'],
        correctAnswer: 'Glucose',
        hint: 'Think about the six-carbon sugar that enters the first stage of cellular respiration.',
      },
      {
        id: 'q3',
        type: 'open-ended',
        prompt: 'Explain in your own words why cells that lack mitochondria (like red blood cells) must rely solely on anaerobic respiration. What are the trade-offs?',
        hint: 'Compare ATP yield between aerobic and anaerobic pathways.',
      },
    ],
  },
  // ─── Mixed-format: Physics ─────────────────────────────────────────────────
  {
    id: 'assign-mcq-2',
    title: "Newton's Laws in Action",
    type: 'assignment',
    channel: 'Elora Challenge',
    category: 'foundational',
    tags: ['Physics', 'Science'],
    yt_id: '',
    difficulty: 'Foundational',
    xp: 150,
    thumbnail: 'https://images.unsplash.com/photo-1635070041078-e363dbe005cb?q=80&w=800&auto=format&fit=crop',
    description: 'Explore Newton\'s three laws of motion through multiple-choice recall and real-world application writing.',
    questions: [
      {
        id: 'q1',
        type: 'mcq',
        prompt: 'A rocket launches by expelling gas downward. Which law of motion best explains why the rocket moves upward?',
        options: ["Newton's First Law", "Newton's Second Law", "Newton's Third Law", 'Law of Gravitation'],
        correctAnswer: "Newton's Third Law",
        hint: 'For every action, there is an equal and opposite ____.',
      },
      {
        id: 'q2',
        type: 'mcq',
        prompt: 'An object at rest stays at rest unless acted upon by an external force. This describes which law?',
        options: ["Newton's First Law", "Newton's Second Law", "Newton's Third Law", 'Kepler\'s First Law'],
        correctAnswer: "Newton's First Law",
        hint: 'This is the law of inertia.',
      },
      {
        id: 'q3',
        type: 'open-ended',
        prompt: 'Describe a real-world engineering application (e.g., car safety, spacecraft design) that directly leverages Newton\'s Second Law (F = ma). Explain which variables the engineers control and why.',
        hint: 'Think about how airbags or crumple zones are designed to manage the force experienced during a collision.',
      },
    ],
  },
  // ─── Mixed-format: AI & Machine Learning ──────────────────────────────────
  {
    id: 'assign-mcq-3',
    title: 'Machine Learning Fundamentals: Supervised vs Unsupervised',
    type: 'assignment',
    channel: 'Elora Challenge',
    category: 'advanced',
    tags: ['Machine Learning', 'AI', 'Computer Science'],
    yt_id: '',
    difficulty: 'Intermediate',
    xp: 350,
    thumbnail: 'https://images.unsplash.com/photo-1555949963-ff9fe0c870eb?q=80&w=800&auto=format&fit=crop',
    description: 'A multi-format assessment covering supervised and unsupervised learning paradigms.',
    questions: [
      {
        id: 'q1',
        type: 'mcq',
        prompt: 'Which of the following machine learning tasks is an example of unsupervised learning?',
        options: ['Email spam classification', 'Image recognition with labels', 'Customer segmentation by purchasing behavior', 'Predicting house prices from historical data'],
        correctAnswer: 'Customer segmentation by purchasing behavior',
        hint: 'Unsupervised learning groups data without pre-assigned labels.',
      },
      {
        id: 'q2',
        type: 'mcq',
        prompt: 'Which algorithm is typically used for clustering in unsupervised learning?',
        options: ['Linear Regression', 'K-Means', 'Logistic Regression', 'Decision Tree'],
        correctAnswer: 'K-Means',
        hint: 'This algorithm partitions data into K distinct groups by minimizing intra-cluster variance.',
      },
      {
        id: 'q3',
        type: 'open-ended',
        prompt: 'You are tasked with building an AI system to detect fraudulent bank transactions. Argue whether you would use supervised or unsupervised learning, and justify your data labeling strategy.',
        hint: 'Consider whether labeled fraud examples are readily available, and what the cost of a false negative might be.',
      },
    ],
  },
  // ─── Mixed-format: Advanced Materials ─────────────────────────────────────
  {
    id: 'assign-1',
    title: 'Advanced Bio-Plastics Implementation',
    type: 'assignment',
    channel: 'Elora Challenge',
    category: 'advanced',
    tags: ['Advanced Materials', 'BioTech', 'Engineering'],
    yt_id: '',
    difficulty: 'Advanced',
    xp: 500,
    thumbnail: 'https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?q=80&w=800&auto=format&fit=crop',
    description: 'A comprehensive evaluation of sustainable materials science and automotive applications.',
    questions: [
      {
        id: 'q1',
        type: 'mcq',
        prompt: 'Which organic compound is most critical in nanocellulose extraction?',
        options: ['Lignin', 'Hemicellulose', 'Cellulose', 'Chitin'],
        correctAnswer: 'Cellulose',
        hint: 'It forms the primary structural component of the plant cell wall.',
      },
      {
        id: 'q2',
        type: 'mcq',
        prompt: 'Which of the following is a key advantage of nanocellulose composites over traditional carbon fibre in automotive panels?',
        options: ['Higher electrical conductivity', 'Biodegradability and lower carbon footprint', 'Greater tensile strength at room temperature', 'Lower manufacturing cost at industrial scale'],
        correctAnswer: 'Biodegradability and lower carbon footprint',
        hint: 'Think about end-of-life recyclability and the sustainability mandate of EV manufacturers.',
      },
      {
        id: 'q3',
        type: 'open-ended',
        prompt: 'Draft a brief proposal on how nanocellulose composite material can be used to replace dashboard plastics in electric vehicles. Address weight reduction, thermal stability, and end-of-life recyclability.',
        hint: 'Focus on how reduced component weight extends battery range, and compare nanocellulose\'s thermal properties to polypropylene.',
      },
    ],
  },
  // ─── Mixed-format: AI Ethics ───────────────────────────────────────────────
  {
    id: 'assign-2',
    title: 'AI Ethics Audit: Bias Detection in Educational Recommendation Systems',
    type: 'assignment',
    channel: 'Elora Challenge',
    category: 'advanced',
    tags: ['AI', 'Computer Science', 'Ethics'],
    yt_id: '',
    difficulty: 'Intermediate',
    xp: 350,
    thumbnail: 'https://images.unsplash.com/photo-1677442136019-21780ecad995?q=80&w=800&auto=format&fit=crop',
    description: 'Conduct a structured audit of a hypothetical AI-powered learning recommendation engine.',
    questions: [
      {
        id: 'q1',
        type: 'mcq',
        prompt: 'Which type of algorithmic bias arises when a model performs differently across demographic groups due to skewed training data?',
        options: ['Confirmation bias', 'Historical bias', 'Automation bias', 'Anchoring bias'],
        correctAnswer: 'Historical bias',
        hint: 'This bias is encoded in the dataset itself, reflecting past societal inequalities.',
      },
      {
        id: 'q2',
        type: 'mcq',
        prompt: "Which fairness criterion requires that a model's positive prediction rate is equal across all groups?",
        options: ['Individual fairness', 'Calibration', 'Demographic parity', 'Equal opportunity'],
        correctAnswer: 'Demographic parity',
        hint: 'This criterion focuses on the proportion of positive outcomes being equal regardless of group membership.',
      },
      {
        id: 'q3',
        type: 'open-ended',
        prompt: 'Identify two potential sources of algorithmic bias in an AI-powered educational recommendation engine. For each, propose a concrete mitigation strategy and draft one policy bullet point suitable for a school board audience.',
        hint: 'Start by defining what fairness means in the context of educational AI, then consider demographic parity and equal opportunity as frameworks.',
      },
    ],
  },
  // ─── Mixed-format: CS / Logic ──────────────────────────────────────────────
  {
    id: 'assign-3',
    title: 'Cellular Automata & The Game of Life',
    type: 'assignment',
    channel: 'Elora Challenge',
    category: 'foundational',
    tags: ['Computer Science', 'Math', 'Logic'],
    yt_id: '',
    difficulty: 'Beginner',
    xp: 200,
    thumbnail: 'https://images.unsplash.com/photo-1518770660439-4636190af475?q=80&w=800&auto=format&fit=crop',
    description: "Explore Conway's Game of Life and the emergent behaviour of simple cellular automata rules.",
    questions: [
      {
        id: 'q1',
        type: 'mcq',
        prompt: "In Conway's Game of Life, a live cell with how many live neighbours survives to the next generation?",
        options: ['0 or 1', '2 or 3', '4 or 5', 'Exactly 1'],
        correctAnswer: '2 or 3',
        hint: "Review Conway's four rules — underpopulation kills cells with fewer than 2 neighbours.",
      },
      {
        id: 'q2',
        type: 'mcq',
        prompt: 'Which of the following is a period-2 oscillator in the Game of Life?',
        options: ['Block', 'Blinker', 'Glider', 'Beehive'],
        correctAnswer: 'Blinker',
        hint: 'A blinker alternates between a horizontal and vertical line of three cells.',
      },
      {
        id: 'q3',
        type: 'open-ended',
        prompt: "Design a starting seed for Conway's Game of Life that you predict will result in a stable oscillator. Describe the pattern grid (e.g., using a 5×5 coordinate map) and explain why you expect it to oscillate rather than die out or grow unboundedly.",
        hint: "Search for 'still life' vs 'oscillator' patterns. A blinker is a simple period-2 oscillator — try starting there and iterate.",
      },
    ],
  },
];

export const mockLibraryContent: LibraryResource[] = [...assignmentItems, ...generatedVideos];
