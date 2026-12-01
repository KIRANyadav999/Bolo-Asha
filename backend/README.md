# Bolo ASHA — Backend

API for **Bolo ASHA**, a multilingual, voice-first patient record app for India's ASHA community health workers.
Node 20 · Express · TypeScript · PostgreSQL · Prisma · Zod · JWT.

The backend starts and works **without any AI keys**. Speech-to-text and structured extraction return an honest
`503 *_NOT_CONFIGURED` until you add credentials. It never fakes a transcript or an extraction.

## Quick start

```bash
cd backend
npm install
cp .env.example .env            # then edit DATABASE_URL (and JWT_SECRET for anything but local dev)
createdb bolo_asha_dev          # or any empty Postgres database
npm run prisma:migrate          # prisma migrate deploy (applies prisma/migrations)
npm run seed                    # fictional demo data
npm run dev                     # http://localhost:4000/api/v1/health
```

### Demo credentials (fictional, development only)

| workerCode     | PIN    | role       | notes                                  |
|----------------|--------|------------|----------------------------------------|
| `ASHA-DEMO-01` | `1234` | ASHA       | owns 4 fictional patients              |
| `ASHA-DEMO-02` | `1234` | ASHA       | owns 1 patient (for ownership demos)   |
| `SUP-DEMO-01`  | `5678` | SUPERVISOR | sees all patients                      |

All seeded people are clearly fictional (`"Sample Patient Radha (Fictional)"`, etc.). Change or remove these
accounts before any real deployment.

```bash
curl -s localhost:4000/api/v1/auth/login -H 'content-type: application/json' \
  -d '{"workerCode":"ASHA-DEMO-01","pin":"1234"}'
```

## Scripts

| script                     | what it does                                                     |
|----------------------------|------------------------------------------------------------------|
| `npm run dev`              | start with `tsx watch`                                           |
| `npm run build`            | `prisma generate` + compile to `dist/`                           |
| `npm start`                | run `dist/server.js`                                             |
| `npm test`                 | vitest + supertest API tests (no database needed)                |
| `npm run test:db`          | Postgres integration test (needs `TEST_DATABASE_URL`, see below) |
| `npm run typecheck`        | `tsc --noEmit`                                                   |
| `npm run prisma:migrate`   | `prisma migrate deploy`                                          |
| `npm run prisma:migrate:dev` | create a new migration during development                     |
| `npm run seed`             | load fictional demo data (idempotent)                            |

## Environment

Validated with zod at startup (`src/lib/env.ts`). Invalid config makes the server exit with a clear message.

| variable | default | notes |
|---|---|---|
| `NODE_ENV` | `development` | `development` \| `test` \| `production` |
| `PORT` | `4000` | |
| `DATABASE_URL` | — | Postgres URL. Required in production. |
| `JWT_SECRET` | — | **Production refuses to start** if it's missing or shorter than 32 chars. In dev a missing secret is replaced by a random per-process secret and a warning is logged. |
| `JWT_EXPIRES_IN` | `12h` | jsonwebtoken duration string |
| `CORS_ORIGINS` | empty | Comma-separated browser origins. Native apps send no `Origin` and are allowed. `*` allows all. |
| `SARVAM_API_KEY` | empty | Empty, so speech returns 503 |
| `SARVAM_STT_URL` | `https://api.sarvam.ai/speech-to-text` | |
| `SARVAM_STT_MODEL` | `saaras:v4` | Also `saaras:v3` (legacy) |
| `SARVAM_TIMEOUT_MS` | `30000` | |
| `LLM_PROVIDER` | `none` | `none` \| `anthropic` \| `openai_compatible` |
| `LLM_API_KEY` / `LLM_MODEL` | empty | Both required for extraction to be enabled |
| `LLM_BASE_URL` | provider default | `https://api.anthropic.com` or `https://api.openai.com/v1` |
| `LLM_TIMEOUT_MS` | `45000` | |
| `LOG_LEVEL` | `info` | pino level |
| `GLOBAL_RATE_LIMIT_PER_MIN` | `300` | per IP |
| `LOGIN_RATE_LIMIT_PER_15MIN` | `10` | per IP, `/auth/login` only |

AI credentials are read only from the environment. They are never returned in responses and never logged.

## Enabling speech-to-text (Sarvam AI)

1. Get an API subscription key from Sarvam AI.
2. Set `SARVAM_API_KEY=...` (and optionally `SARVAM_STT_MODEL=saaras:v4`). Restart.
3. `GET /api/v1/health` now reports `"speechProvider": "configured"`.

Implementation: `src/modules/speech/sarvam.provider.ts` follows
<https://docs.sarvam.ai/api-reference-docs/speech-to-text/transcribe>. It sends `POST multipart/form-data` with `file`,
`model`, `language_code` and `mode` (mode only for `saaras:*`), and the header `api-subscription-key`. It applies a
timeout, retries once on 5xx or network errors, and maps 429 to `503 SPEECH_PROVIDER_RATE_LIMITED`. Sarvam's REST
endpoint is meant for short clips (under about 30 s). Longer recordings need their batch API, which is not
implemented here.

## Enabling structured extraction (LLM)

```env
LLM_PROVIDER=anthropic           # or openai_compatible
LLM_API_KEY=...
LLM_MODEL=claude-sonnet-5-5      # any model id your provider accepts
# LLM_BASE_URL=...               # for OpenAI-compatible servers (vLLM, Ollama, Together, Azure-style proxies)
```

Extraction guarantees:
- The prompt tells the model to extract only explicitly stated values, never to infer or invent, and to give a
  verbatim evidence span for each value.
- The output is validated with zod. If the JSON is invalid or doesn't match the schema, the response is
  `502 EXTRACTION_INVALID_OUTPUT`. The server does not repair or guess.
- Evidence that is not a verbatim substring of the transcript is flagged in `warnings`.
- The original transcript is echoed back unchanged, and every response has `requiresConfirmation: true`.
- **The LLM never decides clinical urgency.** Alerts come from the deterministic rules engine on the device and are
  only stored by the server.

## Architecture

```
src/
  app.ts            createApp(deps): Express app with injected services (used by tests)
  container.ts      builds the real Prisma-backed deps and AI providers from config
  server.ts         entrypoint (env validation, listen, graceful shutdown)
  types.ts          AuthContext, roles
  lib/              env (zod), logger (pino + redaction), prisma, jwt, errors, zod helpers, http helpers
  middleware/       auth (JWT), rbac, validate (zod), errorHandler, rateLimit, requestId
  modules/
    auth/ workers/ patients/ pregnancy/ visits/ followups/ alerts/
    speech/         SpeechProvider: SarvamSpeechProvider | NotConfiguredSpeechProvider
    extraction/     LlmProvider: Anthropic | OpenAICompatible | NotConfigured; prompt; output schema
    sync/           push/pull engine over a SyncRepository (Prisma impl; in-memory impl in tests)
    audit/          AuditLog writer
prisma/
  schema.prisma, migrations/, seed.ts
docs/API.md         full request/response contracts
```

### Data model highlights
- All IDs are **client-generated UUIDs** (offline-first). The server accepts them as given.
- Every clinical table has `createdAt`, `updatedAt`, `deletedAt` (soft delete), `version` (optimistic concurrency)
  and `createdByWorkerId`.
- Writes to `AuditLog` happen in the same transaction as the change. `ProcessedOperation` makes sync idempotent.

### Sync semantics (summary, details in docs/API.md)
- Each push operation runs in its own transaction, in array order, so a parent pushed earlier in the same batch can
  be referenced by later operations.
- A replayed `opId` returns `duplicate` with the stored result. Only applied operations are recorded.
- If `baseVersion` doesn't match the server version (including `null` on an existing record), the response is
  `conflict` with the `serverRecord` attached. Nothing is overwritten.
- Upsert is a full replacement of mutable fields. Omitted optional fields become `null`.

## Security notes
- helmet, CORS allowlist, 1 MB JSON limit, 25 MB audio limit, global plus login rate limiting, request IDs (`X-Request-Id`).
- JWT HS256 bearer tokens. PINs are stored only as bcrypt hashes. Login gives the same error and similar timing
  for an unknown worker and a wrong PIN.
- Logs contain method, path, status and request id only. Bodies, query strings and headers are not logged. pino
  redaction is also set for authorization headers, API keys, PINs, tokens, patient names, phones and transcripts.
- RBAC: an ASHA can only read or write their own patients and those patients' child records. `SUPERVISOR` and
  `ADMIN` can see all of them.
- **TLS** is terminated at the reverse proxy or hosting platform (`trust proxy` is enabled). The mobile app must
  use `https://` in production. Plain HTTP is only for local development.

## Tests

```bash
npm test                 # 51 API/unit tests, no Postgres required
TEST_DATABASE_URL=postgresql://localhost:5432/bolo_asha_test npm run test:db   # resets & seeds that DB!
```

The unit suite uses `createApp(deps)` with in-memory and stubbed services. It covers validation, login, 401/403,
health, speech 503, the Sarvam request shape and retries, extraction 503, zod validation of LLM output (valid,
invalid JSON, schema violations), and sync idempotency, conflicts, ownership and pull scoping. The DB test runs
the real Prisma stack end to end.

## Limitations
- No refresh tokens or token revocation. Access tokens are valid until they expire.
- There are no worker-management endpoints. Workers come from the seed or direct DB admin.
- The speech idempotency cache is in memory, per process.
- `GET /sync/pull` is not paginated (fine for one ASHA's caseload, not for a supervisor's whole district).
- Sarvam batch API (long audio), diarization and word timestamps are not wired up.
- Rate limiting uses an in-memory store (one instance). Use a shared store if you run more than one replica.
