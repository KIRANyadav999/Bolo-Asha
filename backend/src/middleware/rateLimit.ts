import rateLimit from 'express-rate-limit';
import type { Request, RequestHandler, Response } from 'express';

const handler = (_req: Request, res: Response) => {
  res.status(429).json({
    error: { code: 'RATE_LIMITED', message: 'Too many requests, please slow down.' },
    requestId: res.locals.requestId,
  });
};

export function globalRateLimit(perMinute: number): RequestHandler {
  return rateLimit({ windowMs: 60_000, limit: perMinute, standardHeaders: 'draft-7', legacyHeaders: false, handler });
}

export function loginRateLimit(per15Min: number): RequestHandler {
  return rateLimit({ windowMs: 15 * 60_000, limit: per15Min, standardHeaders: 'draft-7', legacyHeaders: false, handler });
}
