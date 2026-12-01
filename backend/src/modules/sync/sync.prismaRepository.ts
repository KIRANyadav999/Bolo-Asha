import { Prisma, type PrismaClient } from '@prisma/client';
import { writeAudit, toJson } from '../audit/audit.service';
import { ENTITY_REGISTRY, PULL_ORDER } from './sync.registry';
import type { EntityRecord, SyncRepository, SyncTx } from './sync.repository';
import type { Change, EntityType, OpResult } from './sync.schema';

type Delegate = {
  findUnique(args: any): Promise<any>;
  create(args: any): Promise<any>;
  updateMany(args: any): Promise<{ count: number }>;
  findMany(args: any): Promise<any[]>;
};
const delegate = (c: Prisma.TransactionClient | PrismaClient, type: EntityType): Delegate =>
  (c as any)[ENTITY_REGISTRY[type].model] as Delegate;

class PrismaSyncTx implements SyncTx {
  constructor(private readonly tx: Prisma.TransactionClient) {}
  async getProcessed(opId: string) {
    const row = await this.tx.processedOperation.findUnique({ where: { opId } });
    return row ? { workerId: row.workerId, result: row.result as unknown as OpResult } : null;
  }
  async saveProcessed(opId: string, workerId: string, result: OpResult) {
    await this.tx.processedOperation.create({ data: { opId, workerId, result: toJson(result) } });
  }
  find(type: EntityType, id: string) {
    return delegate(this.tx, type).findUnique({ where: { id } }) as Promise<EntityRecord | null>;
  }
  create(type: EntityType, data: Record<string, unknown>) {
    return delegate(this.tx, type).create({ data }) as Promise<EntityRecord>;
  }
  async updateIfVersion(type: EntityType, id: string, expectedVersion: number, data: Record<string, unknown>) {
    const d = delegate(this.tx, type);
    const { count } = await d.updateMany({ where: { id, version: expectedVersion }, data });
    return count === 0 ? null : ((await d.findUnique({ where: { id } })) as EntityRecord);
  }
  async patientOwner(patientId: string) {
    const p = await this.tx.patient.findUnique({ where: { id: patientId }, select: { workerId: true } });
    return p?.workerId ?? null;
  }
  async visitOwner(visitId: string) {
    const v = await this.tx.visit.findUnique({ where: { id: visitId }, select: { patient: { select: { workerId: true } } } });
    return v?.patient.workerId ?? null;
  }
  audit(entry: Parameters<SyncTx['audit']>[0]) {
    return writeAudit(this.tx, entry);
  }
}

export class PrismaSyncRepository implements SyncRepository {
  constructor(private readonly prisma: PrismaClient) {}

  transaction<T>(fn: (tx: SyncTx) => Promise<T>): Promise<T> {
    return this.prisma.$transaction((tx) => fn(new PrismaSyncTx(tx)));
  }

  async changesSince(workerId: string | null, since: Date | null): Promise<Change[]> {
    const changes: Change[] = [];
    for (const type of PULL_ORDER) {
      const owner = ENTITY_REGISTRY[type].owner;
      const scope =
        workerId === null
          ? {}
          : owner === 'self'
            ? { workerId }
            : owner === 'patient'
              ? { patient: { workerId } }
              : { visit: { patient: { workerId } } };
      const rows = await delegate(this.prisma, type).findMany({
        where: { ...scope, ...(since ? { updatedAt: { gte: since } } : {}) },
        orderBy: { updatedAt: 'asc' },
      });
      for (const r of rows) {
        changes.push({
          entityType: type,
          entityId: r.id,
          version: r.version,
          updatedAt: r.updatedAt.toISOString(),
          deleted: r.deletedAt !== null,
          payload: toJson(r),
        });
      }
    }
    return changes;
  }
}
