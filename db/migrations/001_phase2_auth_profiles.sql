-- M-Word Phase 2: Authentication, Sessions, and User Profiles
-- Target: MySQL 8.4+ (database: "word")

CREATE TABLE IF NOT EXISTS users (
  id CHAR(36) NOT NULL PRIMARY KEY,
  email VARCHAR(255) NOT NULL,
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  role ENUM('user', 'moderator', 'admin') NOT NULL DEFAULT 'user',
  account_status ENUM('active', 'suspended', 'banned', 'deleted') NOT NULL DEFAULT 'active',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_users_email (email),
  INDEX idx_users_status (account_status),
  INDEX idx_users_role (role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS oauth_accounts (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  provider ENUM('google') NOT NULL,
  provider_account_id VARCHAR(255) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_oauth_provider_account (provider, provider_account_id),
  INDEX idx_oauth_user_id (user_id),
  CONSTRAINT fk_oauth_accounts_user
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS profiles (
  user_id CHAR(36) NOT NULL PRIMARY KEY,
  uid CHAR(6) NOT NULL,
  display_name VARCHAR(40) NOT NULL,
  avatar_url VARCHAR(512) NULL,
  presence_status ENUM('online', 'offline') NOT NULL DEFAULT 'offline',
  last_seen_at DATETIME(3) NULL,
  total_matches INT UNSIGNED NOT NULL DEFAULT 0,
  total_wins INT UNSIGNED NOT NULL DEFAULT 0,
  total_losses INT UNSIGNED NOT NULL DEFAULT 0,
  total_draws INT UNSIGNED NOT NULL DEFAULT 0,
  highest_score INT UNSIGNED NOT NULL DEFAULT 0,
  -- Privacy settings
  show_online_status BOOLEAN NOT NULL DEFAULT TRUE,
  show_match_stats BOOLEAN NOT NULL DEFAULT TRUE,
  allow_friend_requests BOOLEAN NOT NULL DEFAULT TRUE,
  allow_room_invites BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_profiles_uid (uid),
  INDEX idx_profiles_display_name (display_name),
  INDEX idx_profiles_presence (presence_status),
  INDEX idx_profiles_highest_score (highest_score DESC),
  CONSTRAINT chk_profiles_uid_numeric CHECK (uid REGEXP '^[0-9]{6}$'),
  CONSTRAINT fk_profiles_user
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sessions (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  token_hash CHAR(64) NOT NULL,
  client_type ENUM('web', 'android') NOT NULL DEFAULT 'web',
  user_agent VARCHAR(255) NULL,
  expires_at DATETIME(3) NOT NULL,
  revoked_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  last_active_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_sessions_token_hash (token_hash),
  INDEX idx_sessions_user_active (user_id, revoked_at, expires_at),
  INDEX idx_sessions_expires_at (expires_at),
  CONSTRAINT fk_sessions_user
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS oauth_states (
  state_hash CHAR(64) NOT NULL PRIMARY KEY,
  code_verifier VARCHAR(128) NOT NULL,
  nonce VARCHAR(128) NOT NULL,
  next_path VARCHAR(255) NOT NULL DEFAULT '/dashboard',
  expires_at DATETIME(3) NOT NULL,
  consumed_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_oauth_states_expires (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Public projection view: NEVER exposes email, role, or private toggles directly.
CREATE OR REPLACE VIEW public_profiles AS
SELECT
  p.user_id,
  p.uid,
  p.display_name,
  p.avatar_url,
  CASE WHEN p.show_online_status THEN p.presence_status ELSE 'offline' END AS presence_status,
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
