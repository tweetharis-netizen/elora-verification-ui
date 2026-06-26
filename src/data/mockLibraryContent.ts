export interface LibraryResource {
  id: string;
  title: string;
  channel: string;
  category: string;
  tags: string[];
  yt_id: string;
}

export const mockLibraryContent: LibraryResource[] = [
  {
    id: "res-1",
    title: "But what is a neural network? | Chapter 1, Deep learning",
    channel: "3Blue1Brown",
    category: "advanced",
    tags: ["Math", "Computer Science", "AI"],
    yt_id: "aircAruvnKk"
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
    title: "The incredible potential of 3D bioprinting",
    channel: "TED",
    category: "advanced",
    tags: ["BioTech", "3D Printing", "Science"],
    yt_id: "OgrDOZJBJE0"
  },
  {
    id: "res-10",
    title: "How I Built a Million Dollar Startup at 16",
    channel: "Entrepreneur",
    category: "enrichment",
    tags: ["Entrepreneurship", "Future Skills"],
    yt_id: "viTQyOweod8"
  },
  {
    id: "res-11",
    title: "AI in Education: The Samsung Case Study",
    channel: "Tech Insiders",
    category: "remediation",
    tags: ["AI Integration", "Pedagogy"],
    yt_id: "8kEwNLMWfFs"
  },
  {
    id: "res-12",
    title: "Introduction to Machine Learning Models",
    channel: "Simplilearn",
    category: "foundational",
    tags: ["Machine Learning", "Computer Science", "AI"],
    yt_id: "rfc47UgajHM"
  }
];
