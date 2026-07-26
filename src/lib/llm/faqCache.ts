/**
 * Local FAQ Cache for Elora Copilot
 *
 * Provides 0ms latency responses for common platform guidance,
 * navigation questions, and core teaching concepts.
 * Eliminates unnecessary LLM calls for predictable queries.
 */

interface FaqEntry {
  /** Lowercase keyword patterns that trigger this FAQ entry */
  patterns: string[];
  /** Pre-crafted response returned instantly */
  response: string;
  /** Intent classification for telemetry */
  intent: string;
}

const FAQ_ENTRIES: FaqEntry[] = [
  {
    patterns: ['how do i export grades', 'export grades', 'download grades', 'export my grades'],
    response:
      'To export grades in Elora:\n\n1. Go to **My Classes** and select the class.\n2. Click the **Reports** tab.\n3. Click **Export** (top-right) and choose CSV or PDF.\n\nYour grade export will download automatically.\n\nSuggestions:\n- Show me how to view individual student reports.\n- How do I share reports with parents?',
    intent: 'platform_guidance',
  },
  {
    patterns: ['how to assign a quiz', 'assign a quiz', 'create a quiz', 'how do i assign quiz', 'how do i create a quiz'],
    response:
      'To assign a quiz in Elora:\n\n1. Go to **Assignments** from the sidebar.\n2. Click **+ New Assignment** and select **Quiz**.\n3. Add your questions or use Elora\'s AI question generator.\n4. Choose the class and set a due date.\n5. Click **Publish**.\n\nStudents will see the quiz in their dashboard immediately.\n\nSuggestions:\n- Can you generate practice questions for me?\n- How do I review quiz results?',
    intent: 'platform_guidance',
  },
  {
    patterns: ['how does elora work', 'what is elora', 'tell me about elora', 'explain elora'],
    response:
      'Elora is an AI-powered learning platform that connects **teachers**, **students**, and **parents**:\n\n- **Teachers** get AI-assisted lesson planning, assignment creation, and real-time student insights.\n- **Students** get a personal AI tutor (Copilot) that adapts to their level and learning style.\n- **Parents** get clear, jargon-free updates on their child\'s progress with actionable home support tips.\n\nAll interactions are guided by Elora\'s safety and pedagogical guardrails.\n\nSuggestions:\n- What can you help me with right now?\n- Show me how to get started.',
    intent: 'capability_query',
  },
  {
    patterns: ['what can you do', 'what can elora do', 'what are your capabilities', 'help me understand what you can do'],
    response:
      'I can help you with a wide range of tasks:\n\n📚 **For Teachers**: Lesson planning, assignment creation, student data analysis, differentiation strategies, and intervention planning.\n\n🎓 **For Students**: Homework help, study planning, practice quizzes, concept explanations, and revision schedules.\n\n👨‍👩‍👧 **For Parents**: Progress reports in plain language, home activity suggestions, and communication drafts for teachers.\n\nJust ask me anything — I\'ll tailor my response to your role.\n\nSuggestions:\n- Draft a lesson plan for me.\n- Help me study for my exam.',
    intent: 'capability_query',
  },
  {
    patterns: ['what is bloom taxonomy', 'what is blooms taxonomy', "what is bloom's taxonomy", 'explain bloom taxonomy', "explain bloom's taxonomy", 'blooms taxonomy'],
    response:
      "**Bloom's Taxonomy** is a framework for classifying learning objectives by cognitive complexity:\n\n1. **Remember** — Recall facts and basic concepts.\n2. **Understand** — Explain ideas or concepts.\n3. **Apply** — Use information in new situations.\n4. **Analyse** — Draw connections among ideas.\n5. **Evaluate** — Justify a decision or course of action.\n6. **Create** — Produce new or original work.\n\nTeachers use it to design assessments that target different thinking levels. Elora's assignment builder aligns objectives to these levels automatically.\n\nSuggestions:\n- Help me write objectives at the 'Analyse' level.\n- Create a quiz targeting higher-order thinking.",
    intent: 'pedagogical_concept',
  },
  {
    patterns: ['what is formative assessment', 'explain formative assessment', 'formative vs summative', 'formative assessment meaning'],
    response:
      '**Formative assessment** is ongoing evaluation *during* learning to monitor student progress and inform teaching:\n\n- **Examples**: Exit tickets, quick polls, think-pair-share, observations, draft feedback.\n- **Purpose**: Identify gaps early and adjust instruction in real-time.\n- **vs. Summative**: Summative assessments (exams, final projects) evaluate learning *after* a unit.\n\nElora helps with formative assessment by generating quick checks and tracking patterns across student responses.\n\nSuggestions:\n- Generate a quick exit ticket for my class.\n- Show me which students are struggling.',
    intent: 'pedagogical_concept',
  },
  {
    patterns: ['how to view student progress', 'view student progress', 'check student progress', 'student progress report', 'see student reports'],
    response:
      'To view student progress in Elora:\n\n1. Go to **My Classes** and select the class.\n2. Click on a **student\'s name** to see their individual profile.\n3. The **Progress** tab shows assignment scores, trends, and areas of strength/weakness.\n\nYou can also use the **Reports** section from the sidebar for a class-wide overview.\n\nSuggestions:\n- Which students need my attention this week?\n- Help me plan an intervention for struggling students.',
    intent: 'platform_guidance',
  },
  {
    patterns: ['how to create an assignment', 'create an assignment', 'make an assignment', 'new assignment'],
    response:
      'To create an assignment in Elora:\n\n1. Click **Assignments** in the sidebar.\n2. Click **+ New Assignment**.\n3. Choose the type: Worksheet, Quiz, or Project.\n4. Add content manually or use Elora\'s **AI Assignment Builder** (Copilot will guide you).\n5. Select the class, set the due date, and click **Publish**.\n\nSuggestions:\n- Help me build an assignment with AI.\n- What makes a good assignment?',
    intent: 'platform_guidance',
  },
  {
    patterns: ['what is differentiation', 'explain differentiation', 'differentiated instruction', 'how to differentiate'],
    response:
      '**Differentiation** is tailoring instruction to meet individual student needs. The three main approaches are:\n\n1. **Content** — Vary *what* students learn (e.g., levelled reading texts).\n2. **Process** — Vary *how* they learn it (e.g., choice of activity).\n3. **Product** — Vary *how they show* their learning (e.g., essay vs. presentation).\n\nElora can help you differentiate by suggesting modifications for mixed-ability groups based on student data.\n\nSuggestions:\n- Suggest differentiation ideas for my next lesson.\n- Which students need extra support?',
    intent: 'pedagogical_concept',
  },
  {
    patterns: ['how to share with parents', 'share reports with parents', 'send report to parents', 'parent communication'],
    response:
      'To share progress with parents in Elora:\n\n1. Go to **My Classes** → select the class → **Reports**.\n2. Click **Share** next to the student or class report.\n3. Choose to share via **email link** or **PDF download**.\n\nParent accounts automatically see their child\'s progress in their own Copilot dashboard.\n\nSuggestions:\n- Draft a parent update message.\n- How do parents access Elora?',
    intent: 'platform_guidance',
  },
  {
    patterns: ['how do parents access elora', 'parent sign up', 'parent login', 'how to join as parent', 'parent account'],
    response:
      'Parents can access Elora in two ways:\n\n1. **Invitation link** — Teachers can send a parent invite from the class settings.\n2. **Self sign-up** — Parents go to elora.ai/signup and select "I\'m a Parent", then enter their child\'s class code.\n\nOnce connected, parents see their child\'s progress, assignments, and can chat with the Parent Copilot.\n\nSuggestions:\n- How do I share my child\'s progress?\n- What can the Parent Copilot help me with?',
    intent: 'platform_guidance',
  },
  {
    patterns: ['what is scaffolding', 'explain scaffolding', 'scaffolding in teaching', 'scaffolded learning'],
    response:
      '**Scaffolding** is providing temporary support structures that help students reach a learning goal they couldn\'t achieve independently:\n\n- **Examples**: Worked examples, sentence starters, graphic organisers, step-by-step guides.\n- **Key principle**: Gradually remove supports as the student gains competence ("I do, we do, you do").\n\nElora\'s Copilot uses scaffolding principles — it gives hints before answers and adjusts support based on student responses.\n\nSuggestions:\n- Help me scaffold a difficult concept for my students.\n- Give me a worked example first.',
    intent: 'pedagogical_concept',
  },
  {
    patterns: ['how to use study mode', 'study mode', 'what is study mode', 'start study mode'],
    response:
      '**Study Mode** is Elora\'s focused revision experience for students:\n\n1. Open your **Copilot** from the sidebar.\n2. Select a subject or topic to study.\n3. Elora generates a personalised study session with explanations, practice questions, and feedback.\n\nStudy Mode adapts to your level — if you get questions right, it increases difficulty. If you struggle, it provides more scaffolding.\n\nSuggestions:\n- Start a study session now.\n- Help me make a revision plan.',
    intent: 'platform_guidance',
  },
  {
    patterns: ['what is a rubric', 'explain rubric', 'how to make a rubric', 'create a rubric'],
    response:
      'A **rubric** is a scoring guide that describes what student work looks like at different quality levels:\n\n- **Rows** = criteria (e.g., "clarity of argument", "use of evidence")\n- **Columns** = performance levels (e.g., "Beginning", "Developing", "Proficient", "Exemplary")\n- **Cells** = descriptions of what each level looks like\n\nElora can generate rubrics aligned to your learning objectives automatically.\n\nSuggestions:\n- Generate a rubric for my assignment.\n- What makes a good rubric?',
    intent: 'pedagogical_concept',
  },
  {
    patterns: ['how to reset password', 'reset password', 'forgot password', 'change password', 'change my password'],
    response:
      'To reset your Elora password:\n\n1. Go to the **Login** page.\n2. Click **Forgot password?**\n3. Enter your email address and click **Send reset link**.\n4. Check your email and follow the link to set a new password.\n\nIf you\'re already logged in, go to **Settings** → **Account** → **Change Password**.\n\nSuggestions:\n- Take me to settings.\n- I need help with my account.',
    intent: 'platform_guidance',
  },
];

/**
 * Normalises a query string for fuzzy matching.
 * Strips punctuation, collapses whitespace, lowercases.
 */
const normalizeQuery = (query: string): string => {
  return query
    .toLowerCase()
    .replace(/['']/g, "'")
    .replace(/[^a-z0-9' ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

/**
 * Computes a simple similarity score between two normalised strings.
 * Uses a word-overlap ratio combined with substring matching.
 * Returns a score from 0 to 1.
 */
const computeSimilarity = (query: string, pattern: string): number => {
  // Exact match
  if (query === pattern) return 1.0;

  // Substring containment (pattern in query or query in pattern)
  if (query.includes(pattern)) return 0.95;
  if (pattern.includes(query)) return 0.9;

  // Word overlap
  const queryWords = new Set(query.split(' ').filter(Boolean));
  const patternWords = pattern.split(' ').filter(Boolean);
  if (patternWords.length === 0) return 0;

  let matchCount = 0;
  for (const word of patternWords) {
    if (queryWords.has(word)) matchCount++;
  }

  const overlapRatio = matchCount / patternWords.length;
  // Require at least 70% word overlap for a fuzzy match
  return overlapRatio >= 0.7 ? overlapRatio * 0.85 : 0;
};

/**
 * Attempts to match a user query against the local FAQ cache.
 *
 * @returns The matched FAQ entry response and intent, or null if no confident match is found.
 */
export const matchFaqCache = (
  query: string
): { response: string; intent: string } | null => {
  if (!query || query.trim().length < 3) return null;

  const normalizedQuery = normalizeQuery(query);
  if (normalizedQuery.length < 3) return null;

  // Skip if query is too long — likely a complex task, not a simple FAQ
  const wordCount = normalizedQuery.split(' ').filter(Boolean).length;
  if (wordCount > 12) return null;

  let bestMatch: { response: string; intent: string } | null = null;
  let bestScore = 0;
  const CONFIDENCE_THRESHOLD = 0.8;

  for (const entry of FAQ_ENTRIES) {
    for (const pattern of entry.patterns) {
      const normalizedPattern = normalizeQuery(pattern);
      const score = computeSimilarity(normalizedQuery, normalizedPattern);
      if (score > bestScore) {
        bestScore = score;
        bestMatch = { response: entry.response, intent: entry.intent };
      }
    }
  }

  if (bestScore >= CONFIDENCE_THRESHOLD && bestMatch) {
    console.info(
      `[faq-cache] Cache HIT (score=${bestScore.toFixed(2)}) for query: "${query.slice(0, 60)}"`
    );
    return bestMatch;
  }

  return null;
};
