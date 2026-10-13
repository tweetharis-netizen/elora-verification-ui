# Elora Product Gap Audit — Phase 1

**Snapshot:** current `main` source, reviewed 2026-10-13  
**Production target:** Render, Express entry point `server/index.ts`, package script `npm start`  
**Purpose:** evidence-led baseline for small, testable improvement phases. This is a static source audit, not a penetration test or proof of live Render behavior.

## Working agreement

1. One vertical slice per branch/PR. No broad rewrites.
2. Preserve existing behavior unless a verified bug/security gap requires a change.
3. Every behavior change gets targeted regression tests.
4. Run `npm ci` when dependency files change, `npm run lint`, `npm run build`, relevant targeted tests, and the full suite when feasible.
5. Record exact failing commands and distinguish baseline failures from regressions. Never describe the suite as green unless it is green.
6. No production deploys, secrets changes, or production-data mutation without explicit approval.
7. Render is production. Do not use Vercel-specific assumptions as the deployment truth.
8. Security and data integrity before visual polish. Demo behavior must be explicitly labeled and must never masquerade as saved production data.

## Baseline verification

GitHub Actions for the current main baseline reported the CI job and the separate type-check/build/database-check workflow passing. CI currently runs `npm ci`, `npm run predeploy:copilot` (lint, build, Copilot test chain), and selected authentication-boundary scripts. It does **not** run every script in `scripts/`.

Previously observed full-suite failure: `test:deletion-lifecycle` reported `Create assignment failed with status 401`; this must be reproduced against the current baseline before it is used as a current result. An earlier standalone `test:audit-bugs` run had auth/environment-related failures. Re-run and capture current logs before treating either as definitive.

A clean build only proves the checked source can compile/bundle. It does not prove that Render has correct secrets, the database persists, API ownership checks are sound, or student/teacher/parent journeys work end to end.

## Prioritized findings

Severity here means priority for verification and remediation, not a claim of confirmed exploitation.

| ID | Priority | Finding | Evidence in current source | Next action |
|---|---|---|---|---|
| SEC-01 | P0 candidate | Submission endpoints lack explicit auth and ownership checks | `server/routes/submissions.ts`: draft create/update, student submission lookup, assignment-wide list, AI check and submit handlers are registered without `requireAuth`. Request/URL values select `student_id`, `assignment_id`, and submission IDs. Only the teacher grade handler visibly adds `requireAuth, requireRole('teacher')`. | Add tests for unauthenticated requests, student A reading/updating student B's submission, teacher-only listing/grading, and assignment ownership. Then fix middleware and resource-level authorization as one small vertical slice. |
| SEC-02 | P0 candidate | PDF/class-knowledge upload endpoint lacks explicit auth and class ownership validation | `server/index.ts` mounts both `document.routes.ts` and `documents.ts` on `/api/documents`. The latter declares `POST /upload` without auth middleware, accepts `classId`/ `class_id`, and writes extracted PDF text to `class_knowledge`. | Test unauthenticated upload, oversized/malformed PDF, cross-class write, and storage failure. Add auth, teacher role, class ownership, upload size/type limits, and safe error handling. Keep this separate from submission changes. |
| SEC-03 | P0 candidate | Google Classroom OAuth state appears to be a teacher ID | `server/controllers/googleClassroom.ts` and `server/routes/google.routes.ts`: the reviewed main implementation starts OAuth with a `teacherId` query and uses it as `state`; callback treats returned state as teacher identity. No signed, expiring, one-time state was visible in the inspected implementation. | Reconcile PR #25 against current main. Require authenticated teacher initiation, signed/expiring/one-time state, DB role recheck, and callback regression tests before enabling this integration. |
| SEC-04 | P1 | Production API errors may disclose internal exception messages | `server/index.ts` current main error handler returns `err.message` as response details. | Review PR #29's production redaction middleware and test; retain server-side request-correlated diagnostics without sending secrets/stack traces to clients. |
| SEC-05 | P1 | PostgreSQL initialization falls back to local SQLite | `server/database.ts` catches missing/failed `DATABASE_URL` / `SUPABASE_DB_URL` setup and opens `elora.db`. Render's local filesystem may be ephemeral; writes could silently go to a different database. | Change production to fail closed if Postgres is unavailable. Add isolated tests for missing env, invalid connection configuration, and dev-only SQLite fallback. Verify Render environment separately; do not test against production DB. |
| SEC-06 | P1 | Waitlist client/server CAPTCHA integration is inconsistent | `src/App.tsx` waitlist state was observed initialized to the literal `bypassed`; `server/routes/waitlist.routes.ts` requires a token in production and verifies any provided token. The route also trusts `X-Forwarded-For` directly and logs submitted email addresses. | Verify the current homepage submit payload and real Turnstile widget together. Fail closed in production, use trusted proxy-derived IP, minimize email PII in logs, escape email in notification HTML, and add request tests. |
| DATA-01 | P1 | Core classroom/submission journeys are not proven end to end | `StudentClassroomPage` mixes API-fetched class/assignment information with mock-derived stream, practice and people data. Teacher dashboard still contains mock helpers/actions. Several handlers write to a mixture of database tables and in-memory `mockDb`. | Trace teacher creates assignment → student sees it → student submits → teacher reviews/grades → student sees feedback. For every step record API, DB table, owner check, and reload persistence. |
| DATA-02 | P1 | Teacher practice page is disconnected from routing and real data on main | `src/pages/TeacherPracticePage.tsx` uses hard-coded demo sets and `[]` in non-demo mode; current `src/App.tsx` route tree has no import/route for this page. | Review PR #26/#29 for the intended route and real persistence implementation. Add route smoke test, then implement one persisted practice-set flow. Do not merge stacked PRs without checking current base/CI. |
| DATA-03 | P1 | Parent “Connect Child” flow is simulated | `src/pages/ParentDashboardPage.tsx` simulates a delay and inserts a hard-coded mock child in client state. | Define guardian invite/approval model and server-side relationship verification. Until then label as demo-only and never imply a real relationship was saved. |
| DATA-04 | P1 | Several Copilot/demo experiences use seeded or in-memory state | `src/pages/ParentCopilotPage.tsx`, `server/controllers/teacher.ts` telemetry/hints and other inspected handlers use `mockDb` or seeded demo records. | Inventory each experience as production, demo-only, or hybrid; make that status explicit in UI and docs. Add persistence tests only for features promised as production. |
| REL-01 | P1 | Render deployment guide describes Vercel | `DEPLOYMENT.md` repeatedly refers to Vercel project settings and Vercel post-deploy verification. | Rewrite the runbook around Render service/build/start commands, required environment variables, persistent Postgres, health check, migration/backup strategy, logs and smoke tests. |
| TEST-01 | P1 | Security/data boundary tests are not all in CI | `package.json` exposes many separate scripts; CI runs only a selected set. Some historical tests may touch configured DBs and must not be indiscriminately added. | Build a curated CI test group with disposable fixtures/temp DBs. Add the submission and upload boundary tests first. |
| GOV-01 | P1 | Main branch protection is disabled | Repository settings inspection reported protection disabled. | After required checks are stable, require PRs and passing CI. Do not enable checks that are flaky or not yet meaningful. |
| HYGIENE-01 | P1 | Tracked database, logs and scratch artifacts in repository root | Tree includes `elora.db`, `db.sqlite`, `copilot_log.txt`, `student_dash.txt`, `temp.txt`, `git_status_output.txt`, `lint_output.txt`, and ad-hoc patch scripts. | Inspect data classification locally and in Git history before removal. If student/user data or secrets are present, follow incident/rotation procedures and assess history cleanup. Do not paste sensitive contents into issues or logs. |
| UX-01 | P2 | Product route and navigation coverage is uneven | Teacher/student/parent shell route trees differ; teacher practice was unregistered on main. Some routes share broad dashboard components with active-tab props. | Create route/navigation tests for all role shells, unknown routes, direct refresh, role denial, and responsive layouts. |
| UX-02 | P2 | Loading, empty, error and success states are inconsistent | Static review finds features that use seeded lists or empty arrays; a route can render an empty production practice list without a real API flow. | For each shipped workflow, test loading, empty, error, success, retry, and refresh/persistence states. |
| A11Y-01 | P2 | Accessibility has not yet been systematically audited | Static inventory is not a keyboard/screen-reader audit. | Add keyboard-only smoke checks, labels/focus/error announcements, semantic landmarks, reduced-motion review and responsive checks to a later UI phase. |

## Route and role inventory (current main)

Public/auth routes in `src/App.tsx` include `/`, `/signup`, `/login`, `/forgot-password`, `/verify`, `/auth/callback`, story/articles/legal pages, `/coming-soon`, and not-found handling. Demo Copilot routes are nested under the demo route/provider context.

Role-protected shells:
- **Teacher:** dashboard, classes/classroom, assignments/new, assignment studio, Copilot, calendar, library, settings, reports redirect, docs and demo docs/studio. No `/teacher/practice` route was present in current main.
- **Student:** dashboard, classes/classroom, assignments, Copilot, calendar, library, settings, docs, play, play by pack, assignment by ID, plus demo dashboard/classroom/assignment/Copilot/calendar/library/settings/docs routes.
- **Parent:** dashboard, child/classroom, Copilot, calendar, library, settings, docs and demo docs.
- **Internal:** `/internal/copilot-insights` is protected by `ProtectedRoute`, but the exact allowed role policy must be reviewed.

Frontend protection is a UX boundary, not an API security boundary. Every data-bearing API still needs server-side authentication, role checks and per-resource ownership checks.

## Render Express API mount inventory (current main)

The main server mounts many distinct routers, including:
- Auth and Google: `/api/auth`, `/api/auth/google`
- Waitlist/contact: `/api/waitlist`, `/api/contact`
- Teacher/student/parent/classes/assignments: `/api/teacher`, `/api/student`, `/api/parent`, `/api/classes`, `/api/assignments`
- AI/Copilot: `/api/ai`, `/api/llm`, `/api/copilot`, `/api/elora`, `/api/practice`, `/api/feynman`
- Files and documents: `/api/files`, `/api/documents` (two routers mounted on the same prefix)
- Student work/grading: `/api/submissions`, `/api/grading`, `/api/github`
- Other product routes: `/api/calendar`, `/api/notifications`, `/api/chats`, `/api/messages`, `/api/analytics`, `/api/quests`, `/api/alerts`, `/api/dashboard`, `/api/notes`, `/api/standards`, `/api/synthesis`, `/api/remediation`, `/api/user`, `/api/ml/feedback`, `/api/mcp`, `/api/internal/mcp`, `/api/internal/copilot`.

This is a mount inventory, not an assertion that each endpoint is fully audited. Next pass should enumerate every route, middleware, controller/service, table touched, role requirement and owner check.

## PR reconciliation required before any merge

Review current status/diffs and branch relationships for PR #25 (auth/OAuth/Turnstile/test isolation), #26 (product functionality/Render readiness), #27 (password reset), and #29 (error redaction/teacher practice route). Confirm which remain open, whether each head is current, whether checks run against the actual target, and whether there are duplicate/conflicting fixes. The dependency remediation commit is already present on current main. Do not merge stacked PRs blindly.

## Recommended execution order

1. **Phase 1 (this document):** agree on findings and current test baseline.
2. **Phase 2A:** secure submissions API with auth, role and ownership tests.
3. **Phase 2B:** secure PDF/class-knowledge upload and resource ownership.
4. **Phase 2C:** reconcile/land signed OAuth state, verified-email auth, real CAPTCHA and production DB fail-closed fixes from existing PRs.
5. **Phase 2D:** production error redaction and Render-specific deployment documentation.
6. **Phase 3:** complete one persisted teacher → student → teacher review/feedback journey.
7. **Phase 4:** practice-set persistence and AI assessment quality.
8. **Phase 5:** parent/guardian linking, real data boundaries and demo labeling.
9. **Phase 6:** route, navigation, responsive and accessibility polish.
10. **Phase 7:** Render staging/live health, persistence, backup and release checks after all CI gates pass.

## Definition of done for every implementation PR

- Narrow scope and explicit acceptance criteria.
- Targeted regression tests for both allowed and forbidden behavior.
- `npm ci` (when dependencies change), `npm run lint`, `npm run build`, relevant tests, and full suite where feasible.
- Current CI green, with failures triaged against baseline.
- No new critical/high dependency advisories.
- No secret, personal/student data or generated runtime artifact committed.
- No Render deploy or production data mutation without explicit approval.
