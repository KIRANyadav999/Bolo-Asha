import type { RequestHandler } from 'express';
import { z, ZodTypeAny } from 'zod';
import { Errors } from '../lib/errors';

interface Schemas {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: ZodTypeAny;
}

export function formatZodIssues(error: z.ZodError) {
  return error.issues.map((i) => ({ path: i.path.join('.'), message: i.message, code: i.code }));
}

/** Validate request parts with zod; parsed values go to res.locals.validated. */
export function validate(schemas: Schemas): RequestHandler {
  return (req, res, next) => {
    const out: Record<string, unknown> = {};
    for (const part of ['params', 'query', 'body'] as const) {
      const schema = schemas[part];
      if (!schema) continue;
      const result = schema.safeParse(req[part] ?? {});
      if (!result.success) {
        return next(Errors.badRequest(`Invalid request ${part}`, formatZodIssues(result.error)));
      }
      out[part] = result.data;
    }
    res.locals.validated = out;
    next();
  };
}
