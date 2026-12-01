/**
 * Structured extraction contract. Shared by the cloud (backend LLM) and local
 * (deterministic) providers so the confirmation UI can treat them the same way.
 *
 * Every field distinguishes:
 *  - "mentioned":     the transcript explicitly states a value
 *  - "not_mentioned": nothing in the transcript about this field (value MUST be null)
 *  - "unclear":       something was said but the value could not be determined reliably
 *  - "not_supported": this provider cannot extract this field (local/offline provider only);
 *                     the worker must enter it manually. It is NOT the same as "not mentioned".
 */
import { z } from 'zod';

export const FieldStatusSchema = z.enum(['mentioned', 'not_mentioned', 'unclear', 'not_supported']);
export type FieldStatus = z.infer<typeof FieldStatusSchema>;

const field = <T extends z.ZodType>(value: T) =>
  z
    .object({
      status: FieldStatusSchema,
      value: value.nullable(),
      confidence: z.number().min(0).max(1).nullable(),
      evidence: z.string().nullable(),
    })
    .refine((f: { status: string; value?: unknown }) => f.value == null || f.status === 'mentioned' || f.status === 'unclear', {
      message: 'not_mentioned fields must not carry a value',
    });

export type ExtractedField<T> = {
  status: FieldStatus;
  value: T | null;
  confidence: number | null;
  evidence: string | null;
};

export const ExtractedVisitSchema = z.object({
  patientName: field(z.string()),
  pregnancyMonth: field(z.number().min(1).max(10)),
  gestationalWeeks: field(z.number().min(1).max(45)),
  bpSystolic: field(z.number()),
  bpDiastolic: field(z.number()),
  weightKg: field(z.number()),
  temperatureC: field(z.number()),
  hemoglobin: field(z.number()),
  symptoms: z.array(
    z.object({
      code: z.string(),
      label: z.string().nullable(),
      confidence: z.number().min(0).max(1).nullable(),
      evidence: z.string().nullable(),
    }),
  ),
  medications: z.array(z.object({ name: z.string(), evidence: z.string().nullable() })),
  visitDate: field(z.string()),
  nextFollowUpDate: field(z.string()),
  referralObservations: z.array(z.object({ text: z.string(), evidence: z.string().nullable() })),
});
export type ExtractedVisit = z.infer<typeof ExtractedVisitSchema>;

export type ExtractionProviderId = 'cloud_llm' | 'local_rules';

export interface ExtractionResult {
  provider: ExtractionProviderId;
  model: string | null;
  /** The transcript exactly as provided; never modified by extraction. */
  originalTranscript: string;
  languageCode: string;
  record: ExtractedVisit;
  /** Human readable caveats shown in the UI (e.g. "local extraction supports limited fields"). */
  notices: string[];
}

export interface ExtractionProvider {
  readonly id: ExtractionProviderId;
  isAvailable(): Promise<boolean>;
  extract(input: { transcript: string; languageCode: string; today: string }): Promise<ExtractionResult>;
}

export const emptyField = <T>(): ExtractedField<T> => ({
  status: 'not_mentioned',
  value: null,
  confidence: null,
  evidence: null,
});
