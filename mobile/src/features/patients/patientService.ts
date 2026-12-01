/**
 * Patient business logic: validation (Zod), persistence, audit trail and sync queueing.
 * UI components call this service; they never touch SQL.
 */
import type { Db } from '@/core/db/types';
import type { Patient, PregnancyRecord } from '@/domain/types';
import { PatientInputSchema, PregnancyInputSchema, type PatientInput, type PregnancyInput } from '@/domain/schemas';
import { writeAudit } from '@/core/db/audit';
import { newId } from '@/core/security/crypto';
import { nowISO } from '@/core/utils/dates';
import { SqliteSyncQueueStore } from '@/features/sync/syncQueueRepository';
import { PatientRepository, PregnancyRepository } from './patientRepository';
import { ZodError } from 'zod';

export class ValidationError extends Error {
  constructor(public readonly fieldErrors: Record<string, string>) {
    super('Validation failed');
  }
  static fromZod(e: ZodError) {
    const out: Record<string, string> = {};
    for (const issue of e.issues) {
      const key = issue.path.join('.') || '_';
      if (!out[key]) out[key] = issue.message;
    }
    return new ValidationError(out);
  }
}

function parse<T>(schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: ZodError } }, v: unknown): T {
  const r = schema.safeParse(v);
  if (!r.success) throw ValidationError.fromZod(r.error);
  return r.data;
}

export class PatientService {
  private patients: PatientRepository;
  private pregnancies: PregnancyRepository;
  private queue: SqliteSyncQueueStore;

  constructor(private readonly db: Db) {
    this.patients = new PatientRepository(db);
    this.pregnancies = new PregnancyRepository(db);
    this.queue = new SqliteSyncQueueStore(db);
  }

  list(workerId: string, search?: string) {
    return this.patients.list(workerId, search);
  }

  get(id: string) {
    return this.patients.get(id);
  }

  getActivePregnancy(patientId: string) {
    return this.pregnancies.getActive(patientId);
  }

  async register(workerId: string, input: PatientInput, pregnancy?: PregnancyInput | null): Promise<Patient> {
    const data = parse(PatientInputSchema, input);
    const preg = pregnancy && data.category === 'PREGNANT' ? parse(PregnancyInputSchema, pregnancy) : null;
    const now = nowISO();
    const patient: Patient = {
      id: newId(),
      workerId,
      ...data,
      syncState: 'PENDING_UPLOAD',
      serverVersion: null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    await this.db.withTransactionAsync(async () => {
      await this.patients.insert(patient);
      await writeAudit(this.db, { entityType: 'patient', entityId: patient.id, action: 'CREATE', actorWorkerId: workerId, after: patient });
      await this.queue.enqueue('patient', patient.id);
      if (preg) await this.savePregnancy(patient.id, workerId, preg, null);
    });
    return patient;
  }

  async update(id: string, workerId: string, input: PatientInput, pregnancy?: PregnancyInput | null): Promise<Patient> {
    const existing = await this.patients.get(id);
    if (!existing || existing.deletedAt) throw new Error('errors.notFound');
    const data = parse(PatientInputSchema, input);
    const preg = pregnancy && data.category === 'PREGNANT' ? parse(PregnancyInputSchema, pregnancy) : null;
    const updated: Patient = { ...existing, ...data, syncState: 'PENDING_UPLOAD', updatedAt: nowISO() };
    await this.db.withTransactionAsync(async () => {
      await this.patients.update(updated);
      await writeAudit(this.db, { entityType: 'patient', entityId: id, action: 'UPDATE', actorWorkerId: workerId, before: existing, after: updated });
      await this.queue.enqueue('patient', id);
      if (preg) await this.savePregnancy(id, workerId, preg, await this.pregnancies.getActive(id));
    });
    return updated;
  }

  /** Soft delete: the row stays for audit and can be restored; sync sends a delete operation. */
  async softDelete(id: string, workerId: string): Promise<void> {
    const existing = await this.patients.get(id);
    if (!existing) return;
    const now = nowISO();
    const deleted: Patient = { ...existing, deletedAt: now, updatedAt: now, syncState: 'PENDING_UPLOAD' };
    await this.db.withTransactionAsync(async () => {
      await this.patients.update(deleted);
      await writeAudit(this.db, { entityType: 'patient', entityId: id, action: 'SOFT_DELETE', actorWorkerId: workerId, before: existing });
      await this.queue.enqueue('patient', id, 'delete');
    });
  }

  private async savePregnancy(patientId: string, workerId: string, input: PregnancyInput, existing: PregnancyRecord | null) {
    const now = nowISO();
    const record: PregnancyRecord = existing
      ? { ...existing, ...input, updatedAt: now, syncState: 'PENDING_UPLOAD' }
      : { id: newId(), patientId, ...input, status: 'ACTIVE', syncState: 'PENDING_UPLOAD', serverVersion: null, createdAt: now, updatedAt: now, deletedAt: null };
    await this.pregnancies.upsert(record);
    await writeAudit(this.db, {
      entityType: 'pregnancy_record', entityId: record.id, action: existing ? 'UPDATE' : 'CREATE', actorWorkerId: workerId,
      before: existing ?? undefined, after: record,
    });
    await this.queue.enqueue('pregnancy_record', record.id);
  }
}
