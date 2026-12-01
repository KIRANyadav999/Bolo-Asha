import { randomBytes } from 'node:crypto';
import { z } from 'zod';

const emptyToUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.preprocess(emptyToUndefined, z.string().optional()),
  JWT_SECRET: z.preprocess(emptyToUndefined, z.string().optional()),
  JWT_EXPIRES_IN: z.preprocess(emptyToUndefined, z.string().default('12h')),
  CORS_ORIGINS: z.preprocess(emptyToUndefined, z.string().default('')),
  SARVAM_API_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
  SARVAM_STT_URL: z.preprocess(emptyToUndefined, z.string().url().default('https://api.sarvam.ai/speech-to-text')),
  SARVAM_STT_MODEL: z.preprocess(emptyToUndefined, z.string().default('saaras:v4')),
  SARVAM_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),
  GROQ_API_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
  GROQ_STT_MODEL: z.preprocess(emptyToUndefined, z.string().default('whisper-large-v3')),
  GROQ_LLM_MODEL: z.preprocess(emptyToUndefined, z.string().default('openai/gpt-oss-120b')),
  LLM_PROVIDER: z.preprocess(emptyToUndefined, z.enum(['none', 'anthropic', 'openai_compatible', 'sarvam']).default('none')),
  LLM_API_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
  LLM_MODEL: z.preprocess(emptyToUndefined, z.string().optional()),
  LLM_BASE_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
  LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(45000),
  LOG_LEVEL: z.preprocess(emptyToUndefined, z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info')),
  GLOBAL_RATE_LIMIT_PER_MIN: z.coerce.number().int().positive().default(300),
  LOGIN_RATE_LIMIT_PER_15MIN: z.coerce.number().int().positive().default(10),
});

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  databaseUrl?: string;
  jwtSecret: string;
  jwtExpiresIn: string;
  corsOrigins: string[];
  sarvam: { apiKey?: string; url: string; model: string; timeoutMs: number };
  groq: { apiKey?: string; sttModel: string; llmModel: string };
  llm: {
    provider: 'none' | 'anthropic' | 'openai_compatible' | 'sarvam';
    apiKey?: string;
    model?: string;
    baseUrl?: string;
    timeoutMs: number;
  };
  logLevel: string;
  rateLimits: { globalPerMinute: number; loginPer15Min: number };
  warnings: string[];
}

export class ConfigError extends Error {}

/** Parse and validate environment. Throws ConfigError on invalid/unsafe configuration. */
export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new ConfigError(`Invalid environment configuration: ${issues}`);
  }
  const e = parsed.data;
  const warnings: string[] = [];

  let jwtSecret = e.JWT_SECRET;
  if (!jwtSecret || jwtSecret.length < 32) {
    if (e.NODE_ENV === 'production') {
      throw new ConfigError('JWT_SECRET must be set and at least 32 characters in production.');
    }
    if (!jwtSecret) {
      jwtSecret = randomBytes(48).toString('hex');
      warnings.push('JWT_SECRET not set: using a random per-process secret (tokens are invalidated on restart). Do NOT do this in production.');
    } else {
      warnings.push('JWT_SECRET is shorter than 32 characters. Acceptable for local development only.');
    }
  }

  if (e.NODE_ENV === 'production' && !e.DATABASE_URL) {
    throw new ConfigError('DATABASE_URL is required in production.');
  }

  if (e.LLM_PROVIDER === 'sarvam' && !e.SARVAM_API_KEY) {
    warnings.push('LLM_PROVIDER=sarvam but SARVAM_API_KEY is empty: extraction will report not configured.');
  } else if (e.LLM_PROVIDER !== 'none' && e.LLM_PROVIDER !== 'sarvam' && (!e.LLM_API_KEY || !e.LLM_MODEL)) {
    warnings.push(`LLM_PROVIDER=${e.LLM_PROVIDER} but LLM_API_KEY or LLM_MODEL is empty: extraction will report not configured.`);
  }

  return {
    nodeEnv: e.NODE_ENV,
    port: e.PORT,
    databaseUrl: e.DATABASE_URL,
    jwtSecret,
    jwtExpiresIn: e.JWT_EXPIRES_IN,
    corsOrigins: e.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean),
    sarvam: { apiKey: e.SARVAM_API_KEY, url: e.SARVAM_STT_URL, model: e.SARVAM_STT_MODEL, timeoutMs: e.SARVAM_TIMEOUT_MS },
    groq: { apiKey: e.GROQ_API_KEY, sttModel: e.GROQ_STT_MODEL, llmModel: e.GROQ_LLM_MODEL },
    llm: {
      provider: e.LLM_PROVIDER,
      // Sarvam reuses the speech key; one Sarvam key powers both features.
      apiKey: e.LLM_PROVIDER === 'sarvam' ? e.SARVAM_API_KEY : e.LLM_API_KEY,
      model: e.LLM_MODEL ?? (e.LLM_PROVIDER === 'sarvam' ? 'sarvam-105b' : undefined), baseUrl: e.LLM_BASE_URL, timeoutMs: e.LLM_TIMEOUT_MS },
    logLevel: e.LOG_LEVEL,
    rateLimits: { globalPerMinute: e.GLOBAL_RATE_LIMIT_PER_MIN, loginPer15Min: e.LOGIN_RATE_LIMIT_PER_15MIN },
    warnings,
  };
}
