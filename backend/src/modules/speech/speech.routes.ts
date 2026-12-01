import { Router } from 'express';
import multer from 'multer';
import { asyncHandler, valid } from '../../lib/http';
import { AppError } from '../../lib/errors';
import { authOf } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { SpeechNotConfiguredError } from './notConfigured.provider';
import { TranscribeFields } from './speech.schema';
import type { SpeechProvider, TranscribeResult } from './speech.types';

export const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
const IDEMPOTENCY_TTL_MS = 10 * 60_000;

export function speechRouter(provider: SpeechProvider): Router {
  const r = Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_AUDIO_BYTES, files: 1, fields: 10 },
    fileFilter: (_req, file, cb) => {
      const ok = file.mimetype.startsWith('audio/') || file.mimetype.startsWith('video/') || file.mimetype === 'application/octet-stream';
      if (ok) cb(null, true);
      else cb(new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', `Unsupported audio type: ${file.mimetype}`));
    },
  });
  // Small in-memory cache so a retried upload (same worker + idempotencyKey) isn't billed twice.
  const cache = new Map<string, { at: number; result: TranscribeResult }>();

  r.post(
    '/transcribe',
    (_req, _res, next) => (provider.configured ? next() : next(new SpeechNotConfiguredError())),
    upload.single('audio'),
    validate({ body: TranscribeFields }),
    asyncHandler(async (req, res) => {
      const file = req.file;
      if (!file || file.size === 0) throw new AppError(400, 'VALIDATION_ERROR', 'Multipart field "audio" with a non-empty file is required');
      const { languageCode, mode, idempotencyKey } = valid(res, 'body');
      const actor = authOf(res);

      const now = Date.now();
      for (const [k, v] of cache) if (now - v.at > IDEMPOTENCY_TTL_MS) cache.delete(k);
      const cacheKey = idempotencyKey ? `${actor.workerId}:${idempotencyKey}` : null;
      const cached = cacheKey ? cache.get(cacheKey) : undefined;

      const result =
        cached?.result ??
        (await provider.transcribe({ audio: file.buffer, filename: file.originalname, mimeType: file.mimetype, languageCode, mode }));
      if (cacheKey && !cached) cache.set(cacheKey, { at: now, result });

      res.json({
        transcript: result.transcript,
        languageCode: result.languageCode,
        languageProbability: result.languageProbability,
        requestedLanguageCode: languageCode,
        mode,
        provider: result.provider,
        model: result.model,
        providerRequestId: result.providerRequestId,
        cached: Boolean(cached),
        requestId: res.locals.requestId,
      });
    }),
  );
  return r;
}
