import { z } from 'zod';
import { zDate, zUuid } from '../../lib/zod';

export const ALERT_SEVERITY = ['URGENT', 'HIGH', 'MODERATE', 'INFO'] as const;

/** Alerts are produced by the on-device deterministic rules engine; the server only stores them. */
export const AlertPayload = z
  .object({
    patientId: zUuid,
    visitId: zUuid.nullable().optional(),
    ruleId: z.string().min(1).max(100),
    ruleVersion: z.string().min(1).max(50),
    protocolId: z.string().min(1).max(100),
    severity: z.enum(ALERT_SEVERITY),
    message: z.string().min(1).max(1000),
    acknowledged: z.boolean().default(false),
    acknowledgedAt: zDate.nullable().optional(),
    acknowledgedBy: zUuid.nullable().optional(),
  })
  .strict();

export const ListAlertsQuery = z
  .object({
    acknowledged: z.enum(['true', 'false']).optional(),
  })
  .strict();
