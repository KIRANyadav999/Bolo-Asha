import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { IDS, bearer, makeApp, tokenFor } from './helpers';

describe('health', () => {
  it('reports db ok and providers not configured', async () => {
    const res = await request(makeApp()).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', db: 'ok', speechProvider: 'not_configured', llmProvider: 'not_configured' });
    expect(res.headers['x-request-id']).toBeTruthy();
  });
  it('reports db down with 503', async () => {
    const res = await request(makeApp({ db: { ping: async () => false } })).get('/api/v1/health');
    expect(res.status).toBe(503);
    expect(res.body.db).toBe('down');
  });
});

describe('auth', () => {
  const app = makeApp();

  it('logs in with valid worker code and PIN', async () => {
    const res = await request(app).post('/api/v1/auth/login').send({ workerCode: 'ASHA-T-01', pin: '1234' });
    expect(res.status).toBe(200);
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.expiresIn).toBe(3600);
    expect(res.body.worker).toMatchObject({ id: IDS.asha1, workerCode: 'ASHA-T-01', role: 'ASHA' });
    expect(res.body.worker.passwordHash).toBeUndefined();
  });

  it('rejects a wrong PIN', async () => {
    const res = await request(app).post('/api/v1/auth/login').send({ workerCode: 'ASHA-T-01', pin: '9999' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(res.body.requestId).toEqual(expect.any(String));
  });

  it('rejects an unknown worker with the same error', async () => {
    const res = await request(app).post('/api/v1/auth/login').send({ workerCode: 'NOPE-01', pin: '1234' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('validates the login body', async () => {
    const res = await request(app).post('/api/v1/auth/login').send({ workerCode: 'ASHA-T-01', pin: 'abcd', extra: 1 });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.length).toBeGreaterThan(0);
  });

  it('returns 400 INVALID_JSON for malformed JSON', async () => {
    const res = await request(app).post('/api/v1/auth/login').set('content-type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });

  it('rate-limits login attempts', async () => {
    const { makeDeps } = await import('./helpers');
    const { createApp } = await import('../src/app');
    const deps = makeDeps();
    deps.config.rateLimits.loginPer15Min = 2;
    const limited = createApp(deps);
    for (let i = 0; i < 2; i++) await request(limited).post('/api/v1/auth/login').send({ workerCode: 'X-000', pin: '0000' });
    const res = await request(limited).post('/api/v1/auth/login').send({ workerCode: 'X-000', pin: '0000' });
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
  });
});

describe('authorization', () => {
  const app = makeApp();

  it('401 without a token', async () => {
    const res = await request(app).get('/api/v1/patients');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('401 with a token signed by another secret', async () => {
    const res = await request(app)
      .get('/api/v1/workers/me')
      .set('Authorization', `Bearer ${tokenFor(IDS.asha1, 'ASHA', 'some-other-secret-some-other-secret!!')}`);
    expect(res.status).toBe(401);
  });

  it('403 when an ASHA calls a supervisor-only route', async () => {
    const res = await request(app).get('/api/v1/workers').set(bearer(IDS.asha1));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('200 when a supervisor calls the same route', async () => {
    const res = await request(app).get('/api/v1/workers').set(bearer(IDS.sup, 'SUPERVISOR'));
    expect(res.status).toBe(200);
    expect(res.body.workers).toHaveLength(3);
    expect(res.body.workers[0].passwordHash).toBeUndefined();
  });

  it('validates path params before touching services', async () => {
    const res = await request(app).get('/api/v1/patients/not-a-uuid').set(bearer(IDS.asha1));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('validates patient creation bodies', async () => {
    const res = await request(app).post('/api/v1/patients').set(bearer(IDS.asha1)).send({ id: 'x', fullName: '' });
    expect(res.status).toBe(400);
  });

  it('returns a JSON 404 for unknown routes', async () => {
    const res = await request(app).get('/api/v1/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
