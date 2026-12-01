import { Router } from 'express';
import { asyncHandler } from '../../lib/http';
import { Errors } from '../../lib/errors';
import { authOf } from '../../middleware/auth';
import { requireRole } from '../../middleware/rbac';
import { toPublicWorker, WorkerRepository } from './workers.repository';

export function workersRouter(repo: WorkerRepository): Router {
  const r = Router();

  r.get(
    '/me',
    asyncHandler(async (_req, res) => {
      const w = await repo.findById(authOf(res).workerId);
      if (!w) throw Errors.notFound('Worker');
      res.json({ worker: toPublicWorker(w) });
    }),
  );

  r.get(
    '/',
    requireRole('SUPERVISOR', 'ADMIN'),
    asyncHandler(async (_req, res) => {
      const workers = await repo.list();
      res.json({ workers: workers.map(toPublicWorker) });
    }),
  );

  return r;
}
