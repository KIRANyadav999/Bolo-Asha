/**
 * Offline-first push engine.
 *
 * Guarantees:
 *  - Records are already in SQLite before they reach the queue; the engine never deletes local data.
 *  - Each queue row id is the opId (idempotency key). Retrying the same row after a timeout,
 *    crash or duplicate tap can never create a second server record.
 *  - Items stuck in UPLOADING after the app was killed are reset to PENDING_UPLOAD on next run.
 *  - Network / 5xx failures: exponential backoff with jitter, item state FAILED, retried later.
 *  - Server "conflict" (someone else changed the record) → NEEDS_REVIEW, server copy kept for review.
 *  - Server "rejected" (validation) → NEEDS_REVIEW; PARENT_NOT_FOUND → retried (parent may be pending).
 *  - Parents are pushed before children.
 */
import type { SyncEntityType, SyncQueueItem, SyncState } from '@/domain/types';
import { ENTITY_PUSH_ORDER, type SyncQueueStore } from './syncQueueRepository';

export interface PushOperation {
  opId: string;
  entityType: Exclude<SyncEntityType, 'audio_upload'>;
  entityId: string;
  operation: 'upsert' | 'delete';
  baseVersion: number | null;
  clientUpdatedAt: string;
  payload: Record<string, unknown>;
}

export interface PushResult {
  opId: string;
  status: 'applied' | 'duplicate' | 'conflict' | 'rejected';
  serverVersion?: number;
  serverRecord?: unknown;
  error?: { code: string; message: string; details?: unknown };
}

export interface SyncTransport {
  push(body: { deviceId: string; operations: PushOperation[] }): Promise<{ results: PushResult[]; serverTime: string }>;
}

export interface EntityGateway {
  /** Builds the server payload from the CURRENT local row; null if the row no longer exists. */
  buildOperation(item: SyncQueueItem): Promise<PushOperation | null>;
  setEntitySyncState(entityType: SyncEntityType, entityId: string, state: SyncState, serverVersion?: number): Promise<void>;
  hasOtherPending(entityType: SyncEntityType, entityId: string, exceptQueueId: string): Promise<boolean>;
}

export interface SyncEngineDeps {
  queue: SyncQueueStore;
  gateway: EntityGateway;
  transport: SyncTransport;
  deviceId: string;
  now?: () => Date;
  random?: () => number;
  batchSize?: number;
}

export interface SyncRunSummary {
  status: 'ok' | 'offline' | 'not_configured' | 'failed' | 'busy';
  applied: number;
  duplicates: number;
  conflicts: number;
  rejected: number;
  failed: number;
  error?: string;
}

const BASE_DELAY_MS = 15_000;
const MAX_DELAY_MS = 6 * 60 * 60 * 1000; // 6 hours

/** Exponential backoff with ±20% jitter: 15s, 30s, 60s … capped at 6h. */
export function backoffDelayMs(attempts: number, random: () => number = Math.random): number {
  const exp = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** Math.max(0, attempts - 1));
  const jitter = exp * 0.2 * (random() * 2 - 1);
  return Math.round(Math.min(MAX_DELAY_MS, exp + jitter));
}

export class SyncEngine {
  private running = false;
  constructor(private readonly deps: SyncEngineDeps) {}

  private now() {
    return this.deps.now ? this.deps.now() : new Date();
  }

  async pushOnce(): Promise<SyncRunSummary> {
    const summary: SyncRunSummary = { status: 'ok', applied: 0, duplicates: 0, conflicts: 0, rejected: 0, failed: 0 };
    if (this.running) return { ...summary, status: 'busy' };
    this.running = true;
    const { queue, gateway, transport } = this.deps;
    try {
      await queue.resetInterrupted();
      const due = (await queue.due(this.now().toISOString(), this.deps.batchSize ?? 100))
        .filter((i) => i.entityType !== 'audio_upload')
        .sort((a, b) => ENTITY_PUSH_ORDER[a.entityType] - ENTITY_PUSH_ORDER[b.entityType]);
      if (!due.length) return summary;

      const ops: PushOperation[] = [];
      const items = new Map<string, SyncQueueItem>();
      for (const item of due) {
        const op = await gateway.buildOperation(item);
        if (!op) {
          await queue.remove(item.id); // entity vanished (e.g. draft discarded) — nothing to send
          continue;
        }
        ops.push(op);
        items.set(op.opId, item);
        await queue.markState(item.id, 'UPLOADING', { attempts: item.attempts + 1, lastError: null });
        await gateway.setEntitySyncState(item.entityType, item.entityId, 'UPLOADING');
      }
      if (!ops.length) return summary;

      let response: Awaited<ReturnType<SyncTransport['push']>>;
      try {
        response = await transport.push({ deviceId: this.deps.deviceId, operations: ops });
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        for (const item of items.values()) {
          await this.fail(item, message);
          summary.failed++;
        }
        return { ...summary, status: 'failed', error: message };
      }

      const byOp = new Map(response.results.map((r) => [r.opId, r]));
      for (const [opId, item] of items) {
        const r = byOp.get(opId);
        if (!r) {
          await this.fail(item, 'No result for operation');
          summary.failed++;
          continue;
        }
        if (r.status === 'applied' || r.status === 'duplicate') {
          await queue.remove(item.id);
          const stillPending = await gateway.hasOtherPending(item.entityType, item.entityId, item.id);
          await gateway.setEntitySyncState(item.entityType, item.entityId, stillPending ? 'PENDING_UPLOAD' : 'SYNCED', r.serverVersion);
          if (r.status === 'applied') summary.applied++;
          else summary.duplicates++;
        } else if (r.status === 'conflict') {
          await queue.markState(item.id, 'NEEDS_REVIEW', { lastError: JSON.stringify({ code: 'VERSION_CONFLICT', serverRecord: r.serverRecord ?? null }) });
          await gateway.setEntitySyncState(item.entityType, item.entityId, 'NEEDS_REVIEW');
          summary.conflicts++;
        } else if (r.error?.code === 'PARENT_NOT_FOUND' || r.error?.code === 'PERSISTENCE_ERROR') {
          await this.fail(item, r.error.code);
          summary.failed++;
        } else {
          await queue.markState(item.id, 'NEEDS_REVIEW', { lastError: JSON.stringify(r.error ?? { code: 'REJECTED' }) });
          await gateway.setEntitySyncState(item.entityType, item.entityId, 'NEEDS_REVIEW');
          summary.rejected++;
        }
      }
      return summary;
    } finally {
      this.running = false;
    }
  }

  private async fail(item: SyncQueueItem, message: string) {
    const attempts = item.attempts + 1;
    const next = new Date(this.now().getTime() + backoffDelayMs(attempts, this.deps.random));
    await this.deps.queue.markState(item.id, 'FAILED', { attempts, nextAttemptAt: next.toISOString(), lastError: message });
    await this.deps.gateway.setEntitySyncState(item.entityType, item.entityId, 'FAILED');
  }
}
