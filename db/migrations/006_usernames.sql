-- M-Word: Unique immutable-for-users username column (Super Admin editable only)
-- Target: MySQL 8.4+ (database: "word")

ALTER TABLE profiles
  ADD COLUMN username VARCHAR(24) NULL AFTER uid;

-- Safe backfill for any existing rows created before username existed
UPDATE profiles
SET username = CONCAT('player_', uid)
WHERE username IS NULL;

ALTER TABLE profiles
  MODIFY COLUMN username VARCHAR(24) NOT NULL,
  ADD UNIQUE KEY uq_profiles_username (username),
  ADD CONSTRAINT chk_profiles_username_format CHECK (username REGEXP '^[a-z0-9_]{3,24}$');

-- Include username in public_profiles view (still hides email, role, and private flags)
CREATE OR REPLACE VIEW public_profiles AS
SELECT
  p.user_id,
  p.uid,
  p.username,
  p.display_name,
  p.avatar_url,
  CASE
    WHEN p.show_online_status
      AND p.presence_status = 'online'
      AND p.last_seen_at IS NOT NULL
      AND p.last_seen_at >= (NOW(3) - INTERVAL 75 SECOND)
    THEN 'online'
    ELSE 'offline'
  END AS presence_status,
  CASE WHEN p.show_match_stats THEN p.total_matches ELSE NULL END AS total_matches,
  CASE WHEN p.show_match_stats THEN p.total_wins ELSE NULL END AS total_wins,
  CASE WHEN p.show_match_stats THEN p.total_losses ELSE NULL END AS total_losses,
  CASE WHEN p.show_match_stats THEN p.total_draws ELSE NULL END AS total_draws,
  CASE WHEN p.show_match_stats THEN p.highest_score ELSE NULL END AS highest_score,
  u.account_status,
  p.created_at
FROM profiles p
INNER JOIN users u ON u.id = p.user_id
WHERE u.account_status = 'active';
