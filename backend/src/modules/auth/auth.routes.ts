import { Router, RequestHandler } from 'express';
import { asyncHandler, valid } from '../../lib/http';
import { validate } from '../../middleware/validate';
import { LoginBody } from './auth.schema';
import type { AuthService } from './auth.service';

export function authRouter(service: AuthService, loginLimiter: RequestHandler): Router {
  const r = Router();
  r.post(
    '/login',
    loginLimiter,
    validate({ body: LoginBody }),
    asyncHandler(async (_req, res) => {
      const { workerCode, pin } = valid<LoginBody>(res, 'body');
      res.json(await service.login(workerCode, pin));
    }),
  );
  return r;
}
