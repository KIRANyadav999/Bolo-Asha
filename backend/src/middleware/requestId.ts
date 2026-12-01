import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';

const SAFE_ID = /^[A-Za-z0-9._-]{8,128}$/;

/** Accept a well-formed inbound X-Request-Id or generate one; echo it back. */
export const requestId: RequestHandler = (req, res, next) => {
  const inbound = req.header('x-request-id');
  const id = inbound && SAFE_ID.test(inbound) ? inbound : randomUUID();
  (req as any).id = id;
  res.locals.requestId = id;
  res.setHeader('X-Request-Id', id);
  next();
};
