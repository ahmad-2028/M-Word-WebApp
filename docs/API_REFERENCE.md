# M-Word API Reference (`v1`)

All endpoints are served under `/api/v1/*` and accept **either**:
- HTTP-only session cookie (`mw_session`, Web PWA), **or**
- `Authorization: Bearer <session_token>` (future Android client & API consumers).

Error envelope:
```json
{
  "error": { "code": "ERROR_CODE", "message": "Human readable message", "details": {} },
  "requestId": "uuid"
}
```

## Health & Dictionary
- `GET /api/v1/health` (Public) — DB connectivity, `apiVersion`, `googleAuthConfigured`, and active dictionary metadata.
- `GET /api/v1/dictionary/bn?word=apple` (Public) — Returns Bengali pronunciation (`উচ্চারণ`) and meaning (`অর্থ`) from the curated local glossary, in-memory cache, or MyMemory translation fallback.

## Authentication
- `GET /api/v1/auth/google/start?next=/dashboard` — Initiates Google OAuth 2.0 PKCE (`S256`) flow.
- `GET /api/v1/auth/google/callback` — Verifies single-use state + code verifier, upserts user/profile/unique 6-digit UID, creates SHA-256 hashed session.
- `GET /api/v1/auth/session` — Returns `{ authenticated, googleConfigured, profile }`.
- `POST /api/v1/auth/logout` — Revokes session in MySQL, clears cookie, updates presence if no other active sessions remain.

## Profiles & Privacy
- `GET /api/v1/profile/me` (Auth) — Own profile including UID, stats, privacy, and notification preferences (never exposes email or password).
- `PATCH /api/v1/profile/me` (Auth) — Strict `.strict()` update for `displayName`, `avatarUrl` (HTTPS or `preset:*`), `privacy`, and `notifications`. Rejects `role`, `uid`, `userId`, `totalWins`, `highestScore`.
- `GET /api/v1/profiles/[uid]` (Public) — Public projection via `public_profiles` view honoring privacy toggles and stale-presence TTL (75s).

## Presence
- `POST /api/v1/presence/heartbeat` (Auth) — Marks caller online (`last_seen_at = NOW(3)`) and sweeps stale rows offline.
- `POST /api/v1/presence/offline` (Auth) — Immediate disconnect beacon on `pagehide`.

## Friends, Blocks & Notifications
- `GET /api/v1/friends` (Auth) — Lists friends (with live presence), incoming/outgoing requests, and blocked users.
- `GET /api/v1/friends/lookup?uid=004207` (Auth) — Exact 6-digit UID search returning avatar, display name, presence, and relationship state.
- `POST /api/v1/friends/requests` (Auth) — Body: `{ uid }`. Prevents self, duplicate, reverse-pending, already-friends, blocked, and disabled requests.
- `POST /api/v1/friends/requests/[id]/respond` (Auth) — Body: `{ action: "accept" | "decline" | "cancel" }`.
- `DELETE /api/v1/friends/[userId]` (Auth) — Removes friendship.
- `POST /api/v1/blocks` (Auth) — Body: `{ userId }`. Removes friendship and cancels pending requests/invites.
- `DELETE /api/v1/blocks/[userId]` (Auth) — Unblocks user.
- `GET /api/v1/notifications` (Auth) — Database-backed inbox with actor profile and live action/expiry state.
- `POST /api/v1/notifications/read` (Auth) — Body: `{ all?: true, ids?: string[] }`.

## Online Rooms, Matchmaking & Invitations
- `GET /api/v1/rooms?scope=public|mine` (Auth) — Lists open public rooms or caller's waiting rooms.
- `POST /api/v1/rooms` (Auth) — Creates room with validated `wordTarget` (`10–500`), `turnTimerSeconds` (`0|15|20|30`), `maxPlayers` (`2–8`), `showHistory` (`boolean`), `visibility`, `accessMode` (`open|invite_only|password`), optional salted-scrypt password.
- `GET /api/v1/rooms/[code]` (Auth) — Authoritative room snapshot (also triggers countdown completion once due).
- `POST /api/v1/rooms/[code]/join` (Auth) — Body: `{ password? }`. Enforces closed, full, kicked, late-join, block, password, and invite-only checks; supports reconnects.
- `POST /api/v1/rooms/[code]/leave` (Auth) — Leaves room; transfers host ownership cleanly or closes if empty.
- `POST /api/v1/rooms/[code]/ready` (Auth) — Body: `{ ready: boolean }`.
- `PATCH /api/v1/rooms/[code]/settings` (Auth, Host) — Live settings update before match start.
- `POST /api/v1/rooms/[code]/kick` (Auth, Host) — Body: `{ userId }`.
- `POST /api/v1/rooms/[code]/close` (Auth, Host) — Closes room and expires pending invitations.
- `POST /api/v1/rooms/[code]/start` (Auth, Host) — Requires `>= 2` ready players; starts 3s server countdown.
- `GET /api/v1/rooms/[code]/stream` (Auth) — SSE real-time stream emitting `room`, `countdown`, `match_start`, `closed`, `ping`.
- `POST /api/v1/matchmaking/join` (Auth) — Joins best open public room or creates one.
- `POST /api/v1/invites` (Auth) — Body: `{ friendUserId, roomCode? }`.
- `POST /api/v1/invites/[id]/respond` (Auth) — Body: `{ action: "accept" | "decline" }`. Checks MySQL `NOW(3)` expiry and room availability.

## Server-Authoritative Matches
- `GET /api/v1/matches/[id]` (Auth, Participant) — Full snapshot including fractional scores, rankings, `showHistory`, moves (offensive entries masked as `"Removed word"`; earlier moves withheld while `active` when `showHistory` is `false`), and score-event ledger.
- `POST /api/v1/matches/[id]/moves` (Auth, Active Turn Owner) — Body: `{ word, expectedSeq }`. Row-locked validation against shared `src/core/game-engine` + live DB moderation words.
- `POST /api/v1/matches/[id]/timeout` (Auth) — Idempotently applies `-0.5` penalty when server clock exceeds `turn_deadline_at`.
- `GET /api/v1/matches/[id]/stream` (Auth, Participant) — SSE stream emitting `match`, `match_completed`, `ping`.

## Reporting & Super Admin (`role = 'admin'` required)
- `POST /api/v1/reports` (Auth) — Files a user report (`offensive_language|cheating|harassment|impersonation|other`).
- `GET /api/v1/admin/overview` — Live user/online/offline/match/today/room/report stats + audit logs.
- `GET /api/v1/admin/users?q=` — Search by display name or UID (omits email, password, tokens).
- `PATCH /api/v1/admin/users/[userId]/status` — Suspend/reactivate (revokes sessions immediately on suspension; audited).
- `GET /api/v1/admin/games` — Active rooms/matches, players, word count, and target.
- `GET / POST /api/v1/admin/moderation/words` & `DELETE /api/v1/admin/moderation/words/[word]` — Live custom offensive terms.
- `GET /api/v1/admin/reports` & `PATCH /api/v1/admin/reports/[id]` — Reports queue + suspicious match events.
