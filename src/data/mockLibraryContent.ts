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
    category: 'STEM'
  },
  {
    id: 'res-2',
    title: 'But what is a neural network?',
    channel: '3Blue1Brown',
    yt_id: 'aircAruvnKk',
    tags: ['Math', 'Computer Science'],
    category: 'STEM'
  },
  {
    id: 'res-3',
    title: "Newton's Laws: Crash Course Physics #5",
    channel: 'CrashCourse',
    yt_id: 'kKKM8Y-u7ds',
    tags: ['Physics', 'Science'],
    category: 'STEM'
  },
  {
    id: 'res-4',
    title: "Math's Fatal Flaw",
    channel: 'Veritasium',
    yt_id: 'HeQX2HjkcNo',
    tags: ['Math', 'Logic'],
    category: 'STEM'
  }
];
