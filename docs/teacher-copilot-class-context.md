# Teacher Copilot Class Context

## Overview
To give Elora's Teacher Copilot deep, real-time awareness of a teacher's environment, we've implemented a unified data service layer (`teacherClassContext.ts`). This service queries both the SQLite database (for production users) and the in-memory mock database (for demo users), flattening complex relational data into a single Markdown context block.

## How It Works

1. **Service Layer (`server/services/teacherClassContext.ts`)**
   - The `buildTeacherClassContextText(teacherId, selectedClassId)` function takes the current teacher's ID and an optional context filter (like the currently viewed class).
   - It fetches:
     - The list of classes the teacher manages and their student counts.
     - Upcoming or pending assignments (where due date is in the future, or there are zero submissions).
     - Students who are struggling (e.g., missed the same topic ≥2 times in recent games).
   - It formats this data into a structured string block starting with `--- TEACHER CLASS CONTEXT ---`.

2. **Copilot Prompt Injection (`server/controllers/ai.ts`)**
   - Inside `askEloraHandler`, before sending the context payload to the LLM router, we check if the user is a `teacher`.
   - If so, we generate the class context text and append it to the `contextText` string that is already being passed from the frontend.
   - This ensures the LLM receives the same up-to-date picture of the teacher's world regardless of which page the teacher is on.

3. **Prompt Behaviors (`skills/elora/teacher-pedagogy.SKILL.md`)**
   - The LLM has been explicitly instructed on how to use this context.
   - It can answer data questions like "What are my upcoming assignments?" or proactively use the context to suggest targeted differentiation strategies for struggling students.

## Future Extensions
- **Student Learning Space**: A similar pattern can be adopted for students. We could create `studentClassContext.ts` to inject their current enrolled classes, assignments due this week, and their personal weak topics into the `student` Copilot context.
- **Parent View**: We could create `parentChildrenContext.ts` to inject the high-level progress of all their connected children into the `parent` Copilot context.

## Schema Expected
The formatted text block generally looks like this:
```markdown
--- TEACHER CLASS CONTEXT ---
Teacher manages 2 class(es) in this context.

### Classes
- Year 9 Science (Science): 24 student(s)

### Upcoming / Pending Assignments
- "Cell Division Quiz" for Year 9 Science (Due: 10/12/2026). Progress: 0/24 submitted.

### Students Needing Attention (Weak Topics)
- Jordan Smith (Year 9 Science): Missed "Mitosis" in 2 of the last 10 session(s).

--- END TEACHER CLASS CONTEXT ---
```
