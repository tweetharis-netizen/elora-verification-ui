export interface LibraryResource {
  id: string;
  title: string;
  channel: string;
  yt_id: string;
  tags: string[];
  category: string;
}

export const mockLibraryContent: LibraryResource[] = [
  {
    id: 'res-1',
    title: 'The Immune System',
    channel: 'Kurzgesagt',
    yt_id: 'lXfEK8G8CUI',
    tags: ['Biology', 'Science'],
    category: 'foundational'
  },
  {
    id: 'res-2',
    title: 'But what is a neural network?',
    channel: '3Blue1Brown',
    yt_id: 'HeQX2HjkcNo',
    tags: ['Math', 'Computer Science'],
    category: 'advanced'
  },
  {
    id: 'res-3',
    title: "Newton's Laws: Crash Course Physics #5",
    channel: 'CrashCourse',
    yt_id: '5iZIGKN5M8g',
    tags: ['Physics', 'Science'],
    category: 'remediation'
  },
  {
    id: 'res-4',
    title: "Math's Fatal Flaw",
    channel: 'Veritasium',
    yt_id: 'HeQX2HjkcNo',
    tags: ['Math', 'Logic'],
    category: 'enrichment'
  },
  {
    id: 'res-5',
    title: 'How the heart works',
    channel: 'TED-Ed',
    yt_id: 'lXfEK8G8CUI',
    tags: ['Biology', 'Health'],
    category: 'foundational'
  },
  {
    id: 'res-6',
    title: 'Derivative formulas through geometry',
    channel: 'Khan Academy',
    yt_id: 'HeQX2HjkcNo',
    tags: ['Calculus', 'Math'],
    category: 'advanced'
  },
  {
    id: 'res-7',
    title: 'Ecology: Crash Course History of Science #38',
    channel: 'CrashCourse',
    yt_id: 'Yvt0_U5x1gQ',
    tags: ['Ecology', 'Science'],
    category: 'remediation'
  },
  {
    id: 'res-8',
    title: 'Black Holes Explained – From Birth to Death',
    channel: 'Kurzgesagt',
    yt_id: 'zQGOcOUBi6s',
    tags: ['Space', 'Physics'],
    category: 'enrichment'
  }
];
