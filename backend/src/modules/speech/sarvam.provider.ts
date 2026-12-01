import { AppError } from '../../lib/errors';
import type { SpeechProvider, TranscribeInput, TranscribeResult } from './speech.types';

/**
 * Sarvam AI speech-to-text REST API (https://docs.sarvam.ai/api-reference-docs/speech-to-text/transcribe)
 * POST multipart/form-data: file, model, language_code, mode   header: api-subscription-key
 * 200 -> { request_id, transcript, language_code, language_probability? }
 * The REST endpoint is intended for short clips (< ~30 s); longer audio needs Sarvam's batch API.
 */
export class SarvamSpeechProvider implements SpeechProvider {
  readonly name = 'sarvam';
  readonly configured = true;

  constructor(
    private readonly opts: { apiKey: string; url: string; model: string; timeoutMs: number },
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private buildForm(input: TranscribeInput): FormData {
    const form = new FormData();
    form.append('file', new Blob([input.audio], { type: input.mimeType || 'application/octet-stream' }), input.filename || 'audio.wav');
    form.append('model', this.opts.model);
    form.append('language_code', input.languageCode);
    // `mode` is only accepted by Saaras models (saaras:v3 / saaras:v4).
    if (this.opts.model.startsWith('saaras')) form.append('mode', input.mode);
    return form;
  }

  async transcribe(input: TranscribeInput): Promise<TranscribeResult> {
    let lastErr: unknown;
    for (let attempt = 1; attempt <= 2; attempt++) {
      let res: Response;
      try {
        res = await this.fetchImpl(this.opts.url, {
          method: 'POST',
          headers: { 'api-subscription-key': this.opts.apiKey },
          body: this.buildForm(input),
          signal: AbortSignal.timeout(this.opts.timeoutMs),
        });
      } catch (err: any) {
        if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
          throw new AppError(504, 'SPEECH_PROVIDER_TIMEOUT', 'Speech provider did not respond in time');
        }
        lastErr = new AppError(502, 'SPEECH_PROVIDER_UNREACHABLE', 'Could not reach speech provider');
        continue; // network error: retry once
      }

      if (res.status >= 500) {
        lastErr = new AppError(502, 'SPEECH_PROVIDER_ERROR', `Speech provider returned ${res.status}`);
        continue; // retry once on 5xx
      }
      if (res.status === 429) throw new AppError(503, 'SPEECH_PROVIDER_RATE_LIMITED', 'Speech provider quota or rate limit exceeded');
      if (res.status === 401 || res.status === 403) {
        throw new AppError(502, 'SPEECH_PROVIDER_AUTH_FAILED', 'Speech provider rejected the server credentials');
      }
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as any;
        throw new AppError(502, 'SPEECH_PROVIDER_ERROR', `Speech provider rejected the request (${res.status})`, {
          upstreamCode: body?.error?.code ?? null,
          upstreamMessage: typeof body?.error?.message === 'string' ? body.error.message.slice(0, 300) : null,
        });
      }

      const data = (await res.json().catch(() => null)) as any;
      if (!data || typeof data.transcript !== 'string') {
        throw new AppError(502, 'SPEECH_PROVIDER_INVALID_RESPONSE', 'Speech provider returned an unexpected response');
      }
      return {
        transcript: data.transcript,
        languageCode: typeof data.language_code === 'string' ? data.language_code : null,
        languageProbability: typeof data.language_probability === 'number' ? data.language_probability : null,
        provider: this.name,
        model: this.opts.model,
        providerRequestId: typeof data.request_id === 'string' ? data.request_id : null,
      };
    }
    throw lastErr;
  }
}
