import { Router } from 'express';
import { asyncHandler, valid } from '../../lib/http';
import { authOf } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { CreateVisitBody, VisitIdParams } from './visits.schema';
import type { VisitsService } from './visits.service';

export function visitsRouter(service: VisitsService): Router {
  const r = Router();

  r.post(
    '/',
    validate({ body: CreateVisitBody }),
    asyncHandler(async (_req, res) => {
      const { visit, duplicate } = await service.create(authOf(res), valid(res, 'body'), res.locals.requestId);
      res.status(duplicate ? 200 : 201).json({ visit, duplicate });
    }),
  );

  r.get(
    '/:id',
    validate({ params: VisitIdParams }),
    asyncHandler(async (_req, res) => {
      res.json({ visit: await service.get(authOf(res), valid(res, 'params').id) });
    }),
  );

  return r;
}
