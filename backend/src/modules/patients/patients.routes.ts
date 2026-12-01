import { Router } from 'express';
import { asyncHandler, valid } from '../../lib/http';
import { authOf } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { CreatePatientBody, ListPatientsQuery, PatientIdParams, UpdatePatientBody } from './patients.schema';
import type { PatientsService } from './patients.service';

export function patientsRouter(service: PatientsService): Router {
  const r = Router();

  r.get(
    '/',
    validate({ query: ListPatientsQuery }),
    asyncHandler(async (_req, res) => {
      res.json({ patients: await service.list(authOf(res), valid(res, 'query')) });
    }),
  );

  r.post(
    '/',
    validate({ body: CreatePatientBody }),
    asyncHandler(async (_req, res) => {
      res.status(201).json({ patient: await service.create(authOf(res), valid(res, 'body'), res.locals.requestId) });
    }),
  );

  r.get(
    '/:id',
    validate({ params: PatientIdParams }),
    asyncHandler(async (_req, res) => {
      res.json({ patient: await service.get(authOf(res), valid(res, 'params').id) });
    }),
  );

  r.put(
    '/:id',
    validate({ params: PatientIdParams, body: UpdatePatientBody }),
    asyncHandler(async (_req, res) => {
      const patient = await service.update(authOf(res), valid(res, 'params').id, valid(res, 'body'), res.locals.requestId);
      res.json({ patient });
    }),
  );

  return r;
}
