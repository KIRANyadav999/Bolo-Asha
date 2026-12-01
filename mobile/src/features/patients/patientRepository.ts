import type { Db } from '@/core/db/types';
import type { Patient, PregnancyRecord } from '@/domain/types';

interface PatientRow {
  id: string;
  worker_id: string;
  full_name: string;
  age_years: number | null;
  date_of_birth: string | null;
  sex: Patient['sex'];
  phone: string | null;
  village: string;
  household_id: string | null;
  category: Patient['category'];
  notes: string | null;
  sync_state: Patient['syncState'];
  server_version: number | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export const mapPatient = (r: PatientRow): Patient => ({
  id: r.id,
  workerId: r.worker_id,
  fullName: r.full_name,
  ageYears: r.age_years,
  dateOfBirth: r.date_of_birth,
  sex: r.sex,
  phone: r.phone,
  village: r.village,
  householdId: r.household_id,
  category: r.category,
  notes: r.notes,
  syncState: r.sync_state,
  serverVersion: r.server_version,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  deletedAt: r.deleted_at,
});

export interface PatientListItem extends Patient {
  lastVisitDate: string | null;
  openAlerts: number;
}

export class PatientRepository {
  constructor(private readonly db: Db) {}

  async list(workerId: string, search = ''): Promise<PatientListItem[]> {
    const q = `%${search.trim().toLowerCase()}%`;
    const rows = await this.db.getAllAsync<PatientRow & { last_visit: string | null; open_alerts: number }>(
      `SELECT p.*,
        (SELECT MAX(v.visit_date) FROM visits v WHERE v.patient_id = p.id AND v.status = 'COMPLETED' AND v.deleted_at IS NULL) AS last_visit,
        (SELECT COUNT(*) FROM alerts a WHERE a.patient_id = p.id AND a.acknowledged = 0 AND a.deleted_at IS NULL) AS open_alerts
       FROM patients p
       WHERE p.worker_id = ? AND p.deleted_at IS NULL AND (LOWER(p.full_name) LIKE ? OR LOWER(p.village) LIKE ?)
       ORDER BY open_alerts DESC, p.full_name COLLATE NOCASE`,
      [workerId, q, q],
    );
    return rows.map((r) => ({ ...mapPatient(r), lastVisitDate: r.last_visit, openAlerts: r.open_alerts }));
  }

  async get(id: string): Promise<Patient | null> {
    const r = await this.db.getFirstAsync<PatientRow>('SELECT * FROM patients WHERE id = ?', [id]);
    return r ? mapPatient(r) : null;
  }

  async insert(p: Patient): Promise<void> {
    await this.db.runAsync(
      `INSERT INTO patients (id, worker_id, full_name, age_years, date_of_birth, sex, phone, village, household_id, category, notes,
        sync_state, server_version, created_at, updated_at, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [p.id, p.workerId, p.fullName, p.ageYears, p.dateOfBirth, p.sex, p.phone, p.village, p.householdId, p.category, p.notes,
        p.syncState, p.serverVersion, p.createdAt, p.updatedAt, p.deletedAt],
    );
  }

  async update(p: Patient): Promise<void> {
    await this.db.runAsync(
      `UPDATE patients SET full_name = ?, age_years = ?, date_of_birth = ?, sex = ?, phone = ?, village = ?, household_id = ?,
        category = ?, notes = ?, sync_state = ?, updated_at = ?, deleted_at = ? WHERE id = ?`,
      [p.fullName, p.ageYears, p.dateOfBirth, p.sex, p.phone, p.village, p.householdId, p.category, p.notes, p.syncState,
        p.updatedAt, p.deletedAt, p.id],
    );
  }
}

interface PregnancyRow {
  id: string;
  patient_id: string;
  lmp_date: string | null;
  edd_date: string | null;
  gravida: number | null;
  parity: number | null;
  high_risk: number;
  status: PregnancyRecord['status'];
  sync_state: PregnancyRecord['syncState'];
  server_version: number | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

const mapPregnancy = (r: PregnancyRow): PregnancyRecord => ({
  id: r.id,
  patientId: r.patient_id,
  lmpDate: r.lmp_date,
  eddDate: r.edd_date,
  gravida: r.gravida,
  parity: r.parity,
  highRisk: !!r.high_risk,
  status: r.status,
  syncState: r.sync_state,
  serverVersion: r.server_version,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  deletedAt: r.deleted_at,
});

export class PregnancyRepository {
  constructor(private readonly db: Db) {}

  async getActive(patientId: string): Promise<PregnancyRecord | null> {
    const r = await this.db.getFirstAsync<PregnancyRow>(
      `SELECT * FROM pregnancy_records WHERE patient_id = ? AND status = 'ACTIVE' AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1`,
      [patientId],
    );
    return r ? mapPregnancy(r) : null;
  }

  async get(id: string): Promise<PregnancyRecord | null> {
    const r = await this.db.getFirstAsync<PregnancyRow>('SELECT * FROM pregnancy_records WHERE id = ?', [id]);
    return r ? mapPregnancy(r) : null;
  }

  async upsert(p: PregnancyRecord): Promise<void> {
    await this.db.runAsync(
      `INSERT INTO pregnancy_records (id, patient_id, lmp_date, edd_date, gravida, parity, high_risk, status, sync_state, server_version, created_at, updated_at, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET lmp_date = excluded.lmp_date, edd_date = excluded.edd_date, gravida = excluded.gravida,
         parity = excluded.parity, high_risk = excluded.high_risk, status = excluded.status, sync_state = excluded.sync_state,
         updated_at = excluded.updated_at, deleted_at = excluded.deleted_at`,
      [p.id, p.patientId, p.lmpDate, p.eddDate, p.gravida, p.parity, p.highRisk ? 1 : 0, p.status, p.syncState, p.serverVersion,
        p.createdAt, p.updatedAt, p.deletedAt],
    );
  }
}
