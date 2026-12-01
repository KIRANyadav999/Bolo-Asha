/**
 * Visit workflow: draft → (voice / typed transcript) → structured confirmation → completed visit.
 * Completing a visit atomically stores vitals, symptoms, follow-up and the deterministic safety
 * engine's alerts, writes audit rows and queues everything for sync.
 */
import type { Db } from '@/core/db/types';
import type { Alert, FollowUp, PatientCategory, Symptom, Visit, VisitType, Vital, VitalType } from '@/domain/types';
import { VisitSaveSchema, type VisitSaveInput } from '@/domain/schemas';
import { writeAudit } from '@/core/db/audit';
import { newId } from '@/core/security/crypto';
import { nowISO } from '@/core/utils/dates';
import { SqliteSyncQueueStore } from '@/features/sync/syncQueueRepository';
import { clinicalSafetyEngine, type SafetyResult } from '@/features/safety/ClinicalSafetyEngine';
import { AlertRepository, FollowUpRepository } from '@/features/alerts/alertRepository';
import { PatientRepository } from '@/features/patients/patientRepository';
import { ValidationError } from '@/features/patients/patientService';
import { ObservationRepository, VisitRepository } from './visitRepository';

export const VITAL_UNITS: Record<VitalType, string> = {
  BP_SYSTOLIC: 'mmHg',
  BP_DIASTOLIC: 'mmHg',
  WEIGHT_KG: 'kg',
  TEMPERATURE_C: '°C',
  HEMOGLOBIN_G_DL: 'g/dL',
  PULSE_BPM: '/min',
  RESP_RATE_BPM: '/min',
  GESTATION_WEEKS: 'weeks',
  MUAC_CM: 'cm',
};

export const DEFAULT_VISIT_TYPE: Record<PatientCategory, VisitType> = {
  PREGNANT: 'ANC',
  NEWBORN: 'NEWBORN',
  CHILD: 'GENERAL',
  TB: 'TB_FOLLOWUP',
  GENERAL: 'GENERAL',
};

export class DuplicateVisitError extends Error {
  constructor(public readonly existingVisitId: string) {
    super('confirm.duplicate');
  }
}

export const dedupeKeyFor = (patientId: string, visitDate: string, visitType: VisitType) => `${patientId}|${visitDate}|${visitType}`;

export class VisitService {
  private visits: VisitRepository;
  private obs: ObservationRepository;
  private alerts: AlertRepository;
  private followUps: FollowUpRepository;
  private patients: PatientRepository;
  private queue: SqliteSyncQueueStore;

  constructor(private readonly db: Db) {
    this.visits = new VisitRepository(db);
    this.obs = new ObservationRepository(db);
    this.alerts = new AlertRepository(db);
    this.followUps = new FollowUpRepository(db);
    this.patients = new PatientRepository(db);
    this.queue = new SqliteSyncQueueStore(db);
  }

  get(id: string) {
    return this.visits.get(id);
  }
  listForPatient(patientId: string) {
    return this.visits.listForPatient(patientId);
  }
  listRecent(workerId: string) {
    return this.visits.listRecent(workerId);
  }
  async details(visitId: string) {
    const [vitals, symptoms] = await Promise.all([this.obs.vitalsForVisit(visitId), this.obs.symptomsForVisit(visitId)]);
    return { vitals, symptoms };
  }

  /** Creates a DRAFT visit. Drafts stay on the phone (LOCAL_ONLY) until completed. */
  async startDraft(patientId: string, workerId: string, visitType: VisitType, visitDate: string): Promise<Visit> {
    const now = nowISO();
    const visit: Visit = {
      id: newId(),
      patientId,
      workerId,
      visitDate,
      visitType,
      status: 'DRAFT',
      originalTranscript: null,
      editedTranscript: null,
      transcriptLanguage: null,
      transcriptConfirmed: false,
      notes: null,
      dedupeKey: dedupeKeyFor(patientId, visitDate, visitType),
      syncState: 'LOCAL_ONLY',
      serverVersion: null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    await this.visits.upsert(visit);
    await writeAudit(this.db, { entityType: 'visit', entityId: visit.id, action: 'CREATE', actorWorkerId: workerId, after: { status: 'DRAFT' } });
    return visit;
  }

  /** Stores the transcript. The ORIGINAL transcript is written once and never overwritten. */
  async setTranscript(visitId: string, transcript: string, language: string | null): Promise<void> {
    const v = await this.visits.get(visitId);
    if (!v) throw new Error('errors.notFound');
    await this.visits.upsert({
      ...v,
      originalTranscript: v.originalTranscript ?? transcript,
      editedTranscript: v.editedTranscript ?? transcript,
      transcriptLanguage: language ?? v.transcriptLanguage,
      updatedAt: nowISO(),
    });
  }

  /** Preview safety evaluation on the confirmation screen (before saving). */
  async preview(patientId: string, vitals: VisitSaveInput['vitals'], symptoms: VisitSaveInput['symptoms']): Promise<SafetyResult> {
    const patient = await this.patients.get(patientId);
    return clinicalSafetyEngine.evaluate({ category: patient?.category ?? 'GENERAL', vitals, symptoms });
  }

  async complete(input: VisitSaveInput, workerId: string): Promise<{ visit: Visit; safety: SafetyResult; alertIds: string[] }> {
    const parsed = VisitSaveSchema.safeParse(input);
    if (!parsed.success) throw ValidationError.fromZod(parsed.error);
    const data = parsed.data;

    const patient = await this.patients.get(data.patientId);
    if (!patient || patient.deletedAt) throw new Error('errors.notFound');
    const dedupeKey = dedupeKeyFor(data.patientId, data.visitDate, data.visitType);
    const dup = await this.visits.findCompletedDuplicate(dedupeKey, data.visitId);
    if (dup) throw new DuplicateVisitError(dup.id);

    const existing = await this.visits.get(data.visitId);
    const now = nowISO();
    const visit: Visit = {
      id: data.visitId,
      patientId: data.patientId,
      workerId,
      visitDate: data.visitDate,
      visitType: data.visitType,
      status: 'COMPLETED',
      originalTranscript: existing?.originalTranscript ?? data.originalTranscript,
      editedTranscript: data.editedTranscript,
      transcriptLanguage: data.transcriptLanguage,
      transcriptConfirmed: data.transcriptConfirmed,
      notes: data.notes,
      dedupeKey,
      syncState: 'PENDING_UPLOAD',
      serverVersion: existing?.serverVersion ?? null,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      deletedAt: null,
    };

    // Deterministic safety evaluation — confirmed AND unconfirmed values are evaluated.
    const safety = clinicalSafetyEngine.evaluate({ category: patient.category, vitals: data.vitals, symptoms: data.symptoms });
    const alertIds: string[] = [];

    await this.db.withTransactionAsync(async () => {
      await this.visits.upsert(visit);
      await this.queue.enqueue('visit', visit.id);

      // Re-saving a visit replaces its observations (old ones are soft-deleted, kept for audit).
      const removed = await this.obs.softDeleteForVisit(visit.id, now);
      for (const id of removed.vitals) await this.queue.enqueue('vital', id, 'delete');
      for (const id of removed.symptoms) await this.queue.enqueue('symptom', id, 'delete');
      for (const id of await this.alerts.supersedeForVisit(visit.id, now)) await this.queue.enqueue('alert', id, 'delete');
      for (const id of await this.followUps.supersedeForVisit(visit.id, now)) await this.queue.enqueue('follow_up', id, 'delete');

      for (const v of data.vitals) {
        const vital: Vital = {
          id: newId(), visitId: visit.id, type: v.type, value: v.value, unit: VITAL_UNITS[v.type], source: v.source,
          confirmed: v.confirmed, confidence: v.confidence, syncState: 'PENDING_UPLOAD', serverVersion: null,
          createdAt: now, updatedAt: now, deletedAt: null,
        };
        await this.obs.insertVital(vital);
        await this.queue.enqueue('vital', vital.id);
      }
      for (const s of data.symptoms) {
        const symptom: Symptom = {
          id: newId(), visitId: visit.id, code: s.code, source: s.source, confirmed: s.confirmed, confidence: s.confidence,
          evidence: s.evidence, syncState: 'PENDING_UPLOAD', serverVersion: null, createdAt: now, updatedAt: now, deletedAt: null,
        };
        await this.obs.insertSymptom(symptom);
        await this.queue.enqueue('symptom', symptom.id);
      }
      for (const draft of safety.alerts) {
        const alert: Alert = {
          id: newId(), patientId: visit.patientId, visitId: visit.id, ruleId: draft.ruleId, ruleVersion: draft.ruleVersion,
          protocolId: draft.protocolId, severity: draft.severity, messageKey: draft.instructionKey, detail: draft.detail,
          acknowledged: false, acknowledgedAt: null, syncState: 'PENDING_UPLOAD', serverVersion: null,
          createdAt: now, updatedAt: now, deletedAt: null,
        };
        await this.alerts.insert(alert, draft.unverifiedTriggers);
        await this.queue.enqueue('alert', alert.id);
        alertIds.push(alert.id);
      }
      if (data.nextFollowUpDate) {
        const fu: FollowUp = {
          id: newId(), patientId: visit.patientId, visitId: visit.id, dueDate: data.nextFollowUpDate,
          reason: data.followUpReason ?? 'followups.reasonVisit', status: 'PENDING', syncState: 'PENDING_UPLOAD',
          serverVersion: null, createdAt: now, updatedAt: now, deletedAt: null,
        };
        await this.followUps.insert(fu);
        await this.queue.enqueue('follow_up', fu.id);
      }
      await writeAudit(this.db, {
        entityType: 'visit', entityId: visit.id, action: existing?.status === 'COMPLETED' ? 'UPDATE' : 'CONFIRM',
        actorWorkerId: workerId, before: existing ?? undefined,
        after: { ...visit, vitals: data.vitals, symptoms: data.symptoms, alerts: safety.alerts.map((a) => a.ruleId) },
      });
    });

    return { visit, safety, alertIds };
  }
}
