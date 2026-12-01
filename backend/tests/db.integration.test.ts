/**
 * Postgres-backed integration test. Skipped unless RUN_DB_TESTS=1 and TEST_DATABASE_URL are set.
 *   TEST_DATABASE_URL=postgresql://localhost:5432/bolo_asha_test RUN_DB_TESTS=1 npm run test:db
 * The test database is migrated (prisma migrate reset --force) and seeded. NEVER point it at real data.
 */
import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Express } from 'express';
import { createApp } from '../src/app';
import { buildDeps } from '../src/container';
import { loadConfig } from '../src/lib/env';
import { createLogger } from '../src/lib/logger';
import type { PrismaClient } from '@prisma/client';

const url = process.env.TEST_DATABASE_URL;
const enabled = process.env.RUN_DB_TESTS === '1' && !!url;

describe.skipIf(!enabled)('Postgres integration', () => {
  let app: Express;
  let prisma: PrismaClient;
  let asha1: string;
  let asha2: string;
  let sup: string;
  const ASHA2_PATIENT = '10000000-0000-4000-8000-000000000005';

  const login = async (workerCode: string, pin: string) => {
    const res = await request(app).post('/api/v1/auth/login').send({ workerCode, pin });
    expect(res.status).toBe(200);
    return { Authorization: `Bearer ${res.body.accessToken}` };
  };

  beforeAll(async () => {
    const env = { ...process.env, DATABASE_URL: url! };
    execSync('npx prisma migrate reset --force --skip-generate --skip-seed', { env, stdio: 'pipe' });
    execSync('npx tsx prisma/seed.ts', { env, stdio: 'pipe' });
    const config = loadConfig({ NODE_ENV: 'test', DATABASE_URL: url, JWT_SECRET: 'integration-secret-integration-secret-123', LOG_LEVEL: 'silent' });
    const built = buildDeps(config, createLogger('silent'));
    prisma = built.prisma;
    app = createApp(built.deps);
    asha1 = (await login('ASHA-DEMO-01', '1234')).Authorization;
    asha2 = (await login('ASHA-DEMO-02', '1234')).Authorization;
    sup = (await login('SUP-DEMO-01', '5678')).Authorization;
  }, 120_000);

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it('health reports db ok', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.body.db).toBe('ok');
  });

  it('ASHA sees only own patients; supervisor sees all; cross-access is 403', async () => {
    const mine = await request(app).get('/api/v1/patients').set('Authorization', asha1);
    expect(mine.body.patients).toHaveLength(4);
    const all = await request(app).get('/api/v1/patients').set('Authorization', sup);
    expect(all.body.patients).toHaveLength(5);
    const other = await request(app).get(`/api/v1/patients/${ASHA2_PATIENT}`).set('Authorization', asha1);
    expect(other.status).toBe(403);
    const own = await request(app).get(`/api/v1/patients/${ASHA2_PATIENT}`).set('Authorization', asha2);
    expect(own.status).toBe(200);
  });

  it('creates and updates a patient with optimistic concurrency', async () => {
    const id = randomUUID();
    const body = { id, fullName: 'Integration Fictional Patient', age: 30, sex: 'FEMALE', village: 'Test Village', category: 'GENERAL' };
    const created = await request(app).post('/api/v1/patients').set('Authorization', asha1).send(body);
    expect(created.status).toBe(201);
    expect(created.body.patient.version).toBe(1);
    const again = await request(app).post('/api/v1/patients').set('Authorization', asha1).send(body);
    expect(again.status).toBe(409);

    const { id: _id, ...fields } = body;
    const upd = await request(app).put(`/api/v1/patients/${id}`).set('Authorization', asha1).send({ ...fields, notes: 'updated', version: 1 });
    expect(upd.status).toBe(200);
    expect(upd.body.patient.version).toBe(2);
    const stale = await request(app).put(`/api/v1/patients/${id}`).set('Authorization', asha1).send({ ...fields, version: 1 });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('VERSION_CONFLICT');

    const audits = await prisma.auditLog.count({ where: { entityId: id } });
    expect(audits).toBe(2);
  });

  it('creates a visit with nested vitals/symptoms and dedupes by dedupeKey', async () => {
    const id = randomUUID();
    const body = {
      id,
      patientId: '10000000-0000-4000-8000-000000000001',
      visitDate: '2026-12-01T09:30:00+05:30',
      visitType: 'ANC',
      transcript: 'BP 150 by 100, headache',
      transcriptLanguage: 'en-IN',
      transcriptConfirmed: true,
      dedupeKey: `dk-${id}`,
      vitals: [
        { id: randomUUID(), type: 'BP_SYSTOLIC', value: 150, unit: 'mmHg', source: 'VOICE_CLOUD', confirmed: true, confidence: 0.9 },
        { id: randomUUID(), type: 'BP_DIASTOLIC', value: 100, unit: 'mmHg', source: 'VOICE_CLOUD', confirmed: true, confidence: 0.9 },
      ],
      symptoms: [{ id: randomUUID(), code: 'HEADACHE', label: 'Headache', source: 'MANUAL', confirmed: true }],
    };
    const res = await request(app).post('/api/v1/visits').set('Authorization', asha1).send(body);
    expect(res.status).toBe(201);
    expect(res.body.visit.vitals).toHaveLength(2);
    expect(res.body.visit.symptoms).toHaveLength(1);

    const dup = await request(app).post('/api/v1/visits').set('Authorization', asha1).send({ ...body, id: randomUUID(), vitals: [], symptoms: [] });
    expect(dup.status).toBe(200);
    expect(dup.body.duplicate).toBe(true);
    expect(dup.body.visit.id).toBe(id);

    const got = await request(app).get(`/api/v1/visits/${id}`).set('Authorization', asha2);
    expect(got.status).toBe(403);
  });

  it('sync push applies, dedupes and detects conflicts against Postgres; pull returns changes', async () => {
    const since = new Date().toISOString();
    const patientId = randomUUID();
    const alertId = randomUUID();
    const ops = [
      { opId: randomUUID(), entityType: 'patient', entityId: patientId, operation: 'upsert', baseVersion: null, clientUpdatedAt: new Date().toISOString(), payload: { fullName: 'Sync Fictional', age: 22, sex: 'FEMALE', village: 'V', category: 'PREGNANT' } },
      { opId: randomUUID(), entityType: 'alert', entityId: alertId, operation: 'upsert', baseVersion: null, clientUpdatedAt: new Date().toISOString(), payload: { patientId, ruleId: 'R1', ruleVersion: '1', protocolId: 'P1', severity: 'URGENT', message: 'Refer now' } },
      { opId: randomUUID(), entityType: 'follow_up', entityId: randomUUID(), operation: 'upsert', baseVersion: null, clientUpdatedAt: new Date().toISOString(), payload: { patientId, dueDate: '2026-12-10', reason: 'Recheck BP' } },
    ];
    const r1 = await request(app).post('/api/v1/sync/push').set('Authorization', asha1).send({ deviceId: 'd1', operations: ops });
    expect(r1.body.results.map((r: any) => r.status)).toEqual(['applied', 'applied', 'applied']);

    const r2 = await request(app).post('/api/v1/sync/push').set('Authorization', asha1).send({ deviceId: 'd1', operations: ops });
    expect(r2.body.results.map((r: any) => r.status)).toEqual(['duplicate', 'duplicate', 'duplicate']);

    const conflictOp = { ...ops[0], opId: randomUUID(), baseVersion: null };
    const r3 = await request(app).post('/api/v1/sync/push').set('Authorization', asha1).send({ deviceId: 'd1', operations: [conflictOp] });
    expect(r3.body.results[0].status).toBe('conflict');

    const forbidden = await request(app)
      .post('/api/v1/sync/push')
      .set('Authorization', asha2)
      .send({ deviceId: 'd2', operations: [{ ...ops[1], opId: randomUUID(), entityId: randomUUID() }] });
    expect(forbidden.body.results[0].error.code).toBe('FORBIDDEN');

    const pulled = await request(app).get('/api/v1/sync/pull').query({ since }).set('Authorization', asha1);
    const ids = pulled.body.changes.map((c: any) => c.entityId);
    expect(ids).toContain(patientId);
    expect(ids).toContain(alertId);
    const other = await request(app).get('/api/v1/sync/pull').query({ since }).set('Authorization', asha2);
    expect(other.body.changes.map((c: any) => c.entityId)).not.toContain(patientId);

    const alerts = await request(app).get('/api/v1/alerts').query({ acknowledged: 'false' }).set('Authorization', asha1);
    expect(alerts.body.alerts[0]).toMatchObject({ id: alertId, severity: 'URGENT' });
    const fus = await request(app).get('/api/v1/followups').query({ status: 'PENDING', from: '2026-12-01', to: '2026-12-31' }).set('Authorization', asha1);
    expect(fus.body.followUps.length).toBeGreaterThanOrEqual(1);
  });
});
