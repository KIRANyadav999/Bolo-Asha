import { z } from 'zod';
import { zConfidence } from '../../lib/zod';
import { SARVAM_LANGUAGE_CODES } from '../speech/speech.types';

export const SYMPTOM_CODES = [
  'FEVER', 'HEADACHE', 'BLURRED_VISION', 'SWELLING_FACE_HANDS', 'SWELLING_FEET', 'VAGINAL_BLEEDING', 'ABDOMINAL_PAIN',
  'REDUCED_FETAL_MOVEMENT', 'LEAKING_FLUID', 'CONVULSIONS', 'BREATHLESSNESS', 'COUGH', 'COUGH_OVER_2_WEEKS',
  'NIGHT_SWEATS', 'WEIGHT_LOSS', 'BLOOD_IN_SPUTUM', 'TB_MISSED_DOSES', 'FAST_BREATHING', 'YELLOW_PALMS_SOLES', 'VOMITING', 'DIARRHEA', 'DIZZINESS', 'WEAKNESS_FATIGUE', 'PALLOR',
  'POOR_FEEDING', 'JAUNDICE', 'LETHARGY', 'CHEST_INDRAWING', 'OTHER',
] as const;

export const ExtractionRequest = z
  .object({
    transcript: z.string().min(1).max(20000),
    languageCode: z.enum(SARVAM_LANGUAGE_CODES),
    visitDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    patientContext: z
      .object({
        category: z.enum(['PREGNANT', 'NEWBORN', 'CHILD', 'TB', 'GENERAL']).optional(),
        ageYears: z.number().min(0).max(130).optional(),
        sex: z.enum(['FEMALE', 'MALE', 'OTHER']).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type ExtractionRequest = z.infer<typeof ExtractionRequest>;

const STATUS = z.enum(['mentioned', 'not_mentioned', 'unclear']);

function field<T extends z.ZodTypeAny>(value: T) {
  return z
    .object({
      status: STATUS,
      value: value.nullable(),
      confidence: zConfidence,
      evidence: z.string().nullable(),
    })
    .strict()
    .superRefine((f, ctx) => {
      if (f.status === 'mentioned' && (f.value === null || !f.evidence)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'mentioned fields require value and evidence' });
      }
      if (f.status === 'not_mentioned' && f.value !== null) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'not_mentioned fields must have value null' });
      }
    });
}

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const listItem = <S extends z.ZodRawShape>(shape: S) =>
  z.object({ ...shape, evidence: z.string().min(1), confidence: zConfidence }).strict();

export const ExtractionOutput = z
  .object({
    patientName: field(z.string()),
    pregnancyMonth: field(z.number().min(0).max(10)),
    gestationalWeeks: field(z.number().min(0).max(45)),
    bpSystolic: field(z.number().min(40).max(300)),
    bpDiastolic: field(z.number().min(20).max(200)),
    weightKg: field(z.number().min(0.3).max(300)),
    temperatureC: field(z.number().min(30).max(45)),
    hemoglobin: field(z.number().min(1).max(25)),
    visitDate: field(isoDate),
    nextFollowUpDate: field(isoDate),
    symptoms: z.array(listItem({ code: z.enum(SYMPTOM_CODES), label: z.string().min(1) })).max(30),
    medications: z.array(listItem({ name: z.string().min(1), dose: z.string().nullable() })).max(30),
    referralObservations: z.array(listItem({ observation: z.string().min(1) })).max(20),
  })
  .strict();
export type ExtractionOutput = z.infer<typeof ExtractionOutput>;

export const SCALAR_FIELDS = [
  'patientName', 'pregnancyMonth', 'gestationalWeeks', 'bpSystolic', 'bpDiastolic', 'weightKg', 'temperatureC',
  'hemoglobin', 'visitDate', 'nextFollowUpDate',
] as const;


/** JSON Schema mirror of ExtractionOutput, sent to providers that support structured output (Sarvam V2). */
const scalar = (valueType: 'number' | 'string') => ({
  type: 'object',
  additionalProperties: false,
  required: ['status', 'value', 'confidence', 'evidence'],
  properties: {
    status: { type: 'string', enum: ['mentioned', 'not_mentioned', 'unclear'] },
    value: { type: [valueType, 'null'] },
    confidence: { type: 'number', minimum: 0, maximum: 1 },
    evidence: { type: ['string', 'null'] },
  },
});
const item = (props: Record<string, unknown>) => ({
  type: 'object',
  additionalProperties: false,
  required: Object.keys(props),
  properties: props,
});
export const EXTRACTION_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['patientName', 'pregnancyMonth', 'gestationalWeeks', 'bpSystolic', 'bpDiastolic', 'weightKg', 'temperatureC', 'hemoglobin', 'visitDate', 'nextFollowUpDate', 'symptoms', 'medications', 'referralObservations'],
  properties: {
    patientName: scalar('string'),
    pregnancyMonth: scalar('number'),
    gestationalWeeks: scalar('number'),
    bpSystolic: scalar('number'),
    bpDiastolic: scalar('number'),
    weightKg: scalar('number'),
    temperatureC: scalar('number'),
    hemoglobin: scalar('number'),
    visitDate: scalar('string'),
    nextFollowUpDate: scalar('string'),
    symptoms: { type: 'array', items: item({ code: { type: 'string', enum: [...SYMPTOM_CODES] }, label: { type: 'string' }, evidence: { type: ['string', 'null'] }, confidence: { type: 'number' } }) },
    medications: { type: 'array', items: item({ name: { type: 'string' }, dose: { type: ['string', 'null'] }, evidence: { type: ['string', 'null'] }, confidence: { type: 'number' } }) },
    referralObservations: { type: 'array', items: item({ observation: { type: 'string' }, evidence: { type: ['string', 'null'] }, confidence: { type: 'number' } }) },
  },
};
