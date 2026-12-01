import type { Db } from '@/core/db/types';
import type { Alert, FollowUp } from '@/domain/types';

interface AlertRow {
  id: string; patient_id: string; visit_id: string | null; rule_id: string; rule_version: string; protocol_id: string;
  severity: Alert['severity']; message_key: string; detail: string; unverified: string | null; acknowledged: number;
  acknowledged_at: string | null; sync_state: Alert['syncState']; server_version: number | null; created_at: string;
  updated_at: string; deleted_at: string | null;
}

export interface AlertWithMeta extends Alert {
  unverifiedTriggers: string[];
  patientName?: string;
}

export const mapAlert = (r: AlertRow & { patient_name?: string }): AlertWithMeta => ({
  id: r.id, patientId: r.patient_id, visitId: r.visit_id, ruleId: r.rule_id, ruleVersion: r.rule_version,
  protocolId: r.protocol_id, severity: r.severity, messageKey: r.message_key, detail: r.detail,
  acknowledged: !!r.acknowledged, acknowledgedAt: r.acknowledged_at, syncState: r.sync_state,
  serverVersion: r.server_version, createdAt: r.created_at, updatedAt: r.updated_at, deletedAt: r.deleted_at,
  unverifiedTriggers: r.unverified ? JSON.parse(r.unverified) : [],
  patientName: r.patient_name,
});

const SEVERITY_ORDER = `CASE a.severity WHEN 'URGENT' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'MODERATE' THEN 2 ELSE 3 END`;

export class AlertRepository {
  constructor(private readonly db: Db) {}

  async list(workerId: string, opts: { acknowledged?: boolean; patientId?: string } = {}): Promise<AlertWithMeta[]> {
    const where = ['p.worker_id = ?', 'a.deleted_at IS NULL'];
    const params: (string | number)[] = [workerId];
    if (opts.acknowledged !== undefined) {
      where.push('a.acknowledged = ?');
      params.push(opts.acknowledged ? 1 : 0);
    }
    if (opts.patientId) {
      where.push('a.patient_id = ?');
      params.push(opts.patientId);
    }
    const rows = await this.db.getAllAsync<AlertRow & { patient_name: string }>(
      `SELECT a.*, p.full_name AS patient_name FROM alerts a JOIN patients p ON p.id = a.patient_id
       WHERE ${where.join(' AND ')} ORDER BY a.acknowledged ASC, ${SEVERITY_ORDER}, a.created_at DESC`,
      params,
    );
    return rows.map(mapAlert);
  }

  async get(id: string) {
    const r = await this.db.getFirstAsync<AlertRow>('SELECT * FROM alerts WHERE id = ?', [id]);
    return r ? mapAlert(r) : null;
  }

  async countOpen(workerId: string, severities: Alert['severity'][]): Promise<number> {
    const r = await this.db.getFirstAsync<{ n: number }>(
      `SELECT COUNT(*) AS n FROM alerts a JOIN patients p ON p.id = a.patient_id WHERE p.worker_id = ? AND a.acknowledged = 0
       AND a.deleted_at IS NULL AND a.severity IN (${severities.map(() => '?').join(',')})`,
      [workerId, ...severities],
    );
    return r?.n ?? 0;
  }

  async insert(a: Alert, unverified: string[]) {
    await this.db.runAsync(
      `INSERT INTO alerts (id, patient_id, visit_id, rule_id, rule_version, protocol_id, severity, message_key, detail, unverified,
        acknowledged, acknowledged_at, sync_state, server_version, created_at, updated_at, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [a.id, a.patientId, a.visitId, a.ruleId, a.ruleVersion, a.protocolId, a.severity, a.messageKey, a.detail,
        JSON.stringify(unverified), a.acknowledged ? 1 : 0, a.acknowledgedAt, a.syncState, a.serverVersion, a.createdAt,
        a.updatedAt, a.deletedAt],
    );
  }

  async acknowledge(id: string, at: string) {
    await this.db.runAsync(
      `UPDATE alerts SET acknowledged = 1, acknowledged_at = ?, updated_at = ?, sync_state = 'PENDING_UPLOAD' WHERE id = ?`,
      [at, at, id],
    );
  }

  /** Alerts of a visit that is being re-saved. They are superseded (soft-deleted), never silently dropped from audit. */
  async supersedeForVisit(visitId: string, now: string): Promise<string[]> {
    const ids = (await this.db.getAllAsync<{ id: string }>('SELECT id FROM alerts WHERE visit_id = ? AND deleted_at IS NULL', [visitId])).map((r) => r.id);
    await this.db.runAsync(`UPDATE alerts SET deleted_at = ?, updated_at = ?, sync_state = 'PENDING_UPLOAD' WHERE visit_id = ? AND deleted_at IS NULL`, [now, now, visitId]);
    return ids;
  }
}

interface FollowUpRow {
  id: string; patient_id: string; visit_id: string | null; due_date: string; reason: string; status: FollowUp['status'];
  sync_state: FollowUp['syncState']; server_version: number | null; created_at: string; updated_at: string; deleted_at: string | null;
}
export interface FollowUpListItem extends FollowUp {
  patientName: string;
  village: string;
}
export const mapFollowUp = (r: FollowUpRow): FollowUp => ({
  id: r.id, patientId: r.patient_id, visitId: r.visit_id, dueDate: r.due_date, reason: r.reason, status: r.status,
  syncState: r.sync_state, serverVersion: r.server_version, createdAt: r.created_at, updatedAt: r.updated_at, deletedAt: r.deleted_at,
});

export class FollowUpRepository {
  constructor(private readonly db: Db) {}

  async listPending(workerId: string, patientId?: string): Promise<FollowUpListItem[]> {
    const rows = await this.db.getAllAsync<FollowUpRow & { patient_name: string; village: string }>(
      `SELECT f.*, p.full_name AS patient_name, p.village FROM follow_ups f JOIN patients p ON p.id = f.patient_id
       WHERE p.worker_id = ? AND f.status = 'PENDING' AND f.deleted_at IS NULL AND p.deleted_at IS NULL ${patientId ? 'AND f.patient_id = ?' : ''}
       ORDER BY f.due_date ASC`,
      patientId ? [workerId, patientId] : [workerId],
    );
    return rows.map((r) => ({ ...mapFollowUp(r), patientName: r.patient_name, village: r.village }));
  }

  async get(id: string) {
    const r = await this.db.getFirstAsync<FollowUpRow>('SELECT * FROM follow_ups WHERE id = ?', [id]);
    return r ? mapFollowUp(r) : null;
  }

  async countDueWithin(workerId: string, from: string, to: string): Promise<number> {
    const r = await this.db.getFirstAsync<{ n: number }>(
      `SELECT COUNT(*) AS n FROM follow_ups f JOIN patients p ON p.id = f.patient_id WHERE p.worker_id = ? AND f.status = 'PENDING'
       AND f.deleted_at IS NULL AND f.due_date <= ?`,
      [workerId, to],
    );
    void from;
    return r?.n ?? 0;
  }

  async insert(f: FollowUp) {
    await this.db.runAsync(
      `INSERT INTO follow_ups (id, patient_id, visit_id, due_date, reason, status, sync_state, server_version, created_at, updated_at, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [f.id, f.patientId, f.visitId, f.dueDate, f.reason, f.status, f.syncState, f.serverVersion, f.createdAt, f.updatedAt, f.deletedAt],
    );
  }

  async setStatus(id: string, status: FollowUp['status'], now: string) {
    await this.db.runAsync(`UPDATE follow_ups SET status = ?, updated_at = ?, sync_state = 'PENDING_UPLOAD' WHERE id = ?`, [status, now, id]);
  }

  async supersedeForVisit(visitId: string, now: string): Promise<string[]> {
    const ids = (await this.db.getAllAsync<{ id: string }>(`SELECT id FROM follow_ups WHERE visit_id = ? AND deleted_at IS NULL AND status = 'PENDING'`, [visitId])).map((r) => r.id);
    await this.db.runAsync(`UPDATE follow_ups SET deleted_at = ?, updated_at = ?, sync_state = 'PENDING_UPLOAD' WHERE visit_id = ? AND deleted_at IS NULL AND status = 'PENDING'`, [now, now, visitId]);
    return ids;
  }
}
