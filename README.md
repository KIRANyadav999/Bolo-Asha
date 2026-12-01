# Bolo ASHA — बोलो आशा · బోలో ఆశా

**Voice-first, offline-first patient records for India's ASHA community health workers.**

An ASHA worker speaks a visit note in her own language. Bolo ASHA keeps the original audio on the
phone, turns speech into text when there is internet, pre-fills a structured visit record for her to
check and confirm, and runs a deterministic danger-sign check that tells her when to refer —
in Telugu, Hindi or English, with or without a network.

> All patient data in this repository is **fictional**. Clinical rules are **demonstration-only**
> and not clinically approved. The app never diagnoses.

---

## What works today (honest status)

| Feature | Status |
|---|---|
| Patient registration / edit / soft delete, pregnancy details | ✅ Works offline (SQLite) |
| Visit recording: voice note saved on the phone (≤ 30 s clips) | ✅ Works offline |
| Speech-to-text via **Sarvam Saaras v4** (through our backend) | ✅ Tested with a real key on Telugu and Hindi clips (auto-detect + code-mix). Without `SARVAM_API_KEY` the app says "not set up" and keeps the audio queued. |
| Structured extraction with **Sarvam-105B** (structured JSON output) | ✅ Tested with a real key on Telugu / code-mixed notes (~2 s). Server-side guards: denied symptoms are removed with a visible warning, and a clinical number is accepted only if those digits appear in the quoted words (otherwise "unclear — please enter"). Groq (Whisper + gpt-oss) is a tested backup when Sarvam fails. Anthropic / OpenAI-compatible providers also supported. |
| Offline extraction (deterministic rules, EN/HI/TE) | ✅ BP, weight, temperature, Hb, pregnancy month/weeks, ~20 danger signs with negation, medicines, relative follow-up dates. Clearly labelled as weaker than the cloud LLM. |
| Field-level provenance (manual / voice-cloud / voice-local), confidence, confirm ✓ | ✅ |
| Deterministic clinical safety engine (ANC, newborn, TB, general) | ✅ Offline; 145 unit tests; demonstration-only protocols |
| Referral alerts with acknowledgement, follow-up schedule, dashboard | ✅ |
| Offline-first sync (queue, idempotent push, pull, conflicts, backoff, background task) | ✅ Verified end-to-end against the real backend in the web preview; not yet tested on a physical phone in airplane mode |
| 23 languages (22 Eighth Schedule + English), native-script picker, RTL | ✅ UI complete in **English, Hindi, Telugu**; other 20 show English with a "translation in progress" banner |
| On-device (offline) speech recognition | ❌ Not implemented — the worker types instead when offline |
| Encryption at rest | ⚠️ SQLCipher wiring exists but needs a dev/release build; Expo Go demo is not encrypted |

## Repository layout

```
mobile/   Expo (SDK 58) + React Native + TypeScript + Expo Router + expo-sqlite + React Native Paper
backend/  Node.js + Express + TypeScript + PostgreSQL + Prisma + Zod + JWT
docs/     Architecture, sync, clinical safety, security, i18n, demo script
```

## Quick start

Prerequisites: Node 20+, PostgreSQL 14+, an Android phone with **Expo Go** (or an emulator).

### 1. Backend (no secret keys needed to start)

```bash
cd backend
npm install
cp .env.example .env          # set DATABASE_URL; leave SARVAM/LLM keys empty to start
createdb bolo_asha_dev
npx prisma migrate deploy
npm run seed                  # fictional demo data
npm run dev                   # http://localhost:4000/api/v1/health
```

### 2. Mobile app

```bash
cd mobile
npm install
cp .env.example .env          # optional: EXPO_PUBLIC_API_BASE_URL=http://<your-LAN-IP>:4000
npx expo start                # scan the QR code with Expo Go on Android
```

Without `EXPO_PUBLIC_API_BASE_URL` the app runs fully offline with fictional demo patients.
`npx expo start --web` also works for a quick look (uses SQLite in the browser).

**Demo sign-in:** worker ID `ASHA-DEMO-01`, PIN `1234` (fictional, development only).

### 3. Turn on AI (optional)

In `backend/.env`:

```
SARVAM_API_KEY=...            # https://dashboard.sarvam.ai — one key powers speech AND extraction
SARVAM_STT_MODEL=saaras:v4
LLM_PROVIDER=sarvam
LLM_MODEL=sarvam-105b
GROQ_API_KEY=...              # optional backup (Groq Whisper + gpt-oss) used only if Sarvam fails
```

Quick key check: `cd backend && npx tsx scripts/sarvam-hello.ts` (one chat completion).
Keys never go into the mobile app.

## Tests

```bash
cd mobile  && npm test && npm run typecheck     # 189 tests: safety rules, extraction, sync scenarios, i18n
cd backend && npm test && npm run typecheck     # 51 API tests (+5 Postgres integration tests: npm run test:db)
```

## Architecture

```
 Phone (works offline)                                         Server
┌───────────────────────────────────────────────┐      ┌────────────────────────────┐
│ Screens (Expo Router)                          │      │ Express API /api/v1        │
│   └─ Services (validation: Zod, audit, queue)  │      │  auth · patients · visits  │
│        ├─ Repositories ── SQLite (migrations)  │ sync │  sync push/pull (idempotent)│
│        ├─ ClinicalSafetyEngine (rules, offline)│<────>│  RBAC · rate limit · logs  │
│        ├─ Extraction: Local rules | Cloud LLM ─┼──────┼─> LLM provider (key here)  │
│        └─ Speech: Sarvam | Offline | Mock ─────┼──────┼─> Sarvam Saaras v4 (key)   │
│ SyncEngine + background task (WorkManager)     │      │ PostgreSQL (Prisma)        │
└───────────────────────────────────────────────┘      └────────────────────────────┘
```

More: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/SYNC.md](docs/SYNC.md) ·
[docs/CLINICAL_SAFETY.md](docs/CLINICAL_SAFETY.md) · [docs/SECURITY.md](docs/SECURITY.md) ·
[docs/I18N.md](docs/I18N.md) · [backend/docs/API.md](backend/docs/API.md) ·
[docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md)

## Dependencies (what the product relies on)

- **Sarvam AI** speech-to-text (Saaras v4) for Indian-language transcription and code-mixed speech
- **Sarvam-105B** chat (structured output) for extraction — pluggable; optional, offline rules work without it
- **Expo / React Native**, **expo-sqlite**, Android **WorkManager** (via expo-background-task)
- **PostgreSQL** hosting for the sync server
- Clinical protocol review by a qualified clinician / State NHM before any field use
