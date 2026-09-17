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

export interface InteractiveQuestion {
  id: string;
  type: 'interactive';
  prompt: string;
  options: string[];
  correctAnswer: string;
  hint?: string;
  interactiveType?: 'sort' | 'match' | 'sequence' | 'classify';
}

export type AssignmentQuestion = McqQuestion | OpenEndedQuestion | InteractiveQuestion;

export interface LibraryResource {
  id: string;
  title: string;
  /** 'video' (default) or 'assignment' */
  type?: 'video' | 'assignment';
  /** 'student' | 'teacher' | 'parent' — filters which role sees this item */
  role?: 'student' | 'teacher' | 'parent';
  format?: 'objective' | 'open-ended' | 'interactive' | 'hybrid';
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
  /** Mixed-format question array (MCQ, open-ended, and/or interactive) */
  questions?: AssignmentQuestion[];
}

// ─── Videos (shown to all roles) ──────────────────────────────────────────────
const videos: LibraryResource[] = [
  {
    id: 'res-series-1',
    title: 'But what is a neural network? | Chapter 1, Deep learning',
    channel: '3Blue1Brown',
    category: 'advanced',
    tags: ['Math', 'Computer Science', 'AI'],
    yt_id: 'aircAruvnKk',
    series: { title: 'Deep Learning', part: 1, totalParts: 4, nextVideoId: 'IHZwWFHWa-w' },
  },
  {
    id: 'res-series-2',
    title: 'Gradient descent, how neural networks learn | Chapter 2',
    channel: '3Blue1Brown',
    category: 'advanced',
    tags: ['Math', 'Computer Science', 'AI'],
    yt_id: 'IHZwWFHWa-w',
    series: { title: 'Deep Learning', part: 2, totalParts: 4, nextVideoId: 'Ilg3gGewQ5U' },
  },
  {
    id: 'res-series-3',
    title: 'What is backpropagation really doing? | Chapter 3',
    channel: '3Blue1Brown',
    category: 'advanced',
    tags: ['Math', 'Computer Science', 'AI'],
    yt_id: 'Ilg3gGewQ5U',
    series: { title: 'Deep Learning', part: 3, totalParts: 4, nextVideoId: 'tIeHLnjs5U8' },
  },
  {
    id: 'res-series-4',
    title: 'Backpropagation calculus | Chapter 4',
    channel: '3Blue1Brown',
    category: 'advanced',
    tags: ['Math', 'Computer Science', 'AI'],
    yt_id: 'tIeHLnjs5U8',
    series: { title: 'Deep Learning', part: 4, totalParts: 4, nextVideoId: null },
  },
  {
    id: 'res-2',
    title: "Math's Fatal Flaw",
    channel: 'Veritasium',
    category: 'enrichment',
    tags: ['Math', 'Logic'],
    yt_id: 'HeQX2HjkcNo',
  },
  {
    id: 'res-3',
    title: "Newton's Laws: Crash Course Physics #5",
    channel: 'CrashCourse',
    category: 'remediation',
    tags: ['Physics', 'Science'],
    yt_id: 'kKKM8Y-u7ds',
  },
  {
    id: 'res-4',
    title: 'The Immune System Explained I – Bacteria Infection',
    channel: 'Kurzgesagt',
    category: 'foundational',
    tags: ['Biology', 'Health'],
    yt_id: 'lXfEK8G8CUI',
  },
  {
    id: 'res-5',
    title: 'Ecology: Crash Course History of Science #38',
    channel: 'CrashCourse',
    category: 'remediation',
    tags: ['Ecology', 'Science', 'History'],
    yt_id: 'Yvt0_U5x1gQ',
  },
  {
    id: 'res-6',
    title: 'Early Computing: Crash Course Computer Science #1',
    channel: 'CrashCourse',
    category: 'foundational',
    tags: ['Computer Science', 'History'],
    yt_id: 'O5nskjZ_GoI',
  },
  {
    id: 'res-7',
    title: 'Black Holes Explained – From Birth to Death',
    channel: 'Kurzgesagt',
    category: 'enrichment',
    tags: ['Space', 'Physics'],
    yt_id: 'e-P5IFTqB98',
  },
  {
    id: 'res-8',
    title: 'How the heart works',
    channel: 'TED-Ed',
    category: 'foundational',
    tags: ['Biology', 'Health'],
    yt_id: 'ruM4Xxhx32U',
  },
  {
    id: 'res-9',
    title: 'Genetic Engineering Will Change Everything Forever – CRISPR',
    channel: 'Kurzgesagt',
    category: 'advanced',
    tags: ['BioTech', 'Science', 'Genetics'],
    yt_id: 'jAhjPd4uNFY',
  },
  {
    id: 'res-10',
    title: 'How to Start a Startup: Lecture 1',
    channel: 'Y Combinator',
    category: 'enrichment',
    tags: ['Entrepreneurship', 'Future Skills'],
    yt_id: 'CBYhVcO4WgI',
  },
  {
    id: 'res-11',
    title: 'Attention in neural networks, visually explained',
    channel: '3Blue1Brown',
    category: 'remediation',
    tags: ['AI Integration', 'Computer Science'],
    yt_id: 'eMlx5fFNoYc',
  },
  {
    id: 'res-12',
    title: 'How Machines Learn',
    channel: 'CGP Grey',
    category: 'foundational',
    tags: ['Machine Learning', 'AI'],
    yt_id: 'R9OHn5ZF4Uo',
  },
];

// ─── Student Assignments ───────────────────────────────────────────────────────
// IDs must match the keys in server/routes/assignments.ts LIBRARY_CATALOG.
const studentAssignments: LibraryResource[] = [
  // 1. Objective: Cellular Respiration Quiz
  {
    id: 'lib-assign-mcq-1',
    title: 'Cellular Respiration & Energy Metabolism Quiz',
    type: 'assignment',
    format: 'objective',
    role: 'student',
    channel: 'Elora Challenge',
    category: 'foundational',
    tags: ['Biology', 'Health', 'Science'],
    yt_id: '',
    difficulty: 'Foundational',
    xp: 150,
    thumbnail: 'https://images.unsplash.com/photo-1530026405186-ed1f139313f8?q=80&w=800&auto=format&fit=crop',
    description: 'Test your mastery of cellular respiration pathways, ATP synthesis, and cellular energetics in this 4-question objective quiz.',
    questions: [
      { id: 'q1', type: 'mcq', prompt: 'Which organelle is primarily responsible for producing ATP through aerobic respiration?', options: ['Mitochondria', 'Nucleus', 'Ribosome', 'Chloroplast'], correctAnswer: 'Mitochondria', hint: 'It is often called the powerhouse of the cell.' },
      { id: 'q2', type: 'mcq', prompt: 'What is the primary input molecule broken down during glycolysis?', options: ['ATP', 'Glucose', 'Pyruvate', 'NADH'], correctAnswer: 'Glucose', hint: 'Think about the six-carbon sugar that enters the first stage of cellular respiration.' },
      { id: 'q3', type: 'mcq', prompt: 'Under aerobic conditions, approximately how many net ATP molecules are yielded per glucose molecule?', options: ['2 ATP', '4 ATP', '30–32 ATP', '100 ATP'], correctAnswer: '30–32 ATP', hint: 'Aerobic respiration yields far more ATP than anaerobic glycolysis alone.' },
      { id: 'q4', type: 'mcq', prompt: 'What molecule serves as the final electron acceptor in the mitochondrial electron transport chain?', options: ['Oxygen (O2)', 'Carbon dioxide (CO2)', 'Water (H2O)', 'Lactic acid'], correctAnswer: 'Oxygen (O2)', hint: 'This is why aerobic organisms must breathe oxygen.' },
    ],
  },
  // 2. Objective: Newton's Laws of Motion Quiz
  {
    id: 'lib-assign-mcq-2',
    title: "Newton's Laws of Motion in Action Quiz",
    type: 'assignment',
    format: 'objective',
    role: 'student',
    channel: 'Elora Challenge',
    category: 'foundational',
    tags: ['Physics', 'Science'],
    yt_id: '',
    difficulty: 'Foundational',
    xp: 150,
    thumbnail: 'https://images.unsplash.com/photo-1635070041078-e363dbe005cb?q=80&w=800&auto=format&fit=crop',
    description: "Assess your understanding of Newton's three laws of motion through quantitative problems and conceptual scenarios.",
    questions: [
      { id: 'q1', type: 'mcq', prompt: 'A rocket launches by expelling exhaust gases downward at high velocity. Which law of motion explains the upward thrust on the rocket?', options: ["Newton's First Law", "Newton's Second Law", "Newton's Third Law", 'Law of Universal Gravitation'], correctAnswer: "Newton's Third Law", hint: 'For every action, there is an equal and opposite reaction.' },
      { id: 'q2', type: 'mcq', prompt: 'An object moving at constant velocity in deep space continues moving in a straight line forever unless acted upon by a net force. This illustrates:', options: ["Newton's First Law (Law of Inertia)", "Newton's Second Law", "Newton's Third Law", "Kepler's Second Law"], correctAnswer: "Newton's First Law (Law of Inertia)", hint: 'Objects resist changes to their current state of motion without an unbalanced force.' },
      { id: 'q3', type: 'mcq', prompt: 'A net force of 20 N is applied to a 4 kg cart on a frictionless track. What is the acceleration of the cart?', options: ['0.2 m/s²', '5 m/s²', '16 m/s²', '80 m/s²'], correctAnswer: '5 m/s²', hint: 'Use Newton\'s Second Law: a = F / m.' },
      { id: 'q4', type: 'mcq', prompt: 'Why do passengers lurch forward when a bus suddenly brakes?', options: ['Friction pulls them forward', 'Inertia carries their bodies forward at the previous speed', 'Air pressure increases in the front of the bus', 'Gravity shifts momentarily'], correctAnswer: 'Inertia carries their bodies forward at the previous speed', hint: 'An object in motion tends to stay in motion at the same speed and direction.' },
    ],
  },
  // 3. Open-ended: AI Ethics Audit
  {
    id: 'lib-assign-2',
    title: 'AI Ethics Audit: Bias Detection in Educational Recommendation Systems',
    type: 'assignment',
    format: 'open-ended',
    role: 'student',
    channel: 'Elora Challenge',
    category: 'advanced',
    tags: ['AI', 'Computer Science', 'Ethics'],
    yt_id: '',
    difficulty: 'Intermediate',
    xp: 350,
    thumbnail: 'https://images.unsplash.com/photo-1677442136019-21780ecad995?q=80&w=800&auto=format&fit=crop',
    description: 'Conduct a structured audit of a hypothetical AI-powered learning recommendation engine and propose concrete fairness interventions.',
    questions: [
      { id: 'q1', type: 'open-ended', prompt: 'Explain how historical training data bias can lead an AI course-recommender to systematically steer female or minority students away from advanced STEM electives, even when their academic performance is identical to their peers.', hint: 'Think about historical course enrollment patterns and how predictive models replicate past human gatekeeping.' },
      { id: 'q2', type: 'open-ended', prompt: 'Compare the concepts of demographic parity (equal recommendation rates across groups) and equal opportunity (equal true positive rates for qualified students). Which standard is more appropriate for school course placement, and why?', hint: 'Consider the ethical trade-offs when group baseline enrollment rates differ versus individual qualification.' },
      { id: 'q3', type: 'open-ended', prompt: 'Draft a three-point algorithmic audit checklist that a school board should require an educational software vendor to satisfy before deploying an automated grading or tutoring system in public classrooms.', hint: 'Address transparency, error-rate parity across student demographics, and human appeal mechanisms.' },
    ],
  },
  // 4. Open-ended: Cellular Automata & Emergent Systems
  {
    id: 'lib-assign-3',
    title: "Cellular Automata & Emergent Complex Systems",
    type: 'assignment',
    format: 'open-ended',
    role: 'student',
    channel: 'Elora Challenge',
    category: 'foundational',
    tags: ['Computer Science', 'Math', 'Logic'],
    yt_id: '',
    difficulty: 'Beginner',
    xp: 200,
    thumbnail: 'https://images.unsplash.com/photo-1518770660439-4636190af475?q=80&w=800&auto=format&fit=crop',
    description: "Explore Conway's Game of Life and analyze how complex global behaviors emerge deterministically from simple local rules.",
    questions: [
      { id: 'q1', type: 'open-ended', prompt: "In Conway's Game of Life, cells transition based purely on their 8 immediate neighbors. Explain how simple deterministic rules can produce emergent, lifelike behavior (such as gliders and self-replicating structures) that cannot be predicted from looking at an isolated cell.", hint: 'Contrast reductionism with emergence in complex dynamical systems.' },
      { id: 'q2', type: 'open-ended', prompt: 'Design a starting seed on a 5x5 coordinate grid (specifying live cell coordinates) that you hypothesize will result in a periodic oscillator. Trace the state across two generation steps to demonstrate your prediction.', hint: 'Try starting with a period-2 oscillator like a blinker or beacon and track birth/survival counts.' },
      { id: 'q3', type: 'open-ended', prompt: 'Discuss how computational cellular automata models are used in modern science outside of games, such as simulating wildfire spreading, vascular tissue growth, or urban traffic gridlock.', hint: 'Focus on how spatial grid cells model environmental conditions and local interactions over discrete time steps.' },
    ],
  },
  // 5. Interactive: Algebra Equation Balance Lab
  {
    id: 'lib-student-algebra',
    title: 'Algebra Fundamentals: Interactive Equation Balance Lab',
    type: 'assignment',
    format: 'interactive',
    role: 'student',
    channel: 'Elora Challenge',
    category: 'foundational',
    tags: ['Mathematics', 'Science'],
    yt_id: '',
    difficulty: 'Foundational',
    xp: 200,
    thumbnail: 'https://images.unsplash.com/photo-1635070041078-e363dbe005cb?q=80&w=800&auto=format&fit=crop',
    description: 'Solve and balance algebraic linear equations using interactive step matching, property classification, and solution analysis.',
    questions: [
      { id: 'q1', type: 'interactive', prompt: 'For the equation 4x - 8 = 16, which interactive algebraic operation correctly isolates the variable term on the left side?', options: ['Add 8 to both sides (Addition Property of Equality)', 'Subtract 8 from both sides', 'Divide both sides by 16', 'Multiply both sides by 4'], correctAnswer: 'Add 8 to both sides (Addition Property of Equality)', hint: 'Undo subtraction by applying the inverse operation to maintain equation balance.', interactiveType: 'match' },
      { id: 'q2', type: 'interactive', prompt: 'Classify the solution type of the equation 2(x + 3) = 2x + 6:', options: ['Identity (Infinitely many real solutions)', 'Contradiction (No solution exists)', 'Conditional (Unique solution x = 0)', 'Linear inequality'], correctAnswer: 'Identity (Infinitely many real solutions)', hint: 'Simplify both sides: when 2x + 6 = 2x + 6, the equality holds true for every real value of x.', interactiveType: 'classify' },
      { id: 'q3', type: 'interactive', prompt: 'Identify the correct chronological step sequence to solve 3(2x - 4) = 18:', options: ['1. Distribute 3 -> 6x - 12 = 18; 2. Add 12 -> 6x = 30; 3. Divide by 6 -> x = 5', '1. Subtract 18; 2. Multiply by 3; 3. Add 4', '1. Divide by 2; 2. Add 18; 3. Distribute 3', '1. Add 4; 2. Multiply by 3; 3. Subtract 6'], correctAnswer: '1. Distribute 3 -> 6x - 12 = 18; 2. Add 12 -> 6x = 30; 3. Divide by 6 -> x = 5', hint: 'Follow standard order of operations in reverse: simplify parentheses, isolate variable terms, then divide by coefficient.', interactiveType: 'sequence' },
    ],
  },
  // 6. Interactive: Literary Devices Workshop
  {
    id: 'lib-student-reading',
    title: 'Literary Devices Interactive Analysis Lab',
    type: 'assignment',
    format: 'interactive',
    role: 'student',
    channel: 'Elora Challenge',
    category: 'foundational',
    tags: ['English', 'Logic'],
    yt_id: '',
    difficulty: 'Intermediate',
    xp: 250,
    thumbnail: 'https://images.unsplash.com/photo-1481627834876-b7833e8f5570?q=80&w=800&auto=format&fit=crop',
    description: 'Identify, classify, and match rhetorical and literary devices from excerpts of classical and modern prose.',
    questions: [
      { id: 'q1', type: 'interactive', prompt: 'Match the quote to its literary device: "The classroom was a bustling beehive of frantic preparations before the final bell."', options: ['Metaphor (Direct figurative comparison without using "like" or "as")', 'Simile', 'Personification', 'Hyperbole'], correctAnswer: 'Metaphor (Direct figurative comparison without using "like" or "as")', hint: 'The classroom is stated to BE a beehive rather than being compared using "like".', interactiveType: 'match' },
      { id: 'q2', type: 'interactive', prompt: 'Classify the rhetorical appeal used in this argument: "According to a 5-year longitudinal study by the Department of Education, structured reading routines increased vocabulary retention by 37%."', options: ['Logos (Appeal to logic, empirical data, and verifiable evidence)', 'Ethos (Appeal to moral character)', 'Pathos (Appeal to emotional sympathy)', 'Kairos (Appeal to the urgency of the moment)'], correctAnswer: 'Logos (Appeal to logic, empirical data, and verifiable evidence)', hint: 'Focus on the use of empirical statistics and scientific research findings.', interactiveType: 'classify' },
      { id: 'q3', type: 'interactive', prompt: 'Sort and connect the author\'s sensory diction to the resulting atmospheric tone: "Dank moss crept over the cracked stone lintels, and the wind moaned through the hollow corridors."', options: ['Gothic / Foreboding atmosphere built through auditory and tactile decay imagery', 'Whimsical / Playful atmosphere built through bright imagery', 'Clinical / Objective tone built through neutral data', 'Satirical / Comic tone built through witty inversion'], correctAnswer: 'Gothic / Foreboding atmosphere built through auditory and tactile decay imagery', hint: 'Words like "dank", "cracked", "moaned", and "hollow" invoke decay and isolation.', interactiveType: 'sort' },
    ],
  },
  // 7. Hybrid: Machine Learning Paradigms
  {
    id: 'lib-assign-mcq-3',
    title: 'Machine Learning: Supervised vs Unsupervised Paradigms',
    type: 'assignment',
    format: 'hybrid',
    role: 'student',
    channel: 'Elora Challenge',
    category: 'advanced',
    tags: ['Machine Learning', 'AI', 'Computer Science'],
    yt_id: '',
    difficulty: 'Intermediate',
    xp: 350,
    thumbnail: 'https://images.unsplash.com/photo-1555949963-ff9fe0c870eb?q=80&w=800&auto=format&fit=crop',
    description: 'A comprehensive hybrid assessment blending objective machine learning classification with open-ended architecture defense.',
    questions: [
      { id: 'q1', type: 'mcq', prompt: 'Which of the following machine learning tasks is an example of unsupervised learning?', options: ['Email spam classification', 'Image recognition with labels', 'Customer segmentation by purchasing behavior', 'Predicting house prices from historical data'], correctAnswer: 'Customer segmentation by purchasing behavior', hint: 'Unsupervised learning groups data without pre-assigned ground-truth labels.' },
      { id: 'q2', type: 'mcq', prompt: 'Which algorithm is commonly used for partitioning data into clusters in unsupervised learning?', options: ['Linear Regression', 'K-Means', 'Logistic Regression', 'Support Vector Machine'], correctAnswer: 'K-Means', hint: 'This algorithm iteratively assigns points to the nearest cluster centroid.' },
      { id: 'q3', type: 'open-ended', prompt: 'You are designing an AI fraud detection pipeline for a regional credit union. Argue whether you would use a supervised model, an unsupervised anomaly detector, or an ensemble of both. Justify your training data strategy.', hint: 'Consider the extreme rarity of confirmed fraud cases and the risk of overfitting to historical fraud patterns.' },
      { id: 'q4', type: 'open-ended', prompt: 'Explain the phenomenon of concept drift in production machine learning models and describe two continuous telemetry metrics you would monitor to trigger automated retraining.', hint: 'Think about how consumer behavior shifts over time and causes input distribution drift.' },
    ],
  },
  // 8. Hybrid: Sustainable Bio-Plastics Engineering
  {
    id: 'lib-assign-1',
    title: 'Advanced Bio-Plastics Implementation & Materials Science',
    type: 'assignment',
    format: 'hybrid',
    role: 'student',
    channel: 'Elora Challenge',
    category: 'advanced',
    tags: ['Advanced Materials', 'BioTech', 'Engineering'],
    yt_id: '',
    difficulty: 'Advanced',
    xp: 500,
    thumbnail: 'https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?q=80&w=800&auto=format&fit=crop',
    description: 'A rigorous hybrid unit combining polymer chemistry MCQs, interactive property matching, and sustainable automotive engineering design.',
    questions: [
      { id: 'q1', type: 'mcq', prompt: 'Which organic compound is most critical in nanocellulose extraction from plant biomass?', options: ['Lignin', 'Hemicellulose', 'Cellulose', 'Chitin'], correctAnswer: 'Cellulose', hint: 'It forms the primary structural crystalline polymer of the plant cell wall.' },
      { id: 'q2', type: 'mcq', prompt: 'What is a primary environmental advantage of cellulose nanofiber composites over petroleum-derived polypropylene?', options: ['Higher electrical conductivity', 'Biodegradability and significantly lower lifecycle carbon footprint', 'Immediate dissolution in cold water', 'Zero manufacturing cost'], correctAnswer: 'Biodegradability and significantly lower lifecycle carbon footprint', hint: 'Consider renewability of raw feedstocks and end-of-life environmental persistence.' },
      { id: 'q3', type: 'interactive', prompt: 'Match the polymer reinforcement mechanism to its mechanical benefit in automotive bio-composites:', options: ['High crystalline aspect ratio -> Exceptional tensile strength and stiffness per unit weight', 'Random amorphous voids -> Maximum thermal resistance', 'Water solubility -> High durability under rain', 'Polymer chain fragmentation -> Impact absorption'], correctAnswer: 'High crystalline aspect ratio -> Exceptional tensile strength and stiffness per unit weight', hint: 'Fiber aspect ratio dictates stress transfer efficiency from polymer matrix to reinforcing fibers.', interactiveType: 'match' },
      { id: 'q4', type: 'open-ended', prompt: 'Draft an engineering specification for replacing traditional automotive dashboard plastics with nanocellulose composites. Address: (1) weight reduction impact on electric vehicle battery range, (2) thermal stability under direct solar UV exposure, and (3) circular end-of-life recycling protocols.', hint: 'Quantify how curb-weight savings improve EV efficiency (Wh/km) and discuss thermal additives.' },
    ],
  },
];

// ─── Teacher Professional Development Assignments ──────────────────────────────
const teacherAssignments: LibraryResource[] = [
  // 1. Objective: Formative Assessment Principles
  {
    id: 'lib-teacher-formative',
    title: 'Formative Assessment Principles & Diagnostic Techniques Quiz',
    type: 'assignment',
    format: 'objective',
    role: 'teacher',
    channel: 'Elora PD',
    category: 'foundational',
    tags: ['Pedagogy', 'Assessment Design'],
    yt_id: '',
    difficulty: 'Intermediate',
    xp: 300,
    thumbnail: 'https://images.unsplash.com/photo-1509062522246-3755977927d7?q=80&w=800&auto=format&fit=crop',
    description: 'Assess your knowledge of formative assessment frameworks, feedback loops, and actionable instructional diagnostics in this 4-question quiz.',
    questions: [
      { id: 'q1', type: 'mcq', prompt: 'Which of the following BEST describes the primary purpose of formative assessment?', options: ['Assign a definitive end-of-term grade to students', 'Identify student understanding during the learning process to inform immediate instruction', 'Rank student performance against national percentile norms', 'Provide formal documentation for administrative evaluation'], correctAnswer: 'Identify student understanding during the learning process to inform immediate instruction', hint: 'Formative assessment is "assessment FOR learning", not "assessment OF learning".' },
      { id: 'q2', type: 'mcq', prompt: 'Which instructional technique is most consistent with formative assessment best practices?', options: ['A high-stakes cumulative end-of-year standardized exam', 'A 3-2-1 exit ticket reviewed that evening to adjust tomorrow\'s lesson', 'A surprise grading pop quiz worth 20% of the course grade', 'A term paper returned to students with only a numerical grade'], correctAnswer: 'A 3-2-1 exit ticket reviewed that evening to adjust tomorrow\'s lesson', hint: 'Formative tools are low-stakes, frequent, and directly drive teacher instructional adjustments.' },
      { id: 'q3', type: 'mcq', prompt: 'According to research on effective feedback (Hattie & Timperley), which type of teacher feedback has the highest effect size on student learning?', options: ['Praise directed at personal intelligence ("You are so smart")', 'Task- and process-level feedback showing how to close the gap between current work and the learning goal', 'General grades without written comments', 'Correcting every single spelling error immediately'], correctAnswer: 'Task- and process-level feedback showing how to close the gap between current work and the learning goal', hint: 'Feedback that answers: Where am I going? How am I doing? Where to next? produces greatest gains.' },
      { id: 'q4', type: 'mcq', prompt: 'When is the optimal time for an educator to analyze formative assessment evidence?', options: ['Immediately after collection, before planning or teaching the subsequent lesson', 'At the end of the semester when submitting report cards', 'Only when an administrator requests student growth data', 'During annual curriculum review meetings'], correctAnswer: 'Immediately after collection, before planning or teaching the subsequent lesson', hint: 'Formative data loses diagnostic utility if not acted upon while the topic is active.' },
    ],
  },
  // 2. Objective: Assessment Data & Statistics
  {
    id: 'lib-teacher-data',
    title: 'Classroom Data Literacy & Item Statistics Quiz',
    type: 'assignment',
    format: 'objective',
    role: 'teacher',
    channel: 'Elora PD',
    category: 'foundational',
    tags: ['Pedagogy', 'AI Integration'],
    yt_id: '',
    difficulty: 'Intermediate',
    xp: 300,
    thumbnail: 'https://images.unsplash.com/photo-1551288049-bebda4e38f71?q=80&w=800&auto=format&fit=crop',
    description: 'Test your mastery of item difficulty (p-values), discrimination indices, and normative score distributions in this 4-question quiz.',
    questions: [
      { id: 'q1', type: 'mcq', prompt: 'A class of 25 students averages 58% on a unit test. Which response is most pedagogically sound?', options: ['Record the grades and proceed immediately to the next curricular unit', 'Analyze item-level response patterns to identify specific conceptual gaps and reteach before advancing', 'Inflate all student scores by 15% using a curve without reteaching', 'Send a reprimand note to all families regarding poor effort'], correctAnswer: 'Analyze item-level response patterns to identify specific conceptual gaps and reteach before advancing', hint: 'Item-level analysis reveals whether failure was systemic across specific concepts.' },
      { id: 'q2', type: 'mcq', prompt: 'In psychometric item analysis, an item difficulty index (p-value) of 0.25 indicates that:', options: ['75% of examinees answered the item correctly', '25% of examinees answered the item correctly (a difficult item)', 'The item had a 25% guessing probability', 'The item failed internal reliability checks'], correctAnswer: '25% of examinees answered the item correctly (a difficult item)', hint: 'p-value represents the proportion of correct responses; lower values denote harder items.' },
      { id: 'q3', type: 'mcq', prompt: 'A positive item discrimination index (+0.45) on a quiz item signifies that:', options: ['High-performing students overall answered the item correctly at higher rates than low-performing students', 'Low-performing students answered it correctly more often than top students', 'All students scored equally on the item', 'The question was overly ambiguous'], correctAnswer: 'High-performing students overall answered the item correctly at higher rates than low-performing students', hint: 'A positive discrimination index validates that the item differentiates ability along the target construct.' },
      { id: 'q4', type: 'mcq', prompt: 'On a standardized norm-referenced test, a student score in Stanine 5 corresponds to:', options: ['Well below grade level expectations', 'Average performance, representing the middle 20% of the normalized distribution', 'Top 5% nationally', 'Insufficient data for scoring'], correctAnswer: 'Average performance, representing the middle 20% of the normalized distribution', hint: 'Stanines range from 1 to 9, with 5 representing the exact center average band.' },
    ],
  },
  // 3. Open-ended: Misconception Analysis
  {
    id: 'lib-teacher-misconceptions',
    title: 'Misconception Analysis & Cognitive Conflict Design',
    type: 'assignment',
    format: 'open-ended',
    role: 'teacher',
    channel: 'Elora PD',
    category: 'foundational',
    tags: ['Pedagogy', 'Mathematics Pedagogy'],
    yt_id: '',
    difficulty: 'Intermediate',
    xp: 300,
    thumbnail: 'https://images.unsplash.com/photo-1635070041078-e363dbe005cb?q=80&w=800&auto=format&fit=crop',
    description: 'Diagnose deeply ingrained conceptual misconceptions in secondary students and architect structured cognitive-conflict interventions.',
    questions: [
      { id: 'q1', type: 'open-ended', prompt: 'A secondary algebra student consistently writes (a + b)² = a² + b². Analyze the intuitive mental model causing this error and construct a visual or numerical counterexample that produces productive cognitive conflict.', hint: 'Address the over-application of the distributive property of multiplication over addition, and use a geometric area model.' },
      { id: 'q2', type: 'open-ended', prompt: 'Explain how an educator can distinguish between a careless procedural slip (execution error) and an entrenched conceptual misconception during live classroom dialogue.', hint: 'Look at whether the student consistently justifies the erroneous step with a coherent, albeit incorrect, theory.' },
      { id: 'q3', type: 'open-ended', prompt: 'Design a 10-minute "My Favorite No" lesson opening protocol where you showcase an authentic anonymous student error on the board and guide the entire class to locate, analyze, and correct the thinking without stigma.', hint: 'Detail how you frame errors as intellectual assets and guide peer analysis of what the student did right first.' },
    ],
  },
  // 4. Open-ended: Rubric Design Workshop
  {
    id: 'lib-teacher-rubric',
    title: 'Analytic Rubric Design & Calibrated Feedback Workshop',
    type: 'assignment',
    format: 'open-ended',
    role: 'teacher',
    channel: 'Elora PD',
    category: 'advanced',
    tags: ['Assessment Design', 'Curriculum Design'],
    yt_id: '',
    difficulty: 'Advanced',
    xp: 400,
    thumbnail: 'https://images.unsplash.com/photo-1434030216411-0b793f4b4173?q=80&w=800&auto=format&fit=crop',
    description: 'Author, refine, and calibrate analytic scoring rubrics for complex open-ended student demonstrations to ensure reliability and transparency.',
    questions: [
      { id: 'q1', type: 'open-ended', prompt: 'Author a 3-criterion analytic rubric with 4 performance bands (Exemplary, Proficient, Developing, Beginning) for evaluating a high school research proposal. Ensure descriptors use observable, qualitative indicators rather than vague adverbs like "somewhat" or "frequently".', hint: 'Criteria could include: Research Question Clarity, Synthesis of Empirical Evidence, and Methodological Feasibility.' },
      { id: 'q2', type: 'open-ended', prompt: 'Critique the common rubric pitfall of conflating compliance (e.g., "includes at least 5 sources") with intellectual quality (e.g., "critically evaluates competing theoretical claims"). Provide rewritten criteria that emphasize depth over counting.', hint: 'Explain why quantitative checklists fail to measure higher-order critical evaluation.' },
      { id: 'q3', type: 'open-ended', prompt: 'Describe an inter-rater moderation protocol for a department of 4 teachers grading common semester capstones to achieve 90%+ scoring reliability and minimize individual grading severity bias.', hint: 'Outline blind double-scoring, anchor paper benchmarking, and discrepancy resolution procedures.' },
    ],
  },
  // 5. Interactive: Bloom's Taxonomy Classification Lab
  {
    id: 'lib-teacher-bloom',
    title: "Bloom's Cognitive Taxonomy Interactive Classification Lab",
    type: 'assignment',
    format: 'interactive',
    role: 'teacher',
    channel: 'Elora PD',
    category: 'foundational',
    tags: ['Pedagogy', 'Assessment Design'],
    yt_id: '',
    difficulty: 'Foundational',
    xp: 250,
    thumbnail: 'https://images.unsplash.com/photo-1503676260728-1c00da094a0b?q=80&w=800&auto=format&fit=crop',
    description: "Classify classroom assessment tasks, questions, and learning prompts into Bloom's six revised cognitive dimensions.",
    questions: [
      { id: 'q1', type: 'interactive', prompt: 'Classify this task into its primary Bloom\'s cognitive level: "Examine two government economic stimulus packages during a recession and break down the underlying fiscal mechanisms differentiating them."', options: ['Analysis (Deconstructing organizational structures and relationships)', 'Remembering (Recalling factual definitions)', 'Applying (Executing a standard procedure)', 'Creating (Synthesizing elements into a novel product)'], correctAnswer: 'Analysis (Deconstructing organizational structures and relationships)', hint: 'Analysis requires distinguishing component parts and determining how they relate to an overall structure.', interactiveType: 'classify' },
      { id: 'q2', type: 'interactive', prompt: 'Classify this task: "Using the principles of kinetic energy and friction, calculate the required braking distance for a novel electric delivery truck on wet asphalt."', options: ['Applying (Implementing learned abstract principles to solve a concrete problem)', 'Remembering (Factual recall)', 'Evaluating (Making judgments based on criteria)', 'Understanding (Summarizing or paraphrasing)'], correctAnswer: 'Applying (Implementing learned abstract principles to solve a concrete problem)', hint: 'Application involves selecting and executing a procedure to solve an unfamiliar problem scenario.', interactiveType: 'classify' },
      { id: 'q3', type: 'interactive', prompt: 'Sort these biology assessment tasks in order from lowest to highest Bloom\'s cognitive complexity:', options: ['1. Recall cell parts -> 2. Explain osmosis -> 3. Predict cell behavior in saline -> 4. Design an artificial kidney filter', '1. Design an artificial filter -> 2. Predict behavior -> 3. Explain -> 4. Recall', '1. Explain osmosis -> 2. Recall cell parts -> 3. Design filter -> 4. Predict', '1. Predict behavior -> 2. Design filter -> 3. Recall -> 4. Explain'], correctAnswer: '1. Recall cell parts -> 2. Explain osmosis -> 3. Predict cell behavior in saline -> 4. Design an artificial kidney filter', hint: 'The continuum proceeds: Remember -> Understand -> Apply -> Create.', interactiveType: 'sort' },
    ],
  },
  // 6. Interactive: Assessment Bias Audit
  {
    id: 'lib-teacher-bias-audit',
    title: 'Assessment Bias Audit: Interactive Item Fairness Lab',
    type: 'assignment',
    format: 'interactive',
    role: 'teacher',
    channel: 'Elora PD',
    category: 'advanced',
    tags: ['Assessment Design', 'Pedagogy'],
    yt_id: '',
    difficulty: 'Advanced',
    xp: 400,
    thumbnail: 'https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?q=80&w=800&auto=format&fit=crop',
    description: 'Audit test questions for cultural, linguistic, and socioeconomic bias using interactive item-fairness analysis protocols.',
    questions: [
      { id: 'q1', type: 'interactive', prompt: 'Classify the bias vulnerability in this physics problem: "A polo player swings a mallet from a galloping horse. Calculate the torque required to strike the ball over a 12-foot hedge."', options: ['Socioeconomic / Cultural Familiarity Bias (Unfairly relies on non-universal background knowledge)', 'Construct-Irrelevant Mathematical Difficulty', 'Administration Timing Bias', 'Linguistic Syntax Inversion'], correctAnswer: 'Socioeconomic / Cultural Familiarity Bias (Unfairly relies on non-universal background knowledge)', hint: 'Students unfamiliar with polo culture expend cognitive capacity deciphering context rather than physics.', interactiveType: 'classify' },
      { id: 'q2', type: 'interactive', prompt: 'Classify the threat to validity when an English language learner with strong conceptual math skills misses a multi-step word problem due to complex nested idioms and passive voice:', options: ['Linguistic Bias & Construct-Irrelevant Language Load', 'Cultural Regionalism Bias', 'Procedural Calculation Deficit', 'Cognitive Overload from Graphic Layout'], correctAnswer: 'Linguistic Bias & Construct-Irrelevant Language Load', hint: 'The test is unintentionally measuring reading comprehension and English fluency rather than mathematical ability.', interactiveType: 'classify' },
      { id: 'q3', type: 'interactive', prompt: 'Match the Differential Item Functioning (DIF) finding to the correct corrective action for the test development committee:', options: ['Revise item vocabulary to universal terms without altering the underlying mathematical construct', 'Lower the passing score for the entire examination', 'Remove all word problems and test only abstract calculations', 'Ignore DIF if the overall test average is acceptable'], correctAnswer: 'Revise item vocabulary to universal terms without altering the underlying mathematical construct', hint: 'Fairness interventions remove construct-irrelevant barriers while preserving standard rigor.', interactiveType: 'match' },
    ],
  },
  // 7. Hybrid: Backward Design (UbD)
  {
    id: 'lib-teacher-backward-design',
    title: 'Backward Design (UbD): Curricular Alignment Workshop',
    type: 'assignment',
    format: 'hybrid',
    role: 'teacher',
    channel: 'Elora PD',
    category: 'advanced',
    tags: ['Curriculum Design', 'AI Integration'],
    yt_id: '',
    difficulty: 'Advanced',
    xp: 400,
    thumbnail: 'https://images.unsplash.com/photo-1507537297725-24a1c029d3ca?q=80&w=800&auto=format&fit=crop',
    description: "Apply Wiggins & McTighe's Understanding by Design framework to align enduring understandings, authentic evidence, and instructional learning plans.",
    questions: [
      { id: 'q1', type: 'mcq', prompt: 'In the Understanding by Design (UbD) backward design framework, what is the FIRST stage of planning?', options: ['Plan daily classroom learning experiences and activities', 'Determine acceptable assessment evidence and rubrics', 'Identify desired results, enduring understandings, and essential questions', 'Select the textbook and digital software tools'], correctAnswer: 'Identify desired results, enduring understandings, and essential questions', hint: 'Stage 1 asks: What should students understand, know, and be able to do long after the unit ends?' },
      { id: 'q2', type: 'mcq', prompt: 'An "enduring understanding" in UbD is defined as:', options: ['A specific factual item students must memorize for a weekly quiz', 'A big transferable idea that has lasting value beyond the classroom and connects disparate facts', 'The final exam essay prompt', 'A behavioral compliance objective for class management'], correctAnswer: 'A big transferable idea that has lasting value beyond the classroom and connects disparate facts', hint: 'Enduring understandings answer the student question: "Why does this topic matter in the real world?"' },
      { id: 'q3', type: 'open-ended', prompt: 'Select a core unit from your subject area. Formulate: (1) one central Enduring Understanding, (2) two provocative Essential Questions that cannot be answered with a simple fact, and (3) explain how these prevent "aimless activity planning".', hint: 'Ensure your essential questions foster ongoing inquiry and could be revisited at multiple points throughout the year.' },
      { id: 'q4', type: 'open-ended', prompt: 'Design a Stage 2 authentic performance task (using the GRASPS framework: Goal, Role, Audience, Situation, Product, Standards) that provides direct evidence of student transfer before you plan any daily worksheets or lectures.', hint: 'Place the student in an authentic real-world professional or civic scenario where they must apply learning.' },
    ],
  },
  // 8. Hybrid: Differentiated Instruction
  {
    id: 'lib-teacher-differentiation',
    title: 'Differentiated Instruction Strategy Bank & Tiered Design',
    type: 'assignment',
    format: 'hybrid',
    role: 'teacher',
    channel: 'Elora PD',
    category: 'advanced',
    tags: ['Pedagogy', 'Curriculum Design'],
    yt_id: '',
    difficulty: 'Advanced',
    xp: 400,
    thumbnail: 'https://images.unsplash.com/photo-1427504494785-3a9ca7044f45?q=80&w=800&auto=format&fit=crop',
    description: 'Architect multi-tiered instructional pathways and responsive scaffolding frameworks to address heterogeneous readiness in one classroom.',
    questions: [
      { id: 'q1', type: 'mcq', prompt: 'Differentiated instruction is BEST defined as:', options: ['Delivering completely separate curricula with lowered standards for struggling learners', 'Proactively planning varied pathways to the same rigorous learning targets based on student readiness, interest, and profile', 'Allowing students to choose whether or not to complete core academic work', 'Grouping students permanently by perceived ability track'], correctAnswer: 'Proactively planning varied pathways to the same rigorous learning targets based on student readiness, interest, and profile', hint: 'DI offers flexible means to shared high expectations, not watered-down expectations for some.' },
      { id: 'q2', type: 'mcq', prompt: 'How do tiered assignments in differentiated instruction differ from remedial worksheets?', options: ['Tiered tasks provide less total work to lower tiers', 'All tiers focus on the identical core essential understanding, but vary in task complexity, scaffolding, and abstraction', 'Tiered assignments are only used for gifted students', 'Remedial worksheets are always completed in groups while tiers are individual'], correctAnswer: 'All tiers focus on the identical core essential understanding, but vary in task complexity, scaffolding, and abstraction', hint: 'The learning destination remains constant; the degree of instructional support and scaffolding changes.' },
      { id: 'q3', type: 'open-ended', prompt: 'Design a 3-tier task breakdown for a challenging concept in your discipline. Each tier must target the same standard, but Tier 1 provides structured visual scaffolding, Tier 2 represents grade-level independence, and Tier 3 extends into open-ended transfer.', hint: 'Ensure Tier 1 is not "watered down" and Tier 3 is not merely "more of the same work".' },
      { id: 'q4', type: 'open-ended', prompt: 'Explain the classroom management routines and formative tracking systems you would deploy to manage 3 distinct tiered groups working simultaneously without classroom chaos.', hint: 'Detail independent student checklists, visual station cues, and anchor activities for early finishers.' },
    ],
  },
];

// ─── Parent Family Learning & Guidance ─────────────────────────────────────────
const parentActivities: LibraryResource[] = [
  // 1. Objective: School Progress Reports
  {
    id: 'lib-parent-progress',
    title: "Understanding Your Child's Progress Report: Terminology & Metrics Quiz",
    type: 'assignment',
    format: 'objective',
    role: 'parent',
    channel: 'Elora Family',
    category: 'foundational',
    tags: ['Future Skills', 'Parent Guidance'],
    yt_id: '',
    difficulty: 'Foundational',
    xp: 100,
    thumbnail: 'https://images.unsplash.com/photo-1434030216411-0b793f4b4173?q=80&w=800&auto=format&fit=crop',
    description: "Learn how to accurately interpret academic indicators, distinguish effort from achievement, and spot meaningful patterns in your child's report.",
    questions: [
      { id: 'q1', type: 'mcq', prompt: 'On a standards-based report card, what is the key difference between an "Achievement Mark" and an "Effort/Engagement Mark"?', options: ['They are identical and measure the same test scores', 'Achievement reflects mastery of grade-level academic standards; effort reflects classroom work habits, persistence, and participation', 'Effort marks are calculated automatically by test software', 'Only achievement marks are reviewed by teachers'], correctAnswer: 'Achievement reflects mastery of grade-level academic standards; effort reflects classroom work habits, persistence, and participation', hint: 'Separating effort from mastery gives families clear insight into whether struggles stem from motivation or conceptual gaps.' },
      { id: 'q2', type: 'mcq', prompt: 'A teacher writes: "Jayden shows strong conceptual understanding in class discussions but frequently loses marks for incomplete written working." What does this diagnostic comment indicate?', options: ['Jayden is failing the subject and needs urgent remediation', 'Jayden understands the mathematical principles but needs coaching on communicating multi-step reasoning sequentially on paper', 'The teacher has not observed Jayden in class', 'Jayden should be moved to a slower-paced class'], correctAnswer: 'Jayden understands the mathematical principles but needs coaching on communicating multi-step reasoning sequentially on paper', hint: 'Communicating steps is a distinct organizational skill separate from grasping the core mathematical concept.' },
      { id: 'q3', type: 'mcq', prompt: 'What is the most effective parental first response upon noticing a sudden grade drop in one subject on a mid-term progress update?', options: ['Immediately confiscate all devices indefinitely without discussion', 'Engage your child in calm, curious dialogue about what feels different or challenging before contacting the teacher collaboratively', 'Assume the teacher has made an administrative grading error', 'Tell the child they just need to study three more hours every night'], correctAnswer: 'Engage your child in calm, curious dialogue about what feels different or challenging before contacting the teacher collaboratively', hint: 'Curious, non-punitive questions uncover root obstacles much faster than immediate anger.' },
      { id: 'q4', type: 'mcq', prompt: 'How does a formative assignment score (like a homework practice check) differ from a summative assessment grade on a school report?', options: ['Formative checks inform ongoing practice and feedback; summative grades measure accumulated mastery at the end of an instructional cycle', 'Formative checks count for 90% of the final transcript', 'There is no pedagogical difference between the two', 'Summative grades are only given in university'], correctAnswer: 'Formative checks inform ongoing practice and feedback; summative grades measure accumulated mastery at the end of an instructional cycle', hint: 'Formative work is practice where mistakes are expected; summative is the final demonstration.' },
    ],
  },
  // 2. Objective: Standardized Testing & Percentiles
  {
    id: 'lib-parent-results',
    title: 'Interpreting Standardized Assessment Scores & Percentiles Quiz',
    type: 'assignment',
    format: 'objective',
    role: 'parent',
    channel: 'Elora Family',
    category: 'foundational',
    tags: ['Future Skills', 'Parent Guidance'],
    yt_id: '',
    difficulty: 'Foundational',
    xp: 100,
    thumbnail: 'https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?q=80&w=800&auto=format&fit=crop',
    description: 'Demystify national percentiles, scaled scores, and stanines so you can understand your child’s assessment data without confusion or anxiety.',
    questions: [
      { id: 'q1', type: 'mcq', prompt: 'If a standardized test report indicates your child scored in the 78th percentile in reading comprehension, this means:', options: ['Your child answered exactly 78% of the test questions correctly', 'Your child performed equal to or higher than 78% of students in the national norm reference group', 'Your child scored a letter grade of C+', '78 questions were marked incorrect on the exam'], correctAnswer: 'Your child performed equal to or higher than 78% of students in the national norm reference group', hint: 'Percentile rank is a comparative measure of relative standing, not a percentage of correct answers.' },
      { id: 'q2', type: 'mcq', prompt: 'A score report lists a student in "Stanine 5" for Mathematics. How should a family interpret this result?', options: ['Severely below grade level, requiring immediate crisis intervention', 'Solidly average performance, positioned directly in the central middle band of the national distribution', 'Ranked in the top 5% of all students nationwide', 'A failing mark indicating test disqualification'], correctAnswer: 'Solidly average performance, positioned directly in the central middle band of the national distribution', hint: 'Stanines scale from 1 to 9, with Stanine 5 representing the exact middle average range (40th–60th percentiles).' },
      { id: 'q3', type: 'mcq', prompt: 'What does a large discrepancy between a high vocabulary percentile (85th) and a lower reading fluency percentile (42nd) suggest?', options: ['The student has poor vocabulary knowledge', 'The student understands rich words conceptually but may expend significant effort on physical decoding speed', 'The test was improperly scored', 'The student should not read advanced books'], correctAnswer: 'The student understands rich words conceptually but may expend significant effort on physical decoding speed', hint: 'When fluency lags behind vocabulary, decoding fatigue can slow reading speed without impairing word comprehension.' },
      { id: 'q4', type: 'mcq', prompt: 'What is the primary purpose of standardized benchmarking tests administered in autumn and spring?', options: ['To assign punitive summer school placements', 'To measure academic growth trajectories over time and identify instructional focus areas', 'To replace all classroom teacher evaluations permanently', 'To generate school marketing materials only'], correctAnswer: 'To measure academic growth trajectories over time and identify instructional focus areas', hint: 'Growth over time across benchmark windows is far more informative than any single isolated test snapshot.' },
    ],
  },
  // 3. Open-ended: Constructive Setbacks & Dialogue
  {
    id: 'lib-parent-mistakes',
    title: 'Discussing Academic Setbacks Constructively with Your Child',
    type: 'assignment',
    format: 'open-ended',
    role: 'parent',
    channel: 'Elora Family',
    category: 'foundational',
    tags: ['Parent Guidance', 'Future Skills'],
    yt_id: '',
    difficulty: 'Foundational',
    xp: 100,
    thumbnail: 'https://images.unsplash.com/photo-1516627145497-ae6968895b74?q=80&w=800&auto=format&fit=crop',
    description: 'Learn research-backed communication protocols to help your child process academic disappointment, analyze errors with curiosity, and build lasting resilience.',
    questions: [
      { id: 'q1', type: 'open-ended', prompt: 'Think of a recent instance where your child experienced an academic frustration or low test score. Reflect on your initial gut reaction in the first 5 minutes. What emotions did you express, and how did your child respond body-language wise?', hint: 'Honest self-reflection helps identify whether our instinct is to minimize ("it doesn\'t matter") or escalate ("this is unacceptable").' },
      { id: 'q2', type: 'open-ended', prompt: 'How can you guide your child to view a red mark on an assignment as a helpful diagnostic clue rather than a personal indictment of their intelligence? Write out a two-sentence question you could ask them.', hint: 'Focus on curiosity about the thinking: "Let\'s look at question 4 together — what was your strategy here and where did the track turn?"' },
      { id: 'q3', type: 'open-ended', prompt: 'Draft a short dialogue script of what you will say the next time your child says in defeat: "I give up, I\'m just dumb at science." Validate their genuine emotional frustration first before redirecting toward strategy.', hint: 'Acknowledge the feeling first ("It feels awful to work hard and not get the result you wanted") before bridging to strategy ("Let\'s see what part we can break down together").' },
    ],
  },
  // 4. Open-ended: Family Reading Culture
  {
    id: 'lib-parent-reading',
    title: 'Building an Engaging Family Reading Routine at Home',
    type: 'assignment',
    format: 'open-ended',
    role: 'parent',
    channel: 'Elora Family',
    category: 'foundational',
    tags: ['Future Skills', 'Parent Guidance'],
    yt_id: '',
    difficulty: 'Foundational',
    xp: 100,
    thumbnail: 'https://images.unsplash.com/photo-1512820790803-83ca734da794?q=80&w=800&auto=format&fit=crop',
    description: 'Design an enjoyable, realistic family reading culture that builds intrinsic literacy motivation without turning reading into a coercive chore.',
    questions: [
      { id: 'q1', type: 'open-ended', prompt: 'Design a realistic 15-minute daily family reading routine tailored to your household\'s actual schedule. Address: what time of evening it occurs, where everyone sits, and how you minimize device interruptions during this window.', hint: 'Consistency in time and comfort matters more than length — even 15 minutes of uninterrupted shared literacy yields huge compound benefits.' },
      { id: 'q2', type: 'open-ended', prompt: 'Research shows student autonomy in book selection is the single strongest predictor of reading volume. How do you respond when your child chooses graphic novels, comic books, or magazines rather than traditional chapter books?', hint: 'Acknowledge the visual literacy, narrative structure, and vocabulary richness that quality graphic novels provide.' },
      { id: 'q3', type: 'open-ended', prompt: 'Write three open-ended dinner table questions you can ask your child about whatever they are currently reading that spark genuine curiosity rather than feeling like a pop quiz.', hint: 'Ask about character dilemmas, surprising plot turns, or what they would have done in the protagonist\'s shoes.' },
    ],
  },
  // 5. Interactive: Screen Time & Study Balance
  {
    id: 'lib-parent-screen',
    title: 'Screen Time, Study Routines, and Digital Boundaries Decision Lab',
    type: 'assignment',
    format: 'interactive',
    role: 'parent',
    channel: 'Elora Family',
    category: 'enrichment',
    tags: ['Future Skills', 'Parent Guidance'],
    yt_id: '',
    difficulty: 'Foundational',
    xp: 100,
    thumbnail: 'https://images.unsplash.com/photo-1522542550221-31fd19575a2d?q=80&w=800&auto=format&fit=crop',
    description: 'Classify digital activities by cognitive value and establish sustainable family guidelines balancing creative technology use and rest.',
    questions: [
      { id: 'q1', type: 'interactive', prompt: 'Classify this student technology use case: "A student spends 45 minutes using a block-coding simulator to build an interactive science animation for biology class."', options: ['Active Creative & Educational Production (High cognitive value; encourage and support)', 'Passive Dopamine Entertainment (Limit to free time)', 'Social Media Distraction (Restrict during study windows)', 'Mindless Scrolling'], correctAnswer: 'Active Creative & Educational Production (High cognitive value; encourage and support)', hint: 'Distinguish active digital creation (coding, digital art, research) from passive algorithmic video consumption.', interactiveType: 'classify' },
      { id: 'q2', type: 'interactive', prompt: 'Match the screen hygiene recommendation to its pediatric sleep science rationale:', options: ['Cease backlit blue-light screen exposure 60 minutes before sleep -> Preserves natural melatonin production and REM sleep cycles', 'Keep tablet under the pillow on silent mode -> Improves morning alarm response', 'Allow gaming in bed with blue-light glasses -> Maximizes relaxation', 'Study with multiple video streams running -> Builds multi-tasking neural pathways'], correctAnswer: 'Cease backlit blue-light screen exposure 60 minutes before sleep -> Preserves natural melatonin production and REM sleep cycles', hint: 'Short-wavelength blue light suppresses pineal melatonin secretion and delays sleep onset.', interactiveType: 'match' },
      { id: 'q3', type: 'interactive', prompt: 'Sort and sequence an optimal after-school weekday routine that reduces family homework friction:', options: ['1. Healthy snack & physical decompression -> 2. Focused homework in quiet study zone -> 3. Leisure screen time -> 4. Screen-free bedtime winddown', '1. Video games immediately -> 2. Late night homework -> 3. Snack in bed -> 4. Sleep', '1. Start homework at 9 PM -> 2. Screen time during dinner -> 3. Cramming -> 4. Sleep', '1. Continuous smartphone use -> 2. Quick homework skim -> 3. Late gaming -> 4. Sleep'], correctAnswer: '1. Healthy snack & physical decompression -> 2. Focused homework in quiet study zone -> 3. Leisure screen time -> 4. Screen-free bedtime winddown', hint: 'Physical decompression followed by predictable homework before leisure screen rewards creates a smooth routine.', interactiveType: 'sort' },
    ],
  },
  // 6. Interactive: Parent-Teacher Conference Strategic Planner
  {
    id: 'lib-parent-conference',
    title: 'Parent-Teacher Meeting Strategic Action Planner',
    type: 'assignment',
    format: 'interactive',
    role: 'parent',
    channel: 'Elora Family',
    category: 'foundational',
    tags: ['Future Skills', 'Parent Guidance'],
    yt_id: '',
    difficulty: 'Foundational',
    xp: 100,
    thumbnail: 'https://images.unsplash.com/photo-1556761175-b413da4baf72?q=80&w=800&auto=format&fit=crop',
    description: 'Prepare strategically for a high-impact parent-teacher meeting by matching meeting goals, formulating questions, and sequencing collaborative next steps.',
    questions: [
      { id: 'q1', type: 'interactive', prompt: 'In a brief 10-to-15 minute parent-teacher conference, which meeting objective delivers the highest long-term academic impact for your child?', options: ['Align with the teacher on 1–2 specific growth goals and concrete shared home/school support actions', 'Review every single daily quiz grade from the past 4 months line-by-line', 'Compare your child\'s test percentiles against other specific students in the class', 'Lobby the teacher to alter historical assignment marks'], correctAnswer: 'Align with the teacher on 1–2 specific growth goals and concrete shared home/school support actions', hint: 'A focused, collaborative partnership around 1–2 actionable priorities produces far better outcomes than rushing through a grade survey.', interactiveType: 'match' },
      { id: 'q2', type: 'interactive', prompt: 'Classify this parent question: "When my child hits a frustrating roadblock during independent math problem-solving in class, what specific self-regulation cue or prompt helps them re-engage?"', options: ['High-Leverage Collaborative Diagnostic Question (Empowers coordinated home support)', 'Confrontational Defensive Question', 'Vague Non-actionable Inquiry', 'Administrative Procedural Question'], correctAnswer: 'High-Leverage Collaborative Diagnostic Question (Empowers coordinated home support)', hint: 'This question targets the learning process and asks for specific strategies you can replicate at the kitchen table.', interactiveType: 'classify' },
      { id: 'q3', type: 'interactive', prompt: 'Sequence the optimal four-step preparation and follow-up protocol for a parent-teacher conference:', options: ['1. Ask child what they feel proud of and what feels tough -> 2. Write 2 priority questions -> 3. Attend meeting with collaborative mindset -> 4. Debrief positively with child', '1. Arrive unannounced -> 2. Demand immediate grade changes -> 3. Blame the school -> 4. Ground child', '1. Check report card -> 2. Let teacher talk the whole time -> 3. Leave without notes -> 4. Take no action', '1. Solicit gossip from other parents -> 2. Confront teacher -> 3. Threaten administration -> 4. Avoid follow-up'], correctAnswer: '1. Ask child what they feel proud of and what feels tough -> 2. Write 2 priority questions -> 3. Attend meeting with collaborative mindset -> 4. Debrief positively with child', hint: 'Partnering with your child before and after the meeting reinforces that home and school are a unified support team.', interactiveType: 'sequence' },
    ],
  },
  // 7. Hybrid: Home Study Habits & Environment
  {
    id: 'lib-parent-study-habits',
    title: 'Supporting Effective Study Habits & Home Environment',
    type: 'assignment',
    format: 'hybrid',
    role: 'parent',
    channel: 'Elora Family',
    category: 'foundational',
    tags: ['Parent Guidance', 'Future Skills'],
    yt_id: '',
    difficulty: 'Foundational',
    xp: 100,
    thumbnail: 'https://images.unsplash.com/photo-1456513080510-7bf3a84b82f8?q=80&w=800&auto=format&fit=crop',
    description: 'A hybrid guide and reflection on evidence-based study environments, spacing effects, and nurturing independent student self-direction.',
    questions: [
      { id: 'q1', type: 'mcq', prompt: 'Cognitive learning science demonstrates that "distributed spacing" (studying a topic in shorter sessions across several days) compared to "massed cramming" leads to:', options: ['Significantly higher long-term conceptual retention and durable retrieval strength', 'Lower test performance because the brain forgets between days', 'Identical outcomes regardless of spacing', 'Benefits exclusively for rote spelling, not mathematical problem-solving'], correctAnswer: 'Significantly higher long-term conceptual retention and durable retrieval strength', hint: 'The spacing effect is one of the most replicated findings in educational cognitive psychology.' },
      { id: 'q2', type: 'mcq', prompt: 'Which physical home study condition most consistently promotes sustained concentration in school-age children?', options: ['A dedicated, well-lit study surface with phones out of physical reach and sight', 'Studying on the bed with social media notifications buzzing on the pillow', 'Moving to a chaotic new spot in the house every 10 minutes to stay stimulated', 'Studying with loud television dialogue running in the same room'], correctAnswer: 'A dedicated, well-lit study surface with phones out of physical reach and sight', hint: 'Even passive presence of a smartphone in eyesight exerts a cognitive brain-drain on working memory.' },
      { id: 'q3', type: 'open-ended', prompt: 'Examine your child\'s current homework and study station at home. Identify one subtle environmental distraction (e.g., clutter, siblings, phone proximity) and propose one practical physical change you can co-create with your child this weekend.', hint: 'Involve your child in the physical reorganizing so they feel ownership over their focus zone.' },
      { id: 'q4', type: 'open-ended', prompt: 'When your child encounters a homework question they do not know how to solve, what scaffold or question can you offer that avoids doing the work for them while keeping frustration manageable?', hint: 'Try Socratic questions like: "Where does this problem look like something you did in your notes?" or "What is the first small piece we DO know?"' },
    ],
  },
  // 8. Hybrid: Growth Mindset in Family Conversations
  {
    id: 'lib-parent-growth-mindset',
    title: 'Growth Mindset: Language, Framing, and Family Resilience',
    type: 'assignment',
    format: 'hybrid',
    role: 'parent',
    channel: 'Elora Family',
    category: 'foundational',
    tags: ['Parent Guidance', 'Future Skills'],
    yt_id: '',
    difficulty: 'Foundational',
    xp: 100,
    thumbnail: 'https://images.unsplash.com/photo-1491438590914-bc09fcaaf77a?q=80&w=800&auto=format&fit=crop',
    description: 'Learn how micro-interactions and daily parental feedback language reinforce perseverance and a healthy growth mindset in children.',
    questions: [
      { id: 'q1', type: 'mcq', prompt: 'Decades of research on growth mindset (Dr. Carol Dweck) reveal that praising a child\'s innate intelligence ("You\'re a natural genius!") rather than their strategy and effort tends to:', options: ['Increase long-term resilience and love of challenge', 'Decrease resilience because children subsequently avoid difficult challenges to protect their "smart" reputation', 'Have zero measurable impact on motivation', 'Only affect children under age 6'], correctAnswer: 'Decrease resilience because children subsequently avoid difficult challenges to protect their "smart" reputation', hint: 'When praise targets innate intelligence, any subsequent error feels like proof of unworthiness.' },
      { id: 'q2', type: 'mcq', prompt: 'When your child states with conviction: "I just can\'t do quadratic equations," which parental phrasing most effectively models a growth mindset?', options: ['"Don\'t worry, I was never a math person either."', '"You can\'t do them YET — let\'s figure out which specific step is tripping you up right now."', '"Math is just impossible for some people, just try to get a C."', '"If you don\'t get an A, you won\'t get into college."'], correctAnswer: '"You can\'t do them YET — let\'s figure out which specific step is tripping you up right now."', hint: 'The word "YET" reframes current struggle from a permanent limitation into a temporary stage of learning.' },
      { id: 'q3', type: 'open-ended', prompt: 'Describe an authentic moment this past month where you personally made an error or struggled with a difficult task in front of your child. How did you react in front of them, and how did that model handling mistakes?', hint: 'Children learn how to treat their own errors by observing how parents handle their own daily frustrations.' },
      { id: 'q4', type: 'open-ended', prompt: 'Write down two growth-mindset reflection questions you can bring to dinner conversations to normalize productive struggle and intellectual curiosity as a family value.', hint: 'For example: "What was something tricky you tried today?" or "What mistake taught you something interesting today?"' },
    ],
  },
];

// ─── Combined export ───────────────────────────────────────────────────────────
// Videos are shown to all roles. Role-specific assignments are filtered by
// LibraryPage based on the authenticated user's role.
export const mockLibraryContent: LibraryResource[] = [
  ...studentAssignments,
  ...teacherAssignments,
  ...parentActivities,
  ...videos,
];
