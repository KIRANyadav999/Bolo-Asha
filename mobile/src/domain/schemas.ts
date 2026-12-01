/**
 * Zod validation schemas. Every write that goes through a service layer is validated here
 * before it reaches SQLite or the sync queue.
 */
import { z } from 'zod';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'errors.invalidDate');
const uuid = z.string().uuid();
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v.length ? v : null))
    .nullable();

export const PatientInputSchema = z
  .object({
    fullName: z.string().trim().min(2, 'errors.nameRequired').max(120),
    ageYears: z.number().int().min(0).max(120).nullable(),
    dateOfBirth: isoDate.nullable(),
    sex: z.enum(['FEMALE', 'MALE', 'OTHER']),
    phone: z
      .string()
      .trim()
      .regex(/^$|^[6-9]\d{9}$/, 'errors.invalidPhone')
      .transform((v) => (v.length ? v : null))
      .nullable(),
    village: z.string().trim().min(1, 'errors.villageRequired').max(120),
    householdId: optionalText(40),
    category: z.enum(['PREGNANT', 'NEWBORN', 'CHILD', 'TB', 'GENERAL']),
    notes: optionalText(1000),
  })
  .refine((p) => p.ageYears !== null || p.dateOfBirth !== null, {
    message: 'errors.ageOrDobRequired',
    path: ['ageYears'],
  });
export type PatientInput = z.input<typeof PatientInputSchema>;

export const PregnancyInputSchema = z.object({
  lmpDate: isoDate.nullable(),
  eddDate: isoDate.nullable(),
  gravida: z.number().int().min(1).max(20).nullable(),
  parity: z.number().int().min(0).max(20).nullable(),
  highRisk: z.boolean(),
});
export type PregnancyInput = z.infer<typeof PregnancyInputSchema>;

/** Plausibility ranges: values outside are rejected as likely entry errors (NOT clinical thresholds). */
export const VITAL_PLAUSIBLE_RANGE = {
  BP_SYSTOLIC: [50, 300],
  BP_DIASTOLIC: [20, 200],
  WEIGHT_KG: [0.3, 250],
  TEMPERATURE_C: [30, 45],
  HEMOGLOBIN_G_DL: [2, 25],
  PULSE_BPM: [20, 250],
  RESP_RATE_BPM: [5, 150],
  GESTATION_WEEKS: [1, 45],
  MUAC_CM: [5, 50],
} as const;

export const VitalTypeSchema = z.enum([
  'BP_SYSTOLIC',
  'BP_DIASTOLIC',
  'WEIGHT_KG',
  'TEMPERATURE_C',
  'HEMOGLOBIN_G_DL',
  'PULSE_BPM',
  'RESP_RATE_BPM',
  'GESTATION_WEEKS',
  'MUAC_CM',
]);

export const FieldSourceSchema = z.enum(['MANUAL', 'VOICE_CLOUD', 'VOICE_LOCAL', 'IMPORTED']);

export const VitalInputSchema = z
  .object({
    type: VitalTypeSchema,
    value: z.number().finite(),
    source: FieldSourceSchema,
    confirmed: z.boolean(),
    confidence: z.number().min(0).max(1).nullable(),
  })
  .refine(
    (v) => {
      const [min, max] = VITAL_PLAUSIBLE_RANGE[v.type];
      return v.value >= min && v.value <= max;
    },
    { message: 'errors.implausibleValue', path: ['value'] },
  );
export type VitalInput = z.infer<typeof VitalInputSchema>;

export const SymptomInputSchema = z.object({
  code: z.string().min(1).max(60),
  source: FieldSourceSchema,
  confirmed: z.boolean(),
  confidence: z.number().min(0).max(1).nullable(),
  evidence: z.string().max(500).nullable(),
});
export type SymptomInput = z.infer<typeof SymptomInputSchema>;

export const VisitSaveSchema = z
  .object({
    visitId: uuid,
    patientId: uuid,
    visitDate: isoDate,
    visitType: z.enum(['ANC', 'PNC', 'NEWBORN', 'TB_FOLLOWUP', 'GENERAL']),
    originalTranscript: z.string().max(20000).nullable(),
    editedTranscript: z.string().max(20000).nullable(),
    transcriptLanguage: z.string().max(16).nullable(),
    transcriptConfirmed: z.boolean(),
    notes: optionalText(2000),
    vitals: z.array(VitalInputSchema).max(30),
    symptoms: z.array(SymptomInputSchema).max(40),
    nextFollowUpDate: isoDate.nullable(),
    followUpReason: z.string().max(200).nullable(),
  })
  .refine(
    (v) => {
      const sys = v.vitals.find((x) => x.type === 'BP_SYSTOLIC');
      const dia = v.vitals.find((x) => x.type === 'BP_DIASTOLIC');
      return !sys || !dia || sys.value > dia.value;
    },
    { message: 'errors.bpOrder', path: ['vitals'] },
  );
export type VisitSaveInput = z.infer<typeof VisitSaveSchema>;

export const LoginInputSchema = z.object({
  workerCode: z.string().trim().min(3, 'errors.workerCodeRequired').max(32),
  pin: z.string().regex(/^\d{4,6}$/, 'errors.pinFormat'),
});
