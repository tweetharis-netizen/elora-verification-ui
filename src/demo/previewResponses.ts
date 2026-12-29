// src/demo/previewResponses.ts
// Deterministic, role-accurate SEAB-style preview responses for public preview routes
// (/practise, /demo/teacher, /demo/parent) so starter prompts never hit unauthenticated
// 401/403 fallbacks or wrong-persona greetings.

export const STUDENT_PREVIEW_RESPONSES: Record<string, string> = {
  'a-math-working': `**Score: 2 / 3 marks (M2, A0)**

Let's check your working line by line for **x² + kx + 9 = 0** (no real roots):

- **Line 1:** \`b² - 4ac < 0\` — **✓ M1 · Valid step.** For no real roots, the discriminant must be strictly negative.
- **Line 2:** \`k² - 36 < 0\` — **✓ M1 · Valid step.** Substituting \`a = 1\`, \`b = k\`, \`c = 9\` gives \`k² - 4(1)(9) = k² - 36 < 0\`.
- **Line 3:** \`k < ±6\` — **✗ -1 A1 · Range error — k² < 36 means -6 < k < 6, not k < ±6.**

**Why:** Factorising gives \`(k + 6)(k - 6) < 0\`. Since the quadratic opens upward, it sits *below* the axis **between** the roots \`-6\` and \`6\`.

**Quick check:** If you substitute \`k = -10\`, does \`k² - 36 < 0\` hold true? Try it and compare with \`k = 0\`.`,

  'inequality-rule': `Think of the number line first — it makes the rule obvious instead of something to memorise.

**1. Start with a true statement:**
\`2 < 5\` (2 is to the left of 5 on the number line.)

**2. Multiply or divide both sides by \`-1\`:**
You get \`-2\` and \`-5\`.
Which number is further to the **right** (larger) now? \`-2\`!

So the inequality **must** flip:
\`-2 > -5\`

**Visual idea:** Multiplying by a negative number *reflects* the entire number line across \`0\`, swapping left and right.

**Quick check:** Solve \`-3x > 12\` for \`x\`. What symbol should go between \`x\` and \`-4\`?`,
};

export const TEACHER_PREVIEW_STARTERS = [
  {
    id: 'flag-quad-inequality-errors',
    title: 'Flag common errors on 2x² − 5x − 3 > 0',
    subtitle: 'Sec 3 G3 A-Math · Spot exact M1 / A1 misconceptions before the next lesson',
    prompt: 'Flag common errors on 2x² − 5x − 3 > 0',
  },
  {
    id: 'draft-wa1-checklist',
    title: 'Draft a quick WA1 revision checklist',
    subtitle: 'Sec 3 Mathematics · Focus on algebra, quadratics, and mark-scheme checks',
    prompt: 'Draft a quick WA1 revision checklist',
  },
] as const;

export const TEACHER_PREVIEW_RESPONSES: Record<string, string> = {
  'flag-quad-inequality-errors': `### Common Error Analysis · \`2x² − 5x − 3 > 0\` (Sec 3 G3 A-Math)

Students typically earn **M1–M2** on factorisation and critical values, then lose **A1** at the final inequality step:

1. **Combining into a single interval (\`–½ < x < 3\`)** — *A1 lost*
   - Students treat \`> 0\` like \`< 0\` instead of sketching the upward-opening parabola.
   - **Quick fix:** Ask students to draw a quick U-shape curve marking \`–½\` and \`3\`, then shade *above* the x-axis.
2. **Writing \`x > –½ or x > 3\` (wrong direction on lower tail)** — *A1 lost*
   - Usually happens when students test only one region or forget the negative sign after factorising \`(2x + 1)(x – 3)\`.
3. **Including endpoints (\`≤\` or \`≥\`)** — *A1 lost*
   - Careless transfer from strict \`>\` to non-strict \`≥\`.
4. **Sign slip while factorising** — *M1 lost*
   - Writing \`(2x – 1)(x + 3)\`, which gives the wrong middle term \`+5x\` instead of \`–5x\`.

**Suggested 5-minute warm-up:** Put \`2x² – 5x – 3 > 0\` and \`2x² – 5x – 3 < 0\` side by side and ask students to shade both regions on one sketch.`,

  'draft-wa1-checklist': `### WA1 Revision Checklist · Sec 3 Mathematics (20-Minute Class Plan)

**Core Skills (Check Method Marks First)**
- [ ] **Quadratic factorisation:** expand back mentally to verify the middle term sign (M1).
- [ ] **Discriminant conditions:** clearly distinguish \`b² – 4ac > 0\`, \`= 0\`, and \`< 0\` before solving for \`k\` (M1).
- [ ] **Quadratic inequalities:** sketch the parabola and mark critical values before writing the final range (A1).
- [ ] **Negative division rule:** circle the inequality sign whenever multiplying or dividing by a negative number.

**Exam Technique (Stop Easy A1 Losses)**
- [ ] State final ranges as **two separate inequalities** when outside the roots (\`x < –½ or x > 3\`), never \`k < ±6\`.
- [ ] Check whether the question asks for strict (\`<\`, \`>\`) or inclusive (\`≤\`, \`≥\`) bounds.
- [ ] Test one sample value inside the chosen region to confirm the original inequality holds.

**Next step:** Assign 3 quick diagnostic items targeting only Line 3 inequality regions before next period.`,
};

export const PARENT_PREVIEW_STARTERS = [
  {
    id: 'explain-weak-spot',
    title: "Explain Jordan's weak spot in plain English",
    subtitle: 'Sample student · Jordan Lee · Sec 3 Mathematics weekly summary',
    prompt: "Explain Jordan's weak spot in plain English",
  },
  {
    id: 'help-before-wa1',
    title: 'How should I help before WA1 without giving answers?',
    subtitle: 'Calm, practical home support tips for parents',
    prompt: 'How should I help before WA1 without giving answers?',
  },
] as const;

export const PARENT_PREVIEW_RESPONSES: Record<string, string> = {
  'explain-weak-spot': `### Jordan's Focus Area (Plain English)

*Sample student preview · Jordan Lee (Sec 3 Mathematics)*

The good news is Jordan generally **understands the setup** — he gets the first few steps right (picking the right formula and factorising correctly).

Where marks are slipping is **Algebra – Factorisation and final inequality signs** (currently his lowest topic at **35%**, compared with **62%** in Geometry and **55%** in Numbers). In plain terms, he sometimes flips or merges the final range at the very last line of a question.

**What this means:**
- This is a **small, fixable final-step habit**, not a sign that he is falling behind overall.
- His teacher, Ms. Tan, has already flagged it and planned a short check-in on Friday.
- One focused 15–20 minute practice block on sketching the roots before writing the final answer should make a noticeable difference.`,

  'help-before-wa1': `### Helping Before WA1 (Without Giving Away Answers)

You do not need to re-teach Secondary 3 Maths at the kitchen table. These three calm prompts work best:

1. **Ask him to explain one step out loud:**
   - Try: *"Walk me through Line 2 — how did you know which sign to use?"* Hearing himself explain it catches most sign slips immediately.
2. **Use a quick sanity-check question instead of correcting:**
   - Try: *"If you plug in \`x = 0\`, does your final line still make sense?"* This builds independent exam checking.
3. **Keep revision short and predictable:**
   - Aim for **15–20 minutes after dinner**, stopping on a problem he solved cleanly rather than pushing through frustration.

**Best question to end with:** *"Which single line felt trickiest today? Let's flag just that one for Ms. Tan or Elora."*`,
};

export function getDemoFallbackByRole(role: 'student' | 'teacher' | 'parent'): string {
  if (role === 'student') {
    return "I'm Elora, your study coach. Paste your Math or Science working line by line and I'll check where any M1 or A1 mark slipped — without giving away the answer first.";
  }
  if (role === 'teacher') {
    return "I'm Elora, your teaching assistant. Ask me to flag common misconception patterns, draft a WA1 revision checklist, or break down marking rubric gaps.";
  }
  return "I'm Elora, your parent guide. Ask me to explain a topic or progress snapshot in plain English, or suggest calm ways to help at home before WA1.";
}
