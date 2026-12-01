import { ApiError, apiRequest } from '@/core/api/apiClient';
import { appConfig } from '@/core/config/appConfig';
import { isOnline } from '@/core/network/network';
import { tokenStorage } from '@/core/security/secureStorage';
import type { SpeechProvider, TranscriptionOutcome, TranscriptionRequest } from './SpeechProvider';

interface TranscribeResponse {
  transcript: string;
  languageCode: string | null;
  provider: string;
  model: string;
}

/** Sarvam Saaras via the Bolo ASHA backend (credentials stay on the server). */
export class SarvamSpeechProvider implements SpeechProvider {
  readonly id = 'sarvam' as const;

  async transcribe(req: TranscriptionRequest): Promise<TranscriptionOutcome> {
    if (!appConfig.apiBaseUrl) return { status: 'not_configured', reason: 'BACKEND_URL_NOT_SET' };
    if (!(await isOnline())) return { status: 'offline' };
    if (!(await tokenStorage.get())) return { status: 'unauthorized' };

    const form = new FormData();
    const dataMime = req.audioUri.startsWith('data:') ? req.audioUri.slice(5, req.audioUri.indexOf(';')) : null;
    const ext = dataMime ? (dataMime.includes('webm') ? 'webm' : dataMime.includes('wav') ? 'wav' : dataMime.includes('ogg') ? 'ogg' : 'm4a') : req.audioUri.split('.').pop()?.toLowerCase() ?? 'm4a';
    const mime = ext === 'webm' ? 'audio/webm' : ext === 'wav' ? 'audio/wav' : 'audio/mp4';
    if (process.env.EXPO_OS === 'web') {
      let blob: Blob;
      try {
        blob = await (await fetch(req.audioUri)).blob();
      } catch {
        // e.g. an old browser recording whose temporary link died on reload
        return { status: 'permanent_error', message: 'AUDIO_FILE_MISSING' };
      }
      form.append('audio', blob, `recording.${ext}`);
    } else {
      // React Native FormData file part
      form.append('audio', { uri: req.audioUri, name: `recording.${ext}`, type: mime } as unknown as Blob);
    }
    form.append('languageCode', req.languageCode);
    form.append('mode', req.mode);
    form.append('idempotencyKey', req.idempotencyKey);

    try {
      const res = await apiRequest<TranscribeResponse>('/speech/transcribe', { method: 'POST', formData: form, timeoutMs: 60_000 });
      return { status: 'success', transcript: res.transcript, detectedLanguage: res.languageCode, provider: res.provider, model: res.model, isMock: false };
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.kind === 'NOT_CONFIGURED' || e.kind === 'PROVIDER_NOT_CONFIGURED') return { status: 'not_configured', reason: e.code ?? e.kind };
        if (e.kind === 'NETWORK') return { status: 'offline' };
        if (e.retryable) return { status: 'retryable_error', message: e.message };
        if (e.kind === 'UNAUTHORIZED') return { status: 'unauthorized' };
        return { status: 'permanent_error', message: e.code ?? e.message };
      }
      return { status: 'retryable_error', message: String(e) };
    }
  }
}

/** On-device recognition is not available. Never pretends to transcribe. */
export class OfflineSpeechProvider implements SpeechProvider {
  readonly id = 'offline' as const;
  async transcribe(): Promise<TranscriptionOutcome> {
    return { status: 'unavailable', reason: 'OFFLINE_ASR_NOT_AVAILABLE' };
  }
}

/** TEST ONLY. Returns an obviously fake transcript that is flagged as mock in the UI. */
export class MockSpeechProvider implements SpeechProvider {
  readonly id = 'mock' as const;
  async transcribe(_req: TranscriptionRequest): Promise<TranscriptionOutcome> {
    return {
      status: 'success',
      transcript: '[MOCK – NOT A REAL TRANSCRIPTION] BP 150/100. Headache. Weight 58 kg. Follow up after 7 days.',
      detectedLanguage: 'en-IN',
      provider: 'mock',
      model: null,
      isMock: true,
    };
  }
}

export function getSpeechProvider(): SpeechProvider {
  if (appConfig.enableMockSpeech) return new MockSpeechProvider();
  return new SarvamSpeechProvider();
}
