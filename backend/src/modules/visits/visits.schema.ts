import { z } from 'zod';
import { zConfidence, zDate, zUuid } from '../../lib/zod';

export const VISIT_TYPE = ['ANC', 'PNC', 'NEWBORN', 'IMMUNIZATION', 'CHILD', 'TB', 'GENERAL'] as const;
export const VITAL_TYPE = [
  'BP_SYSTOLIC',
  'BP_DIASTOLIC',
  'WEIGHT_KG',
  'HEIGHT_CM',
  'TEMPERATURE_C',
  'HEMOGLOBIN',
  'PULSE',
  'RESP_RATE',
  'SPO2',
  'BLOOD_SUGAR',
  'MUAC_CM',
  'GESTATION_WEEKS',
] as const;
export const DATA_SOURCE = ['MANUAL', 'VOICE_CLOUD', 'VOICE_LOCAL', 'IMPORTED'] as const;

const VisitFields = z
  .object({
    patientId: zUuid,
    workerId: zUuid.optional(),
    visitDate: zDate,
    visitType: z.enum(VISIT_TYPE).default('GENERAL'),
    transcript: z.string().max(20000).nullable().optional(),
    transcriptLanguage: z.string().max(20).nullable().optional(),
    transcriptConfirmed: z.boolean().default(false),
    notes: z.string().max(5000).nullable().optional(),
    status: z.enum(['DRAFT', 'COMPLETED']).default('COMPLETED'),
    dedupeKey: z.string().min(1).max(200).nullable().optional(),
  })
  .strict();
export const VisitPayload = VisitFields;

const VitalFields = z
  .object({
    type: z.enum(VITAL_TYPE),
    value: z.number().finite().min(0).max(1000),
    unit: z.string().min(1).max(20),
    source: z.enum(DATA_SOURCE).default('MANUAL'),
    confirmed: z.boolean().default(false),
    confidence: zConfidence.nullable().optional(),
  })
  .strict();
export const VitalPayload = VitalFields.extend({ visitId: zUuid });

const SymptomFields = z
  .object({
    code: z.string().regex(/^[A-Z0-9_]{1,64}$/, 'Symptom code must be UPPER_SNAKE_CASE'),
    label: z.string().min(1).max(200),
    source: z.enum(DATA_SOURCE).default('MANUAL'),
    confirmed: z.boolean().default(false),
    confidence: zConfidence.nullable().optional(),
  })
  .strict();
export const SymptomPayload = SymptomFields.extend({ visitId: zUuid });

export const CreateVisitBody = VisitFields.extend({
  id: zUuid,
  vitals: z.array(VitalFields.extend({ id: zUuid })).max(50).default([]),
  symptoms: z.array(SymptomFields.extend({ id: zUuid })).max(50).default([]),
});
export type CreateVisitBody = z.infer<typeof CreateVisitBody>;

export const VisitIdParams = z.object({ id: zUuid }).strict();
