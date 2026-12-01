import bcrypt from 'bcryptjs';
import { createApp, type AppDeps } from '../src/app';
import { loadConfig } from '../src/lib/env';
import { createLogger } from '../src/lib/logger';
import { signAccessToken } from '../src/lib/jwt';
import { AuthService } from '../src/modules/auth/auth.service';
import type { WorkerRecord, WorkerRepository } from '../src/modules/workers/workers.repository';
import { NotConfiguredSpeechProvider } from '../src/modules/speech/notConfigured.provider';
import { NotConfiguredLlmProvider } from '../src/modules/extraction/llm.providers';
import { ExtractionService } from '../src/modules/extraction/extraction.service';
import { SyncService } from '../src/modules/sync/sync.service';
import { ENTITY_REGISTRY } from '../src/modules/sync/sync.registry';
import type { EntityRecord, StoredOperation, SyncRepository, SyncTx } from '../src/modules/sync/sync.repository';
import type { Change, EntityType, OpResult } from '../src/modules/sync/sync.schema';
import type { WorkerRole } from '../src/types';

export const TEST_SECRET = 'test-secret-that-is-definitely-longer-than-32-chars';

export const IDS = {
  asha1: '00000000-0000-4000-8000-0000000000a1',
  asha2: '00000000-0000-4000-8000-0000000000a2',
  sup: '00000000-0000-4000-8000-0000000000b1',
};

const hash = bcrypt.hashSync('1234', 4);
export const WORKERS: WorkerRecord[] = [
  { id: IDS.asha1, workerCode: 'ASHA-T-01', name: 'Test ASHA 1', phone: null, passwordHash: hash, role: 'ASHA', village: 'V', subcentre: 'S', language: 'te-IN' },
  { id: IDS.asha2, workerCode: 'ASHA-T-02', name: 'Test ASHA 2', phone: null, passwordHash: hash, role: 'ASHA', village: 'V', subcentre: 'S', language: 'hi-IN' },
  { id: IDS.sup, workerCode: 'SUP-T-01', name: 'Test Supervisor', phone: null, passwordHash: hash, role: 'SUPERVISOR', village: null, subcentre: 'S', language: 'en-IN' },
];

export class InMemoryWorkerRepository implements WorkerRepository {
  async findByCode(code: string) {
    return WORKERS.find((w) => w.workerCode === code) ?? null;
  }
  async findById(id: string) {
    return WORKERS.find((w) => w.id === id) ?? null;
  }
  async list() {
    return WORKERS;
  }
}

/** In-memory SyncRepository mirroring the Prisma implementation's semantics (with rollback on throw). */
export class InMemorySyncRepository implements SyncRepository {
  tables = new Map<EntityType, Map<string, EntityRecord>>();
  processed = new Map<string, StoredOperation>();
  audits: unknown[] = [];

  private table(t: EntityType) {
    if (!this.tables.has(t)) this.tables.set(t, new Map());
    return this.tables.get(t)!;
  }

  private patientOwnerSync(id: string) {
    return (this.table('patient').get(id)?.workerId as string | undefined) ?? null;
  }
  private visitOwnerSync(id: string) {
    const v = this.table('visit').get(id);
    return v ? this.patientOwnerSync(v.patientId as string) : null;
  }

  async transaction<T>(fn: (tx: SyncTx) => Promise<T>): Promise<T> {
    const snapshot = structuredClone({ tables: this.tables, processed: this.processed, audits: this.audits });
    const tx: SyncTx = {
      getProcessed: async (opId) => this.processed.get(opId) ?? null,
      saveProcessed: async (opId, workerId, result: OpResult) => {
        this.processed.set(opId, { workerId, result: structuredClone(result) });
      },
      find: async (type, id) => structuredClone(this.table(type).get(id) ?? null),
      create: async (type, data) => {
        if (this.table(type).has(data.id as string)) throw new Error('unique violation');
        const now = new Date();
        const rec = { deletedAt: null, ...data, createdAt: now, updatedAt: now } as unknown as EntityRecord;
        this.table(type).set(rec.id, rec);
        return structuredClone(rec);
      },
      updateIfVersion: async (type, id, expected, data) => {
        const cur = this.table(type).get(id);
        if (!cur || cur.version !== expected) return null;
        const next = { ...cur, ...data, updatedAt: new Date(Date.now() + 1) } as EntityRecord;
        this.table(type).set(id, next);
        return structuredClone(next);
      },
      patientOwner: async (id) => this.patientOwnerSync(id),
      visitOwner: async (id) => this.visitOwnerSync(id),
      audit: async (e) => {
        this.audits.push(e);
      },
    };
    try {
      return await fn(tx);
    } catch (err) {
      this.tables = snapshot.tables;
      this.processed = snapshot.processed;
      this.audits = snapshot.audits;
      throw err;
    }
  }

  async changesSince(workerId: string | null, since: Date | null): Promise<Change[]> {
    const out: Change[] = [];
    for (const [type, rows] of this.tables) {
      const owner = ENTITY_REGISTRY[type].owner;
      for (const r of rows.values()) {
        const w =
          owner === 'self' ? (r.workerId as string) : owner === 'patient' ? this.patientOwnerSync(r.patientId as string) : this.visitOwnerSync(r.visitId as string);
        if (workerId !== null && w !== workerId) continue;
        const updatedAt = r.updatedAt as Date;
        if (since && updatedAt < since) continue;
        out.push({ entityType: type, entityId: r.id, version: r.version, updatedAt: updatedAt.toISOString(), deleted: r.deletedAt !== null, payload: JSON.parse(JSON.stringify(r)) });
      }
    }
    return out;
  }
}

const notUsed = new Proxy({}, { get: () => () => Promise.reject(new Error('DB-backed service not available in unit tests')) }) as any;

export function makeDeps(overrides: Partial<AppDeps> = {}): AppDeps {
  const config = loadConfig({ NODE_ENV: 'test', JWT_SECRET: TEST_SECRET, LOG_LEVEL: 'silent', LOGIN_RATE_LIMIT_PER_15MIN: '1000' });
  const workers = new InMemoryWorkerRepository();
  return {
    config,
    logger: createLogger('silent'),
    db: { ping: async () => true },
    workers,
    auth: new AuthService(workers, { secret: config.jwtSecret, expiresIn: '1h' }),
    patients: notUsed,
    visits: notUsed,
    followUps: notUsed,
    alerts: notUsed,
    speech: new NotConfiguredSpeechProvider(),
    extraction: new ExtractionService(new NotConfiguredLlmProvider()),
    sync: new SyncService(new InMemorySyncRepository()),
    ...overrides,
  };
}

export const makeApp = (overrides: Partial<AppDeps> = {}) => createApp(makeDeps(overrides));

export function tokenFor(workerId: string, role: WorkerRole = 'ASHA', secret = TEST_SECRET) {
  return signAccessToken({ sub: workerId, role, workerCode: 'X' }, secret, '1h').token;
}
export const bearer = (workerId: string, role: WorkerRole = 'ASHA') => ({ Authorization: `Bearer ${tokenFor(workerId, role)}` });
