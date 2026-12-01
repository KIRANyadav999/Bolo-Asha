import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { SarvamSpeechProvider } from '../src/modules/speech/sarvam.provider';
import type { SpeechProvider } from '../src/modules/speech/speech.types';
import { IDS, bearer, makeApp } from './helpers';

const AUDIO = Buffer.from('RIFF....WAVEfmt fake-audio-bytes');

describe('POST /speech/transcribe', () => {
  it('returns 503 SPEECH_PROVIDER_NOT_CONFIGURED when no key is set (never a fake transcript)', async () => {
    const res = await request(makeApp())
      .post('/api/v1/speech/transcribe')
      .set(bearer(IDS.asha1))
      .field('languageCode', 'te-IN')
      .attach('audio', AUDIO, { filename: 'a.wav', contentType: 'audio/wav' });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('SPEECH_PROVIDER_NOT_CONFIGURED');
    expect(res.body.transcript).toBeUndefined();
  });

  it('requires auth', async () => {
    const res = await request(makeApp()).post('/api/v1/speech/transcribe');
    expect(res.status).toBe(401);
  });

  const stub = (): SpeechProvider & { transcribe: ReturnType<typeof vi.fn> } => ({
    name: 'sarvam',
    configured: true,
    transcribe: vi.fn(async () => ({
      transcript: 'BP 120 by 80',
      languageCode: 'en-IN',
      languageProbability: 0.9,
      provider: 'sarvam',
      model: 'saaras:v4',
      providerRequestId: 'req-1',
    })),
  });

  it('validates languageCode and mode', async () => {
    const res = await request(makeApp({ speech: stub() }))
      .post('/api/v1/speech/transcribe')
      .set(bearer(IDS.asha1))
      .field('languageCode', 'xx-YY')
      .field('mode', 'magic')
      .attach('audio', AUDIO, { filename: 'a.wav', contentType: 'audio/wav' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('requires an audio file', async () => {
    const res = await request(makeApp({ speech: stub() })).post('/api/v1/speech/transcribe').set(bearer(IDS.asha1)).field('languageCode', 'hi-IN');
    expect(res.status).toBe(400);
  });

  it('rejects non-audio uploads', async () => {
    const res = await request(makeApp({ speech: stub() }))
      .post('/api/v1/speech/transcribe')
      .set(bearer(IDS.asha1))
      .attach('audio', Buffer.from('hello'), { filename: 'a.txt', contentType: 'text/plain' });
    expect(res.status).toBe(415);
  });

  it('returns the provider transcript and caches by idempotencyKey', async () => {
    const provider = stub();
    const app = makeApp({ speech: provider });
    const send = () =>
      request(app)
        .post('/api/v1/speech/transcribe')
        .set(bearer(IDS.asha1))
        .field('languageCode', 'unknown')
        .field('mode', 'codemix')
        .field('idempotencyKey', 'rec-0001-abcd')
        .attach('audio', AUDIO, { filename: 'a.m4a', contentType: 'audio/mp4' });
    const first = await send();
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ transcript: 'BP 120 by 80', languageCode: 'en-IN', provider: 'sarvam', model: 'saaras:v4', mode: 'codemix', cached: false });
    expect(first.body.requestId).toEqual(expect.any(String));
    const second = await send();
    expect(second.body.cached).toBe(true);
    expect(provider.transcribe).toHaveBeenCalledTimes(1);
  });
});

describe('SarvamSpeechProvider', () => {
  const opts = { apiKey: 'sk-test', url: 'https://api.sarvam.ai/speech-to-text', model: 'saaras:v4', timeoutMs: 5000 };
  const input = { audio: AUDIO, filename: 'a.wav', mimeType: 'audio/wav', languageCode: 'te-IN' as const, mode: 'transcribe' as const };
  const ok = () =>
    new Response(JSON.stringify({ request_id: 'r1', transcript: 'నమస్కారం', language_code: 'te-IN', language_probability: 0.97 }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });

  it('sends api-subscription-key and the documented multipart fields', async () => {
    const fetchMock = vi.fn(async (_url: any, _init: any) => ok());
    const p = new SarvamSpeechProvider(opts, fetchMock as any);
    const out = await p.transcribe(input);
    expect(out).toEqual({ transcript: 'నమస్కారం', languageCode: 'te-IN', languageProbability: 0.97, provider: 'sarvam', model: 'saaras:v4', providerRequestId: 'r1' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(opts.url);
    expect(init.headers['api-subscription-key']).toBe('sk-test');
    const form = init.body as FormData;
    expect(form.get('model')).toBe('saaras:v4');
    expect(form.get('language_code')).toBe('te-IN');
    expect(form.get('mode')).toBe('transcribe');
    expect(form.get('file')).toBeInstanceOf(Blob);
  });

  it('retries once on 5xx', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response('oops', { status: 503 })).mockResolvedValueOnce(ok());
    const out = await new SarvamSpeechProvider(opts, fetchMock as any).transcribe(input);
    expect(out.transcript).toBe('నమస్కారం');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('gives up after the retry with 502', async () => {
    const fetchMock = vi.fn(async () => new Response('oops', { status: 500 }));
    await expect(new SarvamSpeechProvider(opts, fetchMock as any).transcribe(input)).rejects.toMatchObject({ status: 502, code: 'SPEECH_PROVIDER_ERROR' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not retry 4xx and does not leak the key', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ error: { code: 'invalid_request_error', message: 'bad audio' } }), { status: 400 }));
    const err: any = await new SarvamSpeechProvider(opts, fetchMock as any).transcribe(input).catch((e) => e);
    expect(err.code).toBe('SPEECH_PROVIDER_ERROR');
    expect(JSON.stringify(err.details)).not.toContain('sk-test');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('Groq Whisper backup', () => {
  it('falls back to Groq when Sarvam fails server-side, and sends the ISO language', async () => {
    const { FallbackSpeechProvider, GroqSpeechProvider } = await import('../src/modules/speech/groq.provider');
    const { AppError } = await import('../src/lib/errors');
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ text: ' నమస్తే ', language: 'telugu' }), { status: 200 })) as any;
    const groq = new GroqSpeechProvider({ apiKey: 'k', model: 'whisper-large-v3', timeoutMs: 1000 }, fetchImpl);
    const sarvam = { name: 'sarvam', configured: true, transcribe: vi.fn(async () => { throw new AppError(503, 'SPEECH_PROVIDER_RATE_LIMITED', 'x'); }) };
    const r = await new FallbackSpeechProvider(sarvam, groq).transcribe({ audio: Buffer.from('x'), filename: 'a.wav', mimeType: 'audio/wav', languageCode: 'te-IN', mode: 'transcribe' });
    expect(r).toMatchObject({ transcript: 'నమస్తే', provider: 'groq', languageCode: 'te-IN' });
    const form = fetchImpl.mock.calls[0][1].body as FormData;
    expect(form.get('language')).toBe('te');
    expect(form.get('model')).toBe('whisper-large-v3');
  });
});
