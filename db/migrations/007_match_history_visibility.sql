-- M-Word: Match word-history visibility option (Show History / Hide History)
-- Target: MySQL 8.4+ (database: "word")

ALTER TABLE game_rooms
  ADD COLUMN show_history BOOLEAN NOT NULL DEFAULT TRUE AFTER lives_per_player;

ALTER TABLE matches
  ADD COLUMN show_history BOOLEAN NOT NULL DEFAULT TRUE AFTER lives_per_player;
