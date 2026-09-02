# Assignment Data Integrity

This document outlines the data integrity architecture, optimistic concurrency control (OCC) algorithm, authorization source of truth, and draft lifecycle guarantees for assignment persistence.

---

## Core Invariants

1. **Failed save never destroys local work**: If a network error, HTTP 409 Conflict, HTTP 403 Forbidden, or server error occurs during save, the in-memory state and localStorage drafts remain untouched.
2. **Stale revisions cannot overwrite newer server versions**: Every mutation requires `expectedRevision`. The database rejects any update where the client's expected revision does not match the server's current stored revision.
3. **Assignment ownership is determined server-side**: Authorization is derived strictly from the authenticated server-side session identity (`req.user.id`). Any client-supplied `teacher_id` or `teacherId` in request bodies, query parameters, or client state is ignored for authorization and ownership decisions.
4. **Superseded AI generation sessions cannot mutate current editor state**: Active generation streams are guarded by monotonic session IDs and `AbortController` signals; stale chunks from aborted or superseded generations are rejected before updating state.
5. **Drafts are cleared only after confirmed persistence**: Local storage drafts are cleared strictly upon receiving an HTTP 200/201 confirmation from the backend.
6. **Question IDs remain stable across AI refinement**: Question identity (`id`) is preserved across manual edits and partial AI enhancements using stable identifier normalization.

---

## Save Lifecycle

```
EDITING
  ↓
LOCAL DRAFT AUTOSAVE
  ↓
SAVE REQUEST
  ↓
ATOMIC CONDITIONAL UPDATE
  ├── 200 SUCCESS → revision++ → clear draft
  ├── 409 CONFLICT → preserve draft → conflict UI
  ├── NETWORK ERROR → preserve draft
  ├── 403 FORBIDDEN → preserve draft
  └── ABORT → preserve state
```

---

## OCC Algorithm

The optimistic concurrency control mechanism guarantees atomic updates without distributed locks:

```
client baseRevision
        ↓
PUT expectedRevision
        ↓
UPDATE assignments
SET ..., revision = COALESCE(revision, 1) + 1, updated_at = CURRENT_TIMESTAMP
WHERE id = :id 
  AND teacher_id = :authenticated_user_id 
  AND (revision = :expectedRevision OR (revision IS NULL AND :expectedRevision = 1))
        ↓
[changes === 1] ──→ success (200 OK, revision = baseRevision + 1)
[changes === 0] ──→ conflict / auth check ──→ HTTP 409 CONFLICT (returns currentServerRevision)
```

1. **Client Read**: Client loads assignment with `revision: N`.
2. **Client Update**: Client submits `PUT /api/assignments/:id` with `expectedRevision: N`.
3. **Server Mutation**: Server executes an atomic conditional update query matching `WHERE id = ? AND teacher_id = ? AND revision = ?`.
4. **Outcome**:
   - If the row matched, the revision atomically increments to `N + 1`, and the response returns the updated assignment and revision.
   - If the row did not match due to a revision mismatch, the server returns `HTTP 409 Conflict` containing `currentServerRevision`.
   - If the row did not match due to an ownership mismatch, the server returns `HTTP 403 Forbidden`.

---

## AI Generation Safety

- **AbortController Cancellation**: In-flight generation HTTP connections and streams are immediately cancelled via `AbortController.abort()` when a new prompt or cancellation is triggered.
- **Monotonic Session IDs**: Each generation cycle increments an active session ID counter. Async response handlers check `sessionId === activeSessionId` before modifying state.
- **Stale Response Rejection**: Out-of-order or delayed streaming chunks arriving from superseded sessions are silently discarded.
- **Non-Destructive Question Merging**: Partial updates merge fields while strictly preserving existing question IDs, intact options, and rubric criteria unless explicitly updated or cleared.

---

## Known Limitations

- **Document-Level Conflicts**: OCC operates at the whole-document level. Concurrent modifications to disjoint questions in the same assignment produce a document-level 409 conflict.
- **No Automatic Three-Way Merge**: The system does not execute automated semantic three-way merges between concurrent drafts; conflict resolution requires explicit user resolution (reload server version, fork draft, or overwrite).
- **Cross-Device Conflict Detection at Save Time**: Multi-tab synchronization across the same browser instance coordinates via `BroadcastChannel` and `storage` events, but cross-device conflicts are detected at save time via OCC HTTP 409 rather than real-time WebSocket pushing.
- **BroadcastChannel Boundary**: `BroadcastChannel` messaging is scoped to same-origin browser contexts and does not cross separate browser profiles or devices.
