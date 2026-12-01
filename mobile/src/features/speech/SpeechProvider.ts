/**
 * Speech-to-text provider abstraction.
 *
 *  - SarvamSpeechProvider: uploads audio to OUR backend (/api/v1/speech/transcribe). The backend
 *    holds the Sarvam key and calls Sarvam (saaras:v4). The phone never sees a Sarvam key.
 *  - OfflineSpeechProvider: on-device recognition is NOT implemented (no model fits budget phones
 *    for all these languages yet). It always reports "unavailable" so the UI offers typing instead.
 *  - MockSpeechProvider: for UI testing only, enabled by EXPO_PUBLIC_ENABLE_MOCK_SPEECH=true. Its
 *    output is labelled as fake everywhere it is shown and is never marked as a real transcript.
 */
import type { TranscriptionMode } from '@/core/i18n/languages';

export interface TranscriptionRequest {
  audioUri: string;
  /** Sarvam language code (e.g. te-IN) or 'unknown' for automatic detection. */
  languageCode: string;
  mode: TranscriptionMode;
  /** Stable per recording, so retries are idempotent on the backend. */
  idempotencyKey: string;
}

export type TranscriptionOutcome =
  | { status: 'success'; transcript: string; detectedLanguage: string | null; provider: string; model: string | null; isMock: boolean }
  | { status: 'offline' } // no connectivity — keep queued
  | { status: 'unauthorized' } // session expired — keep queued, worker must sign in again
  | { status: 'not_configured'; reason: string } // backend/provider has no credentials — do not retry automatically
  | { status: 'unavailable'; reason: string } // provider cannot handle this (e.g. offline ASR)
  | { status: 'retryable_error'; message: string } // network drop / 5xx / timeout — retry with backoff
  | { status: 'permanent_error'; message: string }; // e.g. unsupported format — needs user action

export interface SpeechProvider {
  readonly id: 'sarvam' | 'offline' | 'mock';
  transcribe(req: TranscriptionRequest): Promise<TranscriptionOutcome>;
}
