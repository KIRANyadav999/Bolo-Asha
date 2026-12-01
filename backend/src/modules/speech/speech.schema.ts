import { z } from 'zod';
import { SARVAM_LANGUAGE_CODES, SPEECH_MODES } from './speech.types';

export const TranscribeFields = z
  .object({
    languageCode: z.enum(SARVAM_LANGUAGE_CODES).default('unknown'),
    mode: z.enum(SPEECH_MODES).default('transcribe'),
    idempotencyKey: z.string().regex(/^[A-Za-z0-9._:-]{8,128}$/).optional(),
  })
  .strict();
