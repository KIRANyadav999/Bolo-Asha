/**
 * Voice-note storage and the persistent transcription upload queue.
 *
 *  - Recordings are copied from the recorder's cache into the app's document directory
 *    (cache files may be purged by Android) and registered in SQLite before anything else.
 *  - Upload attempts use exponential backoff; state is persisted so retries survive app restarts.
 *  - Audio is NEVER deleted until the server confirmed processing (SYNCED) AND the retention
 *    period has passed (EXPO_PUBLIC_AUDIO_RETENTION_DAYS).
 */
import { Directory, File, Paths } from 'expo-file-system';
import type { Db } from '@/core/db/types';
import type { AudioRecording, SyncState } from '@/domain/types';
import { newId } from '@/core/security/crypto';
import { nowISO } from '@/core/utils/dates';
import { appConfig } from '@/core/config/appConfig';
import { backoffDelayMs } from '@/features/sync/SyncEngine';
import type { TranscriptionMode } from '@/core/i18n/languages';
import type { SpeechProvider, TranscriptionOutcome } from './SpeechProvider';

interface AudioRow {
  id: string; visit_id: string | null; file_uri: string; duration_ms: number; language_code: string; mode: TranscriptionMode;
  state: SyncState; attempts: number; next_attempt_at: string | null; transcript: string | null; detected_language: string | null;
  last_error: string | null; retain_until: string | null; created_at: string; updated_at: string; deleted_at: string | null;
}

export interface AudioItem extends Omit<AudioRecording, 'visitId'> {
  /** null until the worker picks the patient for a voice note recorded from the home screen */
  visitId: string | null;
  mode: TranscriptionMode;
  attempts: number;
  nextAttemptAt: string | null;
}

const map = (r: AudioRow): AudioItem => ({
  id: r.id, visitId: r.visit_id, fileUri: r.file_uri, durationMs: r.duration_ms, languageCode: r.language_code, mode: r.mode,
  state: r.state, attempts: r.attempts, nextAttemptAt: r.next_attempt_at, transcript: r.transcript,
  detectedLanguage: r.detected_language, lastError: r.last_error, retainUntil: r.retain_until, createdAt: r.created_at,
  updatedAt: r.updated_at, deletedAt: r.deleted_at,
});

/** Web only: blob: URLs die on reload, so keep the bytes as a data: URL in SQLite (≤30 s clips are small). */
async function persistWebRecording(tempUri: string): Promise<string> {
  const blob = await (await fetch(tempUri)).blob();
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function persistRecording(tempUri: string, id: string): string {
  const dir = new Directory(Paths.document, 'audio');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const ext = tempUri.split('.').pop() || 'm4a';
  const src = new File(tempUri);
  const dest = new File(dir, `${id}.${ext}`);
  src.copy(dest);
  return dest.uri;
}

export class AudioService {
  constructor(private readonly db: Db) {}

  async saveRecording(visitId: string | null, tempUri: string, durationMs: number, languageCode: string, mode: TranscriptionMode): Promise<AudioItem> {
    const id = newId();
    const fileUri = process.env.EXPO_OS === 'web' ? await persistWebRecording(tempUri) : persistRecording(tempUri, id);
    const now = nowISO();
    await this.db.runAsync(
      `INSERT INTO audio_recordings (id, visit_id, file_uri, duration_ms, language_code, mode, state, attempts, next_attempt_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'PENDING_UPLOAD', 0, ?, ?, ?)`,
      [id, visitId, fileUri, Math.round(durationMs), languageCode, mode, now, now, now],
    );
    return (await this.get(id))!;
  }

  /** Links a voice note recorded from the home screen to the visit created for the chosen patient. */
  async attachToVisit(id: string, visitId: string) {
    await this.db.runAsync('UPDATE audio_recordings SET visit_id = ?, updated_at = ? WHERE id = ?', [visitId, nowISO(), id]);
  }

  async get(id: string) {
    const r = await this.db.getFirstAsync<AudioRow>('SELECT * FROM audio_recordings WHERE id = ?', [id]);
    return r ? map(r) : null;
  }

  async latestForVisit(visitId: string) {
    const r = await this.db.getFirstAsync<AudioRow>('SELECT * FROM audio_recordings WHERE visit_id = ? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1', [visitId]);
    return r ? map(r) : null;
  }

  /** Voice notes recorded from the home screen that are not yet linked to a patient visit. */
  async listUnassigned(): Promise<AudioItem[]> {
    const rows = await this.db.getAllAsync<AudioRow>('SELECT * FROM audio_recordings WHERE visit_id IS NULL AND deleted_at IS NULL ORDER BY created_at DESC', []);
    return rows.map(map);
  }

  async pendingCount(): Promise<number> {
    const r = await this.db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM audio_recordings WHERE state IN ('PENDING_UPLOAD','UPLOADING','FAILED') AND deleted_at IS NULL`, []);
    return r?.n ?? 0;
  }

  private async setState(id: string, state: SyncState, patch: Partial<{ attempts: number; next: string | null; transcript: string; detected: string | null; error: string | null; retainUntil: string }> = {}) {
    await this.db.runAsync(
      `UPDATE audio_recordings SET state = ?, attempts = COALESCE(?, attempts), next_attempt_at = ?, transcript = COALESCE(?, transcript),
        detected_language = COALESCE(?, detected_language), last_error = ?, retain_until = COALESCE(?, retain_until), updated_at = ? WHERE id = ?`,
      [state, patch.attempts ?? null, patch.next ?? null, patch.transcript ?? null, patch.detected ?? null, patch.error ?? null,
        patch.retainUntil ?? null, nowISO(), id],
    );
  }

  /** Transcribe one recording now (user pressed "Convert to text"). */
  async transcribe(id: string, provider: SpeechProvider): Promise<TranscriptionOutcome> {
    const item = await this.get(id);
    if (!item) return { status: 'permanent_error', message: 'NOT_FOUND' };
    await this.setState(id, 'UPLOADING', { attempts: item.attempts + 1 });
    const outcome = await provider.transcribe({ audioUri: item.fileUri, languageCode: item.languageCode, mode: item.mode, idempotencyKey: item.id });
    const attempts = item.attempts + 1;
    switch (outcome.status) {
      case 'success': {
        const retain = new Date(Date.now() + appConfig.audioRetentionDays * 86400_000).toISOString();
        // Mock output is never treated as a confirmed server result.
        await this.setState(id, outcome.isMock ? 'NEEDS_REVIEW' : 'SYNCED', { transcript: outcome.transcript, detected: outcome.detectedLanguage, retainUntil: retain });
        break;
      }
      case 'offline':
      case 'retryable_error':
        await this.setState(id, 'FAILED', {
          attempts,
          next: new Date(Date.now() + backoffDelayMs(attempts)).toISOString(),
          error: outcome.status === 'offline' ? 'OFFLINE' : outcome.message,
        });
        break;
      case 'unauthorized':
        // Keep queued; retried right after the worker signs in again (syncNow → processQueue).
        await this.setState(id, 'PENDING_UPLOAD', { attempts: item.attempts, next: null, error: 'UNAUTHORIZED' });
        break;
      case 'not_configured':
        // Keep the audio and leave it queued; it will be sent once a server/provider is configured.
        await this.setState(id, 'PENDING_UPLOAD', { attempts, next: new Date(Date.now() + 6 * 3600_000).toISOString(), error: outcome.reason });
        break;
      case 'unavailable':
      case 'permanent_error':
        await this.setState(id, 'NEEDS_REVIEW', { attempts, error: outcome.status === 'unavailable' ? outcome.reason : outcome.message });
        break;
    }
    return outcome;
  }

  /** Background/foreground retry of queued recordings whose backoff has expired. */
  async processQueue(provider: SpeechProvider, limit = 3): Promise<number> {
    await this.db.runAsync(`UPDATE audio_recordings SET state = 'PENDING_UPLOAD' WHERE state = 'UPLOADING'`, []); // interrupted uploads
    const due = await this.db.getAllAsync<AudioRow>(
      `SELECT * FROM audio_recordings WHERE state IN ('PENDING_UPLOAD','FAILED') AND deleted_at IS NULL AND (next_attempt_at IS NULL OR next_attempt_at <= ?)
       ORDER BY created_at LIMIT ?`,
      [nowISO(), limit],
    );
    let done = 0;
    for (const r of due) {
      const outcome = await this.transcribe(r.id, provider);
      if (outcome.status === 'success') done++;
      if (outcome.status === 'offline' || outcome.status === 'not_configured' || outcome.status === 'unauthorized') break;
    }
    return done;
  }

  /** Deletes audio files only when processing is confirmed AND the retention period has passed. */
  async applyRetention(): Promise<number> {
    const rows = await this.db.getAllAsync<AudioRow>(
      `SELECT * FROM audio_recordings WHERE state = 'SYNCED' AND deleted_at IS NULL AND retain_until IS NOT NULL AND retain_until <= ?`,
      [nowISO()],
    );
    for (const r of rows) {
      try {
        if (process.env.EXPO_OS !== 'web') {
          const f = new File(r.file_uri);
          if (f.exists) f.delete();
        }
        await this.db.runAsync('UPDATE audio_recordings SET deleted_at = ?, updated_at = ? WHERE id = ?', [nowISO(), nowISO(), r.id]);
      } catch {
        // leave it for the next run
      }
    }
    return rows.length;
  }
}
