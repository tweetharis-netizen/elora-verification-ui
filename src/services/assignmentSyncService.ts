/**
 * src/services/assignmentSyncService.ts
 *
 * Multi-tab synchronization and freshness broadcaster for assignments.
 * Alerts other open browser tabs when an assignment has been saved with a newer
 * revision, preventing silent draft overwrites and enabling proactive conflict notices.
 */

export interface AssignmentSyncEvent {
  type: 'ASSIGNMENT_SAVED' | 'ASSIGNMENT_DELETED';
  id: string;
  ids?: string[];
  revision?: number;
  timestamp: number;
}

type SyncCallback = (event: AssignmentSyncEvent) => void;

class AssignmentSyncService {
  private channel: BroadcastChannel | null = null;
  private listeners: Set<SyncCallback> = new Set();
  private storageKey = 'elora_assignment_sync_event';

  constructor() {
    this.initChannel();
    this.initStorageListener();
  }

  private initChannel() {
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        this.channel = new BroadcastChannel('elora_assignment_sync');
        this.channel.onmessage = (event: MessageEvent<AssignmentSyncEvent>) => {
          if (event?.data?.type === 'ASSIGNMENT_SAVED' || event?.data?.type === 'ASSIGNMENT_DELETED') {
            this.notifyListeners(event.data);
          }
        };
      } catch (e) {
        console.warn('[assignmentSyncService] BroadcastChannel unavailable, falling back to storage events:', e);
      }
    }
  }

  private initStorageListener() {
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (event: StorageEvent) => {
        if (event.key === this.storageKey && event.newValue) {
          try {
            const data = JSON.parse(event.newValue) as AssignmentSyncEvent;
            if (data?.type === 'ASSIGNMENT_SAVED' || data?.type === 'ASSIGNMENT_DELETED') {
              this.notifyListeners(data);
            }
          } catch {
            // Ignore malformed storage sync event
          }
        }
      });
    }
  }

  private notifyListeners(event: AssignmentSyncEvent) {
    this.listeners.forEach((callback) => {
      try {
        callback(event);
      } catch (e) {
        console.error('[assignmentSyncService] Listener callback error:', e);
      }
    });
  }

  /**
   * Broadcasts that an assignment has been saved with a new revision.
   */
  public broadcastAssignmentSaved(id: string, revision: number): void {
    const event: AssignmentSyncEvent = {
      type: 'ASSIGNMENT_SAVED',
      id,
      revision,
      timestamp: Date.now(),
    };

    // 1. Broadcast via BroadcastChannel
    if (this.channel) {
      try {
        this.channel.postMessage(event);
      } catch (e) {
        console.warn('[assignmentSyncService] BroadcastChannel postMessage failed:', e);
      }
    }

    // 2. Storage event fallback (fires in other tabs)
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(this.storageKey, JSON.stringify(event));
      } catch {
        // Ignore quota/security error
      }
    }

    // 3. Trigger same-tab listeners
    this.notifyListeners(event);
  }

  /**
   * Broadcasts that an assignment (or group of assignments) has been deleted.
   */
  public broadcastAssignmentDeleted(idOrIds: string | string[]): void {
    const ids = Array.isArray(idOrIds) ? idOrIds : [idOrIds];
    const primaryId = ids[0] || '';
    const event: AssignmentSyncEvent = {
      type: 'ASSIGNMENT_DELETED',
      id: primaryId,
      ids,
      timestamp: Date.now(),
    };

    // 1. Broadcast via BroadcastChannel
    if (this.channel) {
      try {
        this.channel.postMessage(event);
      } catch (e) {
        console.warn('[assignmentSyncService] BroadcastChannel postMessage failed:', e);
      }
    }

    // 2. Storage event fallback (fires in other tabs)
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(this.storageKey, JSON.stringify(event));
      } catch {
        // Ignore quota/security error
      }
    }

    // 3. Trigger same-tab listeners
    this.notifyListeners(event);
  }

  /**
   * Subscribes to assignment update events across tabs.
   * Returns an unsubscribe cleanup function.
   */
  public subscribe(callback: SyncCallback): () => void {
    this.listeners.add(callback);
    return () => {
      this.listeners.delete(callback);
    };
  }
}

export const assignmentSyncService = new AssignmentSyncService();
