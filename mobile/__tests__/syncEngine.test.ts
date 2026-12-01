/**
 * Sync engine scenarios with in-memory fakes: server failure, weak connectivity (timeouts),
 * app killed during upload, duplicate upload, conflicting edits, rejected payloads, ordering.
 */
import { SyncEngine, backoffDelayMs, type EntityGateway, type PushOperation, type PushResult, type SyncTransport } from '@/features/sync/SyncEngine';
import { ENTITY_PUSH_ORDER, type SyncQueueStore } from '@/features/sync/syncQueueRepository';
import type { SyncEntityType, SyncQueueItem, SyncState } from '@/domain/types';
import { randomUUID } from 'crypto';

class MemoryQueue implements SyncQueueStore {
  items = new Map<string, SyncQueueItem>();
  async enqueue(entityType: SyncEntityType, entityId: string, operation: 'upsert' | 'delete' = 'upsert') {
    const t = '2026-01-01T00:00:00.000Z';
    const id = randomUUID();
    this.items.set(id, { id, entityType, entityId, operation, state: 'PENDING_UPLOAD', attempts: 0, nextAttemptAt: t, lastError: null, createdAt: t, updatedAt: t });
  }
  async due(now: string) {
    return [...this.items.values()].filter((i) => (i.state === 'PENDING_UPLOAD' || i.state === 'FAILED') && i.nextAttemptAt <= now);
  }
  async markState(id: string, state: SyncState, patch: any = {}) {
    const i = this.items.get(id)!;
    this.items.set(id, { ...i, state, attempts: patch.attempts ?? i.attempts, nextAttemptAt: patch.nextAttemptAt ?? i.nextAttemptAt, lastError: patch.lastError ?? null });
  }
  async remove(id: string) {
    this.items.delete(id);
  }
  async resetInterrupted() {
    let n = 0;
    for (const i of this.items.values()) if (i.state === 'UPLOADING') { i.state = 'PENDING_UPLOAD'; n++; }
    return n;
  }
  async counts() { return {} as any; }
  async list() { return [...this.items.values()]; }
}

class MemoryGateway implements EntityGateway {
  states = new Map<string, { state: SyncState; version?: number }>();
  missing = new Set<string>();
  async buildOperation(item: SyncQueueItem): Promise<PushOperation | null> {
    if (this.missing.has(item.entityId)) return null;
    return { opId: item.id, entityType: item.entityType as any, entityId: item.entityId, operation: item.operation, baseVersion: this.states.get(item.entityId)?.version ?? null, clientUpdatedAt: '2026-01-01T00:00:00.000Z', payload: {} };
  }
  async setEntitySyncState(_t: SyncEntityType, id: string, state: SyncState, version?: number) {
    this.states.set(id, { state, version: version ?? this.states.get(id)?.version });
  }
  async hasOtherPending() { return false; }
}

/** Fake server with idempotency by opId and optimistic concurrency by version. */
class FakeServer implements SyncTransport {
  processed = new Map<string, PushResult>();
  versions = new Map<string, number>();
  records = 0;
  fail: 'none' | 'network' | 'after_commit' = 'none';
  calls: PushOperation[][] = [];
  async push(body: { operations: PushOperation[] }) {
    this.calls.push(body.operations);
    if (this.fail === 'network') throw new Error('Network request failed');
    const results = body.operations.map((op): PushResult => {
      const prior = this.processed.get(op.opId);
      if (prior) return { ...prior, status: 'duplicate' };
      const current = this.versions.get(op.entityId);
      if (current === undefined) {
        this.versions.set(op.entityId, 1);
        this.records++;
        const r: PushResult = { opId: op.opId, status: 'applied', serverVersion: 1 };
        this.processed.set(op.opId, r);
        return r;
      }
      if (op.baseVersion !== current) return { opId: op.opId, status: 'conflict', serverVersion: current, serverRecord: { v: current } };
      this.versions.set(op.entityId, current + 1);
      const r: PushResult = { opId: op.opId, status: 'applied', serverVersion: current + 1 };
      this.processed.set(op.opId, r);
      return r;
    });
    if (this.fail === 'after_commit') throw new Error('timeout'); // server committed but response lost
    return { results, serverTime: new Date().toISOString() };
  }
}

const setup = () => {
  const queue = new MemoryQueue();
  const gateway = new MemoryGateway();
  const server = new FakeServer();
  let clock = new Date('2026-01-01T00:00:00.000Z');
  const engine = new SyncEngine({ queue, gateway, transport: server, deviceId: 'test-device', now: () => clock, random: () => 0.5 });
  return { queue, gateway, server, engine, advance: (ms: number) => (clock = new Date(clock.getTime() + ms)) };
};

describe('backoffDelayMs', () => {
  it('grows exponentially and is capped', () => {
    const r = () => 0.5; // zero jitter
    expect(backoffDelayMs(1, r)).toBe(15_000);
    expect(backoffDelayMs(2, r)).toBe(30_000);
    expect(backoffDelayMs(5, r)).toBe(240_000);
    expect(backoffDelayMs(50, r)).toBe(6 * 60 * 60 * 1000);
  });
  it('applies at most ±20% jitter', () => {
    expect(backoffDelayMs(3, () => 0)).toBe(48_000);
    expect(backoffDelayMs(3, () => 1)).toBe(72_000);
  });
});

describe('SyncEngine', () => {
  it('uploads pending records and marks them SYNCED with the server version', async () => {
    const { queue, gateway, engine, server } = setup();
    await queue.enqueue('patient', 'p1');
    const r = await engine.pushOnce();
    expect(r.applied).toBe(1);
    expect(queue.items.size).toBe(0);
    expect(gateway.states.get('p1')).toEqual({ state: 'SYNCED', version: 1 });
    expect(server.records).toBe(1);
  });

  it('airplane mode / server failure: keeps the item, marks FAILED and schedules a backoff retry', async () => {
    const { queue, gateway, engine, server, advance } = setup();
    await queue.enqueue('visit', 'v1');
    server.fail = 'network';
    const r = await engine.pushOnce();
    expect(r.status).toBe('failed');
    const item = [...queue.items.values()][0];
    expect(item.state).toBe('FAILED');
    expect(item.attempts).toBe(1);
    expect(gateway.states.get('v1')?.state).toBe('FAILED');
    // Not retried before the backoff expires
    server.fail = 'none';
    expect((await engine.pushOnce()).applied).toBe(0);
    advance(16_000);
    expect((await engine.pushOnce()).applied).toBe(1);
    expect(queue.items.size).toBe(0);
  });

  it('weak connectivity: response lost after server commit → retry is a duplicate, no second record', async () => {
    const { queue, engine, server, advance, gateway } = setup();
    await queue.enqueue('visit', 'v1');
    server.fail = 'after_commit';
    await engine.pushOnce();
    expect(server.records).toBe(1);
    server.fail = 'none';
    advance(60_000);
    const r = await engine.pushOnce();
    expect(r.duplicates).toBe(1);
    expect(server.records).toBe(1);
    expect(gateway.states.get('v1')?.state).toBe('SYNCED');
  });

  it('app terminated during upload: UPLOADING items are reset and re-sent with the same opId', async () => {
    const { queue, engine, server } = setup();
    await queue.enqueue('patient', 'p1');
    const item = [...queue.items.values()][0];
    await queue.markState(item.id, 'UPLOADING'); // simulate crash mid-upload
    await engine.pushOnce();
    expect(server.calls[0][0].opId).toBe(item.id);
    expect(queue.items.size).toBe(0);
  });

  it('duplicate upload of the same queue item never creates two server records', async () => {
    const { engine, server, queue } = setup();
    await queue.enqueue('patient', 'p1');
    const item = [...queue.items.values()][0];
    await server.push({ operations: [{ opId: item.id, entityType: 'patient', entityId: 'p1', operation: 'upsert', baseVersion: null, clientUpdatedAt: '', payload: {} }] });
    const r = await engine.pushOnce();
    expect(r.duplicates).toBe(1);
    expect(server.records).toBe(1);
  });

  it('conflicting edit (server changed meanwhile) → NEEDS_REVIEW, nothing overwritten', async () => {
    const { queue, gateway, engine, server } = setup();
    server.versions.set('p1', 3); // edited on server by a supervisor
    gateway.states.set('p1', { state: 'PENDING_UPLOAD', version: 2 });
    await queue.enqueue('patient', 'p1');
    const r = await engine.pushOnce();
    expect(r.conflicts).toBe(1);
    expect(server.versions.get('p1')).toBe(3);
    expect(gateway.states.get('p1')?.state).toBe('NEEDS_REVIEW');
    const item = [...queue.items.values()][0];
    expect(item.state).toBe('NEEDS_REVIEW');
    expect(JSON.parse(item.lastError!).code).toBe('VERSION_CONFLICT');
  });

  it('device restart: the persistent queue is simply processed by a fresh engine instance', async () => {
    const a = setup();
    await a.queue.enqueue('patient', 'p1');
    const fresh = new SyncEngine({ queue: a.queue, gateway: a.gateway, transport: a.server, deviceId: 'd', now: () => new Date('2026-01-01T00:00:00Z') });
    expect((await fresh.pushOnce()).applied).toBe(1);
  });

  it('pushes parents before children', async () => {
    const { queue, engine, server } = setup();
    await queue.enqueue('vital', 'vt1');
    await queue.enqueue('visit', 'v1');
    await queue.enqueue('patient', 'p1');
    await engine.pushOnce();
    const order = server.calls[0].map((o) => ENTITY_PUSH_ORDER[o.entityType]);
    expect(order).toEqual([...order].sort((x, y) => x - y));
  });

  it('removes queue items whose local entity no longer exists, without calling the server', async () => {
    const { queue, gateway, engine, server } = setup();
    await queue.enqueue('visit', 'gone');
    gateway.missing.add('gone');
    await engine.pushOnce();
    expect(queue.items.size).toBe(0);
    expect(server.calls).toHaveLength(0);
  });

  it('does not run twice concurrently', async () => {
    const { queue, engine } = setup();
    await queue.enqueue('patient', 'p1');
    const [a, b] = await Promise.all([engine.pushOnce(), engine.pushOnce()]);
    expect([a.status, b.status].sort()).toEqual(['busy', 'ok']);
  });
});
