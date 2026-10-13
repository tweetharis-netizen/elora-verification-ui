# Elora Product-Gap Audit

**Audit date:** 2026-10-13  
**Baseline:** `main` at `7bddbf2105cf26867b7b2d33cfc6c86237d14e05` (`7bddbf2`)  
**Deployment target:** Render; production entry point is `server/index.ts`, started by `npm start`.  
**Status:** Phase 1 static audit in progress. This is a source review, not a penetration test or a claim that every finding has been reproduced against the live service.

## 1. Working agreement

- Improve Elora in small, reviewable steps. Avoid broad rewrites and preserve working behavior.
- Every implementation PR must include acceptance criteria, targeted regression tests, and a clear diff.
- Before calling a phase complete, run `npm ci` when dependency state changes, `npm run lint`, `npm run build`, relevant targeted tests, and the full suite where feasible.
- Record exact test failures. Do not describe the suite as green if it is not green.
- Use isolated test databases and test credentials. Never point ad-hoc tests at production data.
- Do not deploy to Render, change production secrets, or mutate production data without explicit approval.
- Security/privacy and real data integrity come before cosmetic polish.
- A UI state is not proof of a successful operation. Verify the server response and persisted data.
- Treat demos as demos. Never show a fabricated result as if it were generated or persisted successfully.

## 2. Current repository baseline

### Confirmed from repository metadata and workflow runs

- `main` currently points to `7bddbf2`, the dependency-remediation commit. This commit is on `main`, not merely on a feature branch.
- GitHub Actions CI for `7bddbf2` completed successfully: [CI run](https://github.com/tweetharis-netizen/elora-verification-ui/actions/runs/38377308976).
- Type-check, production asset build, and the database fixture/schema check completed successfully in [Deploy Elora Supreme](https://github.com/tweetharis-netizen/elora-verification-ui/actions/runs/38377308978).
- These workflow results do not prove that the live Render service is healthy or that real user journeys persist data correctly.
- GitHub reports branch protection disabled on `main`.
- The most recent local dependency audit recorded during the remediation work reported 5 low-severity findings and no critical/high/moderate findings. Re-run `npm audit` from a clean install before release.
- A prior full `npm test` run stopped at `test:deletion-lifecycle` with `Create assignment failed with status 401`. Reproduce on the current baseline before deciding whether this is still present.
- The repository tree contains 34 top-level page files under `src/pages`, 40 server route files, and 118 ad-hoc test scripts. The existence of a script does not mean it runs in CI.

### Pull-request coordination

At the time of this audit, draft PRs #25, #26, #27, and #29 are open. PR #26 and PR #27 are stacked on the phase-1 branch; PR #25 and PR #29 target `main`. Review their latest heads and test status together before merging. In particular, do not assume a fix described in an open PR is present on `main`.

## 3. Route and role inventory

The main route tree is in `src/App.tsx`.

| Area | Routes observed on current `main` | Initial status |
|---|---|---|
| Public | `/`, `/signup`, `/login`, `/forgot-password`, `/verify`, `/auth/callback`, story/articles/legal pages, `/coming-soon`, `/demo/teacher`, `/demo/student`, `/demo/parent` | Route presence confirmed; full interactions not yet E2E-verified |
| Teacher | dashboard, classes, assignments, assignment creation/studio, Copilot, calendar, library, settings, docs | Most routes present; mock-backed paths and API persistence need classification |
| Student | dashboard, classes, class detail, assignments, Copilot, calendar, library, settings, docs, play/assignment attempt | Most routes present; classroom support data and submission lifecycle need verification |
| Parent | dashboard, child/class detail, Copilot, calendar, library, settings, docs | Routes present; child linking and some conversation/progress UI are mock-backed |
| Internal | `/internal/copilot-insights` | Component checks teacher role in UI; verify server authorization independently |
| Teacher practice | `src/pages/TeacherPracticePage.tsx` exists, but current `src/App.tsx` has no import/route for it | Missing route on current `main`; page also has unfinished/mock behavior |

A route existing is only the first check. Each protected route needs a direct-URL test as a signed-out user, as the wrong role, and as a user who does not own the requested record.

## 4. Prioritized findings

Severity here is a triage recommendation based on source inspection. Items marked **verify** need a targeted test or a trace through the remaining handler/service before implementation.

### P1 — Security, privacy, or data integrity

#### F-01. Submission endpoints lack explicit authentication and ownership checks

**Evidence:** `server/routes/submissions.ts`.

The following routes are registered without `requireAuth` middleware: draft create/update (`POST /`), lookup of one student's submission (`GET /assignment/:assignmentId/student/:studentId`), assignment-wide submission listing (`GET /assignment/:assignmentId`), formative AI check (`POST /:id/ai-check`), and submit/auto-grade (`POST /:id/submit`). The handlers use caller-provided identifiers or look up a submission directly by ID. The grading route is explicitly protected, but the earlier routes are not.

**Risk to verify:** unauthorized access or mutation of student work, exposure of feedback/grades, and unmetered AI grading calls or score/XP side effects.

**Acceptance criteria:** unauthenticated calls are rejected; authenticated students can only access or submit their own work; teachers can only review/grade assignments in their own classes; foreign IDs do not disclose whether a record exists; regression tests cover every method and ownership boundary.

#### F-02. PDF upload endpoint has no explicit authentication or upload limits

**Evidence:** `server/routes/documents.ts`, mounted under `/api/documents` by `server/index.ts`.

The `POST /upload` handler uses Multer memory storage, accepts a caller-supplied class ID, extracts PDF text, and attempts to write it to `class_knowledge`. It has no explicit auth middleware or file-size/page-count limits in the route. The separate `server/routes/document.routes.ts` router does apply `router.use(requireAuth)`; that protection does not automatically protect the separate PDF upload router.

**Acceptance criteria:** require authenticated teacher/class ownership, validate MIME and file signatures, cap upload bytes and extracted text, handle malformed/encrypted PDFs, and add unauthenticated/foreign-class/oversized-file tests.

#### F-03. Google Classroom OAuth state is predictable and trusted as identity

**Evidence:** `server/routes/google.routes.ts`, `server/controllers/googleClassroom.ts`.

The OAuth start handler accepts `teacherId` from the query string and uses it as OAuth `state`. The callback reads `req.query.state` as the teacher ID, then stores tokens and imports courses for that ID. The current `main` implementation does not visibly sign/expire the state or revalidate the teacher's authenticated database identity in these functions.

**Acceptance criteria:** only an authenticated, authorized teacher can start linking; state is random, signed or server-stored, single-use and expiring; callback verifies state and rechecks the teacher account before storing credentials; tests cover tampering, replay, expiry, and role changes.

#### F-04. Waitlist CAPTCHA has a hard-coded client token and a test-secret fallback

**Evidence:** `src/App.tsx:654` initializes `captchaToken` to `'bypassed'`; `server/middleware/security.ts` defines a known Cloudflare Turnstile test secret as the fallback when `TURNSTILE_SECRET_KEY` is absent; `server/routes/waitlist.routes.ts` checks for a token and calls the verifier.

**Risk:** production configuration that omits the real secret may use a test credential, and the client sends a placeholder instead of a real widget token. Do not assume the route is protected just because a non-empty token is required.

**Acceptance criteria:** production startup or the verification handler fails closed if the secret is missing, placeholder, or a known test key; the UI obtains a real Turnstile token; tests prove missing secrets and fake tokens are rejected in production.

#### F-05. Database layer can fall back to a tracked local SQLite file

**Evidence:** `server/database.ts` catches PostgreSQL setup errors and opens `process.cwd()/elora.db`. The current source does not restrict this fallback to development.

**Risk:** Render may appear to accept writes while data goes to an ephemeral local file instead of PostgreSQL; two database abstractions also coexist (`server/database.ts` SQL wrapper and `server/db.ts` in-memory stores), so persistence differs by code path.

**Acceptance criteria:** production fails closed unless the configured PostgreSQL connection is valid; health/readiness reflects database connectivity; tests assert missing and invalid production DB configuration never opens SQLite; document which entities are SQL-persisted versus deliberately in-memory.

#### F-06. Production API error responses expose internal exception messages

**Evidence:** `server/index.ts` global error handler responds with `details: err.message || String(err)`.

**Acceptance criteria:** production responses contain a generic message and request ID only; server logs retain useful, redacted diagnostics; a regression test proves database paths, credentials, and internal messages are absent from responses.

#### F-07. Additional routes need an explicit access-control review

**Evidence:**
- `server/routes/teacher.routes.ts`: `GET /telemetry` has no explicit auth middleware.
- `server/routes/grading.routes.ts`: `POST /evaluate-pr` has no explicit auth middleware and accepts repository, rubric, student, and assignment identifiers.
- `server/routes/documents.ts`: public PDF upload described in F-02.

**Acceptance criteria:** identify the data and cost exposed by each handler; require authentication/role/ownership checks where appropriate; add unauthenticated and foreign-owner tests. Do not apply one blanket middleware without checking intended public routes.

#### F-08. Tracked database and debugging artifacts require a privacy review

**Evidence:** repository root includes `elora.db`, `db.sqlite`, `student_dash.txt`, `temp.txt`, `temp_teacher.txt`, `copilot_log.txt`, test/lint output files, and many one-off patch/debug scripts.

**Acceptance criteria:** inspect files in a controlled environment for student/user information, tokens, and personal data; remove sensitive artifacts from version control; add ignore rules and safe fixtures. Only rewrite Git history if the exposure assessment warrants it, with explicit review because this is destructive to repository history.

### P1/P2 — Core product functionality

#### F-09. Practice generation can present a fabricated pack as a successful result

**Evidence:** `src/components/PracticeGeneratorDrawer.tsx` sets `const isDemo = true`; a generation exception creates a hard-coded `fallbackPack` and clears the error state. `src/pages/TeacherPracticePage.tsx` initializes real-mode practice sets to an empty array and retains TODO comments for review/assignment dialogs. The page is not routed from current `src/App.tsx`.

**Acceptance criteria:** register the page inside the teacher-protected route tree; separate demo fixtures from production behavior; real generation failures show a clear retryable error and never masquerade as generated content; review and assign actions persist validated questions and ownership; tests cover success, provider failure, and assignment persistence.

#### F-10. Parent “Connect Child” flow is simulated, not a real guardian link

**Evidence:** `src/pages/ParentDashboardPage.tsx` simulates a delay, then adds a hard-coded mock child instead of validating the supplied code against a server-side relationship.

**Acceptance criteria:** server validates the relationship code, expiry, child/guardian consent and account status as appropriate; the parent can only access linked children; invalid, expired, reused, and foreign codes are tested; no mock child is added in production.

#### F-11. Classroom and dashboard data is mixed with mock data

**Evidence:**
- `src/pages/StudentClassroomPage.tsx` fetches class/assignment data but obtains stream items, practices, and people from mock data helpers.
- `src/pages/TeacherDashboardPage.tsx` still calls helpers named `getTeacherReviewWorkItemsMock` and `getTeacherClassroomMockData`, and includes a mock-verification action.
- `src/pages/ParentDashboardPage.tsx` contains mock messages/tips and mock child linking.
- `src/pages/ParentCopilotPage.tsx` contains mock child data and locally seeded conversation behavior.

**Acceptance criteria:** for each mock call, label it demo-only, remove it from real mode, or replace it with a tested API; empty real data must show an honest empty state; no demo identity or mock record may leak into a real user's data.

#### F-12. Data-layer boundaries are unclear

**Evidence:** `server/db.ts` exports in-memory arrays/stores; `server/database.ts` exports SQL-backed helpers and local SQLite fallback. Controllers use both patterns.

**Acceptance criteria:** map each entity to its source of truth, persistence contract, migrations, and transaction boundary. Do not attempt a wholesale data-layer rewrite during this audit; select a small end-to-end flow and prove persistence across server restart.

### P2 — Maintainability and release quality

#### F-13. Render deployment documentation is stale

**Evidence:** `DEPLOYMENT.md` refers to Vercel settings, while Render uses `npm start` and `server/index.ts`.

**Acceptance criteria:** one authoritative Render runbook covers build/start commands, `/health`, required environment variables, PostgreSQL, secrets, migration behavior, logs, backups, staging smoke tests, and rollback. Clearly mark any legacy Vercel adapter as non-production.

#### F-14. Test inventory is larger than the automated suite

**Evidence:** many scripts exist under `scripts/`, but `npm test` runs only its configured chain; CI runs the `predeploy:copilot` chain and selected auth boundary tests. A previous full test run stopped at the deletion lifecycle HTTP 401.

**Acceptance criteria:** classify tests as unit/integration/E2E/diagnostic; isolate database state and credentials; add reliable, deterministic high-value security and core journey tests to CI; do not indiscriminately run diagnostic scripts that may access external services or mutate configured data.

#### F-15. Main has no required branch protection

**Evidence:** GitHub branch metadata reports `protected: false` and required checks disabled.

**Acceptance criteria:** after CI is stable, require the core CI checks and review for production-affecting changes. Avoid enabling a check that is known to fail until its baseline is understood and repaired.

#### F-16. Route and API contracts need a single map

**Evidence:** `server/index.ts` mounts many route groups, while front-end pages use a mix of `API_BASE`, direct `/api` URLs, service helpers, and local mock services. The document extraction router is separately mounted on `/api/documents` from the authenticated document CRUD router.

**Acceptance criteria:** inventory each frontend API call, exact Render route, HTTP method, auth/role, ownership rule, request/response schema, database source, and tests. Add contract tests for core routes rather than relying on string searches alone.

## 5. Core user-journey acceptance matrix

| Journey | Must prove before calling it complete |
|---|---|
| Signup and verification | New user persists in PostgreSQL; no usable app session before verification; duplicate email behavior is safe; email failure is visible/recoverable |
| Login and role access | Valid user can sign in; unverified/disabled/wrong-role users are rejected; client identity headers cannot impersonate another user |
| Teacher creates assignment | Teacher can only select their own class; content and answer keys persist; publishing changes server state |
| Student completes assignment | Student sees only published assignments in enrolled classes; answers persist; submission identity comes from auth, not request body |
| Teacher grades/reviews | Only owning teacher can read submissions/grade; score/feedback persist; AI failure does not fabricate a grade |
| Parent links child | Valid server-verified relationship required; only linked children and their permitted progress are visible |
| Copilot | Conversations persist for the authenticated owner; role/class context is server-validated; provider failure is clear and does not return fabricated content |
| Library and documents | Real uploads are authenticated and size-limited; content has explicit owner/class scope; user cannot fetch another user's material |
| Calendar and notifications | All operations are scoped to authenticated user; stale or foreign IDs are rejected |
| Render restart | Health check reflects PostgreSQL readiness; persisted data survives restart; no SQLite fallback silently accepts production writes |

## 6. Recommended order of work

1. Finish this audit and confirm the priority findings with targeted tests.
2. Resolve security and data-boundary blockers in small PRs (submission endpoints, PDF upload, OAuth, Turnstile, production DB, error redaction).
3. Fix route gaps and remove fake-success behavior from practice generation and parent linking.
4. Deliver one vertical slice: teacher creates/publishes an assignment → student submits → teacher reviews/grades → student sees feedback.
5. Add curated CI tests for that slice and all authorization boundaries.
6. Improve design consistency, mobile, accessibility, and secondary features after the core journey is reliable.
7. Verify staging and Render production readiness. Deploy only after explicit approval and successful gates.

## 7. Scope and limitations

This audit was performed by reading the current `main` source and GitHub workflow metadata. It did not execute the app, run a live penetration test, inspect the live Render dashboard, verify production secrets, or prove live database behavior. Findings that depend on runtime configuration are marked for verification. No application code or production configuration was changed as part of the audit.
