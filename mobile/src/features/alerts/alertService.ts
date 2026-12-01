import type { Db } from '@/core/db/types';
import { writeAudit } from '@/core/db/audit';
import { nowISO, todayISO, addDays } from '@/core/utils/dates';
import { SqliteSyncQueueStore } from '@/features/sync/syncQueueRepository';
import { AlertRepository, FollowUpRepository } from './alertRepository';
import { VisitRepository } from '@/features/visits/visitRepository';

export class AlertService {
  private repo: AlertRepository;
  private queue: SqliteSyncQueueStore;
  constructor(private readonly db: Db) {
    this.repo = new AlertRepository(db);
    this.queue = new SqliteSyncQueueStore(db);
  }
  list(workerId: string, opts?: { acknowledged?: boolean; patientId?: string }) {
    return this.repo.list(workerId, opts);
  }
  /** Acknowledging records that the worker has read the instruction; it does not close the referral. */
  async acknowledge(id: string, workerId: string) {
    const before = await this.repo.get(id);
    const now = nowISO();
    await this.db.withTransactionAsync(async () => {
      await this.repo.acknowledge(id, now);
      await writeAudit(this.db, { entityType: 'alert', entityId: id, action: 'ACKNOWLEDGE', actorWorkerId: workerId, before });
      await this.queue.enqueue('alert', id);
    });
  }
}

export class FollowUpService {
  private repo: FollowUpRepository;
  private queue: SqliteSyncQueueStore;
  constructor(private readonly db: Db) {
    this.repo = new FollowUpRepository(db);
    this.queue = new SqliteSyncQueueStore(db);
  }
  listPending(workerId: string, patientId?: string) {
    return this.repo.listPending(workerId, patientId);
  }
  async markDone(id: string, workerId: string) {
    const before = await this.repo.get(id);
    await this.db.withTransactionAsync(async () => {
      await this.repo.setStatus(id, 'DONE', nowISO());
      await writeAudit(this.db, { entityType: 'follow_up', entityId: id, action: 'UPDATE', actorWorkerId: workerId, before, after: { status: 'DONE' } });
      await this.queue.enqueue('follow_up', id);
    });
  }
}

export interface DashboardStats {
  completedToday: number;
  drafts: number;
  followUpsDue7d: number;
  urgentAlerts: number;
  pendingSync: number;
  needsReview: number;
}

export async function getDashboardStats(db: Db, workerId: string): Promise<DashboardStats> {
  const today = todayISO();
  const visits = new VisitRepository(db);
  const fus = new FollowUpRepository(db);
  const alerts = new AlertRepository(db);
  const queue = new SqliteSyncQueueStore(db);
  const [completedToday, drafts, followUpsDue7d, urgentAlerts, counts, audio] = await Promise.all([
    visits.countCompletedOn(workerId, today),
    visits.countDrafts(workerId),
    fus.countDueWithin(workerId, today, addDays(today, 7)),
    alerts.countOpen(workerId, ['URGENT', 'HIGH']),
    queue.counts(),
    db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM audio_recordings WHERE state IN ('PENDING_UPLOAD','FAILED','UPLOADING') AND deleted_at IS NULL`, []),
  ]);
  return {
    completedToday,
    drafts,
    followUpsDue7d,
    urgentAlerts,
    pendingSync: counts.PENDING_UPLOAD + counts.FAILED + counts.UPLOADING + (audio?.n ?? 0),
    needsReview: counts.NEEDS_REVIEW,
  };
}
