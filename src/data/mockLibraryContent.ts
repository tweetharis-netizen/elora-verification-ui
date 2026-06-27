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
  difficulty?: 'Beginner' | 'Intermediate' | 'Advanced';
  xp?: number;
  thumbnail?: string;
  description?: string;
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
  {
    id: 'assign-1',
    title: 'Sustainable Nanocellulose Composites in Automotive Manufacturing',
    type: 'assignment',
    channel: 'Elora Challenge',
    category: 'advanced',
    tags: ['Advanced Materials', 'BioTech', 'Engineering'],
    yt_id: '',
    difficulty: 'Advanced',
    xp: 500,
    thumbnail: 'https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?q=80&w=800&auto=format&fit=crop',
    description: 'Design a lightweight, bio-based replacement for traditional plastics using nanocellulose composite technology. Your solution must address structural integrity, cost efficiency, and end-of-life recyclability for use in automotive body panels.',
  },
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
    description: 'Conduct a structured audit of a hypothetical AI-powered learning recommendation engine. Identify potential sources of algorithmic bias, propose mitigation strategies, and draft an ethics policy brief suitable for a school board audience.',
  },
  {
    id: 'assign-3',
    title: 'Cellular Automata & The Game of Life',
    type: 'assignment',
    channel: 'Elora Challenge',
    category: 'foundational',
    tags: ['Computer Science', 'Math', 'Logic'],
    yt_id: '',
    difficulty: 'Beginner',
    xp: 150,
    thumbnail: 'https://images.unsplash.com/photo-1518770660439-4636190af475?q=80&w=800&auto=format&fit=crop',
    description: "Implement Conway's Game of Life and analyze the emergent behavior of simple cellular automata rules. Design a starting seed that results in a stable oscillator.",
  },
];

export const mockLibraryContent: LibraryResource[] = [...assignmentItems, ...generatedVideos];
