<div align="center">

# M-Word (`M-Word-WebApp`)

**One word leads to another.**

A polished, production-ready multiplayer **full free**, open source and **Ad free** English word-chain game with **Bengali pronunciation & meanings**, built with **Next.js 16**, **TypeScript**, **Tailwind CSS v4**, **MySQL 8.4**, and **Progressive Web App (PWA)** offline support.

![Next.js](https://img.shields.io/badge/Next.js-16.5-1E2428?style=flat-square&logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-5-1E2428?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-38BDF8?style=flat-square&logo=tailwindcss&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL-8.4-216E50?style=flat-square&logo=mysql&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-Offline_Ready-9A7432?style=flat-square)

</div>

---

## Overview

In **M-Word**, players race to build a **D free** chain of valid English words where each word must start with the **last letter** of the previous accepted word:

> `APPLE` → **`E`**`LEPHAN`**`T`** → **`T`**`IGE`**`R`** → **`R`**`ABBI`**`T`**

Play totally **FREE** live with friends online, pass a single device locally, or challenge **Easy / Medium / Hard** deterministic bots completely offline — backed by a curated **274,134-word** English dictionary shared identically across server and client, with **Bengali pronunciation (`উচ্চারণ`) and meaning (`অর্থ`)** shown as you play.

---

## Key Features

### Multiplayer & Rooms
- **Real-time online lobbies** synced over Server-Sent Events (SSE) with 3-second start countdowns, fair randomized turn orders, ready toggles, disconnect/reconnect indicators, and graceful host ownership transfer.
- **Flexible room rules**: private/public visibility, open / invite-only / salted-`scrypt` password access, `2–8` player capacity, configurable turn timer (`15s`, `20s`, `30s`, `Off`), minimum word length, lives per player, and word targets (`25`, `50`, `100`, `200`, `300`, or custom `10–500`).
- **Word History Visibility (`Show history` / `Hide history`)**: choose during online room creation (and editable by the host in the lobby settings modal) or offline match setup:
  - **Show history**: displays previous played words chronologically in a **chat-style scrolling feed** (`WordHistoryChat`) with sender alignment (your words on the right, opponents/bots on the left), brass-highlighted ending letters, score deltas, and Bengali pronunciation & meanings on both mobile and desktop.
  - **Hide history**: hides earlier words during active play on both mobile and desktop, displaying only the current word and a subtle `History hidden` badge. On online matches, earlier moves are also withheld from active-match API snapshots until the match completes.
- **Quick Match matchmaking** that joins the best open public waiting lobby or creates a fresh one atomically.

### Learn As You Play (Bengali Pronunciation & Meanings)
- Live **`WordMeaningBn`** annotations beneath the active word, pass-the-phone screen, chat history bubbles, and match results chips.
- Powered by a curated local glossary + phonetic English-to-Bengali transliteration engine (`src/lib/bn-glossary.ts`).
- Server-backed `GET /api/v1/dictionary/bn?word=...` endpoint with an in-memory cache and graceful MyMemory translation API fallback (strict timeout, never blocks gameplay or breaks offline play).

### Core Word-Chain Engine & Anti-Cheat
- Pure, zero-dependency game engine in `src/core/game-engine/` shared across online validation, offline play, and future Android clients.
- **Strict validation rules**: offensive-word filter runs **first** (with normalization for mixed case, separators, leetspeak, and repeated characters, without false positives on benign words like `class`, `assassin`, or `classic`), alphabet-only A–Z check, minimum letter length, required starting letter, no duplicates in the same match, and full dictionary lookup.
- **Exact decimal & negative scoring**:
  - Valid word: **`+1`** (only valid words advance the match counter)
  - Invalid word / misspelling / repeat / wrong start / timeout: **`-0.5`**
  - Offensive / adult / abusive word: **`-2`** (hidden publicly as **`Removed word`**)
- Row-locked (`FOR UPDATE`) MySQL transactions, `turn_seq` idempotency, server-side clock enforcement, score-event ledger (`match_score_events`), and auditable event logs (`match_events`).

### Offline Mode & Local Bots
- Works **without Google login or internet** after caching the SHA-256-verified dictionary in **IndexedDB**.
- **Same-Device Local Multiplayer**: `2–6` players, custom names & editorial avatar colors, optional **pass-the-phone** handoff screens, and **Show history / Hide history** option.
- **Deterministic Local Bots (`Easy`, `Medium`, `Hard`)**: zero external AI APIs required; every bot move obeys the exact same dictionary, duplicate, and offensive-word rules as humans.
- Interrupted match checkpointing & reload recovery, strictly isolated in IndexedDB (never sent to the online database).

### Accounts, Social, Safety & Admin
- **Google OAuth 2.0 PKCE (`S256`)** authentication with SHA-256-hashed HTTP-only sessions (web) and `Authorization: Bearer` token support (Android-ready).
- **Unique 6-digit numeric UID** (leading zeros preserved), editable public display name, and **immutable-for-users username** (Super Admin editable only).
- **Friends, Presence & Notifications**: exact UID lookup, duplicate/reverse/self request guards, 30s heartbeat presence with 75s stale-session offline TTL & `pagehide` beacon, game invitations with MySQL clock expiry, user blocking cascade, and per-category notification preferences.
- **Protected Super Admin Panel (`/admin`)**: live KPI stats, user search & suspend/reactivate (immediate session revocation), live game monitoring, dynamic DB-backed moderation word list, player reports queue, suspicious activity view, username management, and immutable `admin_audit_logs`.

### UI/UX & PWA
- **Warm editorial design system**: Ivory/Charcoal/Brass light & dark themes (`#F5F4EF` light / `#121518` dark, `System` / `Light` / `Dark`) powered by **`Newsreader`** (editorial serif display), **`DM Sans`** (UI body), and **`Noto Sans Bengali`** (Bengali script).
- **Custom brand identity & icons**: theme-aware M-Word mark and wordmark artwork (`public/images/logo-mark-{light,dark}.png`, `logo-wordmark-{light,dark}.png`), refreshed `favicon.ico`, `favicon-32.png`, Apple touch icon, and PWA icons.
- Responsive from small Android phones (`360px`) through desktop (`1280px+`) with sticky thumb-zone mobile input docks.
- Installable **PWA** (`manifest.webmanifest`, PNG icons, maskable icon, and `sw.js` with network-only `/api/*`, cache-first static assets/dictionary, and offline fallback).

---

## Project Structure

```text
├── db/migrations/          # Ordered MySQL 8.4 schema migrations (001..007)
├── docs/                   # API, DB schema, deployment, dictionary license & Android docs
├── public/
│   ├── data/               # Built 274k-word dictionary & SHA-256 metadata
│   ├── icons/              # PWA, favicon-32 & Apple touch icons
│   ├── images/             # Theme-aware M-Word logo marks, wordmarks & OG artwork
│   ├── manifest.webmanifest
│   └── sw.js               # Service Worker (offline shell + dictionary cache)
├── scripts/
│   ├── build-dictionary.mjs
│   ├── db-migrate.mjs
│   ├── generate-icons.mjs
│   └── test-phase*.mjs     # Automated DB, API, engine, bot & QA suites
└── src/
    ├── app/                # Next.js App Router pages + /api/v1/* handlers (incl. /dictionary/bn)
    ├── components/
    │   ├── game/           # Countdown ring, WordMeaningBn, WordHistoryChat, HistoryModeField
    │   ├── layout/         # AppShell & PageHeader
    │   ├── auth/           # Auth provider & profile bar
    │   ├── pwa/            # Service worker / install manager
    │   └── ui/             # Reusable warm-editorial design-system primitives
    ├── core/game-engine/   # Pure reusable word-chain engine, scoring, filter & bot AI
    ├── lib/                # Client IndexedDB helpers, bn-glossary & server-only DB/auth modules
    └── proxy.ts            # Next.js 16 route protection proxy
```

---

## Getting Started

### Prerequisites
- **Node.js** `22+` (see `.nvmrc`)
- **MySQL** `8.4+` with an empty database named `word`

### Local Setup
```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables
cp .env.example .env.local
# Edit .env.local with your MySQL credentials and Google OAuth 2.0 keys

# 3. Apply database migrations
npm run db:migrate

# 4. (Optional) Rebuild the curated English dictionary & SHA-256 checksum
npm run dict:build

# 5. Start development server
npm run dev
```

Visit `http://localhost:3000`. Check `GET /api/v1/health` to confirm database and dictionary readiness.

### Environment Variables
See [.env.example](.env.example):

| Variable | Description |
| :--- | :--- |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | MySQL 8.4 connection settings (default DB: `word`) |
| `NEXT_PUBLIC_APP_URL` | Canonical origin (e.g. `http://localhost:3000`) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | Google Cloud OAuth 2.0 Web credentials |
| `SESSION_COOKIE_NAME`, `SESSION_TTL_DAYS` | Optional session configuration |

> **Promoting a Super Admin**: Sign in once with Google, then run directly in MySQL:
> ```sql
> UPDATE users SET role = 'admin' WHERE email = 'you@example.com';
> ```

---

## Scripts

| Command | Action |
| :--- | :--- |
| `npm run dev` | Start Next.js development server |
| `npm run build` | Build production bundle |
| `npm run start` | Start production server |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Run TypeScript strict type checking |
| `npm run db:migrate` | Apply pending SQL migrations to MySQL |
| `npm run dict:build` | Rebuild `public/data/dictionary-en-v1.txt` + SHA-256 |

---

## Documentation

- [API Reference (`v1`)](docs/API_REFERENCE.md)
- [Database Schema](docs/DATABASE_SCHEMA.md)
- [Deployment Checklist](docs/DEPLOYMENT.md)
- [Android Migration & Capacitor Guide](docs/ANDROID_MIGRATION.md)
- [Dictionary Licensing](docs/DICTIONARY_LICENSE.md)

---

## Security Highlights

- Real credentials (`.env.local`) are strictly gitignored and never bundled into client code.
- Session tokens are stored **only as SHA-256 hashes**; room passwords use salted **`scrypt`** with timing-safe verification.
- Public profile views never expose emails, roles, or private preference toggles.
- Super Admin routes enforce server-side `role === 'admin'` checks on every request with immutable audit logging.
- Core game mutations run inside row-locked MySQL transactions; clients cannot forge scores, turns, or roles.
- When `Hide history` is selected for an online match, earlier moves are withheld from active-match API snapshots until the match completes.

---

## Dictionary & License

The curated English wordlist is built from the MIT-licensed [`word-list`](https://github.com/sindresorhus/word-list) package (public-domain ENABLE1 / Letterpress-derived corpus). See [docs/DICTIONARY_LICENSE.md](docs/DICTIONARY_LICENSE.md) for full details.

<div align="center">

Made by **[Ahmad](https://meshid.online/ahm19)** <br>
You can pay a visit to my NFC Business **[MESHID](https://meshid.online)** <br>
My portfolio **[Ahmad Hussain](https://knowahmad.meshid.online)** <br>
If you like and use my work, **[Support ME](https://supportkori.com/ahm27)** 🌷 <br>
⭐ If this template helps you, give the repo a star!

</div>
