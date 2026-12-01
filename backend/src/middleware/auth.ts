import type { RequestHandler, Response } from 'express';
import { Errors } from '../lib/errors';
import { verifyAccessToken } from '../lib/jwt';
import type { AuthContext } from '../types';

export function requireAuth(jwtSecret: string): RequestHandler {
  return (req, res, next) => {
    const header = req.header('authorization');
    if (!header || !header.startsWith('Bearer ')) return next(Errors.unauthorized());
    try {
      const claims = verifyAccessToken(header.slice(7).trim(), jwtSecret);
      const ctx: AuthContext = { workerId: claims.sub, role: claims.role, workerCode: claims.workerCode };
      res.locals.auth = ctx;
      next();
    } catch {
      next(Errors.unauthorized('Invalid or expired token'));
    }
  };
}

export function authOf(res: Response): AuthContext {
  const ctx = res.locals.auth as AuthContext | undefined;
  if (!ctx) throw Errors.unauthorized();
  return ctx;
}
