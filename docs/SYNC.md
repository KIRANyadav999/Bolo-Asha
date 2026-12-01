# Offline-first synchronisation

## Data flow

1. Every record gets a UUID on the phone (`expo-crypto.randomUUID`).
2. It is written to SQLite **immediately**, in the same transaction as an audit row and a
   `sync_queue` row. Nothing waits for the network.
3. `SyncEngine.pushOnce()` sends queued operations to `POST /api/v1/sync/push`, parents before
   children (patient → pregnancy → visit → vitals/symptoms → follow-ups/alerts).
4. `GET /api/v1/sync/pull?since=` brings back changes made on the server (e.g. by a supervisor or
   another device).
5. Queued voice notes are retried; audio is deleted only after server confirmation **and** the
   retention period (`EXPO_PUBLIC_AUDIO_RETENTION_DAYS`).

## States

| State | Meaning |
|---|---|
| `LOCAL_ONLY` | Draft visit or voice note never meant to leave the phone yet |
| `PENDING_UPLOAD` | Queued |
| `UPLOADING` | In flight. If the app is killed here, it is reset to `PENDING_UPLOAD` on next run |
| `UPLOADED` / `PROCESSING` | Reserved for server-side async processing (not used by the current backend, which answers synchronously) |
| `SYNCED` | Server confirmed; `server_version` stored |
| `FAILED` | Network / 5xx / timeout — retried with exponential backoff (15 s → 30 s → … capped at 6 h, ±20 % jitter) |
| `NEEDS_REVIEW` | Server reported a **conflict** (record changed elsewhere) or **rejected** the payload. Nothing is overwritten; the server copy is kept in `last_error` for review |

## Guarantees

- **Idempotency:** the `sync_queue` row id is the `opId`. The server stores processed opIds, so a
  retry after a lost response returns `duplicate`, never a second record.
- **Duplicate visits:** a visit's `dedupeKey` = patient + date + type. A partial unique index in
  SQLite blocks a second completed visit; the server also enforces `dedupeKey` uniqueness.
- **Conflicts:** optimistic concurrency with `baseVersion`. Push with a stale version → `conflict`.
  Pull of a newer server version over unsynced local edits → local row marked `NEEDS_REVIEW`.
- **No data loss:** the engine never deletes local records. Soft deletes are synced as deletes.

## Tested scenarios (`mobile/__tests__/syncEngine.test.ts`)

| Scenario | Test |
|---|---|
| Airplane mode / server failure | item → `FAILED`, retried only after backoff, then uploaded |
| Weak connectivity (response lost after commit) | retry returns `duplicate`; server has one record |
| App terminated during upload | `UPLOADING` reset; re-sent with the same opId |
| Duplicate upload | same opId twice → one server record |
| Server failure | covered by the first scenario |
| Device restart | fresh engine instance processes the persistent queue |
| Conflicting edits | `NEEDS_REVIEW`, server value untouched |

These run against in-memory fakes of the queue and server. They were **also exercised manually**
end-to-end against the real backend + Postgres (web preview): online sign-in → push of 23
operations → pull; and re-login after an expired session. They have **not** yet been run on a
physical Android device in airplane mode — please do that before relying on it in the field.

## Background sync on Android — limitations

`expo-background-task` (Android WorkManager) runs `runFullSync` roughly every **15 minutes at
best**:

- Android decides when it runs. Doze, battery saver and aggressive OEM task killers (common on
  budget phones) can delay it for hours. Treat it as a catch-up, not real-time sync.
- In **Expo Go** background tasks are limited; test with a development/release build.
- It does nothing without connectivity; data simply stays queued.
- Sync also runs on app start, when the app returns to the foreground, when connectivity returns,
  and from the "Sync now" button. We do not rely on JS timers.

## Known gaps

- Pull has no pagination (fine for one ASHA's caseload, not for a supervisor's whole block).
- `NEEDS_REVIEW` items are listed on the Sync screen, but there is no merge UI yet.
- Voice notes are transcribed through the synchronous Sarvam endpoint (clips ≤ 30 s).
