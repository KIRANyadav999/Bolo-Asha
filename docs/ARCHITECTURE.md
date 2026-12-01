# Architecture

## Mobile (`mobile/src`)

| Folder | Responsibility |
|---|---|
| `app/` | Expo Router screens only (UI). No SQL or business rules. |
| `components/` | Reusable accessible UI: `Screen`, `BigButton`, `ActionTile`, `StatCard`, `Field`, `Choice`, `CheckRow`, `AlertCard`, `PatientCard`, `ConnectivityBar` |
| `core/db` | expo-sqlite client, versioned migrations (`PRAGMA user_version`), audit log, settings, fictional seed |
| `core/i18n` | i18next setup, 23 locale files, language config (native names, Sarvam codes, capability flags) |
| `core/api` | Typed HTTP client with timeouts and error classification |
| `core/security` | UUIDs, PIN hashing, secure token storage, DB key |
| `domain/` | TypeScript interfaces + Zod schemas for every entity |
| `features/patients` | Repository + service + shared form |
| `features/visits` | Visit repository/service, confirmation state model |
| `features/speech` | `SpeechProvider` interface; `SarvamSpeechProvider` (via backend), `OfflineSpeechProvider`, `MockSpeechProvider` (test-only, labelled); persistent audio queue with retention |
| `features/extraction` | `ExtractionProvider` interface; `CloudLlmExtractionProvider` (via backend), `LocalRuleExtractionProvider` |
| `features/safety` | `ClinicalSafetyEngine`, versioned protocols, danger-sign vocabulary, referral instructions |
| `features/sync` | `SyncEngine` (pure, tested), SQLite gateway, queue store, orchestrator, Android background task |
| `features/auth`, `features/alerts` | Online/offline sign-in; alerts, follow-ups, dashboard stats |

### SQLite entities
`asha_workers`, `patients`, `pregnancy_records`, `visits`, `vitals` (BP systolic and diastolic are
separate rows), `symptoms`, `follow_ups`, `alerts`, `sync_queue`, `audio_recordings`, `audit_log`,
`app_settings`. Every clinical row has `created_at`, `updated_at`, `deleted_at` (soft delete),
`sync_state`, `server_version`; vitals and symptoms also have `source`, `confirmed`, `confidence`.

### Main flow: record from the home screen
1. **Home → big mic button.** Tap, speak (≤ 30 s), tap again. The voice note is saved to the app's
   document folder and SQLite immediately (`audio_recordings.visit_id` may be null at this point —
   migration 2).
2. **Voice visit screen** (`app/voice/[id].tsx`): speech → text (Sarvam Saaras v4, auto-detected
   language, code-mix), then the form is filled from the text (Sarvam-105B, or offline rules), then
   the worker picks the patient — the best match by the heard name is pre-selected
   (`patientMatcher.ts`), or "New patient" opens registration with the name filled in.
   Offline: the note stays queued and shows under Visits → Unfinished.
3. **Saved automatically:** as soon as the text and form are ready and the patient is clearly
   recognised (or the worker taps a patient), the visit is filled and **saved** — voice values stay
   unconfirmed (shown with "?") — and the saved visit opens with "Data saved successfully".
   **Edit** opens the form (confirm ✓, correct, add) and saves again; **Done** returns home.
   It also uploads right away when online. Without text (offline / signed out) the editable form
   opens instead and the voice note is converted later.

### Visit workflow from a patient profile
1. Patient profile → **Record visit** → choose **Speak** or **Type / tick**. A `DRAFT` visit is created locally.
2. **Speak:** microphone permission → record (≤ 30 s) → audio copied to the app's document
   directory and registered in SQLite **before** any upload → "Convert to text" uploads to the backend.
   Offline / not configured / failure → audio stays queued and is retried with backoff.
3. **Check and confirm:** the original transcript is stored once and never overwritten; the worker
   edits a copy. "Fill the form from text" uses the cloud LLM if available, else local rules
   (announced). Each value shows status (heard / not mentioned / unclear / enter manually),
   confidence, the words it came from, and a ✓ to confirm. Live safety check below.
4. **Save:** one transaction writes the visit, vitals, symptoms, follow-up, alerts, audit row and
   sync queue entries.

## Backend (`backend/src`)
See [backend/README.md](../backend/README.md) and [backend/docs/API.md](../backend/docs/API.md).
`createApp(deps)` takes injected services so API tests run without a database.
