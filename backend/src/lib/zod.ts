import { z } from 'zod';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** Accepts an ISO-8601 datetime (with offset) or a YYYY-MM-DD date; yields a Date. */
export const zDate = z
  .string()
  .refine((s) => DATE_ONLY.test(s) || z.string().datetime({ offset: true }).safeParse(s).success, {
    message: 'Expected ISO-8601 datetime or YYYY-MM-DD date',
  })
  .refine((s) => !Number.isNaN(new Date(s).getTime()), { message: 'Invalid date' })
  .transform((s) => new Date(s));

export const zUuid = z.string().uuid();
export const zConfidence = z.number().min(0).max(1);
