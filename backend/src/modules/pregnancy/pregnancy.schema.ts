import { z } from 'zod';
import { zDate, zUuid } from '../../lib/zod';

export const PregnancyPayload = z
  .object({
    patientId: zUuid,
    lmpDate: zDate.nullable().optional(),
    eddDate: zDate.nullable().optional(),
    gravida: z.number().int().min(0).max(20).nullable().optional(),
    parity: z.number().int().min(0).max(20).nullable().optional(),
    highRisk: z.boolean().default(false),
    status: z.enum(['ACTIVE', 'DELIVERED', 'ENDED']).default('ACTIVE'),
  })
  .strict();
