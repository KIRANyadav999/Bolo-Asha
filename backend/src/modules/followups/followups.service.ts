import type { PrismaClient, Prisma } from '@prisma/client';
import { z } from 'zod';
import { canSeeAll, type AuthContext } from '../../types';
import { ListFollowUpsQuery } from './followups.schema';

export class FollowUpsService {
  constructor(private readonly prisma: PrismaClient) {}

  list(actor: AuthContext, q: z.infer<typeof ListFollowUpsQuery>) {
    const where: Prisma.FollowUpWhereInput = {
      deletedAt: null,
      ...(canSeeAll(actor.role) ? {} : { patient: { workerId: actor.workerId } }),
      ...(q.status ? { status: q.status } : {}),
      ...(q.from || q.to ? { dueDate: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lte: q.to } : {}) } } : {}),
    };
    return this.prisma.followUp.findMany({ where, orderBy: { dueDate: 'asc' }, take: 500 });
  }
}
