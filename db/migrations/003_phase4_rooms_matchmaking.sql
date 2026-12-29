-- M-Word Phase 4: Online Rooms, Matchmaking, Lobby Membership, Countdown & Match Initialization
-- Target: MySQL 8.4+ (database: "word")

-- 1. Expand game_rooms for Phase 4 requirements
ALTER TABLE game_rooms
  ADD COLUMN access_mode ENUM('open', 'invite_only', 'password') NOT NULL DEFAULT 'open' AFTER visibility,
  ADD COLUMN password_hash VARCHAR(255) NULL AFTER access_mode,
  ADD COLUMN word_target SMALLINT UNSIGNED NOT NULL DEFAULT 50 AFTER min_word_length,
  ADD COLUMN version INT UNSIGNED NOT NULL DEFAULT 1 AFTER max_players,
  ADD COLUMN countdown_ends_at DATETIME(3) NULL AFTER status,
  ADD COLUMN active_match_id CHAR(36) NULL AFTER countdown_ends_at,
  MODIFY COLUMN status ENUM('waiting', 'starting', 'playing', 'closed') NOT NULL DEFAULT 'waiting';

-- 2. Authoritative room player membership
CREATE TABLE IF NOT EXISTS room_players (
  room_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  seat_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  is_ready BOOLEAN NOT NULL DEFAULT FALSE,
  connection_state ENUM('connected', 'disconnected') NOT NULL DEFAULT 'connected',
  kicked_at DATETIME(3) NULL,
  left_at DATETIME(3) NULL,
  last_seen_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  joined_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (room_id, user_id),
  INDEX idx_rp_room_active (room_id, left_at, kicked_at, seat_order),
  INDEX idx_rp_user_active (user_id, left_at, kicked_at),
  CONSTRAINT fk_rp_room FOREIGN KEY (room_id) REFERENCES game_rooms(id) ON DELETE CASCADE,
  CONSTRAINT fk_rp_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Authoritative matches (created atomically at room match start; expanded with word validation in Phase 5)
CREATE TABLE IF NOT EXISTS matches (
  id CHAR(36) NOT NULL PRIMARY KEY,
  room_id CHAR(36) NOT NULL,
  room_code CHAR(6) NOT NULL,
  status ENUM('active', 'completed', 'cancelled') NOT NULL DEFAULT 'active',
  word_target SMALLINT UNSIGNED NOT NULL,
  turn_timer_seconds SMALLINT UNSIGNED NOT NULL,
  min_word_length TINYINT UNSIGNED NOT NULL DEFAULT 3,
  lives_per_player TINYINT UNSIGNED NOT NULL DEFAULT 3,
  starting_word VARCHAR(40) NOT NULL,
  current_word VARCHAR(40) NOT NULL,
  required_letter CHAR(1) NOT NULL,
  current_turn_user_id CHAR(36) NOT NULL,
  turn_seq INT UNSIGNED NOT NULL DEFAULT 1,
  turn_deadline_at DATETIME(3) NULL,
  winner_id CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  completed_at DATETIME(3) NULL,
  INDEX idx_matches_room (room_id),
  INDEX idx_matches_status (status),
  CONSTRAINT fk_matches_room FOREIGN KEY (room_id) REFERENCES game_rooms(id) ON DELETE CASCADE,
  CONSTRAINT fk_matches_turn_user FOREIGN KEY (current_turn_user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Authoritative match players & turn order
CREATE TABLE IF NOT EXISTS match_players (
  match_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  turn_order SMALLINT UNSIGNED NOT NULL,
  score INT UNSIGNED NOT NULL DEFAULT 0,
  lives_remaining TINYINT UNSIGNED NOT NULL DEFAULT 3,
  streak INT UNSIGNED NOT NULL DEFAULT 0,
  words_submitted INT UNSIGNED NOT NULL DEFAULT 0,
  is_eliminated BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (match_id, user_id),
  UNIQUE KEY uq_mp_match_order (match_id, turn_order),
  CONSTRAINT fk_mp_match FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
  CONSTRAINT fk_mp_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
