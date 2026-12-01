import type { RequestHandler } from 'express';
import { Errors } from '../lib/errors';
import type { AuthContext, WorkerRole } from '../types';

export function requireRole(...roles: WorkerRole[]): RequestHandler {
  return (_req, res, next) => {
    const ctx = res.locals.auth as AuthContext | undefined;
    if (!ctx) return next(Errors.unauthorized());
    if (!roles.includes(ctx.role)) return next(Errors.forbidden(`Requires role: ${roles.join(' or ')}`));
    next();
  };
}
