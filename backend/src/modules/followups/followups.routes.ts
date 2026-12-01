import { Router } from 'express';
import { asyncHandler, valid } from '../../lib/http';
import { authOf } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { ListFollowUpsQuery } from './followups.schema';
import type { FollowUpsService } from './followups.service';

export function followUpsRouter(service: FollowUpsService): Router {
  const r = Router();
  r.get(
    '/',
    validate({ query: ListFollowUpsQuery }),
    asyncHandler(async (_req, res) => {
      res.json({ followUps: await service.list(authOf(res), valid(res, 'query')) });
    }),
  );
  return r;
}
