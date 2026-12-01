import type { PrismaClient, Prisma } from '@prisma/client';
import { z } from 'zod';
import { canSeeAll, type AuthContext } from '../../types';
import { ListAlertsQuery } from './alerts.schema';

const SEVERITY_RANK = { URGENT: 0, HIGH: 1, MODERATE: 2, INFO: 3 } as const;

export class AlertsService {
  constructor(private readonly prisma: PrismaClient) {}

  async list(actor: AuthContext, q: z.infer<typeof ListAlertsQuery>) {
    const where: Prisma.AlertWhereInput = {
      deletedAt: null,
      ...(canSeeAll(actor.role) ? {} : { patient: { workerId: actor.workerId } }),
      ...(q.acknowledged ? { acknowledged: q.acknowledged === 'true' } : {}),
    };
    const alerts = await this.prisma.alert.findMany({ where, orderBy: { createdAt: 'desc' }, take: 500 });
    return alerts.sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
  }
}
