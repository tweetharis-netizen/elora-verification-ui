/**
 * src/services/assignmentDraftService.ts
 *
 * Local draft persistence and recovery system for assignments.
 * Protects against:
 * 1. Accidental browser refresh or crash during editing
 * 2. Failed backend publish/save retaining all user modifications
 * 3. Multi-tab conflict detection via timestamps
 * 4. Stale or corrupted drafts (automated TTL expiry & schema validation)
 */

import { safeStorage } from '../utils/safeStorage';
import type { GeneratedQuestion } from './assignmentGenerator';
import type { AssignmentMode } from '../types/assignmentTypes';

export interface AssignmentDraft {
  version: number;
  draftId: string;
  assignmentId?: string | null;
  baseRevision?: number;
  userId: string | null;
  targetClassId: string | null;
  className: string;
  subjectName: string;
  topic: string;
  title: string;
  description: string;
  questions: GeneratedQuestion[];
  artifactHtml: string | null;
  assignmentMode: AssignmentMode;
  rewardXp?: number;
  rewardBadge?: string;
  updatedAt: number; // UTC Epoch timestamp in ms
}

const DRAFT_PREFIX = 'elora_assignment_draft_';
const MAX_DRAFT_AGE_MS = 48 * 60 * 60 * 1000; // 48 hours

function buildDraftKey(params: {
  userId?: string | null;
  classId?: string | null;
  topic?: string | null;
}): string {
  const safeUser = (params.userId || 'anon').trim().toLowerCase();
  const safeClass = (params.classId || 'general').trim().toLowerCase();
  const safeTopic = (params.topic || 'default').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_').slice(0, 40);
  return `${DRAFT_PREFIX}${safeUser}_${safeClass}_${safeTopic}`;
}

export const assignmentDraftService = {
  /**
   * Saves or updates an assignment draft in local storage.
   * Debounced callers should use this to safely stage modifications.
   */
  saveDraft(draft: Omit<AssignmentDraft, 'version' | 'updatedAt'> & { updatedAt?: number }): boolean {
    try {
      const fullDraft: AssignmentDraft = {
        ...draft,
        version: 1,
        updatedAt: draft.updatedAt || Date.now(),
      };

      const key = buildDraftKey({
        userId: fullDraft.userId,
        classId: fullDraft.targetClassId,
        topic: fullDraft.topic,
      });

      return safeStorage.setJson(key, fullDraft);
    } catch (e) {
      console.warn('[assignmentDraftService] Failed to save draft:', e);
      return false;
    }
  },

  /**
   * Loads an assignment draft if it exists, is unexpired, and has valid content.
   */
  loadDraft(params: {
    userId?: string | null;
    classId?: string | null;
    topic?: string | null;
  }): AssignmentDraft | null {
    try {
      const key = buildDraftKey(params);
      const draft = safeStorage.getJson<AssignmentDraft | null>(key, null);

      if (!draft || typeof draft !== 'object') {
        return null;
      }

      // Check draft expiration
      if (typeof draft.updatedAt === 'number') {
        const age = Date.now() - draft.updatedAt;
        if (age > MAX_DRAFT_AGE_MS) {
          console.info('[assignmentDraftService] Discarding expired draft (age > 48h):', key);
          this.clearDraft(params);
          return null;
        }
      }

      // Validate draft has useful content
      const hasQuestions = Array.isArray(draft.questions) && draft.questions.length > 0;
      const hasArtifact = typeof draft.artifactHtml === 'string' && draft.artifactHtml.trim().length > 0;
      const hasTitle = typeof draft.title === 'string' && draft.title.trim().length > 0;

      if (!hasQuestions && !hasArtifact && !hasTitle) {
        return null;
      }

      return draft;
    } catch (e) {
      console.warn('[assignmentDraftService] Failed to load draft:', e);
      return null;
    }
  },

  /**
   * Clears a local draft upon confirmed successful backend save.
   */
  clearDraft(params: {
    userId?: string | null;
    classId?: string | null;
    topic?: string | null;
  }): void {
    try {
      const key = buildDraftKey(params);
      safeStorage.removeItem(key);
    } catch (e) {
      console.warn('[assignmentDraftService] Failed to clear draft:', e);
    }
  },

  /**
   * Checks whether a draft is fresher than a given server/initial timestamp.
   */
  isDraftFresher(draft: AssignmentDraft, serverTimestamp?: number | string | null): boolean {
    if (!serverTimestamp) return true;
    const serverTime = typeof serverTimestamp === 'string' ? new Date(serverTimestamp).getTime() : serverTimestamp;
    if (isNaN(serverTime)) return true;
    return draft.updatedAt > serverTime;
  },

  /**
   * Compares the draft's base revision against the latest server revision.
   * Returns true if the server revision has advanced beyond the draft's baseRevision.
   */
  isDraftRevisionStale(draft: AssignmentDraft, currentServerRevision?: number | null): boolean {
    if (typeof draft.baseRevision === 'number' && typeof currentServerRevision === 'number') {
      return currentServerRevision > draft.baseRevision;
    }
    return false;
  },

  /**
   * Purges all local storage drafts associated with a specific assignment ID.
   * Scans all keys starting with DRAFT_PREFIX and matches on draft content
   * (draft.assignmentId or draft.draftId), NOT on key format — the real key
   * format encodes userId/classId/topic, never the assignment UUID directly.
   */
  clearDraftsForAssignment(assignmentId: string): void {
    if (!assignmentId || typeof localStorage === 'undefined') return;
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key) continue;
        if (!key.startsWith(DRAFT_PREFIX) && !key.startsWith('elora_temp_')) continue;
        const draft = safeStorage.getJson<any>(key, null);
        if (
          draft &&
          (
            draft.assignmentId === assignmentId ||
            draft.draftId === assignmentId ||
            draft.id === assignmentId
          )
        ) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach(k => safeStorage.removeItem(k));
    } catch (e) {
      console.warn('[assignmentDraftService] Error clearing drafts for assignment:', assignmentId, e);
    }
  },

  /**
   * Purges all local storage drafts associated with an array of assignment IDs.
   */
  clearDraftsForAssignments(assignmentIds: string[]): void {
    if (!Array.isArray(assignmentIds) || assignmentIds.length === 0 || typeof localStorage === 'undefined') return;
    const targetSet = new Set(assignmentIds.filter(Boolean));
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && (key.startsWith(DRAFT_PREFIX) || key.startsWith('elora_temp_'))) {
          const directId = key.slice(DRAFT_PREFIX.length);
          if (targetSet.has(directId) || targetSet.has(key)) {
            keysToRemove.push(key);
            continue;
          }
          const draft = safeStorage.getJson<any>(key, null);
          if (draft && (targetSet.has(draft.assignmentId) || targetSet.has(draft.draftId) || targetSet.has(draft.id))) {
            keysToRemove.push(key);
          }
        }
      }
      keysToRemove.forEach(k => safeStorage.removeItem(k));
    } catch (e) {
      console.warn('[assignmentDraftService] Error clearing drafts for assignments:', assignmentIds, e);
    }
  },

  /**
   * Nullifies the assignmentId field in any stored draft that references the given
   * (now-deleted) assignment ID. Preserves all other draft content so the teacher
   * does not lose their work — they just won't accidentally PATCH a deleted record.
   */
  clearAssignmentId(deletedAssignmentId: string): void {
    if (!deletedAssignmentId || typeof localStorage === 'undefined') return;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key || !key.startsWith(DRAFT_PREFIX)) continue;
        const draft = safeStorage.getJson<any>(key, null);
        if (draft && draft.assignmentId === deletedAssignmentId) {
          safeStorage.setJson(key, { ...draft, assignmentId: null });
        }
      }
    } catch (e) {
      console.warn('[assignmentDraftService] Error clearing stale assignmentId from drafts:', e);
    }
  },
};


