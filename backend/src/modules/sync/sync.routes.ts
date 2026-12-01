import { Router } from 'express';
import { asyncHandler, valid } from '../../lib/http';
import { authOf } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { PullQuery, PushBody } from './sync.schema';
import type { SyncService } from './sync.service';

export function syncRouter(service: SyncService): Router {
  const r = Router();

  r.post(
    '/push',
    validate({ body: PushBody }),
    asyncHandler(async (_req, res) => {
      const { operations } = valid<PushBody>(res, 'body');
      const results = await service.push(authOf(res), operations, res.locals.requestId);
      res.json({ results, serverTime: new Date().toISOString() });
    }),
  );

  r.get(
    '/pull',
    validate({ query: PullQuery }),
    asyncHandler(async (_req, res) => {
      const { since } = valid<{ since?: string }>(res, 'query');
      res.json(await service.pull(authOf(res), since ? new Date(since) : null));
    }),
  );

  return r;
}
