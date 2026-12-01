import { AppError } from '../../lib/errors';
import type { SpeechProvider, TranscribeResult } from './speech.types';

export class SpeechNotConfiguredError extends AppError {
  constructor() {
    super(503, 'SPEECH_PROVIDER_NOT_CONFIGURED', 'Cloud speech-to-text is not configured on this server (SARVAM_API_KEY is empty). Use on-device transcription or type the note.');
  }
}

/** Used when no API key is set. Never returns a fake transcript. */
export class NotConfiguredSpeechProvider implements SpeechProvider {
  readonly name = 'none';
  readonly configured = false;
  async transcribe(): Promise<TranscribeResult> {
    throw new SpeechNotConfiguredError();
  }
}
