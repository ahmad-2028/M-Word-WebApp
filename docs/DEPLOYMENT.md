# M-Word Setup & Production Deployment Guide

## Environment Variables (`.env.local` / Production Secrets)
| Variable | Required | Description |
| :--- | :---: | :--- |
| `DB_HOST` | Yes | MySQL 8.4 host (local: `127.0.0.1`) |
| `DB_PORT` | Yes | MySQL port (local: `3306`) |
| `DB_USER` | Yes | MySQL username (local: `root`) |
| `DB_PASSWORD` | Yes* | MySQL password (empty on default Laragon local) |
| `DB_NAME` | Yes | Database name (`word`) |
| `NEXT_PUBLIC_APP_URL` | Yes | Canonical app URL (local: `http://localhost:3000`, prod: `https://yourdomain.com`) |
| `GOOGLE_CLIENT_ID` | Online auth | Google Cloud OAuth 2.0 Web Client ID |
| `GOOGLE_CLIENT_SECRET` | Online auth | Google Cloud OAuth 2.0 Web Client Secret |
| `GOOGLE_REDIRECT_URI` | Online auth | `{NEXT_PUBLIC_APP_URL}/api/v1/auth/google/callback` |
| `SESSION_COOKIE_NAME` | Optional | Defaults to `mw_session` |
| `SESSION_TTL_DAYS` | Optional | Defaults to `30` |

## Local Development Setup
```bash
npm install
cp .env.example .env.local   # fill in DB credentials & Google OAuth keys
npm run db:migrate           # applies migrations 001..005 to database "word"
npm run dict:build           # builds public/data/dictionary-en-v1.txt + SHA-256
npm run dev                  # starts on http://localhost:3000
```

## Promoting Your First Super Admin
After signing in once with Google, promote your account directly in MySQL:
```sql
UPDATE users SET role = 'admin' WHERE email = 'you@gmail.com';
```

## Production Deployment Checklist
1. Provision managed **MySQL 8.4+** with TLS enabled and strong non-root credentials.
2. Run `npm run db:migrate` against the production database.
3. Configure production env vars (`NEXT_PUBLIC_APP_URL=https://...`, `NODE_ENV=production` ensures `Secure` HTTP-only cookies).
4. Add your production origin & callback URI to Google Cloud Console OAuth credentials.
5. Note on SSE streams (`/api/v1/rooms/[code]/stream` and `/api/v1/matches/[id]/stream`): deploy on a Node.js host/container that supports long-lived HTTP streaming (e.g., Railway, Render, Fly.io, VPS with Nginx `proxy_buffering off;`, or Cloud Run with appropriate timeout). Serverless platforms with short execution limits will close streams early.
6. Verify `GET /api/v1/health` returns `{ "status": "ok", "database": "connected" }`.
7. Test PWA install prompt & offline mode over HTTPS (Service Workers require HTTPS or `localhost`).
