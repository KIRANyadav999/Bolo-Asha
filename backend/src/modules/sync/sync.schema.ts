import { z } from 'zod';
import { zUuid } from '../../lib/zod';

export const ENTITY_TYPES = ['patient', 'pregnancy_record', 'visit', 'vital', 'symptom', 'follow_up', 'alert'] as const;
export type EntityType = (typeof ENTITY_TYPES)[number];

export const MAX_OPS_PER_PUSH = 100;

export const SyncOperation = z
  .object({
    opId: zUuid,
    entityType: z.enum(ENTITY_TYPES),
    entityId: zUuid,
    operation: z.enum(['upsert', 'delete']),
    baseVersion: z.number().int().min(1).nullable(),
    clientUpdatedAt: z.string().datetime({ offset: true }),
    payload: z.record(z.unknown()).default({}),
  })
  .strict();
export type SyncOperation = z.infer<typeof SyncOperation>;

export const PushBody = z
  .object({
    deviceId: z.string().min(1).max(128),
    operations: z.array(SyncOperation).min(1).max(MAX_OPS_PER_PUSH),
  })
  .strict()
  .refine((b) => new Set(b.operations.map((o) => o.opId)).size === b.operations.length, {
    message: 'opId values must be unique within a push',
    path: ['operations'],
  });
export type PushBody = z.infer<typeof PushBody>;

export const PullQuery = z
  .object({
    since: z.string().datetime({ offset: true }).optional(),
  })
  .strict();

export type OpStatus = 'applied' | 'duplicate' | 'conflict' | 'rejected';

export interface OpResult {
  opId: string;
  status: OpStatus;
  serverVersion?: number;
  serverRecord?: Record<string, unknown> | null;
  error?: { code: string; message: string; details?: unknown };
}

export interface Change {
  entityType: EntityType;
  entityId: string;
  version: number;
  updatedAt: string;
  deleted: boolean;
  payload: Record<string, unknown>;
}
