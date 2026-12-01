import type { Request, Response, NextFunction, RequestHandler } from 'express';

/** Wrap async handlers so rejected promises reach the error middleware (Express 4). */
export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next);
  };

/** Read the zod-validated parts stored by the validate middleware. */
export function valid<T = any>(res: Response, part: 'body' | 'query' | 'params'): T {
  return (res.locals.validated?.[part] ?? {}) as T;
}
