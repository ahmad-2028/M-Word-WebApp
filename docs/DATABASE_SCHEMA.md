# M-Word Database Schema (MySQL 8.4 — database `word`)

Managed via ordered SQL migrations in `db/migrations/` and run with `npm run db:migrate`.

| Migration | Objects Created / Modified |
| :--- | :--- |
| `001_phase2_auth_profiles.sql` | `users`, `oauth_accounts`, `profiles`, `sessions`, `oauth_states`, `public_profiles` view |
| `002_phase3_social_presence_notifications.sql` | Notification prefs on `profiles`, `user_blocks`, `friend_requests`, `friendships`, `game_rooms`, `game_invitations`, `notifications`, upgraded `public_profiles` (75s presence TTL) |
| `003_phase4_rooms_matchmaking.sql` | `game_rooms` access/password/word_target/countdown/version columns, `room_players`, `matches`, `match_players` |
| `004_phase5_gameplay_scoring.sql` | `DECIMAL(10,1)` scores on `profiles`/`match_players`, `match_moves`, `match_score_events`, `match_events` |
| `005_phase7_admin_moderation.sql` | `moderation_words`, `user_reports`, `admin_audit_logs` |
| `007_match_history_visibility.sql` | `show_history` boolean column on `game_rooms` and `matches` (Show history / Hide history mode) |

## Key Integrity & Security Guarantees
- `profiles.uid` — `CHAR(6) UNIQUE` + `CHECK (uid REGEXP '^[0-9]{6}$')` allowing leading zeros (`"004207"`).
- `sessions.token_hash` — stores SHA-256 hash only; raw opaque session token is never stored.
- `game_rooms.password_hash` — salted `scrypt` hash; never plaintext.
- `friend_requests.pending_pair_key` — `UNIQUE` key populated only while `status = 'pending'` (`LEAST(a,b):GREATEST(a,b)`), blocking duplicate & reverse requests atomically.
- `friendships` — canonical `CHECK (user_a_id < user_b_id)` + composite primary key.
- `match_moves` — `UNIQUE (match_id, turn_seq)` guarantees at most one scored move or timeout per turn; offensive submissions stored publicly as `"Removed word"`.
- `public_profiles` view — hides `email`, `role`, and private toggles; reports `offline` when `last_seen_at` exceeds 75 seconds.
