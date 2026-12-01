import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { SyncService } from '../src/modules/sync/sync.service';
import { IDS, InMemorySyncRepository, bearer, makeApp } from './helpers';

function setup() {
  const repo = new InMemorySyncRepository();
  const app = makeApp({ sync: new SyncService(repo) });
  const push = (workerId: string, operations: unknown[], role: any = 'ASHA') =>
    request(app).post('/api/v1/sync/push').set(bearer(workerId, role)).send({ deviceId: 'device-1', operations });
  const pull = (workerId: string, since?: string, role: any = 'ASHA') =>
    request(app).get('/api/v1/sync/pull').query(since ? { since } : {}).set(bearer(workerId, role));
  return { repo, app, push, pull };
}

const patientPayload = (over: Record<string, unknown> = {}) => ({ fullName: 'Fictional Test Patient', age: 25, sex: 'FEMALE', village: 'Test Village', category: 'PREGNANT', ...over });
const op = (o: Record<string, unknown>) => ({ opId: randomUUID(), operation: 'upsert', baseVersion: null, clientUpdatedAt: new Date().toISOString(), payload: {}, ...o });

describe('sync push', () => {
  it('creates a record with version 1 and is idempotent on opId replay', async () => {
    const { push, repo } = setup();
    const patientId = randomUUID();
    const create = op({ entityType: 'patient', entityId: patientId, payload: patientPayload() });

    const r1 = await push(IDS.asha1, [create]);
    expect(r1.status).toBe(200);
    expect(r1.body.serverTime).toEqual(expect.any(String));
    expect(r1.body.results[0]).toMatchObject({ opId: create.opId, status: 'applied', serverVersion: 1 });
    expect(r1.body.results[0].serverRecord).toMatchObject({ id: patientId, workerId: IDS.asha1, version: 1, createdByWorkerId: IDS.asha1 });

    const r2 = await push(IDS.asha1, [create]);
    expect(r2.body.results[0]).toMatchObject({ opId: create.opId, status: 'duplicate', serverVersion: 1 });
    expect(repo.audits).toHaveLength(1);
  });

  it('updates when baseVersion matches and reports conflicts otherwise (no overwrite)', async () => {
    const { push, repo } = setup();
    const id = randomUUID();
    await push(IDS.asha1, [op({ entityType: 'patient', entityId: id, payload: patientPayload() })]);

    const upd = await push(IDS.asha1, [op({ entityType: 'patient', entityId: id, baseVersion: 1, payload: patientPayload({ village: 'New Village' }) })]);
    expect(upd.body.results[0]).toMatchObject({ status: 'applied', serverVersion: 2 });

    const stale = await push(IDS.asha1, [op({ entityType: 'patient', entityId: id, baseVersion: 1, payload: patientPayload({ village: 'Stale' }) })]);
    expect(stale.body.results[0]).toMatchObject({ status: 'conflict', serverVersion: 2, error: { code: 'VERSION_CONFLICT' } });
    expect(stale.body.results[0].serverRecord.village).toBe('New Village');

    const nullBase = await push(IDS.asha1, [op({ entityType: 'patient', entityId: id, baseVersion: null, payload: patientPayload({ village: 'Blind' }) })]);
    expect(nullBase.body.results[0].status).toBe('conflict');
    expect(repo.tables.get('patient')!.get(id)!.village).toBe('New Village');
  });

  it('rejects invalid payloads with details', async () => {
    const { push } = setup();
    const res = await push(IDS.asha1, [op({ entityType: 'patient', entityId: randomUUID(), payload: { fullName: '', sex: 'X', unknownField: 1 } })]);
    expect(res.body.results[0]).toMatchObject({ status: 'rejected', error: { code: 'VALIDATION_ERROR' } });
    expect(res.body.results[0].error.details.length).toBeGreaterThan(0);
  });

  it('ignores server-managed fields echoed in the payload', async () => {
    const { push } = setup();
    const res = await push(IDS.asha1, [op({ entityType: 'patient', entityId: randomUUID(), payload: { ...patientPayload(), version: 99, createdAt: 'x', id: 'y' } })]);
    expect(res.body.results[0]).toMatchObject({ status: 'applied', serverVersion: 1 });
  });

  it('enforces ownership: an ASHA cannot write to another ASHA\'s patient', async () => {
    const { push } = setup();
    const id = randomUUID();
    await push(IDS.asha1, [op({ entityType: 'patient', entityId: id, payload: patientPayload() })]);

    const asOther = await push(IDS.asha2, [op({ entityType: 'patient', entityId: id, baseVersion: 1, payload: patientPayload() })]);
    expect(asOther.body.results[0]).toMatchObject({ status: 'rejected', error: { code: 'FORBIDDEN' } });

    const visitOnOther = await push(IDS.asha2, [op({ entityType: 'visit', entityId: randomUUID(), payload: { patientId: id, visitDate: '2026-12-01T10:00:00Z' } })]);
    expect(visitOnOther.body.results[0]).toMatchObject({ status: 'rejected', error: { code: 'FORBIDDEN' } });

    const assignToOther = await push(IDS.asha2, [op({ entityType: 'patient', entityId: randomUUID(), payload: patientPayload({ workerId: IDS.asha1 }) })]);
    expect(assignToOther.body.results[0].error.code).toBe('FORBIDDEN');
  });

  it('supervisors can update any patient without reassigning it', async () => {
    const { push } = setup();
    const id = randomUUID();
    await push(IDS.asha1, [op({ entityType: 'patient', entityId: id, payload: patientPayload() })]);
    const res = await push(IDS.sup, [op({ entityType: 'patient', entityId: id, baseVersion: 1, payload: patientPayload({ notes: 'checked' }) })], 'SUPERVISOR');
    expect(res.body.results[0]).toMatchObject({ status: 'applied', serverVersion: 2 });
    expect(res.body.results[0].serverRecord.workerId).toBe(IDS.asha1);
  });

  it('processes a batch in order (parent then children) and rejects orphans', async () => {
    const { push } = setup();
    const patientId = randomUUID();
    const visitId = randomUUID();
    const res = await push(IDS.asha1, [
      op({ entityType: 'patient', entityId: patientId, payload: patientPayload() }),
      op({ entityType: 'visit', entityId: visitId, payload: { patientId, visitDate: '2026-12-01T10:00:00+05:30', visitType: 'ANC', transcript: 'BP 120/80', transcriptLanguage: 'en-IN', transcriptConfirmed: true } }),
      op({ entityType: 'vital', entityId: randomUUID(), payload: { visitId, type: 'BP_SYSTOLIC', value: 120, unit: 'mmHg', source: 'VOICE_CLOUD', confirmed: true, confidence: 0.9 } }),
      op({ entityType: 'symptom', entityId: randomUUID(), payload: { visitId, code: 'HEADACHE', label: 'Headache', source: 'MANUAL', confirmed: true } }),
      op({ entityType: 'follow_up', entityId: randomUUID(), payload: { patientId, visitId, dueDate: '2026-12-15', reason: 'ANC' } }),
      op({ entityType: 'alert', entityId: randomUUID(), payload: { patientId, visitId, ruleId: 'BP_HIGH', ruleVersion: '1', protocolId: 'ANC-v1', severity: 'HIGH', message: 'BP high' } }),
      op({ entityType: 'pregnancy_record', entityId: randomUUID(), payload: { patientId, lmpDate: '2026-06-01', highRisk: false } }),
      op({ entityType: 'vital', entityId: randomUUID(), payload: { visitId: randomUUID(), type: 'PULSE', value: 80, unit: 'bpm' } }),
    ]);
    const statuses = res.body.results.map((r: any) => r.status);
    expect(statuses).toEqual(['applied', 'applied', 'applied', 'applied', 'applied', 'applied', 'applied', 'rejected']);
    expect(res.body.results[7].error.code).toBe('PARENT_NOT_FOUND');
  });

  it('soft-deletes with the same version rule', async () => {
    const { push, repo } = setup();
    const id = randomUUID();
    await push(IDS.asha1, [op({ entityType: 'patient', entityId: id, payload: patientPayload() })]);
    const stale = await push(IDS.asha1, [op({ entityType: 'patient', entityId: id, operation: 'delete', baseVersion: null })]);
    expect(stale.body.results[0].status).toBe('conflict');
    const del = await push(IDS.asha1, [op({ entityType: 'patient', entityId: id, operation: 'delete', baseVersion: 1 })]);
    expect(del.body.results[0]).toMatchObject({ status: 'applied', serverVersion: 2 });
    expect(repo.tables.get('patient')!.get(id)!.deletedAt).not.toBeNull();
    const missing = await push(IDS.asha1, [op({ entityType: 'patient', entityId: randomUUID(), operation: 'delete', baseVersion: 1 })]);
    expect(missing.body.results[0].error.code).toBe('NOT_FOUND');
  });

  it('validates the push envelope', async () => {
    const { push } = setup();
    expect((await push(IDS.asha1, [])).status).toBe(400);
    const many = Array.from({ length: 101 }, () => op({ entityType: 'patient', entityId: randomUUID(), payload: patientPayload() }));
    expect((await push(IDS.asha1, many)).status).toBe(400);
    const dup = op({ entityType: 'patient', entityId: randomUUID(), payload: patientPayload() });
    expect((await push(IDS.asha1, [dup, dup])).status).toBe(400);
    expect((await push(IDS.asha1, [op({ entityType: 'spaceship', entityId: randomUUID() })])).status).toBe(400);
  });
});

describe('sync pull', () => {
  it('returns only the worker\'s records, filtered by since; supervisors see all', async () => {
    const { push, pull } = setup();
    const mine = randomUUID();
    const theirs = randomUUID();
    await push(IDS.asha1, [op({ entityType: 'patient', entityId: mine, payload: patientPayload() })]);
    await push(IDS.asha2, [op({ entityType: 'patient', entityId: theirs, payload: patientPayload() })]);

    const all = await pull(IDS.asha1);
    expect(all.status).toBe(200);
    expect(all.body.changes.map((c: any) => c.entityId)).toEqual([mine]);
    expect(all.body.changes[0]).toMatchObject({ entityType: 'patient', version: 1, deleted: false, payload: { id: mine } });

    const later = await pull(IDS.asha1, new Date(Date.now() + 60_000).toISOString());
    expect(later.body.changes).toEqual([]);
    expect(later.body.serverTime).toEqual(expect.any(String));

    const sup = await pull(IDS.sup, undefined, 'SUPERVISOR');
    expect(sup.body.changes).toHaveLength(2);
  });

  it('validates since', async () => {
    const { pull } = setup();
    expect((await pull(IDS.asha1, 'yesterday')).status).toBe(400);
  });
});
