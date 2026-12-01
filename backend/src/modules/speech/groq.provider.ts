/**
 * Backup speech-to-text: Groq-hosted Whisper (OpenAI-compatible /audio/transcriptions).
 * Used only when Sarvam fails — Sarvam Saaras is markedly better on Indian languages
 * (numbers, spelling, code-mixing), and the Groq key is a limited trial.
 */
import { AppError } from '../../lib/errors';
import type { SpeechProvider, TranscribeInput, TranscribeResult } from './speech.types';

const WHISPER_LANGUAGE_NAMES: Record<string, string> = {
  telugu: 'te-IN', hindi: 'hi-IN', english: 'en-IN', tamil: 'ta-IN', kannada: 'kn-IN', malayalam: 'ml-IN', marathi: 'mr-IN',
  bengali: 'bn-IN', gujarati: 'gu-IN', punjabi: 'pa-IN', urdu: 'ur-IN', assamese: 'as-IN', nepali: 'ne-IN', sanskrit: 'sa-IN', sindhi: 'sd-IN',
};

export class GroqSpeechProvider implements SpeechProvider {
  readonly name = 'groq';
  readonly configured = true;
  constructor(
    private readonly opts: { apiKey: string; model: string; timeoutMs: number; baseUrl?: string },
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async transcribe(input: TranscribeInput): Promise<TranscribeResult> {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(input.audio)], { type: input.mimeType }), input.filename || 'audio');
    form.append('model', this.opts.model);
    form.append('response_format', 'verbose_json');
    form.append('temperature', '0');
    if (input.languageCode !== 'unknown') form.append('language', input.languageCode.split('-')[0]);

    let res: Response;
    try {
      res = await this.fetchImpl(`${this.opts.baseUrl ?? 'https://api.groq.com/openai/v1'}/audio/transcriptions`, {
        method: 'POST',
        headers: { authorization: `Bearer ${this.opts.apiKey}` },
        body: form,
        signal: AbortSignal.timeout(this.opts.timeoutMs),
      });
    } catch (err: any) {
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') throw new AppError(504, 'SPEECH_PROVIDER_TIMEOUT', 'Backup speech provider did not respond in time');
      throw new AppError(502, 'SPEECH_PROVIDER_UNREACHABLE', 'Could not reach backup speech provider');
    }
    if (res.status === 429) throw new AppError(503, 'SPEECH_PROVIDER_RATE_LIMITED', 'Backup speech provider rate limit exceeded');
    if (res.status === 401 || res.status === 403) throw new AppError(502, 'SPEECH_PROVIDER_AUTH_FAILED', 'Backup speech provider rejected the server credentials');
    if (!res.ok) throw new AppError(502, 'SPEECH_PROVIDER_ERROR', `Backup speech provider returned ${res.status}`);
    const data = (await res.json()) as { text?: string; language?: string };
    if (typeof data.text !== 'string') throw new AppError(502, 'SPEECH_PROVIDER_INVALID_RESPONSE', 'Backup speech provider returned an unexpected response');
    const detected = data.language ? WHISPER_LANGUAGE_NAMES[data.language.toLowerCase()] ?? null : null;
    return {
      transcript: data.text.trim(),
      languageCode: detected ?? (input.languageCode === 'unknown' ? null : input.languageCode),
      languageProbability: null,
      provider: 'groq',
      model: this.opts.model,
      providerRequestId: res.headers.get('x-request-id'),
    };
  }
}

/** Tries the primary provider; on a provider-side failure, tries the backup. Client errors are not retried. */
export class FallbackSpeechProvider implements SpeechProvider {
  readonly configured = true;
  constructor(private readonly primary: SpeechProvider, private readonly backup: SpeechProvider, private readonly onFallback?: (err: unknown) => void) {}
  get name() {
    return `${this.primary.name}+${this.backup.name}`;
  }
  async transcribe(input: TranscribeInput): Promise<TranscribeResult> {
    try {
      return await this.primary.transcribe(input);
    } catch (err) {
      if (err instanceof AppError && err.status < 500) throw err; // bad audio / validation: backup would fail too
      this.onFallback?.(err);
      return this.backup.transcribe(input);
    }
  }
}
