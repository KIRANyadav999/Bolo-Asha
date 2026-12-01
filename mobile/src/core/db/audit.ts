import type { Db } from './types';
import type { AuditEntry } from '@/domain/types';
import { newId } from '@/core/security/crypto';
import { nowISO } from '@/core/utils/dates';

/** Append-only local audit trail. Rows are never updated or deleted by the app. */
export async function writeAudit(
  db: Db,
  entry: Omit<AuditEntry, 'id' | 'createdAt' | 'before' | 'after'> & { before?: unknown; after?: unknown },
): Promise<void> {
  await db.runAsync(
    `INSERT INTO audit_log (id, entity_type, entity_id, action, actor_worker_id, before_json, after_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      newId(),
      entry.entityType,
      entry.entityId,
      entry.action,
      entry.actorWorkerId,
      entry.before === undefined ? null : JSON.stringify(entry.before),
      entry.after === undefined ? null : JSON.stringify(entry.after),
      nowISO(),
    ],
  );
}

export async function listAudit(db: Db, entityType: string, entityId: string) {
  return db.getAllAsync<{ action: string; created_at: string; actor_worker_id: string | null }>(
    'SELECT action, created_at, actor_worker_id FROM audit_log WHERE entity_type = ? AND entity_id = ? ORDER BY created_at DESC',
    [entityType, entityId],
  );
}
