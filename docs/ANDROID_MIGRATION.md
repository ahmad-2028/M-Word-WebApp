# M-Word Android Migration & Packaging Guide

M-Word is designed so an Android app can ship **without rewriting the backend or game rules**.

## 1. Shared Game Engine (`src/core/game-engine/`)
The core engine (`normalize.ts`, `offensive.ts`, `scoring.ts`, `validate.ts`, `bot.ts`) has **zero** DOM, Node.js, Next.js, or database dependencies.
- **Capacitor option**: reuses the exact Next.js web UI and TypeScript engine directly.
- **Native Kotlin option**: port the pure functions cleanly using `scripts/test-phase5.mjs` and `scripts/test-phase6.mjs` test cases as behavioral parity specs.

## 2. Backend & Auth Compatibility
- Every gameplay/social/admin mutation is a versioned REST endpoint under `/api/v1/*` (no Next.js Server Actions for core operations).
- `extractRawSessionToken()` accepts **both**:
  - `Cookie: mw_session=<token>` (Web PWA)
  - `Authorization: Bearer <token>` (Android client)
- Bearer requests automatically bypass browser cookie CSRF `Origin` checks.
- **Future native Google Sign-In flow**: add a `POST /api/v1/auth/google/mobile` endpoint verifying the Android Google ID Token (via `google-auth-library` or Google's JWKS), calling the existing `upsertGoogleUser()` + `createSession({ userId, clientType: "android" })`, and returning `{ token, expiresAt, profile }`. Store the token in Android EncryptedSharedPreferences / Keystore.

## 3. Dictionary Parity
Download the exact same bundle served to web clients:
- Metadata: `GET /data/dictionary-meta.json` (`version`, `wordCount`, `sha256`, `url`)
- Word list: `GET /data/dictionary-en-v1.txt` (274,134 words, 2.68 MB, MIT / public-domain source)
Verify SHA-256 locally before activating the word list for offline play.

## 4. Capacitor Quick-Wrap Notes
1. Build/deploy the web backend over HTTPS (e.g. `https://play.m-word.app`).
2. Add Capacitor (`@capacitor/core`, `@capacitor/android`) pointing `server.url` at your deployed HTTPS origin (or bundling static assets with API calls pointed to HTTPS).
3. Configure Android App Links for OAuth redirects and Play Store privacy disclosures (Google `openid email profile` scopes only; no unnecessary PII exposed).
