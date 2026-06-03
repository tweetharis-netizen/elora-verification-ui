# Vercel Environment Variables Checklist

This checklist documents the required and optional environment variables needed to ensure Elora Copilot functions correctly in production.

## 1. Required Variables (Server-Side)
These are mandatory for Copilot to communicate with the LLM backend. If these are missing, Copilot will silently fail over to the "fallback text" (e.g., "I'm having trouble connecting...").

- `GEMINI_API_KEY`
  - **Purpose:** Authenticates backend calls to the Gemini model.
  - **Type:** Server-only. Keep this secret.
  - **Failure mode:** Without it, API calls to the LLM throw 500 or provider errors, resulting in fallback messages.
- `APP_URL`
  - **Purpose:** Base URL of the hosted application (e.g., `https://elora-verification-ui.vercel.app`).
  - **Type:** Server-only.

## 2. Copilot Skill Feature Flags
These control whether the SKILL layers and emotional hints are injected into the system prompt.

- `ENABLE_TEACHER_SKILLS`
  - **Purpose:** Appends the `teacher-pedagogy` SKILL to the teacher chat prompt.
  - **Type:** Server-only.
  - **Recommended Default:** `true` (if approved for production).
- `ENABLE_STUDENT_SKILLS`
  - **Purpose:** Appends the `student-socratic-tutor` SKILL to the student chat prompt.
  - **Type:** Server-only.
  - **Recommended Default:** `true`
- `ENABLE_PARENT_SKILLS`
  - **Purpose:** Appends the `parent-plain-language` SKILL to the parent chat prompt.
  - **Type:** Server-only.
  - **Recommended Default:** `true`
- `ENABLE_EMOTIONAL_HINTS`
  - **Purpose:** Detects frustration keywords ("stuck", "overwhelm", etc.) and appends emotional meta-hints.
  - **Type:** Server-only.
  - **Recommended Default:** `true`

## 3. Client-Side Skill Indicators
These control the frontend UI (e.g., displaying the "Skill active" pill). They **must** be prefixed with `VITE_` and should match their server-side counterparts.

- `VITE_ENABLE_TEACHER_SKILLS` (Recommended: `true`)
- `VITE_ENABLE_STUDENT_SKILLS` (Recommended: `true`)
- `VITE_ENABLE_PARENT_SKILLS` (Recommended: `true`)

## 4. Debug Mode
- `ENABLE_COPILOT_DEBUG`
  - **Purpose:** Logs detailed success/failure states and request metadata (without logging user input) to the Vercel function logs.
  - **Type:** Server-only.
  - **Recommended Default:** `false` in normal production, but temporarily toggle to `true` if you need to trace LLM connectivity issues in Vercel.

---

**Summary Action Item for Vercel Dashboard:**
1. Navigate to **Settings → Environment Variables**.
2. Add or verify `GEMINI_API_KEY`.
3. Add the `ENABLE_*` flags (set to `true` or `false` based on your rollout plan).
4. Add the `VITE_ENABLE_*` flags to match.
5. Hit **Redeploy** so the new variables take effect.
