/**
 * Persistent sync queue (SQLite table `sync_queue`). One row per pending operation.
 * The row id is the idempotency key (opId) sent to the server, so retries after a crash or
 * a lost response cannot create duplicates.
 */
import type { Db } from '@/core/db/types';
import type { SyncEntityType, SyncQueueItem, SyncState } from '@/domain/types';
import { newId } from '@/core/security/crypto';
import { nowISO } from '@/core/utils/dates';

interface Row {
  id: string;
  entity_type: SyncEntityType;
  entity_id: string;
  operation: 'upsert' | 'delete';
  state: SyncState;
  attempts: number;
  next_attempt_at: string;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

const map = (r: Row): SyncQueueItem => ({
  id: r.id,
  entityType: r.entity_type,
  entityId: r.entity_id,
  operation: r.operation,
  state: r.state,
  attempts: r.attempts,
  nextAttemptAt: r.next_attempt_at,
  lastError: r.last_error,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

/** Parents must be pushed before children (server rejects orphans with PARENT_NOT_FOUND). */
export const ENTITY_PUSH_ORDER: Record<SyncEntityType, number> = {
  patient: 0,
  pregnancy_record: 1,
  visit: 2,
  vital: 3,
  symptom: 3,
  follow_up: 4,
  alert: 4,
  audio_upload: 9,
};

/** Interface so the SyncEngine can be unit tested with an in-memory store. */
export interface SyncQueueStore {
  enqueue(entityType: SyncEntityType, entityId: string, operation?: 'upsert' | 'delete'): Promise<void>;
  due(now: string, limit: number): Promise<SyncQueueItem[]>;
  markState(id: string, state: SyncState, patch?: { attempts?: number; nextAttemptAt?: string; lastError?: string | null }): Promise<void>;
  remove(id: string): Promise<void>;
  resetInterrupted(): Promise<number>;
  counts(): Promise<Record<SyncState, number>>;
  list(limit: number): Promise<SyncQueueItem[]>;
}

export class SqliteSyncQueueStore implements SyncQueueStore {
  constructor(private readonly db: Db) {}

  /**
   * Adds an operation unless an identical one is already waiting (coalescing keeps the queue
   * small; the payload is always read fresh from the entity table at push time).
   */
  async enqueue(entityType: SyncEntityType, entityId: string, operation: 'upsert' | 'delete' = 'upsert') {
    const existing = await this.db.getFirstAsync<{ id: string }>(
      `SELECT id FROM sync_queue WHERE entity_type = ? AND entity_id = ? AND operation = ? AND state IN ('PENDING_UPLOAD','FAILED')`,
      [entityType, entityId, operation],
    );
    const now = nowISO();
    if (existing) {
      await this.db.runAsync(`UPDATE sync_queue SET next_attempt_at = ?, updated_at = ? WHERE id = ?`, [now, now, existing.id]);
      return;
    }
    await this.db.runAsync(
      `INSERT INTO sync_queue (id, entity_type, entity_id, operation, state, attempts, next_attempt_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'PENDING_UPLOAD', 0, ?, ?, ?)`,
      [newId(), entityType, entityId, operation, now, now, now],
    );
  }

  async due(now: string, limit: number) {
    const rows = await this.db.getAllAsync<Row>(
      `SELECT * FROM sync_queue WHERE state IN ('PENDING_UPLOAD','FAILED') AND next_attempt_at <= ? ORDER BY created_at LIMIT ?`,
      [now, limit],
    );
    return rows.map(map).sort((a, b) => ENTITY_PUSH_ORDER[a.entityType] - ENTITY_PUSH_ORDER[b.entityType]);
  }

  async markState(id: string, state: SyncState, patch: { attempts?: number; nextAttemptAt?: string; lastError?: string | null } = {}) {
    await this.db.runAsync(
      `UPDATE sync_queue SET state = ?, attempts = COALESCE(?, attempts), next_attempt_at = COALESCE(?, next_attempt_at),
       last_error = ?, updated_at = ? WHERE id = ?`,
      [state, patch.attempts ?? null, patch.nextAttemptAt ?? null, patch.lastError ?? null, nowISO(), id],
    );
  }

  async remove(id: string) {
    await this.db.runAsync('DELETE FROM sync_queue WHERE id = ?', [id]);
  }

  /** Items left in UPLOADING when the app was killed go back to the queue (same opId → idempotent). */
  async resetInterrupted() {
    const r = await this.db.runAsync(`UPDATE sync_queue SET state = 'PENDING_UPLOAD' WHERE state = 'UPLOADING'`, []);
    return r.changes;
  }

  async counts() {
    const rows = await this.db.getAllAsync<{ state: SyncState; n: number }>('SELECT state, COUNT(*) AS n FROM sync_queue GROUP BY state', []);
    const out = { LOCAL_ONLY: 0, PENDING_UPLOAD: 0, UPLOADING: 0, UPLOADED: 0, PROCESSING: 0, SYNCED: 0, FAILED: 0, NEEDS_REVIEW: 0 } as Record<SyncState, number>;
    rows.forEach((r) => (out[r.state] = r.n));
    return out;
  }

  async list(limit: number) {
    const rows = await this.db.getAllAsync<Row>('SELECT * FROM sync_queue ORDER BY created_at DESC LIMIT ?', [limit]);
    return rows.map(map);
  }
}
