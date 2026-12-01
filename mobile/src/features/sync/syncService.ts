/**
 * Orchestrates a full sync: push queued changes → pull server changes → retry queued audio →
 * apply audio retention. Used by the "Sync now" button, app foreground and the background task.
 */
import type { Db } from '@/core/db/types';
import { ApiError, apiRequest } from '@/core/api/apiClient';
import { isBackendConfigured } from '@/core/config/appConfig';
import { isOnline } from '@/core/network/network';
import { tokenStorage } from '@/core/security/secureStorage';
import { newId } from '@/core/security/crypto';
import { SETTINGS, SettingsRepository } from '@/core/db/settingsRepository';
import { AudioService } from '@/features/speech/audioService';
import { getSpeechProvider } from '@/features/speech/providers';
import { SyncEngine, type PushOperation, type PushResult, type SyncRunSummary } from './SyncEngine';
import { SqliteEntityGateway } from './sqliteGateway';
import { SqliteSyncQueueStore } from './syncQueueRepository';

export interface FullSyncResult extends SyncRunSummary {
  pulled: number;
  pullConflicts: number;
  audioTranscribed: number;
  reason?: 'not_configured' | 'offline' | 'not_signed_in_online';
}

async function deviceId(settings: SettingsRepository) {
  let id = await settings.get(SETTINGS.deviceId);
  if (!id) {
    id = newId();
    await settings.set(SETTINGS.deviceId, id);
  }
  return id;
}

let inFlight: Promise<FullSyncResult> | null = null;

export function runFullSync(db: Db): Promise<FullSyncResult> {
  if (!inFlight) inFlight = doSync(db).finally(() => (inFlight = null));
  return inFlight;
}

async function doSync(db: Db): Promise<FullSyncResult> {
  const empty: FullSyncResult = { status: 'ok', applied: 0, duplicates: 0, conflicts: 0, rejected: 0, failed: 0, pulled: 0, pullConflicts: 0, audioTranscribed: 0 };
  if (!isBackendConfigured()) return { ...empty, status: 'not_configured', reason: 'not_configured' };
  if (!(await isOnline())) return { ...empty, status: 'offline', reason: 'offline' };
  if (!(await tokenStorage.get())) return { ...empty, status: 'failed', reason: 'not_signed_in_online' };

  const settings = new SettingsRepository(db);
  const gateway = new SqliteEntityGateway(db);
  const engine = new SyncEngine({
    queue: new SqliteSyncQueueStore(db),
    gateway,
    deviceId: await deviceId(settings),
    transport: {
      push: async (body: { deviceId: string; operations: PushOperation[] }) => {
        try {
          return await apiRequest<{ results: PushResult[]; serverTime: string }>('/sync/push', { method: 'POST', body });
        } catch (e) {
          if (e instanceof ApiError && e.kind === 'UNAUTHORIZED') {
            await tokenStorage.clear(); // expired session: worker must sign in again online
            throw new Error('UNAUTHORIZED');
          }
          throw e;
        }
      },
    },
  });

  const push = await engine.pushOnce();
  const result: FullSyncResult = { ...empty, ...push };
  if (push.error === 'UNAUTHORIZED') result.reason = 'not_signed_in_online';
  if (push.status === 'failed') return result;

  // Pull
  try {
    const since = await settings.get(SETTINGS.lastPullAt);
    const res = await apiRequest<{ changes: Array<{ entityType: string; entityId: string; version: number; deleted: boolean; payload: unknown }>; serverTime: string }>(
      `/sync/pull${since ? `?since=${encodeURIComponent(since)}` : ''}`,
    );
    for (const change of res.changes) {
      const r = await gateway.applyServerChange(change);
      if (r === 'applied') result.pulled++;
      if (r === 'conflict') result.pullConflicts++;
    }
    await settings.set(SETTINGS.lastPullAt, res.serverTime);
  } catch (e) {
    result.status = 'failed';
    result.error = e instanceof Error ? e.message : String(e);
  }

  // Audio retries + retention (never deletes unconfirmed audio)
  const audio = new AudioService(db);
  result.audioTranscribed = await audio.processQueue(getSpeechProvider()).catch(() => 0);
  await audio.applyRetention().catch(() => 0);

  await settings.set(SETTINGS.lastSyncAt, new Date().toISOString());
  return result;
}
