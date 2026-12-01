export const SARVAM_LANGUAGE_CODES = [
  'unknown',
  'hi-IN', 'bn-IN', 'kn-IN', 'ml-IN', 'mr-IN', 'od-IN', 'pa-IN', 'ta-IN', 'te-IN', 'en-IN', 'gu-IN',
  'as-IN', 'ur-IN', 'ne-IN', 'kok-IN', 'ks-IN', 'sd-IN', 'sa-IN', 'sat-IN', 'mni-IN', 'brx-IN', 'mai-IN', 'doi-IN',
] as const;
export type SpeechLanguageCode = (typeof SARVAM_LANGUAGE_CODES)[number];

export const SPEECH_MODES = ['transcribe', 'translate', 'verbatim', 'translit', 'codemix'] as const;
export type SpeechMode = (typeof SPEECH_MODES)[number];

export interface TranscribeInput {
  audio: Buffer;
  filename: string;
  mimeType: string;
  languageCode: SpeechLanguageCode;
  mode: SpeechMode;
}

export interface TranscribeResult {
  transcript: string;
  languageCode: string | null;
  languageProbability: number | null;
  provider: string;
  model: string;
  providerRequestId: string | null;
}

export interface SpeechProvider {
  readonly name: string;
  readonly configured: boolean;
  transcribe(input: TranscribeInput): Promise<TranscribeResult>;
}
