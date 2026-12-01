import { z } from 'zod';
import { zDate, zUuid } from '../../lib/zod';

export const FOLLOWUP_STATUS = ['PENDING', 'DONE', 'MISSED'] as const;

export const FollowUpPayload = z
  .object({
    patientId: zUuid,
    visitId: zUuid.nullable().optional(),
    dueDate: zDate,
    reason: z.string().min(1).max(500),
    status: z.enum(FOLLOWUP_STATUS).default('PENDING'),
  })
  .strict();

export const ListFollowUpsQuery = z
  .object({
    status: z.enum(FOLLOWUP_STATUS).optional(),
    from: zDate.optional(),
    to: zDate.optional(),
  })
  .strict();
