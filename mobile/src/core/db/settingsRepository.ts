import type { Db } from './types';

/** Small key/value store for non-sensitive preferences (language, last sync time, session worker id). */
export class SettingsRepository {
  constructor(private readonly db: Db) {}

  async get(key: string): Promise<string | null> {
    const r = await this.db.getFirstAsync<{ value: string }>('SELECT value FROM app_settings WHERE key = ?', [key]);
    return r?.value ?? null;
  }

  async set(key: string, value: string): Promise<void> {
    await this.db.runAsync(
      'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      [key, value],
    );
  }

  async remove(key: string): Promise<void> {
    await this.db.runAsync('DELETE FROM app_settings WHERE key = ?', [key]);
  }
}

export const SETTINGS = {
  language: 'ui_language',
  speechLanguage: 'speech_language',
  transcriptionMode: 'transcription_mode',
  sessionWorkerId: 'session_worker_id',
  lastSyncAt: 'last_sync_at',
  lastPullAt: 'last_pull_at',
  deviceId: 'device_id',
  seeded: 'demo_seeded_v1',
} as const;
