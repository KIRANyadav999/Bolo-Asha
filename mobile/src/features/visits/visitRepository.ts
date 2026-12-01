import type { Db } from '@/core/db/types';
import type { Symptom, Visit, Vital } from '@/domain/types';

interface VisitRow {
  id: string;
  patient_id: string;
  worker_id: string;
  visit_date: string;
  visit_type: Visit['visitType'];
  status: Visit['status'];
  original_transcript: string | null;
  edited_transcript: string | null;
  transcript_language: string | null;
  transcript_confirmed: number;
  notes: string | null;
  dedupe_key: string;
  sync_state: Visit['syncState'];
  server_version: number | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export const mapVisit = (r: VisitRow): Visit => ({
  id: r.id,
  patientId: r.patient_id,
  workerId: r.worker_id,
  visitDate: r.visit_date,
  visitType: r.visit_type,
  status: r.status,
  originalTranscript: r.original_transcript,
  editedTranscript: r.edited_transcript,
  transcriptLanguage: r.transcript_language,
  transcriptConfirmed: !!r.transcript_confirmed,
  notes: r.notes,
  dedupeKey: r.dedupe_key,
  syncState: r.sync_state,
  serverVersion: r.server_version,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  deletedAt: r.deleted_at,
});

export interface VisitListItem extends Visit {
  patientName: string;
  patientCategory: string;
}

export class VisitRepository {
  constructor(private readonly db: Db) {}

  async get(id: string): Promise<Visit | null> {
    const r = await this.db.getFirstAsync<VisitRow>('SELECT * FROM visits WHERE id = ?', [id]);
    return r ? mapVisit(r) : null;
  }

  async listForPatient(patientId: string): Promise<Visit[]> {
    const rows = await this.db.getAllAsync<VisitRow>(
      'SELECT * FROM visits WHERE patient_id = ? AND deleted_at IS NULL ORDER BY visit_date DESC, created_at DESC',
      [patientId],
    );
    return rows.map(mapVisit);
  }

  async listRecent(workerId: string, limit = 50): Promise<VisitListItem[]> {
    const rows = await this.db.getAllAsync<VisitRow & { patient_name: string; patient_category: string }>(
      `SELECT v.*, p.full_name AS patient_name, p.category AS patient_category FROM visits v JOIN patients p ON p.id = v.patient_id
       WHERE v.worker_id = ? AND v.deleted_at IS NULL AND p.deleted_at IS NULL ORDER BY v.status ASC, v.visit_date DESC, v.updated_at DESC LIMIT ?`,
      [workerId, limit],
    );
    return rows.map((r) => ({ ...mapVisit(r), patientName: r.patient_name, patientCategory: r.patient_category }));
  }

  async findCompletedDuplicate(dedupeKey: string, excludeId: string): Promise<Visit | null> {
    const r = await this.db.getFirstAsync<VisitRow>(
      `SELECT * FROM visits WHERE dedupe_key = ? AND status = 'COMPLETED' AND deleted_at IS NULL AND id != ?`,
      [dedupeKey, excludeId],
    );
    return r ? mapVisit(r) : null;
  }

  async countCompletedOn(workerId: string, date: string): Promise<number> {
    const r = await this.db.getFirstAsync<{ n: number }>(
      `SELECT COUNT(*) AS n FROM visits WHERE worker_id = ? AND status = 'COMPLETED' AND visit_date = ? AND deleted_at IS NULL`,
      [workerId, date],
    );
    return r?.n ?? 0;
  }

  async countDrafts(workerId: string): Promise<number> {
    const r = await this.db.getFirstAsync<{ n: number }>(
      `SELECT COUNT(*) AS n FROM visits WHERE worker_id = ? AND status = 'DRAFT' AND deleted_at IS NULL`,
      [workerId],
    );
    return r?.n ?? 0;
  }

  async upsert(v: Visit): Promise<void> {
    await this.db.runAsync(
      `INSERT INTO visits (id, patient_id, worker_id, visit_date, visit_type, status, original_transcript, edited_transcript,
        transcript_language, transcript_confirmed, notes, dedupe_key, sync_state, server_version, created_at, updated_at, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET visit_date = excluded.visit_date, visit_type = excluded.visit_type, status = excluded.status,
         original_transcript = COALESCE(visits.original_transcript, excluded.original_transcript),
         edited_transcript = excluded.edited_transcript, transcript_language = excluded.transcript_language,
         transcript_confirmed = excluded.transcript_confirmed, notes = excluded.notes, dedupe_key = excluded.dedupe_key,
         sync_state = excluded.sync_state, updated_at = excluded.updated_at, deleted_at = excluded.deleted_at`,
      [v.id, v.patientId, v.workerId, v.visitDate, v.visitType, v.status, v.originalTranscript, v.editedTranscript,
        v.transcriptLanguage, v.transcriptConfirmed ? 1 : 0, v.notes, v.dedupeKey, v.syncState, v.serverVersion, v.createdAt,
        v.updatedAt, v.deletedAt],
    );
  }
}

interface VitalRow {
  id: string; visit_id: string; type: Vital['type']; value: number; unit: string; source: Vital['source'];
  confirmed: number; confidence: number | null; sync_state: Vital['syncState']; server_version: number | null;
  created_at: string; updated_at: string; deleted_at: string | null;
}
export const mapVital = (r: VitalRow): Vital => ({
  id: r.id, visitId: r.visit_id, type: r.type, value: r.value, unit: r.unit, source: r.source, confirmed: !!r.confirmed,
  confidence: r.confidence, syncState: r.sync_state, serverVersion: r.server_version, createdAt: r.created_at,
  updatedAt: r.updated_at, deletedAt: r.deleted_at,
});

interface SymptomRow {
  id: string; visit_id: string; code: string; source: Symptom['source']; confirmed: number; confidence: number | null;
  evidence: string | null; sync_state: Symptom['syncState']; server_version: number | null; created_at: string;
  updated_at: string; deleted_at: string | null;
}
export const mapSymptom = (r: SymptomRow): Symptom => ({
  id: r.id, visitId: r.visit_id, code: r.code, source: r.source, confirmed: !!r.confirmed, confidence: r.confidence,
  evidence: r.evidence, syncState: r.sync_state, serverVersion: r.server_version, createdAt: r.created_at,
  updatedAt: r.updated_at, deletedAt: r.deleted_at,
});

export class ObservationRepository {
  constructor(private readonly db: Db) {}

  async vitalsForVisit(visitId: string): Promise<Vital[]> {
    const rows = await this.db.getAllAsync<VitalRow>('SELECT * FROM vitals WHERE visit_id = ? AND deleted_at IS NULL ORDER BY created_at', [visitId]);
    return rows.map(mapVital);
  }

  async symptomsForVisit(visitId: string): Promise<Symptom[]> {
    const rows = await this.db.getAllAsync<SymptomRow>('SELECT * FROM symptoms WHERE visit_id = ? AND deleted_at IS NULL ORDER BY created_at', [visitId]);
    return rows.map(mapSymptom);
  }

  async getVital(id: string) {
    const r = await this.db.getFirstAsync<VitalRow>('SELECT * FROM vitals WHERE id = ?', [id]);
    return r ? mapVital(r) : null;
  }

  async getSymptom(id: string) {
    const r = await this.db.getFirstAsync<SymptomRow>('SELECT * FROM symptoms WHERE id = ?', [id]);
    return r ? mapSymptom(r) : null;
  }

  async insertVital(v: Vital) {
    await this.db.runAsync(
      `INSERT INTO vitals (id, visit_id, type, value, unit, source, confirmed, confidence, sync_state, server_version, created_at, updated_at, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [v.id, v.visitId, v.type, v.value, v.unit, v.source, v.confirmed ? 1 : 0, v.confidence, v.syncState, v.serverVersion,
        v.createdAt, v.updatedAt, v.deletedAt],
    );
  }

  async insertSymptom(s: Symptom) {
    await this.db.runAsync(
      `INSERT INTO symptoms (id, visit_id, code, source, confirmed, confidence, evidence, sync_state, server_version, created_at, updated_at, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [s.id, s.visitId, s.code, s.source, s.confirmed ? 1 : 0, s.confidence, s.evidence, s.syncState, s.serverVersion,
        s.createdAt, s.updatedAt, s.deletedAt],
    );
  }

  /** Soft-deletes current observations of a visit (when it is re-saved). Returns their ids for sync. */
  async softDeleteForVisit(visitId: string, now: string): Promise<{ vitals: string[]; symptoms: string[] }> {
    const vitals = (await this.db.getAllAsync<{ id: string }>('SELECT id FROM vitals WHERE visit_id = ? AND deleted_at IS NULL', [visitId])).map((r) => r.id);
    const symptoms = (await this.db.getAllAsync<{ id: string }>('SELECT id FROM symptoms WHERE visit_id = ? AND deleted_at IS NULL', [visitId])).map((r) => r.id);
    await this.db.runAsync(`UPDATE vitals SET deleted_at = ?, updated_at = ?, sync_state = 'PENDING_UPLOAD' WHERE visit_id = ? AND deleted_at IS NULL`, [now, now, visitId]);
    await this.db.runAsync(`UPDATE symptoms SET deleted_at = ?, updated_at = ?, sync_state = 'PENDING_UPLOAD' WHERE visit_id = ? AND deleted_at IS NULL`, [now, now, visitId]);
    return { vitals, symptoms };
  }
}
