-- M-Word Phase 3: Friend System, Blocks, Presence, Rooms, Game Invitations, and Notifications
-- Target: MySQL 8.4+ (database: "word")

-- 1. Notification preferences on profiles
ALTER TABLE profiles
  ADD COLUMN notify_friend_requests BOOLEAN NOT NULL DEFAULT TRUE AFTER allow_room_invites,
  ADD COLUMN notify_game_invites BOOLEAN NOT NULL DEFAULT TRUE AFTER notify_friend_requests,
  ADD COLUMN notify_system BOOLEAN NOT NULL DEFAULT TRUE AFTER notify_game_invites;

-- 2. User blocks (prevents requests & invitations in either direction)
CREATE TABLE IF NOT EXISTS user_blocks (
  blocker_id CHAR(36) NOT NULL,
  blocked_id CHAR(36) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (blocker_id, blocked_id),
  INDEX idx_blocks_blocked (blocked_id),
  CONSTRAINT chk_blocks_not_self CHECK (blocker_id <> blocked_id),
  CONSTRAINT fk_blocks_blocker FOREIGN KEY (blocker_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_blocks_blocked FOREIGN KEY (blocked_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Friend requests (prevents self-requests & duplicate pending requests in either direction)
-- pending_pair_key is populated as "LEAST(a,b):GREATEST(a,b)" only while status='pending'
-- and cleared to NULL on accept/decline/cancel, letting UNIQUE KEY guarantee zero duplicate pending requests.
CREATE TABLE IF NOT EXISTS friend_requests (
  id CHAR(36) NOT NULL PRIMARY KEY,
  sender_id CHAR(36) NOT NULL,
  receiver_id CHAR(36) NOT NULL,
  status ENUM('pending', 'accepted', 'declined', 'cancelled') NOT NULL DEFAULT 'pending',
  pending_pair_key VARCHAR(73) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  responded_at DATETIME(3) NULL,
  UNIQUE KEY uq_fr_pending_pair (pending_pair_key),
  INDEX idx_fr_receiver_status (receiver_id, status, created_at DESC),
  INDEX idx_fr_sender_status (sender_id, status, created_at DESC),
  CONSTRAINT chk_fr_not_self CHECK (sender_id <> receiver_id),
  CONSTRAINT fk_fr_sender FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_fr_receiver FOREIGN KEY (receiver_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Friendships (canonical ordering user_a_id < user_b_id guarantees uniqueness)
CREATE TABLE IF NOT EXISTS friendships (
  user_a_id CHAR(36) NOT NULL,
  user_b_id CHAR(36) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_a_id, user_b_id),
  INDEX idx_friendships_b (user_b_id),
  CONSTRAINT chk_friendships_order CHECK (user_a_id < user_b_id),
  CONSTRAINT fk_friendships_a FOREIGN KEY (user_a_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_friendships_b FOREIGN KEY (user_b_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Game rooms (lightweight authoritative lobby state for real game invitations; expanded in Phase 4)
CREATE TABLE IF NOT EXISTS game_rooms (
  id CHAR(36) NOT NULL PRIMARY KEY,
  code CHAR(6) NOT NULL,
  host_id CHAR(36) NOT NULL,
  name VARCHAR(40) NOT NULL DEFAULT 'Word Chain Lobby',
  visibility ENUM('private', 'public') NOT NULL DEFAULT 'private',
  status ENUM('waiting', 'playing', 'closed') NOT NULL DEFAULT 'waiting',
  turn_timer_seconds SMALLINT UNSIGNED NOT NULL DEFAULT 20,
  min_word_length TINYINT UNSIGNED NOT NULL DEFAULT 3,
  lives_per_player TINYINT UNSIGNED NOT NULL DEFAULT 3,
  max_players TINYINT UNSIGNED NOT NULL DEFAULT 4,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  expires_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_rooms_code (code),
  INDEX idx_rooms_host_status (host_id, status),
  INDEX idx_rooms_visibility_status (visibility, status, expires_at),
  CONSTRAINT fk_rooms_host FOREIGN KEY (host_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Game invitations
CREATE TABLE IF NOT EXISTS game_invitations (
  id CHAR(36) NOT NULL PRIMARY KEY,
  room_id CHAR(36) NOT NULL,
  room_code CHAR(6) NOT NULL,
  inviter_id CHAR(36) NOT NULL,
  invitee_id CHAR(36) NOT NULL,
  status ENUM('pending', 'accepted', 'declined', 'expired', 'cancelled') NOT NULL DEFAULT 'pending',
  expires_at DATETIME(3) NOT NULL,
  responded_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_gi_invitee_status (invitee_id, status, expires_at),
  INDEX idx_gi_inviter_status (inviter_id, status, created_at DESC),
  INDEX idx_gi_room_status (room_id, status),
  CONSTRAINT chk_gi_not_self CHECK (inviter_id <> invitee_id),
  CONSTRAINT fk_gi_room FOREIGN KEY (room_id) REFERENCES game_rooms(id) ON DELETE CASCADE,
  CONSTRAINT fk_gi_inviter FOREIGN KEY (inviter_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_gi_invitee FOREIGN KEY (invitee_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. In-app notifications
CREATE TABLE IF NOT EXISTS notifications (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  type ENUM(
    'friend_request',
    'friend_request_accepted',
    'game_invite',
    'game_invite_accepted',
    'game_invite_declined',
    'system'
  ) NOT NULL,
  actor_id CHAR(36) NULL,
  title VARCHAR(100) NOT NULL,
  body VARCHAR(280) NOT NULL,
  reference_id CHAR(36) NULL,
  metadata_json JSON NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_notif_user_created (user_id, created_at DESC),
  INDEX idx_notif_user_unread (user_id, is_read),
  INDEX idx_notif_ref (reference_id, type),
  CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_notif_actor FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Upgrade public_profiles view so stale heartbeats (> 75s) always report 'offline'
CREATE OR REPLACE VIEW public_profiles AS
SELECT
  p.user_id,
  p.uid,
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
