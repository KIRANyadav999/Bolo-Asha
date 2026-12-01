import { z } from 'zod';
import { zDate, zUuid } from '../../lib/zod';

export const SEX = ['FEMALE', 'MALE', 'OTHER'] as const;
export const PATIENT_CATEGORY = ['PREGNANT', 'NEWBORN', 'CHILD', 'TB', 'GENERAL'] as const;

const PatientFields = z
  .object({
    workerId: zUuid.optional(),
    fullName: z.string().trim().min(1).max(200),
    age: z.number().int().min(0).max(130).nullable().optional(),
    dateOfBirth: zDate.nullable().optional(),
    sex: z.enum(SEX),
    phone: z
      .string()
      .regex(/^\+?[0-9]{7,15}$/, 'Phone must be 7-15 digits, optional leading +')
      .nullable()
      .optional(),
    village: z.string().trim().min(1).max(200),
    householdId: z.string().max(100).nullable().optional(),
    category: z.enum(PATIENT_CATEGORY).default('GENERAL'),
    notes: z.string().max(5000).nullable().optional(),
  })
  .strict();

const ageOrDob = (p: { age?: number | null; dateOfBirth?: Date | null }) => p.age != null || p.dateOfBirth != null;

/** Payload used by sync (entityType "patient") — full replacement of mutable fields. */
export const PatientPayload = PatientFields.refine(ageOrDob, { message: 'Either age or dateOfBirth is required', path: ['age'] });
export type PatientPayload = z.infer<typeof PatientPayload>;

export const CreatePatientBody = PatientFields.extend({ id: zUuid }).refine(ageOrDob, {
  message: 'Either age or dateOfBirth is required',
  path: ['age'],
});

export const UpdatePatientBody = PatientFields.extend({ version: z.number().int().positive() }).refine(ageOrDob, {
  message: 'Either age or dateOfBirth is required',
  path: ['age'],
});

export const PatientIdParams = z.object({ id: zUuid }).strict();

export const ListPatientsQuery = z
  .object({
    category: z.enum(PATIENT_CATEGORY).optional(),
    includeDeleted: z.enum(['true', 'false']).optional(),
  })
  .strict();
