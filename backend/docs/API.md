# Bolo ASHA API (v1)

Base URL: `/api/v1`. All requests and responses are JSON except `POST /speech/transcribe`, which is multipart.
Authenticated routes need `Authorization: Bearer <accessToken>`.
Every response has an `X-Request-Id` header. You can send your own `X-Request-Id` (8–128 chars of `[A-Za-z0-9._-]`).

## Conventions

- IDs are client-generated **UUIDs**.
- Dates: datetimes are ISO-8601 with an offset (`2026-12-01T09:30:00+05:30`). Date-only fields (`dateOfBirth`,
  `lmpDate`, `eddDate`, `dueDate`) take `YYYY-MM-DD` or an ISO datetime and come back as
  `YYYY-MM-DDT00:00:00.000Z`.
- Unknown body fields are rejected (`.strict()` schemas), except in sync payloads, where server-managed fields are
  ignored (see below).

### Error shape

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Invalid request body", "details": [{ "path": "pin", "message": "PIN must be 4-8 digits", "code": "invalid_string" }] }, "requestId": "…" }
```

| HTTP | code | when |
|---|---|---|
| 400 | `VALIDATION_ERROR` | zod validation failed (`details` = issues) |
| 400 | `INVALID_JSON` | malformed JSON body |
| 400 | `INVALID_REFERENCE` | foreign key target does not exist |
| 401 | `UNAUTHORIZED` | missing, invalid or expired token |
| 401 | `INVALID_CREDENTIALS` | wrong workerCode/PIN |
| 403 | `FORBIDDEN` | role or ownership check failed |
| 404 | `NOT_FOUND` | unknown route or record |
| 409 | `ALREADY_EXISTS` | id (or another unique field) already used |
| 409 | `VERSION_CONFLICT` | optimistic concurrency failure (`details.serverRecord`) |
| 413 | `PAYLOAD_TOO_LARGE` | JSON > 1 MB or audio > 25 MB |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | upload is not audio |
| 429 | `RATE_LIMITED` | rate limit hit |
| 500 | `INTERNAL_ERROR` | unexpected error |
| 502 | `SPEECH_PROVIDER_ERROR`, `SPEECH_PROVIDER_UNREACHABLE`, `SPEECH_PROVIDER_AUTH_FAILED`, `SPEECH_PROVIDER_INVALID_RESPONSE` | upstream STT failures |
| 502 | `LLM_PROVIDER_ERROR`, `LLM_PROVIDER_UNREACHABLE`, `LLM_PROVIDER_AUTH_FAILED` | upstream LLM failures |
| 502 | `EXTRACTION_INVALID_OUTPUT` | LLM output was not valid JSON or failed the schema |
| 503 | `SPEECH_PROVIDER_NOT_CONFIGURED` / `LLM_PROVIDER_NOT_CONFIGURED` | no credentials configured |
| 503 | `SPEECH_PROVIDER_RATE_LIMITED` / `LLM_PROVIDER_RATE_LIMITED` | upstream quota |
| 503 | `DATABASE_UNAVAILABLE` | cannot reach Postgres |
| 504 | `SPEECH_PROVIDER_TIMEOUT` / `LLM_PROVIDER_TIMEOUT` | upstream timeout |

---

## GET /health (no auth)

`200` when the DB is reachable, otherwise `503` with the same body:

```json
{ "status": "ok", "db": "ok", "speechProvider": "not_configured", "llmProvider": "not_configured", "time": "2026-12-01T16:50:19.254Z" }
```
`status` is `"ok"` or `"degraded"`. `db` is `"ok"` or `"down"`. The providers are `"configured"` or `"not_configured"`.

## POST /auth/login (no auth; 10 req / 15 min / IP)

Request:
```json
{ "workerCode": "ASHA-DEMO-01", "pin": "1234" }
```
`workerCode` is 3–64 chars. `pin` is 4–8 digits.

`200`:
```json
{
  "accessToken": "eyJ…",
  "tokenType": "Bearer",
  "expiresIn": 43200,
  "worker": { "id": "00000000-0000-4000-8000-000000000001", "workerCode": "ASHA-DEMO-01", "name": "Demo ASHA One (Fictional)", "role": "ASHA", "village": "Demo Village A", "subcentre": "Demo Subcentre 1", "language": "te-IN" }
}
```
`expiresIn` is in seconds. Errors: `400 VALIDATION_ERROR`, `401 INVALID_CREDENTIALS`, `429 RATE_LIMITED`.

## Workers

- `GET /workers/me` → `{ "worker": Worker }`
- `GET /workers` (SUPERVISOR/ADMIN only, otherwise 403) → `{ "workers": Worker[] }`

## Patients

The Patient object (as returned):
```json
{ "id": "uuid", "workerId": "uuid", "fullName": "…", "age": 24, "dateOfBirth": null, "sex": "FEMALE", "phone": null,
  "village": "…", "householdId": "HH-DEMO-001", "category": "PREGNANT", "notes": "…",
  "createdAt": "…", "updatedAt": "…", "deletedAt": null, "version": 1, "createdByWorkerId": "uuid" }
```
`sex`: `FEMALE|MALE|OTHER`. `category`: `PREGNANT|NEWBORN|CHILD|TB|GENERAL`. You must give `age` or `dateOfBirth`.
`phone` matches `^\+?[0-9]{7,15}$`.

- `GET /patients?category=&includeDeleted=true|false` → `{ "patients": Patient[] }`. An ASHA gets only their own
  patients. SUPERVISOR/ADMIN get all. Max 500, newest `updatedAt` first.
- `POST /patients` → `201 { "patient": Patient }`. Body: `{ id, fullName, sex, village, age?|dateOfBirth?, phone?, householdId?, category?, notes?, workerId? }`.
  `workerId` defaults to the caller. An ASHA can't set another worker (403). A duplicate id gives `409 ALREADY_EXISTS`.
- `GET /patients/:id` → `{ "patient": Patient }`. `404` if missing or soft-deleted, `403` if it belongs to another ASHA.
- `PUT /patients/:id` → `{ "patient": Patient }`. The body is the same as POST without `id`, plus `version`
  (required, the version you last saw). It is a full replacement: omitted optional fields are cleared. On a
  mismatch you get `409 VERSION_CONFLICT` with `error.details.serverRecord`. On success the version goes up by 1.

## Visits

- `POST /visits` → `201 { "visit": Visit, "duplicate": false }`, or `200 { "visit": existingVisit, "duplicate": true }`
  when `dedupeKey` was already used.

```json
{
  "id": "uuid", "patientId": "uuid", "visitDate": "2026-12-01T09:30:00+05:30", "visitType": "ANC",
  "transcript": "original transcript text", "transcriptLanguage": "te-IN", "transcriptConfirmed": true,
  "notes": null, "status": "COMPLETED", "dedupeKey": "device-1:rec-42",
  "vitals":   [{ "id": "uuid", "type": "BP_SYSTOLIC", "value": 150, "unit": "mmHg", "source": "VOICE_CLOUD", "confirmed": true, "confidence": 0.9 }],
  "symptoms": [{ "id": "uuid", "code": "HEADACHE", "label": "Headache", "source": "MANUAL", "confirmed": true, "confidence": null }]
}
```
`visitType`: `ANC|PNC|NEWBORN|IMMUNIZATION|CHILD|TB|GENERAL` (default GENERAL). `status`: `DRAFT|COMPLETED`.
Vital `type`: `BP_SYSTOLIC|BP_DIASTOLIC|WEIGHT_KG|HEIGHT_CM|TEMPERATURE_C|HEMOGLOBIN|PULSE|RESP_RATE|SPO2|BLOOD_SUGAR|MUAC_CM|GESTATION_WEEKS`.
`value` is 0–1000. `source`: `MANUAL|VOICE_CLOUD|VOICE_LOCAL|IMPORTED`. Symptom `code` matches `^[A-Z0-9_]{1,64}$`.
At most 50 vitals and 50 symptoms per visit.
- `GET /visits/:id` → `{ "visit": Visit & { vitals: Vital[], symptoms: Symptom[] } }`. `403` if the patient is not yours.

## GET /followups?status=PENDING|DONE|MISSED&from=YYYY-MM-DD&to=YYYY-MM-DD

→ `{ "followUps": [{ "id", "patientId", "visitId", "dueDate", "reason", "status", "createdAt", "updatedAt", "deletedAt", "version", "createdByWorkerId" }] }`.
Sorted by `dueDate`, `from`/`to` inclusive.

## GET /alerts?acknowledged=true|false

→ `{ "alerts": [{ "id", "patientId", "visitId", "ruleId", "ruleVersion", "protocolId", "severity", "message", "acknowledged", "acknowledgedAt", "acknowledgedBy", … }] }`.
Sorted by severity (URGENT, HIGH, MODERATE, INFO), then newest first. Alerts are created on the device by the
deterministic rules engine and arrive through sync.

---

## POST /speech/transcribe (multipart/form-data)

| field | required | values |
|---|---|---|
| `audio` | yes | one audio file, ≤ 25 MB, MIME `audio/*`, `video/*` or `application/octet-stream` (wav, mp3, m4a/mp4, aac, ogg/opus, webm, flac, amr…) |
| `languageCode` | no (default `unknown`) | `unknown` (auto-detect), `hi-IN`, `bn-IN`, `kn-IN`, `ml-IN`, `mr-IN`, `od-IN`, `pa-IN`, `ta-IN`, `te-IN`, `en-IN`, `gu-IN`, `as-IN`, `ur-IN`, `ne-IN`, `kok-IN`, `ks-IN`, `sd-IN`, `sa-IN`, `sat-IN`, `mni-IN`, `brx-IN`, `mai-IN`, `doi-IN` |
| `mode` | no (default `transcribe`) | `transcribe`, `translate` (to English), `verbatim`, `translit` (Roman script), `codemix`. Sent to Sarvam only for `saaras:*` models. |
| `idempotencyKey` | no | `^[A-Za-z0-9._:-]{8,128}$`. A retry with the same key from the same worker within 10 min returns the cached result (`cached: true`) and does not call Sarvam again. |

`200`:
```json
{
  "transcript": "రాధ బీపీ 150 బై 100",
  "languageCode": "te-IN",
  "languageProbability": 0.97,
  "requestedLanguageCode": "unknown",
  "mode": "transcribe",
  "provider": "sarvam",
  "model": "saaras:v4",
  "providerRequestId": "…",
  "cached": false,
  "requestId": "…"
}
```
`languageCode` is the language Sarvam detected (can be `null`). `languageProbability` is only set when auto-detect
is used.

Errors: `503 SPEECH_PROVIDER_NOT_CONFIGURED` (no key; checked before the upload is read), `400 VALIDATION_ERROR`
(missing/empty file or bad fields), `413`, `415`, `502/503/504` upstream errors (see table). Keep clips under about
30 s, since Sarvam's REST API is for short audio.

## POST /extraction/structured

Request:
```json
{
  "transcript": "Radha ka BP 150/100 hai, weight 58 kg. Sar dard aur dhundhla dikh raha hai.",
  "languageCode": "hi-IN",
  "visitDate": "2026-12-01",
  "patientContext": { "category": "PREGNANT", "ageYears": 24, "sex": "FEMALE" }
}
```
`transcript` is 1–20000 chars. `languageCode` uses the same enum as speech. `visitDate` is optional (YYYY-MM-DD).
`patientContext` is optional and strict.

`200`:
```json
{
  "transcript": "Radha ka BP 150/100 hai, weight 58 kg. Sar dard aur dhundhla dikh raha hai.",
  "languageCode": "hi-IN",
  "provider": "anthropic",
  "model": "claude-sonnet-5-5",
  "extraction": {
    "patientName":      { "status": "mentioned", "value": "Radha", "confidence": 0.9, "evidence": "Radha" },
    "pregnancyMonth":   { "status": "not_mentioned", "value": null, "confidence": 0, "evidence": null },
    "gestationalWeeks": { "status": "not_mentioned", "value": null, "confidence": 0, "evidence": null },
    "bpSystolic":       { "status": "mentioned", "value": 150, "confidence": 0.95, "evidence": "BP 150/100" },
    "bpDiastolic":      { "status": "mentioned", "value": 100, "confidence": 0.95, "evidence": "BP 150/100" },
    "weightKg":         { "status": "mentioned", "value": 58, "confidence": 0.9, "evidence": "weight 58 kg" },
    "temperatureC":     { "status": "not_mentioned", "value": null, "confidence": 0, "evidence": null },
    "hemoglobin":       { "status": "not_mentioned", "value": null, "confidence": 0, "evidence": null },
    "visitDate":        { "status": "not_mentioned", "value": null, "confidence": 0, "evidence": null },
    "nextFollowUpDate": { "status": "not_mentioned", "value": null, "confidence": 0, "evidence": null },
    "symptoms": [
      { "code": "HEADACHE", "label": "Headache", "evidence": "Sar dard", "confidence": 0.85 },
      { "code": "BLURRED_VISION", "label": "Blurred vision", "evidence": "dhundhla dikh raha hai", "confidence": 0.8 }
    ],
    "medications": [],
    "referralObservations": []
  },
  "warnings": [],
  "requiresConfirmation": true,
  "note": "AI-extracted values are suggestions only. Every value must be reviewed and confirmed by the health worker before it is saved. Missing values are never guessed.",
  "requestId": "…"
}
```

Field rules (enforced with zod):
- Each scalar field is `{ status: "mentioned"|"not_mentioned"|"unclear", value, confidence: 0..1, evidence: string|null }`.
  `mentioned` needs a non-null `value` and `evidence`. `not_mentioned` needs `value: null`.
- Value types and ranges: `patientName` string. `pregnancyMonth` 0–10. `gestationalWeeks` 0–45. `bpSystolic`
  40–300. `bpDiastolic` 20–200. `weightKg` 0.3–300. `temperatureC` 30–45. `hemoglobin` 1–25 g/dL. `visitDate` and
  `nextFollowUpDate` are `YYYY-MM-DD`.
- `symptoms[]`: `{ code, label, evidence, confidence }`. `code` is one of `FEVER, HEADACHE, BLURRED_VISION,
  SWELLING_FACE_HANDS, SWELLING_FEET, VAGINAL_BLEEDING, ABDOMINAL_PAIN, REDUCED_FETAL_MOVEMENT, LEAKING_FLUID,
  CONVULSIONS, BREATHLESSNESS, COUGH, COUGH_OVER_2_WEEKS, NIGHT_SWEATS, WEIGHT_LOSS, VOMITING, DIARRHEA, DIZZINESS,
  WEAKNESS_FATIGUE, PALLOR, POOR_FEEDING, JAUNDICE, LETHARGY, CHEST_INDRAWING, OTHER`.
- `medications[]`: `{ name, dose: string|null, evidence, confidence }`.
- `referralObservations[]`: `{ observation, evidence, confidence }`.
- `warnings[]`: `{ field, code: "EVIDENCE_NOT_IN_TRANSCRIPT", message }` when the evidence is not a verbatim
  substring of the transcript.

Errors: `503 LLM_PROVIDER_NOT_CONFIGURED`, `400 VALIDATION_ERROR`, `502 EXTRACTION_INVALID_OUTPUT` (with zod
issues in `details` when it fails the schema), and the upstream errors in the table above.

---

## POST /sync/push

Request:
```json
{
  "deviceId": "device-1",
  "operations": [
    {
      "opId": "uuid",
      "entityType": "patient",
      "entityId": "uuid",
      "operation": "upsert",
      "baseVersion": null,
      "clientUpdatedAt": "2026-12-01T09:30:00.000Z",
      "payload": { "fullName": "…", "age": 24, "sex": "FEMALE", "village": "…", "category": "PREGNANT" }
    }
  ]
}
```
- `entityType`: `patient | pregnancy_record | visit | vital | symptom | follow_up | alert`
- `operation`: `upsert | delete`. `baseVersion` is an integer ≥ 1, or `null` for a record the client believes is
  new. `clientUpdatedAt` is an ISO datetime with offset.
- 1–100 operations. `opId`s must be unique within a push. Envelope errors give `400 VALIDATION_ERROR` for the
  whole request.

Payload fields are camelCase and match the Prisma models. `id`, `version`, `createdAt`, `updatedAt`, `deletedAt`
and `createdByWorkerId` are ignored if sent. Any other unknown field rejects the op.

| entityType | payload fields |
|---|---|
| `patient` | `fullName`, `sex`, `village`, `age?`/`dateOfBirth?` (one required), `phone?`, `householdId?`, `category?`, `notes?`, `workerId?` (defaults to the existing owner or the caller) |
| `pregnancy_record` | `patientId`, `lmpDate?`, `eddDate?`, `gravida?`, `parity?`, `highRisk?` (false), `status?` (`ACTIVE|DELIVERED|ENDED`) |
| `visit` | `patientId`, `visitDate`, `visitType?`, `transcript?`, `transcriptLanguage?`, `transcriptConfirmed?`, `notes?`, `status?`, `dedupeKey?`, `workerId?` |
| `vital` | `visitId`, `type`, `value`, `unit`, `source?`, `confirmed?`, `confidence?` |
| `symptom` | `visitId`, `code`, `label`, `source?`, `confirmed?`, `confidence?` |
| `follow_up` | `patientId`, `visitId?`, `dueDate`, `reason`, `status?` (`PENDING|DONE|MISSED`) |
| `alert` | `patientId`, `visitId?`, `ruleId`, `ruleVersion`, `protocolId`, `severity` (`URGENT|HIGH|MODERATE|INFO`), `message`, `acknowledged?`, `acknowledgedAt?`, `acknowledgedBy?` |

Response `200`:
```json
{
  "results": [
    { "opId": "uuid", "status": "applied",   "serverVersion": 1, "serverRecord": { "id": "uuid", "version": 1, "...": "..." } },
    { "opId": "uuid", "status": "duplicate", "serverVersion": 1, "serverRecord": { "...": "..." } },
    { "opId": "uuid", "status": "conflict",  "serverVersion": 3, "serverRecord": { "...": "current server state" }, "error": { "code": "VERSION_CONFLICT", "message": "…" } },
    { "opId": "uuid", "status": "rejected",  "error": { "code": "VALIDATION_ERROR", "message": "Invalid patient payload", "details": [ … ] } }
  ],
  "serverTime": "2026-12-01T16:50:19.254Z"
}
```
Results are in the same order as `operations`.

Rules, applied per operation in order, each in its own DB transaction together with its AuditLog row:
1. If `opId` was already applied, return `duplicate` with the stored result. Only `applied` results are stored, so
   a conflict or rejection can be retried with the same opId.
2. **upsert**: validate the payload (`rejected` / `VALIDATION_ERROR`). If the record doesn't exist, create it with
   `version: 1`. If it exists and `baseVersion === version`, do a full replacement of mutable fields (omitted
   optional fields become `null`), set `version + 1`, and clear `deletedAt`. Otherwise (`baseVersion` is `null` or
   doesn't match) return `conflict` with `serverRecord`, and nothing is written.
3. **delete**: soft delete (sets `deletedAt`, `version + 1`) under the same version rule. A missing record gives
   `rejected` / `NOT_FOUND`.
4. Ownership: an ASHA can only touch their own patients and those patients' pregnancy records, visits, vitals,
   symptoms, follow-ups and alerts (`rejected` / `FORBIDDEN`). If the parent doesn't exist the result is
   `rejected` / `PARENT_NOT_FOUND`, so push parents before children (they may be in the same batch, earlier).
   Supervisors and admins can write any record. They don't reassign the owner unless they send `workerId`.
5. Other rejection codes: `OP_ID_REUSED` (opId used by a different worker) and `PERSISTENCE_ERROR` (DB refused the
   write, e.g. a unique `dedupeKey` collision).

## GET /sync/pull?since=ISO-datetime

`since` is optional. Leave it out for a full download.

```json
{
  "changes": [
    { "entityType": "patient", "entityId": "uuid", "version": 2, "updatedAt": "2026-12-01T16:50:15.073Z", "deleted": false,
      "payload": { "id": "uuid", "workerId": "uuid", "fullName": "…", "…": "…", "version": 2, "deletedAt": null } }
  ],
  "serverTime": "2026-12-01T16:50:19.254Z"
}
```
- You get records visible to the caller (an ASHA sees their own patients' records, a supervisor or admin sees all)
  with `updatedAt >= since`, soft-deleted ones included (`deleted: true`).
- Changes are ordered parents first (patient, pregnancy_record, visit, vital, symptom, follow_up, alert), then by
  `updatedAt`.
- Use the returned `serverTime` as the next `since`. It is captured before the query runs, so a change made during
  the pull shows up again next time. Apply changes idempotently by `version`.
- `payload` is the full server record.
- There is no pagination yet.
