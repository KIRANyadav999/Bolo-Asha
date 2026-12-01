import type { AuditEntry } from '../audit/audit.service';
import type { Change, EntityType, OpResult } from './sync.schema';

export type EntityRecord = Record<string, unknown> & { id: string; version: number; deletedAt: Date | string | null };

export interface StoredOperation {
  workerId: string;
  result: OpResult;
}

/** Operations available inside one sync transaction. */
export interface SyncTx {
  getProcessed(opId: string): Promise<StoredOperation | null>;
  saveProcessed(opId: string, workerId: string, result: OpResult): Promise<void>;
  find(type: EntityType, id: string): Promise<EntityRecord | null>;
  create(type: EntityType, data: Record<string, unknown>): Promise<EntityRecord>;
  /** Atomically update only if the current version equals expectedVersion; returns null otherwise. */
  updateIfVersion(type: EntityType, id: string, expectedVersion: number, data: Record<string, unknown>): Promise<EntityRecord | null>;
  /** workerId owning the patient, or null if the patient doesn't exist */
  patientOwner(patientId: string): Promise<string | null>;
  /** workerId owning the visit's patient, or null if the visit doesn't exist */
  visitOwner(visitId: string): Promise<string | null>;
  audit(entry: AuditEntry): Promise<void>;
}

export interface SyncRepository {
  transaction<T>(fn: (tx: SyncTx) => Promise<T>): Promise<T>;
  /** Records updated at/after `since` (all if null), restricted to workerId's patients unless workerId is null. */
  changesSince(workerId: string | null, since: Date | null): Promise<Change[]>;
}
