import type { Logger } from 'pino';
import { formatZodIssues } from '../../middleware/validate';
import { canSeeAll, type AuthContext } from '../../types';
import { toJson } from '../audit/audit.service';
import { ENTITY_REGISTRY, SERVER_MANAGED_FIELDS } from './sync.registry';
import type { EntityRecord, SyncRepository, SyncTx } from './sync.repository';
import type { Change, OpResult, SyncOperation } from './sync.schema';

const rejected = (opId: string, code: string, message: string, details?: unknown): OpResult => ({
  opId,
  status: 'rejected',
  error: { code, message, ...(details !== undefined ? { details } : {}) },
});

const conflict = (opId: string, current: EntityRecord | null): OpResult => ({
  opId,
  status: 'conflict',
  serverVersion: current?.version,
  serverRecord: toJson(current) ?? null,
  error: { code: 'VERSION_CONFLICT', message: 'Server has a newer version; record was not overwritten' },
});

export class SyncService {
  constructor(
    private readonly repo: SyncRepository,
    private readonly logger?: Logger,
  ) {}

  /** Returns an error message if the actor may not touch this record, else null. */
  private async ownershipError(tx: SyncTx, actor: AuthContext, op: SyncOperation, rec: Record<string, unknown>): Promise<string | null> {
    const def = ENTITY_REGISTRY[op.entityType];
    const all = canSeeAll(actor.role);
    const mine = (owner: string | null) => all || owner === actor.workerId;

    if (def.owner === 'self') {
      return mine(rec.workerId as string) ? null : 'Patient belongs to another worker';
    }
    if (def.owner === 'patient') {
      const owner = await tx.patientOwner(rec.patientId as string);
      if (owner === null) return 'PARENT_NOT_FOUND';
      if (!mine(owner)) return 'Patient belongs to another worker';
      if (op.entityType === 'visit' && !all && rec.workerId !== actor.workerId) return 'Visit workerId must be the authenticated worker';
      if (rec.visitId && op.entityType !== 'visit') {
        const vOwner = await tx.visitOwner(rec.visitId as string);
        if (vOwner === null) return 'PARENT_NOT_FOUND';
        if (!mine(vOwner)) return 'Visit belongs to another worker';
      }
      return null;
    }
    const owner = await tx.visitOwner(rec.visitId as string);
    if (owner === null) return 'PARENT_NOT_FOUND';
    return mine(owner) ? null : 'Visit belongs to another worker';
  }

  private async check(tx: SyncTx, actor: AuthContext, op: SyncOperation, rec: Record<string, unknown>): Promise<OpResult | null> {
    const err = await this.ownershipError(tx, actor, op, rec);
    if (err === null) return null;
    if (err === 'PARENT_NOT_FOUND') {
      return rejected(op.opId, 'PARENT_NOT_FOUND', 'Referenced patient/visit does not exist on the server (push parents first)');
    }
    return rejected(op.opId, 'FORBIDDEN', err);
  }

  private async applyOp(tx: SyncTx, actor: AuthContext, op: SyncOperation, requestId?: string): Promise<OpResult> {
    const stored = await tx.getProcessed(op.opId);
    if (stored) {
      if (stored.workerId !== actor.workerId) return rejected(op.opId, 'OP_ID_REUSED', 'opId was already used by another worker');
      return { ...stored.result, opId: op.opId, status: 'duplicate' };
    }

    const def = ENTITY_REGISTRY[op.entityType];
    const existing = await tx.find(op.entityType, op.entityId);

    const finish = async (record: EntityRecord, action: 'sync_upsert' | 'sync_delete'): Promise<OpResult> => {
      const result: OpResult = { opId: op.opId, status: 'applied', serverVersion: record.version, serverRecord: toJson(record) };
      await tx.audit({
        actorWorkerId: actor.workerId,
        entityType: op.entityType,
        entityId: op.entityId,
        action,
        before: existing ?? undefined,
        after: record,
        requestId,
      });
      await tx.saveProcessed(op.opId, actor.workerId, result);
      return result;
    };

    if (op.operation === 'delete') {
      if (!existing) return rejected(op.opId, 'NOT_FOUND', 'Record does not exist on the server');
      const denied = await this.check(tx, actor, op, existing);
      if (denied) return denied;
      if (op.baseVersion === null || op.baseVersion !== existing.version) return conflict(op.opId, existing);
      const updated = await tx.updateIfVersion(op.entityType, op.entityId, op.baseVersion, {
        deletedAt: new Date(),
        version: op.baseVersion + 1,
      });
      if (!updated) return conflict(op.opId, await tx.find(op.entityType, op.entityId));
      return finish(updated, 'sync_delete');
    }

    // upsert
    const raw = { ...op.payload };
    for (const k of SERVER_MANAGED_FIELDS) delete raw[k];
    const parsed = def.schema.safeParse(raw);
    if (!parsed.success) {
      return rejected(op.opId, 'VALIDATION_ERROR', `Invalid ${op.entityType} payload`, formatZodIssues(parsed.error));
    }
    const data: Record<string, unknown> = { ...parsed.data };
    for (const k of def.nullable) if (data[k] === undefined) data[k] = null;
    if (op.entityType === 'patient' || op.entityType === 'visit') {
      data.workerId ??= (existing?.workerId as string | undefined) ?? actor.workerId;
    }

    if (existing) {
      const deniedExisting = await this.check(tx, actor, op, existing);
      if (deniedExisting) return deniedExisting;
    }
    const denied = await this.check(tx, actor, op, data);
    if (denied) return denied;

    if (!existing) {
      const created = await tx.create(op.entityType, { ...data, id: op.entityId, version: 1, createdByWorkerId: actor.workerId });
      return finish(created, 'sync_upsert');
    }
    if (op.baseVersion === null || op.baseVersion !== existing.version) return conflict(op.opId, existing);
    const updated = await tx.updateIfVersion(op.entityType, op.entityId, op.baseVersion, {
      ...data,
      deletedAt: null,
      version: op.baseVersion + 1,
    });
    if (!updated) return conflict(op.opId, await tx.find(op.entityType, op.entityId));
    return finish(updated, 'sync_upsert');
  }

  /** Each operation runs in its own transaction, in order, so later ops can reference earlier ones. */
  async push(actor: AuthContext, operations: SyncOperation[], requestId?: string): Promise<OpResult[]> {
    const results: OpResult[] = [];
    for (const op of operations) {
      try {
        results.push(await this.repo.transaction((tx) => this.applyOp(tx, actor, op, requestId)));
      } catch (err: any) {
        this.logger?.warn({ opId: op.opId, entityType: op.entityType, err: { name: err?.name, code: err?.code } }, 'sync op failed');
        results.push(rejected(op.opId, 'PERSISTENCE_ERROR', 'The server could not store this operation (e.g. invalid reference); not applied'));
      }
    }
    return results;
  }

  async pull(actor: AuthContext, since: Date | null): Promise<{ changes: Change[]; serverTime: string }> {
    const serverTime = new Date().toISOString(); // captured before querying; use as next `since`
    const changes = await this.repo.changesSince(canSeeAll(actor.role) ? null : actor.workerId, since);
    return { changes, serverTime };
  }
}
