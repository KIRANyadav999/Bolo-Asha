import { Router } from 'express';
import { asyncHandler, valid } from '../../lib/http';
import { validate } from '../../middleware/validate';
import { LlmNotConfiguredError } from './llm.providers';
import { ExtractionRequest } from './extraction.schema';
import type { ExtractionService } from './extraction.service';

export function extractionRouter(service: ExtractionService): Router {
  const r = Router();
  r.post(
    '/structured',
    (_req, _res, next) => (service.configured ? next() : next(new LlmNotConfiguredError())),
    validate({ body: ExtractionRequest }),
    asyncHandler(async (_req, res) => {
      const result = await service.extract(valid(res, 'body'));
      res.json({ ...result, requestId: res.locals.requestId });
    }),
  );
  return r;
}
