import express, { Express, Router } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import type { Logger } from 'pino';
import type { AppConfig } from './lib/env';
import { asyncHandler } from './lib/http';
import { requireAuth } from './middleware/auth';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { globalRateLimit, loginRateLimit } from './middleware/rateLimit';
import { requestId } from './middleware/requestId';
import { authRouter } from './modules/auth/auth.routes';
import type { AuthService } from './modules/auth/auth.service';
import { workersRouter } from './modules/workers/workers.routes';
import type { WorkerRepository } from './modules/workers/workers.repository';
import { patientsRouter } from './modules/patients/patients.routes';
import type { PatientsService } from './modules/patients/patients.service';
import { visitsRouter } from './modules/visits/visits.routes';
import type { VisitsService } from './modules/visits/visits.service';
import { followUpsRouter } from './modules/followups/followups.routes';
import type { FollowUpsService } from './modules/followups/followups.service';
import { alertsRouter } from './modules/alerts/alerts.routes';
import type { AlertsService } from './modules/alerts/alerts.service';
import { speechRouter } from './modules/speech/speech.routes';
import type { SpeechProvider } from './modules/speech/speech.types';
import { extractionRouter } from './modules/extraction/extraction.routes';
import type { ExtractionService } from './modules/extraction/extraction.service';
import { syncRouter } from './modules/sync/sync.routes';
import type { SyncService } from './modules/sync/sync.service';

export interface AppDeps {
  config: AppConfig;
  logger: Logger;
  db: { ping(): Promise<boolean> };
  workers: WorkerRepository;
  auth: AuthService;
  patients: PatientsService;
  visits: VisitsService;
  followUps: FollowUpsService;
  alerts: AlertsService;
  speech: SpeechProvider;
  extraction: ExtractionService;
  sync: SyncService;
}

export function createApp(deps: AppDeps): Express {
  const { config } = deps;
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // TLS terminates at the reverse proxy / hosting platform

  app.use(requestId);
  app.use(
    pinoHttp({
      logger: deps.logger,
      genReqId: (req) => (req as any).id,
      serializers: {
        // Log method/path/id only. No headers (tokens), no bodies (PII), no query strings.
        req: (req) => ({ id: req.id, method: req.method, url: String(req.url).split('?')[0] }),
        res: (res) => ({ statusCode: res.statusCode }),
      },
    }),
  );
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, cb) => {
        // Native mobile apps send no Origin header.
        if (!origin || config.corsOrigins.includes('*') || config.corsOrigins.includes(origin)) return cb(null, true);
        cb(null, false);
      },
      allowedHeaders: ['Authorization', 'Content-Type', 'X-Request-Id'],
      exposedHeaders: ['X-Request-Id'],
      maxAge: 600,
    }),
  );
  app.use(globalRateLimit(config.rateLimits.globalPerMinute));
  app.use(express.json({ limit: '1mb' }));

  const api = Router();

  api.get(
    '/health',
    asyncHandler(async (_req, res) => {
      const dbOk = await deps.db.ping().catch(() => false);
      res.status(dbOk ? 200 : 503).json({
        status: dbOk ? 'ok' : 'degraded',
        db: dbOk ? 'ok' : 'down',
        speechProvider: deps.speech.configured ? 'configured' : 'not_configured',
        llmProvider: deps.extraction.configured ? 'configured' : 'not_configured',
        time: new Date().toISOString(),
      });
    }),
  );

  api.use('/auth', authRouter(deps.auth, loginRateLimit(config.rateLimits.loginPer15Min)));

  const authed = requireAuth(config.jwtSecret);
  api.use('/workers', authed, workersRouter(deps.workers));
  api.use('/patients', authed, patientsRouter(deps.patients));
  api.use('/visits', authed, visitsRouter(deps.visits));
  api.use('/followups', authed, followUpsRouter(deps.followUps));
  api.use('/alerts', authed, alertsRouter(deps.alerts));
  api.use('/speech', authed, speechRouter(deps.speech));
  api.use('/extraction', authed, extractionRouter(deps.extraction));
  api.use('/sync', authed, syncRouter(deps.sync));

  app.use('/api/v1', api);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
