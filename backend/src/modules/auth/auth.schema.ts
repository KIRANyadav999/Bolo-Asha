import { z } from 'zod';

export const LoginBody = z
  .object({
    workerCode: z.string().trim().min(3).max(64),
    pin: z.string().regex(/^\d{4,8}$/, 'PIN must be 4-8 digits'),
  })
  .strict();
export type LoginBody = z.infer<typeof LoginBody>;
