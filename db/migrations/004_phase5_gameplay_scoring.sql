-- M-Word Phase 5: Server-Authoritative Gameplay, Exact Decimal Scoring & Auditable Logs
-- Target: MySQL 8.4+ (database: "word")

-- 1. Allow exact fractional & negative scores (e.g. -0.5, -2.0, 1.5)
ALTER TABLE profiles
  MODIFY COLUMN highest_score DECIMAL(10, 1) NOT NULL DEFAULT 0.0;

ALTER TABLE matches
  ADD COLUMN successful_word_count INT UNSIGNED NOT NULL DEFAULT 0 AFTER required_letter,
  ADD COLUMN version INT UNSIGNED NOT NULL DEFAULT 1 AFTER turn_seq,
  ADD COLUMN is_draw BOOLEAN NOT NULL DEFAULT FALSE AFTER winner_id,
  ADD COLUMN ended_reason ENUM('target_reached', 'forfeit', 'cancelled') NULL AFTER is_draw,
  ADD COLUMN dictionary_version VARCHAR(32) NOT NULL DEFAULT 'en-v1.0.0' AFTER ended_reason;

ALTER TABLE match_players
  MODIFY COLUMN score DECIMAL(10, 1) NOT NULL DEFAULT 0.0,
  ADD COLUMN valid_words INT UNSIGNED NOT NULL DEFAULT 0 AFTER lives_remaining,
  ADD COLUMN invalid_penalties INT UNSIGNED NOT NULL DEFAULT 0 AFTER valid_words,
  ADD COLUMN offensive_penalties INT UNSIGNED NOT NULL DEFAULT 0 AFTER invalid_penalties,
  ADD COLUMN timeouts INT UNSIGNED NOT NULL DEFAULT 0 AFTER offensive_penalties,
  ADD COLUMN final_rank SMALLINT UNSIGNED NULL AFTER is_eliminated,
  ADD COLUMN result ENUM('pending', 'win', 'loss', 'draw') NOT NULL DEFAULT 'pending' AFTER final_rank;

-- 2. Immutable turn-by-turn move history
-- UNIQUE (match_id, turn_seq) enforces at most ONE scored action per turn at DB level.
-- Offensive words are stored publicly as "Removed word" in display_word.
CREATE TABLE IF NOT EXISTS match_moves (
  id CHAR(36) NOT NULL PRIMARY KEY,
  match_id CHAR(36) NOT NULL,
  turn_seq INT UNSIGNED NOT NULL,
  user_id CHAR(36) NOT NULL,
  submitted_word_normalized VARCHAR(64) NULL,
  display_word VARCHAR(48) NOT NULL,
  is_valid BOOLEAN NOT NULL DEFAULT FALSE,
  is_offensive BOOLEAN NOT NULL DEFAULT FALSE,
  is_timeout BOOLEAN NOT NULL DEFAULT FALSE,
  result_code VARCHAR(32) NOT NULL,
  score_delta DECIMAL(10, 1) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_mm_match_seq (match_id, turn_seq),
  INDEX idx_mm_match_valid_word (match_id, is_valid, submitted_word_normalized),
  INDEX idx_mm_match_created (match_id, created_at ASC),
  CONSTRAINT fk_mm_match FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
  CONSTRAINT fk_mm_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Complete score-event ledger (every +1, -0.5, -2 change with reason)
CREATE TABLE IF NOT EXISTS match_score_events (
  id CHAR(36) NOT NULL PRIMARY KEY,
  match_id CHAR(36) NOT NULL,
  move_id CHAR(36) NULL,
  user_id CHAR(36) NOT NULL,
  delta DECIMAL(10, 1) NOT NULL,
  score_after DECIMAL(10, 1) NOT NULL,
  reason VARCHAR(32) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_mse_match_created (match_id, created_at ASC),
  INDEX idx_mse_user (user_id),
  CONSTRAINT fk_mse_match FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
  CONSTRAINT fk_mse_move FOREIGN KEY (move_id) REFERENCES match_moves(id) ON DELETE SET NULL,
  CONSTRAINT fk_mse_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Auditable match event log (anti-cheat & dispute review)
CREATE TABLE IF NOT EXISTS match_events (
  id CHAR(36) NOT NULL PRIMARY KEY,
  match_id CHAR(36) NOT NULL,
  event_type VARCHAR(40) NOT NULL,
  actor_id CHAR(36) NULL,
  payload_json JSON NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_me_match_created (match_id, created_at ASC),
  CONSTRAINT fk_me_match FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
  CONSTRAINT fk_me_actor FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
