-- M-Word Phase 7: Super Admin Panel, Moderation Terms, User Reports & Audit Logs
-- Target: MySQL 8.4+ (database: "word")

-- 1. Database-backed moderation / offensive word list (augments built-in engine list live)
CREATE TABLE IF NOT EXISTS moderation_words (
  word VARCHAR(48) NOT NULL PRIMARY KEY,
  category ENUM('offensive', 'adult', 'abusive', 'custom') NOT NULL DEFAULT 'offensive',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  added_by CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_mod_words_active (is_active, category),
  CONSTRAINT fk_mod_words_admin FOREIGN KEY (added_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Reported users & suspicious activity queue
CREATE TABLE IF NOT EXISTS user_reports (
  id CHAR(36) NOT NULL PRIMARY KEY,
  reporter_id CHAR(36) NULL,
  reported_user_id CHAR(36) NOT NULL,
  match_id CHAR(36) NULL,
  reason ENUM('offensive_language', 'cheating', 'harassment', 'impersonation', 'other') NOT NULL,
  details VARCHAR(500) NULL,
  status ENUM('open', 'reviewing', 'resolved', 'dismissed') NOT NULL DEFAULT 'open',
  resolution_note VARCHAR(300) NULL,
  resolved_by CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  resolved_at DATETIME(3) NULL,
  INDEX idx_reports_status_created (status, created_at DESC),
  INDEX idx_reports_target (reported_user_id),
  CONSTRAINT fk_reports_reporter FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_reports_target FOREIGN KEY (reported_user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_reports_match FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE SET NULL,
  CONSTRAINT fk_reports_resolver FOREIGN KEY (resolved_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Immutable administrative audit log
CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id CHAR(36) NOT NULL PRIMARY KEY,
  admin_id CHAR(36) NOT NULL,
  action VARCHAR(64) NOT NULL,
  target_type VARCHAR(40) NOT NULL,
  target_id VARCHAR(64) NULL,
  details_json JSON NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_audit_created (created_at DESC),
  INDEX idx_audit_admin (admin_id),
  CONSTRAINT fk_audit_admin FOREIGN KEY (admin_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
