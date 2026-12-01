import type { ZodTypeAny } from 'zod';
import { AlertPayload } from '../alerts/alerts.schema';
import { FollowUpPayload } from '../followups/followups.schema';
import { PatientPayload } from '../patients/patients.schema';
import { PregnancyPayload } from '../pregnancy/pregnancy.schema';
import { SymptomPayload, VisitPayload, VitalPayload } from '../visits/visits.schema';
import type { EntityType } from './sync.schema';

export interface EntityDef {
  /** Prisma delegate name */
  model: 'patient' | 'pregnancyRecord' | 'visit' | 'vital' | 'symptom' | 'followUp' | 'alert';
  schema: ZodTypeAny;
  /** How ownership is resolved: by the record's own workerId, its patientId, or its visitId */
  owner: 'self' | 'patient' | 'visit';
  /** Optional fields cleared to null when omitted (upsert = full replacement) */
  nullable: string[];
}

export const ENTITY_REGISTRY: Record<EntityType, EntityDef> = {
  patient: { model: 'patient', schema: PatientPayload, owner: 'self', nullable: ['age', 'dateOfBirth', 'phone', 'householdId', 'notes'] },
  pregnancy_record: { model: 'pregnancyRecord', schema: PregnancyPayload, owner: 'patient', nullable: ['lmpDate', 'eddDate', 'gravida', 'parity'] },
  visit: { model: 'visit', schema: VisitPayload, owner: 'patient', nullable: ['transcript', 'transcriptLanguage', 'notes', 'dedupeKey'] },
  vital: { model: 'vital', schema: VitalPayload, owner: 'visit', nullable: ['confidence'] },
  symptom: { model: 'symptom', schema: SymptomPayload, owner: 'visit', nullable: ['confidence'] },
  follow_up: { model: 'followUp', schema: FollowUpPayload, owner: 'patient', nullable: ['visitId'] },
  alert: { model: 'alert', schema: AlertPayload, owner: 'patient', nullable: ['visitId', 'acknowledgedAt', 'acknowledgedBy'] },
};

/** Fields managed by the server; ignored if a client echoes them back in a payload. */
export const SERVER_MANAGED_FIELDS = ['id', 'version', 'createdAt', 'updatedAt', 'deletedAt', 'createdByWorkerId'];

/** Pull order: parents before children. */
export const PULL_ORDER: EntityType[] = ['patient', 'pregnancy_record', 'visit', 'vital', 'symptom', 'follow_up', 'alert'];
