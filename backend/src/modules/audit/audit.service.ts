import type { Prisma } from '@prisma/client';

export interface AuditEntry {
  actorWorkerId: string;
  entityType: string;
  entityId: string;
  action: 'create' | 'update' | 'delete' | 'sync_upsert' | 'sync_delete';
  before?: unknown;
  after?: unknown;
  requestId?: string;
}

/** JSON-safe clone (Dates -> ISO strings). */
export const toJson = (v: unknown) => (v == null ? undefined : JSON.parse(JSON.stringify(v)));

export async function writeAudit(tx: Prisma.TransactionClient, entry: AuditEntry): Promise<void> {
  await tx.auditLog.create({
    data: {
      actorWorkerId: entry.actorWorkerId,
      entityType: entry.entityType,
      entityId: entry.entityId,
      action: entry.action,
      before: toJson(entry.before),
      after: toJson(entry.after),
      requestId: entry.requestId,
    },
  });
}
