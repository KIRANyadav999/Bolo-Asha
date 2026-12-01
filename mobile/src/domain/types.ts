/**
 * Core domain types for Bolo ASHA.
 * These are plain TypeScript interfaces with no React Native imports so they can be
 * shared by repositories, services, the clinical safety engine and unit tests.
 */

export type UUID = string;
export type ISODate = string; // YYYY-MM-DD
export type ISODateTime = string; // full ISO-8601 timestamp

/** Sync lifecycle of every locally stored record. */
export const SYNC_STATES = [
  'LOCAL_ONLY',
  'PENDING_UPLOAD',
  'UPLOADING',
  'UPLOADED',
  'PROCESSING',
  'SYNCED',
  'FAILED',
  'NEEDS_REVIEW',
] as const;
export type SyncState = (typeof SYNC_STATES)[number];

/** Where a clinical value came from. */
export type FieldSource = 'MANUAL' | 'VOICE_CLOUD' | 'VOICE_LOCAL' | 'IMPORTED';

export interface Timestamps {
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  deletedAt: ISODateTime | null; // soft delete
}

export interface SyncMeta {
  syncState: SyncState;
  /** Server version used for optimistic concurrency. null = never synced. */
  serverVersion: number | null;
}

export type WorkerRole = 'ASHA' | 'SUPERVISOR' | 'ADMIN';

export interface ASHAWorker extends Timestamps {
  id: UUID;
  workerCode: string;
  name: string;
  phone: string | null;
  village: string | null;
  role: WorkerRole;
  /** Salted, iterated SHA-256 hash of the PIN. Never the PIN itself. */
  pinHash: string;
  pinSalt: string;
}

export type PatientCategory = 'PREGNANT' | 'NEWBORN' | 'CHILD' | 'TB' | 'GENERAL';
export type Sex = 'FEMALE' | 'MALE' | 'OTHER';

export interface Patient extends Timestamps, SyncMeta {
  id: UUID;
  workerId: UUID;
  fullName: string;
  ageYears: number | null;
  dateOfBirth: ISODate | null;
  sex: Sex;
  phone: string | null;
  village: string;
  householdId: string | null;
  category: PatientCategory;
  notes: string | null;
}

export interface PregnancyRecord extends Timestamps, SyncMeta {
  id: UUID;
  patientId: UUID;
  lmpDate: ISODate | null;
  eddDate: ISODate | null;
  gravida: number | null;
  parity: number | null;
  highRisk: boolean;
  status: 'ACTIVE' | 'DELIVERED' | 'ENDED';
}

export type VisitStatus = 'DRAFT' | 'COMPLETED';
export type VisitType = 'ANC' | 'PNC' | 'NEWBORN' | 'TB_FOLLOWUP' | 'GENERAL';

export interface Visit extends Timestamps, SyncMeta {
  id: UUID;
  patientId: UUID;
  workerId: UUID;
  visitDate: ISODate;
  visitType: VisitType;
  status: VisitStatus;
  /** Original transcript exactly as received/typed. Never overwritten by edits. */
  originalTranscript: string | null;
  /** Worker-edited transcript (may equal original). */
  editedTranscript: string | null;
  transcriptLanguage: string | null;
  transcriptConfirmed: boolean;
  notes: string | null;
  /** patientId + visitDate + visitType; prevents accidental duplicate visits. */
  dedupeKey: string;
}

export type VitalType =
  | 'BP_SYSTOLIC'
  | 'BP_DIASTOLIC'
  | 'WEIGHT_KG'
  | 'TEMPERATURE_C'
  | 'HEMOGLOBIN_G_DL'
  | 'PULSE_BPM'
  | 'RESP_RATE_BPM'
  | 'GESTATION_WEEKS'
  | 'MUAC_CM';

export interface Vital extends Timestamps, SyncMeta {
  id: UUID;
  visitId: UUID;
  type: VitalType;
  value: number;
  unit: string;
  source: FieldSource;
  confirmed: boolean;
  confidence: number | null;
}

export interface Symptom extends Timestamps, SyncMeta {
  id: UUID;
  visitId: UUID;
  code: string; // see features/safety/dangerSigns.ts
  source: FieldSource;
  confirmed: boolean;
  confidence: number | null;
  evidence: string | null;
}

export type FollowUpStatus = 'PENDING' | 'DONE' | 'MISSED';

export interface FollowUp extends Timestamps, SyncMeta {
  id: UUID;
  patientId: UUID;
  visitId: UUID | null;
  dueDate: ISODate;
  reason: string;
  status: FollowUpStatus;
}

export type AlertSeverity = 'URGENT' | 'HIGH' | 'MODERATE' | 'INFO';

export interface Alert extends Timestamps, SyncMeta {
  id: UUID;
  patientId: UUID;
  visitId: UUID | null;
  ruleId: string;
  ruleVersion: string;
  protocolId: string;
  severity: AlertSeverity;
  /** i18n key of the referral instruction. */
  messageKey: string;
  /** Human readable reason with the observed values, in English, for audit. */
  detail: string;
  acknowledged: boolean;
  acknowledgedAt: ISODateTime | null;
}

export type SyncEntityType =
  | 'patient'
  | 'pregnancy_record'
  | 'visit'
  | 'vital'
  | 'symptom'
  | 'follow_up'
  | 'alert'
  | 'audio_upload';

export interface SyncQueueItem {
  id: UUID; // also the idempotency key (opId) sent to the server
  entityType: SyncEntityType;
  entityId: UUID;
  operation: 'upsert' | 'delete';
  state: SyncState;
  attempts: number;
  nextAttemptAt: ISODateTime;
  lastError: string | null;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface AudioRecording extends Timestamps {
  id: UUID;
  visitId: UUID;
  fileUri: string;
  durationMs: number;
  languageCode: string;
  state: SyncState;
  transcript: string | null;
  detectedLanguage: string | null;
  lastError: string | null;
  /** Audio may only be deleted after server confirmation AND this date has passed. */
  retainUntil: ISODateTime | null;
}

export interface AuditEntry {
  id: UUID;
  entityType: string;
  entityId: UUID;
  action: 'CREATE' | 'UPDATE' | 'SOFT_DELETE' | 'CONFIRM' | 'ACKNOWLEDGE' | 'SYNC';
  actorWorkerId: UUID | null;
  before: string | null; // JSON
  after: string | null; // JSON
  createdAt: ISODateTime;
}
