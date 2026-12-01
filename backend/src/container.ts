import type { AppDeps } from './app';
import type { AppConfig } from './lib/env';
import type { Logger } from './lib/logger';
import { createPrisma, type PrismaClient } from './lib/prisma';
import { AuthService } from './modules/auth/auth.service';
import { PrismaWorkerRepository } from './modules/workers/workers.repository';
import { PatientsService } from './modules/patients/patients.service';
import { VisitsService } from './modules/visits/visits.service';
import { FollowUpsService } from './modules/followups/followups.service';
import { AlertsService } from './modules/alerts/alerts.service';
import { NotConfiguredSpeechProvider } from './modules/speech/notConfigured.provider';
import { SarvamSpeechProvider } from './modules/speech/sarvam.provider';
import { FallbackSpeechProvider, GroqSpeechProvider } from './modules/speech/groq.provider';
import type { SpeechProvider } from './modules/speech/speech.types';
import { AnthropicLlmProvider, FallbackLlmProvider, NotConfiguredLlmProvider, OpenAICompatibleLlmProvider } from './modules/extraction/llm.providers';
import { SarvamLlmProvider } from './modules/extraction/sarvam.llm.provider';
import type { LlmProvider } from './modules/extraction/llm.types';
import { ExtractionService } from './modules/extraction/extraction.service';
import { PrismaSyncRepository } from './modules/sync/sync.prismaRepository';
import { SyncService } from './modules/sync/sync.service';

/** Sarvam Saaras is primary. Groq Whisper (if GROQ_API_KEY is set) is only a backup when Sarvam fails. */
export function buildSpeechProvider(config: AppConfig, logger?: Logger): SpeechProvider {
  const s = config.sarvam;
  const g = config.groq;
  const sarvam = s.apiKey ? new SarvamSpeechProvider({ apiKey: s.apiKey, url: s.url, model: s.model, timeoutMs: s.timeoutMs }) : null;
  const groq = g.apiKey ? new GroqSpeechProvider({ apiKey: g.apiKey, model: g.sttModel, timeoutMs: s.timeoutMs }) : null;
  if (sarvam && groq) return new FallbackSpeechProvider(sarvam, groq, (err) => logger?.warn({ err: String(err) }, 'Sarvam speech failed; using Groq backup'));
  return sarvam ?? groq ?? new NotConfiguredSpeechProvider();
}

/** Primary LLM from LLM_PROVIDER; Groq (if GROQ_API_KEY is set) is a backup on provider failures. */
export function buildLlmProvider(config: AppConfig, logger?: Logger): LlmProvider {
  const { provider, apiKey, model, baseUrl, timeoutMs } = config.llm;
  let primary: LlmProvider | null = null;
  if (provider !== 'none' && apiKey && model) {
    const opts = { apiKey, model, baseUrl, timeoutMs };
    primary =
      provider === 'sarvam' ? new SarvamLlmProvider({ apiKey, model, timeoutMs })
      : provider === 'anthropic' ? new AnthropicLlmProvider(opts)
      : new OpenAICompatibleLlmProvider(opts);
  }
  const g = config.groq;
  const groq = g.apiKey
    ? new OpenAICompatibleLlmProvider({
        name: 'groq', apiKey: g.apiKey, model: g.llmModel, baseUrl: 'https://api.groq.com/openai/v1', timeoutMs,
        structuredOutput: true, extraBody: { reasoning_effort: 'low' },
      })
    : null;
  if (primary && groq) return new FallbackLlmProvider(primary, groq, (err) => logger?.warn({ err: String(err) }, 'Primary LLM failed; using Groq backup'));
  return primary ?? groq ?? new NotConfiguredLlmProvider();
}

export function buildDeps(config: AppConfig, logger: Logger): { deps: AppDeps; prisma: PrismaClient } {
  const prisma = createPrisma(config.databaseUrl);
  const workers = new PrismaWorkerRepository(prisma);
  const deps: AppDeps = {
    config,
    logger,
    db: {
      ping: async () => {
        await prisma.$queryRaw`SELECT 1`;
        return true;
      },
    },
    workers,
    auth: new AuthService(workers, { secret: config.jwtSecret, expiresIn: config.jwtExpiresIn }),
    patients: new PatientsService(prisma),
    visits: new VisitsService(prisma),
    followUps: new FollowUpsService(prisma),
    alerts: new AlertsService(prisma),
    speech: buildSpeechProvider(config, logger),
    extraction: new ExtractionService(buildLlmProvider(config, logger)),
    sync: new SyncService(new PrismaSyncRepository(prisma), logger),
  };
  return { deps, prisma };
}
