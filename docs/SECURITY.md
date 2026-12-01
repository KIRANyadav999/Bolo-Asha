# Security and privacy

| Area | Implementation | Status |
|---|---|---|
| Secrets | Sarvam and LLM keys exist only in `backend/.env`. The app only knows the backend URL (`EXPO_PUBLIC_API_BASE_URL`). Both `.env` files are git-ignored; only `.env.example` files are committed. | Done |
| Passwords / PINs | Server: bcrypt. Phone: salted, iterated SHA-256 (2000 rounds) for offline unlock. Never stored in plain text. A native KDF (Argon2/scrypt) is recommended for production. | Done (hardening noted) |
| Tokens | JWT kept in Android Keystore via `expo-secure-store`. Expired token (401) → token cleared, worker asked to sign in again; local data kept. Web preview only: `sessionStorage`. | Done |
| Login brute force | Server: rate limit (10 / 15 min / IP). Phone: 5 failures → 30 s lock. | Done |
| Access control | Server RBAC: an ASHA sees only her own patients; supervisor/admin see all. Sync push/pull are ownership-checked. | Done (backend tests) |
| Transport | Production builds refuse a non-`https://` backend URL. TLS terminates at the hosting platform / reverse proxy. | Done |
| Data at rest | SQLCipher support: build a dev/release build with the `expo-sqlite` `useSQLCipher` plugin option and set `EXPO_PUBLIC_DB_ENCRYPTION=true`; the key is random and kept in the Keystore. **Expo Go cannot do this — the demo database is protected only by the Android app sandbox.** | Partial |
| Audit trail | Append-only `audit_log` on the phone (create / update / soft delete / confirm / acknowledge) and `AuditLog` on the server for every sync operation. | Done |
| Logs | Backend pino logs redact tokens, PINs, API keys and patient names / phones. | Done |
| Test data | All data is fictional and labelled "(Demo)" / "(Fictional)". | Done |
