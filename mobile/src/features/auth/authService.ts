/**
 * Authentication.
 *  - Online (backend configured + internet): POST /auth/login, JWT kept in secure storage.
 *    A salted PIN hash is cached locally so the worker can sign in offline later.
 *  - Offline: verifies the PIN against the locally cached hash. PINs are never stored in plain text.
 *  - Lockout: 5 failed attempts → 30 s wait (in-memory; resets when the app restarts).
 */
import type { Db } from '@/core/db/types';
import type { ASHAWorker } from '@/domain/types';
import { LoginInputSchema } from '@/domain/schemas';
import { ApiError, apiRequest } from '@/core/api/apiClient';
import { isBackendConfigured } from '@/core/config/appConfig';
import { isOnline } from '@/core/network/network';
import { hashPin, randomHex, safeEqual } from '@/core/security/crypto';
import { tokenStorage } from '@/core/security/secureStorage';
import { nowISO } from '@/core/utils/dates';
import { SETTINGS, SettingsRepository } from '@/core/db/settingsRepository';

interface WorkerRow {
  id: string; worker_code: string; name: string; phone: string | null; village: string | null; role: ASHAWorker['role'];
  pin_hash: string; pin_salt: string; created_at: string; updated_at: string; deleted_at: string | null;
}
const mapWorker = (r: WorkerRow): ASHAWorker => ({
  id: r.id, workerCode: r.worker_code, name: r.name, phone: r.phone, village: r.village, role: r.role, pinHash: r.pin_hash,
  pinSalt: r.pin_salt, createdAt: r.created_at, updatedAt: r.updated_at, deletedAt: r.deleted_at,
});

export type LoginResult =
  | { ok: true; worker: ASHAWorker; mode: 'online' | 'offline' }
  | { ok: false; error: 'invalid' | 'locked' | 'validation'; retryAfterSec?: number; message?: string };

const MAX_FAILURES = 5;
const LOCK_MS = 30_000;
let failures = 0;
let lockedUntil = 0;

export class AuthService {
  private settings: SettingsRepository;
  constructor(private readonly db: Db) {
    this.settings = new SettingsRepository(db);
  }

  async getWorker(id: string): Promise<ASHAWorker | null> {
    const r = await this.db.getFirstAsync<WorkerRow>('SELECT * FROM asha_workers WHERE id = ? AND deleted_at IS NULL', [id]);
    return r ? mapWorker(r) : null;
  }

  async currentWorker(): Promise<ASHAWorker | null> {
    const id = await this.settings.get(SETTINGS.sessionWorkerId);
    return id ? this.getWorker(id) : null;
  }

  async upsertWorker(w: Omit<ASHAWorker, 'pinHash' | 'pinSalt' | 'createdAt' | 'updatedAt' | 'deletedAt'>, pin: string) {
    const salt = await randomHex(16);
    const hash = await hashPin(pin, salt);
    const now = nowISO();
    await this.db.runAsync(
      `INSERT INTO asha_workers (id, worker_code, name, phone, village, role, pin_hash, pin_salt, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET worker_code = excluded.worker_code, name = excluded.name, village = excluded.village,
         role = excluded.role, pin_hash = excluded.pin_hash, pin_salt = excluded.pin_salt, updated_at = excluded.updated_at`,
      [w.id, w.workerCode, w.name, w.phone, w.village, w.role, hash, salt, now, now],
    );
  }

  async login(workerCode: string, pin: string): Promise<LoginResult> {
    const parsed = LoginInputSchema.safeParse({ workerCode, pin });
    if (!parsed.success) return { ok: false, error: 'validation', message: parsed.error.issues[0]?.message };
    if (Date.now() < lockedUntil) return { ok: false, error: 'locked', retryAfterSec: Math.ceil((lockedUntil - Date.now()) / 1000) };
    const code = parsed.data.workerCode.toUpperCase();

    if (isBackendConfigured() && (await isOnline())) {
      try {
        const res = await apiRequest<{ accessToken: string; worker: { id: string; workerCode: string; name: string; role: ASHAWorker['role']; village: string | null } }>(
          '/auth/login', { method: 'POST', body: { workerCode: code, pin: parsed.data.pin }, auth: false });
        await tokenStorage.set(res.accessToken);
        await this.upsertWorker({ id: res.worker.id, workerCode: res.worker.workerCode, name: res.worker.name, phone: null, village: res.worker.village, role: res.worker.role }, parsed.data.pin);
        return this.success(res.worker.id, 'online');
      } catch (e) {
        if (e instanceof ApiError && (e.kind === 'UNAUTHORIZED' || e.kind === 'CLIENT')) return this.failure();
        // Network/server problem → fall through to offline verification.
      }
    }

    const row = await this.db.getFirstAsync<WorkerRow>('SELECT * FROM asha_workers WHERE worker_code = ? AND deleted_at IS NULL', [code]);
    if (!row) return this.failure();
    const hash = await hashPin(parsed.data.pin, row.pin_salt);
    if (!safeEqual(hash, row.pin_hash)) return this.failure();
    return this.success(row.id, 'offline');
  }

  private async success(workerId: string, mode: 'online' | 'offline'): Promise<LoginResult> {
    failures = 0;
    await this.settings.set(SETTINGS.sessionWorkerId, workerId);
    return { ok: true, worker: (await this.getWorker(workerId))!, mode };
  }

  private failure(): LoginResult {
    failures++;
    if (failures >= MAX_FAILURES) {
      lockedUntil = Date.now() + LOCK_MS;
      failures = 0;
      return { ok: false, error: 'locked', retryAfterSec: LOCK_MS / 1000 };
    }
    return { ok: false, error: 'invalid' };
  }

  async logout() {
    await tokenStorage.clear();
    await this.settings.remove(SETTINGS.sessionWorkerId);
  }
}
