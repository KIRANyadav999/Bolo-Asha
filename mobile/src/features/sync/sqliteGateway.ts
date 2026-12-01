/**
 * Bridges local SQLite rows and the backend sync contract (see backend/docs/API.md):
 *  - builds camelCase push payloads, mapping local enum names to server enum names
 *  - applies pulled server changes, detecting conflicts with unsynced local edits
 */
import type { Db, SqlParam } from '@/core/db/types';
import type { SyncEntityType, SyncQueueItem, SyncState, VisitType, VitalType } from '@/domain/types';
import type { EntityGateway, PushOperation } from './SyncEngine';
import { PatientRepository, PregnancyRepository } from '@/features/patients/patientRepository';
import { ObservationRepository, VisitRepository } from '@/features/visits/visitRepository';
import { AlertRepository, FollowUpRepository } from '@/features/alerts/alertRepository';
import en from '@/core/i18n/locales/en.json';
import { ACTIVE_PROTOCOLS } from '@/features/safety/protocols/protocols';
import { INSTRUCTIONS } from '@/features/safety/protocols/instructions';

/** Instruction for a pulled alert comes from the versioned rule config, never from free text. */
export function instructionKeyForRule(ruleId: string, severity: string, message: string): string {
  for (const p of ACTIVE_PROTOCOLS) {
    const rule = p.rules.find((r) => r.id === ruleId);
    if (rule) return rule.instructionKey;
  }
  const prefix = message.split(': ')[0];
  if (INSTRUCTIONS[prefix]) return prefix;
  return severity === 'URGENT' ? 'REFER_URGENT_GENERAL' : 'REFER_PHC_SAME_DAY';
}

export const ENTITY_TABLE: Record<Exclude<SyncEntityType, 'audio_upload'>, string> = {
  patient: 'patients',
  pregnancy_record: 'pregnancy_records',
  visit: 'visits',
  vital: 'vitals',
  symptom: 'symptoms',
  follow_up: 'follow_ups',
  alert: 'alerts',
};

const VITAL_TO_SERVER: Partial<Record<VitalType, string>> = { HEMOGLOBIN_G_DL: 'HEMOGLOBIN', PULSE_BPM: 'PULSE', RESP_RATE_BPM: 'RESP_RATE' };
const VITAL_FROM_SERVER: Record<string, VitalType> = { HEMOGLOBIN: 'HEMOGLOBIN_G_DL', PULSE: 'PULSE_BPM', RESP_RATE: 'RESP_RATE_BPM' };
const VISIT_TYPE_TO_SERVER: Partial<Record<VisitType, string>> = { TB_FOLLOWUP: 'TB' };
const VISIT_TYPE_FROM_SERVER: Record<string, VisitType> = { TB: 'TB_FOLLOWUP', IMMUNIZATION: 'GENERAL', CHILD: 'GENERAL' };

const symptomLabel = (code: string) => (en.symptoms as Record<string, string>)[code] ?? code;
const dateOnly = (v: unknown) => (typeof v === 'string' ? v.slice(0, 10) : null);

export class SqliteEntityGateway implements EntityGateway {
  private patients: PatientRepository;
  private pregnancies: PregnancyRepository;
  private visits: VisitRepository;
  private obs: ObservationRepository;
  private alerts: AlertRepository;
  private followUps: FollowUpRepository;

  constructor(private readonly db: Db) {
    this.patients = new PatientRepository(db);
    this.pregnancies = new PregnancyRepository(db);
    this.visits = new VisitRepository(db);
    this.obs = new ObservationRepository(db);
    this.alerts = new AlertRepository(db);
    this.followUps = new FollowUpRepository(db);
  }

  private async load(type: SyncEntityType, id: string): Promise<{ payload: Record<string, unknown>; serverVersion: number | null; deletedAt: string | null; updatedAt: string } | null> {
    switch (type) {
      case 'patient': {
        const p = await this.patients.get(id);
        return p && { serverVersion: p.serverVersion, deletedAt: p.deletedAt, updatedAt: p.updatedAt, payload: {
          workerId: p.workerId, fullName: p.fullName, age: p.ageYears, dateOfBirth: p.dateOfBirth, sex: p.sex, phone: p.phone,
          village: p.village, householdId: p.householdId, category: p.category, notes: p.notes } };
      }
      case 'pregnancy_record': {
        const r = await this.pregnancies.get(id);
        return r && { serverVersion: r.serverVersion, deletedAt: r.deletedAt, updatedAt: r.updatedAt, payload: {
          patientId: r.patientId, lmpDate: r.lmpDate, eddDate: r.eddDate, gravida: r.gravida, parity: r.parity, highRisk: r.highRisk, status: r.status } };
      }
      case 'visit': {
        const v = await this.visits.get(id);
        if (!v || v.status === 'DRAFT') return null; // drafts never leave the phone
        return { serverVersion: v.serverVersion, deletedAt: v.deletedAt, updatedAt: v.updatedAt, payload: {
          patientId: v.patientId, workerId: v.workerId, visitDate: v.visitDate, visitType: VISIT_TYPE_TO_SERVER[v.visitType] ?? v.visitType,
          transcript: v.editedTranscript ?? v.originalTranscript, transcriptLanguage: v.transcriptLanguage,
          transcriptConfirmed: v.transcriptConfirmed, notes: v.notes, status: v.status, dedupeKey: v.dedupeKey } };
      }
      case 'vital': {
        const v = await this.obs.getVital(id);
        return v && { serverVersion: v.serverVersion, deletedAt: v.deletedAt, updatedAt: v.updatedAt, payload: {
          visitId: v.visitId, type: VITAL_TO_SERVER[v.type] ?? v.type, value: v.value, unit: v.unit, source: v.source,
          confirmed: v.confirmed, confidence: v.confidence } };
      }
      case 'symptom': {
        const s = await this.obs.getSymptom(id);
        return s && { serverVersion: s.serverVersion, deletedAt: s.deletedAt, updatedAt: s.updatedAt, payload: {
          visitId: s.visitId, code: s.code, label: symptomLabel(s.code), source: s.source, confirmed: s.confirmed, confidence: s.confidence } };
      }
      case 'follow_up': {
        const f = await this.followUps.get(id);
        return f && { serverVersion: f.serverVersion, deletedAt: f.deletedAt, updatedAt: f.updatedAt, payload: {
          patientId: f.patientId, visitId: f.visitId, dueDate: f.dueDate, reason: f.reason, status: f.status } };
      }
      case 'alert': {
        const a = await this.alerts.get(id);
        return a && { serverVersion: a.serverVersion, deletedAt: a.deletedAt, updatedAt: a.updatedAt, payload: {
          patientId: a.patientId, visitId: a.visitId, ruleId: a.ruleId, ruleVersion: a.ruleVersion, protocolId: a.protocolId,
          severity: a.severity, message: `${a.messageKey}: ${a.detail}`.slice(0, 1000), acknowledged: a.acknowledged,
          acknowledgedAt: a.acknowledgedAt } };
      }
      default:
        return null;
    }
  }

  async buildOperation(item: SyncQueueItem): Promise<PushOperation | null> {
    if (item.entityType === 'audio_upload') return null;
    const e = await this.load(item.entityType, item.entityId);
    if (!e) return null;
    const isDelete = item.operation === 'delete' || e.deletedAt !== null;
    // A record that never reached the server and is now deleted has nothing to sync.
    if (isDelete && e.serverVersion === null) return null;
    return {
      opId: item.id,
      entityType: item.entityType,
      entityId: item.entityId,
      operation: isDelete ? 'delete' : 'upsert',
      baseVersion: e.serverVersion,
      clientUpdatedAt: e.updatedAt,
      payload: isDelete ? {} : e.payload,
    };
  }

  async setEntitySyncState(type: SyncEntityType, id: string, state: SyncState, serverVersion?: number) {
    if (type === 'audio_upload') return;
    const table = ENTITY_TABLE[type];
    await this.db.runAsync(
      `UPDATE ${table} SET sync_state = ?, server_version = COALESCE(?, server_version) WHERE id = ?`,
      [state, serverVersion ?? null, id],
    );
  }

  async hasOtherPending(type: SyncEntityType, id: string, exceptQueueId: string) {
    const r = await this.db.getFirstAsync<{ n: number }>(
      `SELECT COUNT(*) AS n FROM sync_queue WHERE entity_type = ? AND entity_id = ? AND id != ? AND state IN ('PENDING_UPLOAD','FAILED','UPLOADING')`,
      [type, id, exceptQueueId],
    );
    return (r?.n ?? 0) > 0;
  }

  /**
   * Applies one pulled server change. If the local copy has unsynced edits and the server
   * version moved on, the local row is marked NEEDS_REVIEW instead of being overwritten.
   */
  async applyServerChange(change: { entityType: string; entityId: string; version: number; deleted: boolean; payload: any }): Promise<'applied' | 'conflict' | 'skipped'> {
    const type = change.entityType as Exclude<SyncEntityType, 'audio_upload'>;
    const table = ENTITY_TABLE[type];
    if (!table) return 'skipped';
    const local = await this.db.getFirstAsync<{ sync_state: SyncState; server_version: number | null }>(
      `SELECT sync_state, server_version FROM ${table} WHERE id = ?`, [change.entityId]);
    if (local && local.server_version !== null && local.server_version >= change.version) return 'skipped';
    if (local && ['PENDING_UPLOAD', 'UPLOADING', 'FAILED', 'LOCAL_ONLY'].includes(local.sync_state)) {
      await this.db.runAsync(`UPDATE ${table} SET sync_state = 'NEEDS_REVIEW' WHERE id = ?`, [change.entityId]);
      return 'conflict';
    }
    const p = change.payload ?? {};
    const deletedAt = change.deleted ? (p.deletedAt ?? new Date().toISOString()) : null;
    const created = p.createdAt ?? new Date().toISOString();
    const updated = p.updatedAt ?? new Date().toISOString();
    const meta = { sync_state: 'SYNCED', server_version: change.version, created_at: created, updated_at: updated, deleted_at: deletedAt };
    let row: Record<string, SqlParam>;
    switch (type) {
      case 'patient':
        row = { worker_id: p.workerId, full_name: p.fullName, age_years: p.age ?? null, date_of_birth: dateOnly(p.dateOfBirth), sex: p.sex,
          phone: p.phone ?? null, village: p.village, household_id: p.householdId ?? null, category: p.category, notes: p.notes ?? null };
        break;
      case 'pregnancy_record':
        row = { patient_id: p.patientId, lmp_date: dateOnly(p.lmpDate), edd_date: dateOnly(p.eddDate), gravida: p.gravida ?? null,
          parity: p.parity ?? null, high_risk: p.highRisk ? 1 : 0, status: p.status };
        break;
      case 'visit': {
        const visitType = VISIT_TYPE_FROM_SERVER[p.visitType] ?? p.visitType;
        const visitDate = dateOnly(p.visitDate)!;
        row = { patient_id: p.patientId, worker_id: p.workerId, visit_date: visitDate, visit_type: visitType, status: p.status,
          original_transcript: p.transcript ?? null, edited_transcript: p.transcript ?? null, transcript_language: p.transcriptLanguage ?? null,
          transcript_confirmed: p.transcriptConfirmed ? 1 : 0, notes: p.notes ?? null,
          dedupe_key: p.dedupeKey ?? `${p.patientId}|${visitDate}|${visitType}|${change.entityId}` };
        break;
      }
      case 'vital':
        row = { visit_id: p.visitId, type: VITAL_FROM_SERVER[p.type] ?? p.type, value: p.value, unit: p.unit, source: p.source,
          confirmed: p.confirmed ? 1 : 0, confidence: p.confidence ?? null };
        break;
      case 'symptom':
        row = { visit_id: p.visitId, code: p.code, source: p.source, confirmed: p.confirmed ? 1 : 0, confidence: p.confidence ?? null };
        break;
      case 'follow_up':
        row = { patient_id: p.patientId, visit_id: p.visitId ?? null, due_date: dateOnly(p.dueDate), reason: p.reason, status: p.status };
        break;
      case 'alert': {
        const msg: string = p.message ?? '';
        const sep = msg.indexOf(': ');
        row = { patient_id: p.patientId, visit_id: p.visitId ?? null, rule_id: p.ruleId, rule_version: p.ruleVersion, protocol_id: p.protocolId,
          severity: p.severity, message_key: instructionKeyForRule(p.ruleId, p.severity, msg), detail: sep > 0 ? msg.slice(sep + 2) : msg,
          acknowledged: p.acknowledged ? 1 : 0, acknowledged_at: p.acknowledgedAt ?? null };
        break;
      }
    }
    await upsertRow(this.db, table, { id: change.entityId, ...row, ...meta });
    return 'applied';
  }
}

/** INSERT … ON CONFLICT(id) DO UPDATE — keeps child foreign keys intact (unlike INSERT OR REPLACE). */
async function upsertRow(db: Db, table: string, row: Record<string, SqlParam>) {
  const cols = Object.keys(row);
  const updates = cols.filter((c) => c !== 'id').map((c) => `${c} = excluded.${c}`).join(', ');
  await db.runAsync(
    `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')}) ON CONFLICT(id) DO UPDATE SET ${updates}`,
    cols.map((c) => row[c] ?? null),
  );
}
