/**
 * Runtime configuration from EXPO_PUBLIC_* variables (see .env.example).
 * Only non-secret values belong here: anything prefixed EXPO_PUBLIC_ is bundled into the app.
 * AI provider keys (Sarvam, LLM) live ONLY in the backend environment.
 */
const env = process.env;

function normaliseUrl(url: string | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim().replace(/\/+$/, '');
  return trimmed.length ? trimmed : null;
}

export const appConfig = {
  /** Base URL of the Bolo ASHA backend, e.g. https://api.example.org. null = offline-only mode. */
  apiBaseUrl: normaliseUrl(env.EXPO_PUBLIC_API_BASE_URL),
  /** Enables the clearly-labelled MockSpeechProvider. For UI testing only; never for field use. */
  enableMockSpeech: env.EXPO_PUBLIC_ENABLE_MOCK_SPEECH === 'true',
  /** Requires a development build with the expo-sqlite useSQLCipher plugin option. */
  dbEncryption: env.EXPO_PUBLIC_DB_ENCRYPTION === 'true',
  /** Seed fictional demo data on first launch. */
  seedDemoData: env.EXPO_PUBLIC_SEED_DEMO_DATA !== 'false',
  /** Days to keep audio after the server confirms processing (retention rule). */
  audioRetentionDays: Number(env.EXPO_PUBLIC_AUDIO_RETENTION_DAYS ?? 30),
  requestTimeoutMs: 20000,
  appVersion: '0.1.0',
} as const;

export function isBackendConfigured(): boolean {
  return appConfig.apiBaseUrl !== null;
}
