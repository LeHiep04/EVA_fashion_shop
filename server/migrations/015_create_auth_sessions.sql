ALTER TABLE tai_khoan ADD COLUMN auth_version BIGINT UNSIGNED NOT NULL DEFAULT 0;

CREATE TRIGGER bu_account_auth_version BEFORE UPDATE ON tai_khoan
FOR EACH ROW SET NEW.auth_version = OLD.auth_version + IF(
  (BINARY NEW.mat_khau <=> BINARY OLD.mat_khau) AND (NEW.vai_tro <=> OLD.vai_tro)
    AND (NEW.trang_thai <=> OLD.trang_thai), 0, 1);

CREATE TABLE auth_sessions (
  session_id BINARY(16) NOT NULL,
  ma_tk BIGINT UNSIGNED NOT NULL,
  role ENUM('CUSTOMER','ADMIN') NOT NULL,
  auth_version BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(6) NOT NULL,
  expires_at DATETIME(6) NOT NULL,
  revoked_at DATETIME(6) NULL,
  PRIMARY KEY (session_id),
  KEY idx_auth_sessions_account (ma_tk, expires_at),
  KEY idx_auth_sessions_expiry (expires_at),
  CONSTRAINT fk_auth_sessions_account FOREIGN KEY (ma_tk) REFERENCES tai_khoan (ma_tk) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE auth_refresh_tokens (
  token_hash BINARY(32) NOT NULL,
  session_id BINARY(16) NOT NULL,
  generation INT UNSIGNED NOT NULL,
  created_at DATETIME(6) NOT NULL,
  used_at DATETIME(6) NULL,
  rotation_nonce_hash BINARY(32) NULL,
  PRIMARY KEY (token_hash),
  UNIQUE KEY uq_auth_refresh_generation (session_id, generation),
  CONSTRAINT fk_auth_refresh_session FOREIGN KEY (session_id) REFERENCES auth_sessions (session_id) ON DELETE CASCADE,
  CONSTRAINT chk_auth_refresh_rotation CHECK ((used_at IS NULL) = (rotation_nonce_hash IS NULL))
) ENGINE=InnoDB;
