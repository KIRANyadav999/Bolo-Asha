import { Router } from 'express';
import { asyncHandler, valid } from '../../lib/http';
import { authOf } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { ListAlertsQuery } from './alerts.schema';
import type { AlertsService } from './alerts.service';

export function alertsRouter(service: AlertsService): Router {
  const r = Router();
  r.get(
    '/',
    validate({ query: ListAlertsQuery }),
    asyncHandler(async (_req, res) => {
      res.json({ alerts: await service.list(authOf(res), valid(res, 'query')) });
    }),
  );
  return r;
}
