import pino, { Logger } from 'pino';

/**
 * Structured logger. Secrets and patient PII are redacted wherever they could appear.
 * Request bodies are never logged.
 */
export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["api-subscription-key"]',
  'req.headers["x-api-key"]',
  '*.authorization',
  '*.accessToken',
  '*.token',
  '*.pin',
  '*.password',
  '*.passwordHash',
  '*.apiKey',
  '*.api_key',
  '*.fullName',
  '*.patientName',
  '*.phone',
  '*.transcript',
];

export function createLogger(level = 'info'): Logger {
  return pino({
    level,
    redact: { paths: REDACT_PATHS, censor: '[REDACTED]' },
    base: { service: 'bolo-asha-backend' },
  });
}

export type { Logger };
