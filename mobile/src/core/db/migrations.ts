/**
 * Versioned SQLite migrations. The current schema version is stored in PRAGMA user_version.
 * Migrations are append-only: never edit a released migration, add a new one.
 */
export interface Migration {
  version: number;
  name: string;
  sql: string;
}

const SYNC_COLS = `
  sync_state TEXT NOT NULL DEFAULT 'LOCAL_ONLY',
  server_version INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT`;

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial_schema',
    sql: `
CREATE TABLE asha_workers (
  id TEXT PRIMARY KEY NOT NULL,
  worker_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  phone TEXT,
  village TEXT,
  role TEXT NOT NULL DEFAULT 'ASHA',
  pin_hash TEXT NOT NULL,
  pin_salt TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);

CREATE TABLE patients (
  id TEXT PRIMARY KEY NOT NULL,
  worker_id TEXT NOT NULL REFERENCES asha_workers(id),
  full_name TEXT NOT NULL,
  age_years INTEGER,
  date_of_birth TEXT,
  sex TEXT NOT NULL,
  phone TEXT,
  village TEXT NOT NULL,
  household_id TEXT,
  category TEXT NOT NULL,
  notes TEXT,${SYNC_COLS}
);
CREATE INDEX idx_patients_worker ON patients(worker_id, deleted_at);

CREATE TABLE pregnancy_records (
  id TEXT PRIMARY KEY NOT NULL,
  patient_id TEXT NOT NULL REFERENCES patients(id),
  lmp_date TEXT,
  edd_date TEXT,
  gravida INTEGER,
  parity INTEGER,
  high_risk INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ACTIVE',${SYNC_COLS}
);
CREATE INDEX idx_pregnancy_patient ON pregnancy_records(patient_id);

CREATE TABLE visits (
  id TEXT PRIMARY KEY NOT NULL,
  patient_id TEXT NOT NULL REFERENCES patients(id),
  worker_id TEXT NOT NULL,
  visit_date TEXT NOT NULL,
  visit_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT',
  original_transcript TEXT,
  edited_transcript TEXT,
  transcript_language TEXT,
  transcript_confirmed INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  dedupe_key TEXT NOT NULL,${SYNC_COLS}
);
CREATE INDEX idx_visits_patient ON visits(patient_id, visit_date);
-- Prevents duplicate completed visits (same patient, date and type).
CREATE UNIQUE INDEX idx_visits_dedupe ON visits(dedupe_key) WHERE status = 'COMPLETED' AND deleted_at IS NULL;

CREATE TABLE vitals (
  id TEXT PRIMARY KEY NOT NULL,
  visit_id TEXT NOT NULL REFERENCES visits(id),
  type TEXT NOT NULL,
  value REAL NOT NULL,
  unit TEXT NOT NULL,
  source TEXT NOT NULL,
  confirmed INTEGER NOT NULL DEFAULT 0,
  confidence REAL,${SYNC_COLS}
);
CREATE INDEX idx_vitals_visit ON vitals(visit_id);

CREATE TABLE symptoms (
  id TEXT PRIMARY KEY NOT NULL,
  visit_id TEXT NOT NULL REFERENCES visits(id),
  code TEXT NOT NULL,
  source TEXT NOT NULL,
  confirmed INTEGER NOT NULL DEFAULT 0,
  confidence REAL,
  evidence TEXT,${SYNC_COLS}
);
CREATE INDEX idx_symptoms_visit ON symptoms(visit_id);

CREATE TABLE follow_ups (
  id TEXT PRIMARY KEY NOT NULL,
  patient_id TEXT NOT NULL REFERENCES patients(id),
  visit_id TEXT,
  due_date TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING',${SYNC_COLS}
);
CREATE INDEX idx_followups_due ON follow_ups(status, due_date);

CREATE TABLE alerts (
  id TEXT PRIMARY KEY NOT NULL,
  patient_id TEXT NOT NULL REFERENCES patients(id),
  visit_id TEXT,
  rule_id TEXT NOT NULL,
  rule_version TEXT NOT NULL,
  protocol_id TEXT NOT NULL,
  severity TEXT NOT NULL,
  message_key TEXT NOT NULL,
  detail TEXT NOT NULL,
  unverified TEXT,
  acknowledged INTEGER NOT NULL DEFAULT 0,
  acknowledged_at TEXT,${SYNC_COLS}
);
CREATE INDEX idx_alerts_open ON alerts(acknowledged, severity);

CREATE TABLE sync_queue (
  id TEXT PRIMARY KEY NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'PENDING_UPLOAD',
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT NOT NULL,
  last_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_sync_queue_state ON sync_queue(state, next_attempt_at);

CREATE TABLE audio_recordings (
  id TEXT PRIMARY KEY NOT NULL,
  visit_id TEXT NOT NULL REFERENCES visits(id),
  file_uri TEXT NOT NULL,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  language_code TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'transcribe',
  state TEXT NOT NULL DEFAULT 'LOCAL_ONLY',
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT,
  transcript TEXT,
  detected_language TEXT,
  last_error TEXT,
  retain_until TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);

CREATE TABLE audit_log (
  id TEXT PRIMARY KEY NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL,
  actor_worker_id TEXT,
  before_json TEXT,
  after_json TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_audit_entity ON audit_log(entity_type, entity_id);

CREATE TABLE app_settings (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);
`,
  },
  {
    version: 2,
    name: 'audio_before_patient',
    // Home-screen recording saves the voice note immediately, before the worker picks a patient,
    // so audio_recordings.visit_id becomes nullable. SQLite cannot alter a column: rebuild the table.
    sql: `
CREATE TABLE audio_recordings_v2 (
  id TEXT PRIMARY KEY NOT NULL,
  visit_id TEXT REFERENCES visits(id),
  file_uri TEXT NOT NULL,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  language_code TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'transcribe',
  state TEXT NOT NULL DEFAULT 'LOCAL_ONLY',
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT,
  transcript TEXT,
  detected_language TEXT,
  last_error TEXT,
  retain_until TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
INSERT INTO audio_recordings_v2 SELECT id, visit_id, file_uri, duration_ms, language_code, mode, state, attempts, next_attempt_at,
  transcript, detected_language, last_error, retain_until, created_at, updated_at, deleted_at FROM audio_recordings;
DROP TABLE audio_recordings;
ALTER TABLE audio_recordings_v2 RENAME TO audio_recordings;
CREATE INDEX idx_audio_visit ON audio_recordings(visit_id);
`,
  },
];

export const LATEST_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;
