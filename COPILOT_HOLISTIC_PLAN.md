# Elora Copilot Holistic Plan

## Overview

The Elora Copilot has strong foundational architecture, particularly in the Teacher Assignment Creator with its multi-step wizard, clarify-suggest loops, and targeted skills (like `teacher-objectives-refiner` and `teacher-tasks-time-aware`). The current UX—utilizing clarification chips, adaptive history, and structured JSON outputs—is excellent for maintaining guardrails while offering a powerful conversational interface. However, as we scale this to encompass comprehensive Student and Parent/Admin experiences, the system requires a more robust grounding mechanism, tighter safety guardrails, and a systematic approach to continuous improvement.

Our high-level strategy is to evolve Copilot from an "assistant" to a true "co-pilot" that deeply understands the specific context of Elora. This means implementing comprehensive RAG (Retrieval-Augmented Generation) across all roles, introducing structured evaluations to catch regressions, and building out a dedicated suite of specialized skills for students and parents. We will establish a "ground truth" feedback loop using teacher edits and acceptance rates to continuously refine our prompts and, if viable, fine-tune a smaller, faster model.

## Issues & Risks by Role

### Teacher
*   **UX Issues:** Overly subtle guidance when an assignment is too complex; potential dead-ends if Copilot cannot generate tasks within constraints; repetitive clarification loops if context isn't persistently saved.
*   **AI Quality:** Generic task generation if retrieved curriculum documents are thin; hallucinated grading rubrics that don't match school standards; "overloading" assignments with too many tasks that exceed the time limit.
*   **Safety/Observability:** Risk of generating biased scenarios in quests/missions; lack of visibility into why a teacher consistently rejects a specific type of task suggestion.
*   **Training/Eval:** Hard to measure if Copilot's "differentiated" tasks actually improve student outcomes; relying solely on thumbs-up/down rather than actual task edits.

### Student
*   **UX Issues:** Copilot feeling like a "test" rather than a helper; confusing UI if the student asks for help but the Copilot provides too much text; lack of proactive nudges when a student is stuck.
*   **AI Quality:** The "Socratic tutor" giving away the answer too easily or, conversely, asking overly obtuse questions that frustrate the student; misalignment with the student's actual reading level.
*   **Safety/Observability:** High risk of inappropriate content generation or jailbreaks; risk of Copilot providing medically or psychologically sensitive advice instead of deferring to a human; overconfident incorrect explanations.
*   **Training/Eval:** Difficulty evaluating the "helpfulness" of a hint without seeing if the student subsequently solved the problem.

### Parent/Admin
*   **UX Issues:** Overwhelming parents with data dashboards rather than narrative insights; unclear calls-to-action for home support.
*   **AI Quality:** Oversimplifying progress to the point of inaccuracy; generic "read with your child" advice instead of specific, actionable steps tied to the child's actual weak points.
*   **Safety/Observability:** Risk of Copilot sounding alarmist about a student's progress; providing educational "diagnoses" (e.g., suggesting a child has ADHD or Dyslexia); data privacy concerns if Copilot hallucinates another student's data.
*   **Training/Eval:** Need to measure if parents actually use the "Home Actions" and if those actions correlate with student improvement.

## Proposed Solutions

### Prompts & Skills

**New/Refined Teacher Skills:**
*   `teacher-pacing-coach`: Evaluates a week's worth of assignments for load balancing. Output: JSON with pacing recommendations and warnings if time limits are exceeded.
*   `teacher-rubric-helper`: Generates structured, standard-aligned rubrics. Input: Assignment context and school standards. Output: Matrix of criteria and proficiency levels.

**New/Refined Student Skills:**
*   `student-explain-simply`: "Explain this to me like I'm 5." Input: Complex text and student age/level. Output: Highly simplified analogy with a comprehension check question. Must *never* give the final answer to an assignment.
*   `student-study-planner`: Organizes a study schedule. Input: Upcoming test dates and current mastery. Output: JSON schedule with micro-tasks.

**New/Refined Parent/Admin Skills:**
*   `parent-progress-explainer`: Enhances `parent-plain-language` by directly interpreting complex score data into a narrative.
*   `parent-teacher-bridge`: Suggests exact questions a parent should ask the teacher based on recent performance dips.

*Integration:* These skills will map seamlessly into the existing `askElora` wrapper, utilizing the same `needsClarification` and `suggestions` JSON contract to power frontend UI chips.

### Retrieval & Grounding (RAG)

To prevent generic outputs, we need a robust RAG pipeline:
1.  **Indices/Collections Needed:**
    *   `SchoolCurriculumIndex`: Regional standards and school-specific curriculum maps.
    *   `EloraContentIndex`: Past successful assignments, missions, and rubrics (anonymized).
    *   `StudentContextIndex`: Real-time mastery data, past Copilot interactions, and IEP/accommodation notes (highly secure).
2.  **Query Construction:**
    *   Use the wizard state to construct dense vector queries (e.g., `gradeLevel` + `subject` + `masteryTrends` -> "Year 9 Biology Cell Structure standards and common misconceptions").
3.  **Prompt Merging:**
    *   Inject retrieved context into a strict `<RETRIEVED_CONTEXT>` XML block in the system prompt. Instruct the LLM to prioritize this block and cite sources using the existing `[1]` citation pattern.

### Training & Continuous Improvement

**Strategy (Without Base Model Fine-Tuning initially):**
1.  **The "Ground Truth" Loop:** Capture not just explicit feedback (thumbs up/down) but *implicit* feedback. If Copilot suggests a task and the teacher edits the duration from 15m to 10m, log that delta.
2.  **Case Bank:** Build a vector database of "Golden Examples" (highly rated interactions or expert-written assignments). Use few-shot prompting by retrieving 2-3 relevant golden examples and injecting them into the system prompt.
3.  **Fine-Tuning Pathway:** Once we collect ~10,000 high-quality interactions (prompt + accepted output), we can fine-tune a smaller model (like Llama 3 8B or a tailored Gemini model) to reduce latency and costs.
4.  **Handling Overfitting & Multi-Language:** Ensure the training dataset is stratified across subjects, grades, and regions. Use a base model strong in multi-lingual reasoning if international expansion is planned.

### Evaluation & Regressions

1.  **LLM-as-a-Judge Evals:** Create a suite of ~500 "Golden Scenarios." Every time a prompt or skill changes, run an evaluation script where a stronger model (e.g., GPT-4o) scores the new output against the golden standard on a 1-5 scale for Clarity, Correctness, Alignment, and Time-fit. We will use the existing `wizard.adaptive.test.ts` and skills tests as the base for this new LLM-as-judge eval harness to ensure tests and evals stay perfectly aligned.
2.  **Automated CI Tests:** Integrate tests into the current TypeScript suite (similar to `wizard.adaptive.test.ts`) that mock LLM responses to ensure the frontend parsing and UI state machine don't break when edge-case JSON is returned.
3.  **Metrics Dashboard:** Track:
    *   *Acceptance Rate:* % of suggestions kept without edits.
    *   *Clarification Rate:* How often Copilot asks for clarification (too high = annoying; too low = hallucinating).
    *   *Error Rate:* JSON parsing failures.

### Safety & Guardrails

1.  **Student Guardrails:**
    *   *Hard Constraints:* System prompts explicitly command: "NEVER provide the direct answer to a graded question. ONLY provide hints or ask leading questions."
    *   *Context Awareness:* The student Copilot MUST always check whether the current activity is marked as `graded` or `practice` (if that flag is available in the context). It must enforce a much stricter "no direct answers" policy for graded work, whereas it can be slightly more guiding for pure practice.
    *   *Content Filters:* Route all student input/output through an orchestration filter (e.g., an independent lightweight classifier) that blocks inappropriate, self-harm, or explicitly political content before the main LLM processes it.
2.  **Parent/Admin Guardrails:**
    *   *Medical/Diagnostic Deferral:* If a parent asks if their child has a learning disability, Copilot MUST trigger a hardcoded fallback: "I am an AI assistant and cannot provide diagnoses. Please consult your school's counselor or a medical professional."
3.  **Enforcement:** Implement a secondary "Guardrail Agent" (a fast, small LLM) that checks the primary Copilot's output for safety violations before sending it to the user.

### Future Extensibility

1.  **Modular Architecture:** Implement a `SkillRegistry` where each skill is defined by an interface (`id`, `role`, `inputSchema`, `outputSchema`, `systemPromptTemplate`). This prevents monolithic `switch` statements and allows dynamic loading of skills.
2.  **UI Components:** Build a polymorphic `CopilotCard` component that renders different payloads based on a `type` field (e.g., `TaskCard`, `InsightCard`, `ActionCard`) to easily add new visual representations without rewriting the chat window.

## Prioritised Roadmap

*   **Phase 1: Teacher Copilot Hardening & Evals (Weeks 1-4)**
    *   Deliverable: Set up LLM-as-a-judge eval pipeline using existing `wizard.adaptive.test.ts` as a foundation. Implement `teacher-pacing-coach` and implicit feedback logging (capturing edits).
*   **Phase 2: RAG Pipeline Integration (Weeks 5-8)**
    *   Deliverable: Connect Teacher Copilot to the `SchoolCurriculumIndex`. Implement context injection and source citation UI.
*   **Phase 3: Student Helper Beta & Guardrails (Weeks 9-12)**
    *   Deliverable: Roll out `student-socratic-tutor` and `student-explain-simply` with strict dual-layer safety filters and graded vs. practice awareness.
*   **Phase 4: Parent Insight Expansion (Weeks 13-16)**
    *   Deliverable: Deploy `parent-progress-explainer` and Home Action suggestions, tracking engagement metrics.
*   **Phase 5: Optimization & Case Bank (Weeks 17+)**
    *   Deliverable: Build the few-shot Case Bank and evaluate the ROI of fine-tuning a dedicated model.

## Open Questions / Assumptions

1.  **Assumption:** We have the infrastructure to securely store and vector-search curriculum and student data for RAG. *Question: Are there specific privacy compliance standards (e.g., FERPA, GDPR) we need to adhere to immediately for the student data index?*
2.  **Assumption:** The frontend can support rendering rich markdown and interactive components within the chat interface. *Question: Do we want to support long-running agentic workflows (e.g., Copilot taking 30 seconds to analyze a whole semester's data) requiring a new loading/notification UX?*
3.  **Question:** What is the acceptable latency budget for the student Copilot? (If it's < 1s, we may need to use smaller, specialized models for students right away).
