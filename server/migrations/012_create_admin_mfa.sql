-- Admin MFA state, one-time challenges, recovery, replay and audit.
CREATE TABLE admin_mfa_state (
    ma_tk BIGINT UNSIGNED NOT NULL,
    status ENUM('UNENROLLED', 'ACTIVE', 'RESET_REQUIRED') NOT NULL DEFAULT 'UNENROLLED',
    mfa_version BIGINT UNSIGNED NOT NULL DEFAULT 1,
    factor_id BINARY(16) NULL,
    recovery_set_id BINARY(16) NULL,
    secret_key_id VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL,
    secret_iv BINARY(12) NULL,
    secret_ciphertext VARBINARY(64) NULL,
    secret_tag BINARY(16) NULL,
    last_accepted_step BIGINT UNSIGNED NULL,
    activated_at DATETIME(6) NULL,
    failed_window_started_at DATETIME(6) NULL,
    failed_attempts SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    updated_at DATETIME(6) NOT NULL,
    PRIMARY KEY (ma_tk),
    CONSTRAINT fk_admin_mfa_account FOREIGN KEY (ma_tk)
        REFERENCES tai_khoan (ma_tk) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT chk_admin_mfa_version CHECK (mfa_version > 0),
    CONSTRAINT chk_admin_mfa_active_secret CHECK (
        (status = 'ACTIVE' AND factor_id IS NOT NULL AND recovery_set_id IS NOT NULL
          AND secret_key_id IS NOT NULL AND secret_iv IS NOT NULL
          AND secret_ciphertext IS NOT NULL AND secret_tag IS NOT NULL
          AND last_accepted_step IS NOT NULL AND activated_at IS NOT NULL)
        OR
        (status <> 'ACTIVE' AND factor_id IS NULL AND secret_key_id IS NULL
          AND secret_iv IS NULL AND secret_ciphertext IS NULL AND secret_tag IS NULL
          AND last_accepted_step IS NULL AND activated_at IS NULL)
    ),
    CONSTRAINT chk_admin_mfa_fail_window CHECK (
        (failed_attempts = 0 AND failed_window_started_at IS NULL)
        OR (failed_attempts > 0 AND failed_window_started_at IS NOT NULL)
    )
) ENGINE=InnoDB;

CREATE TABLE admin_mfa_challenges (
    token_hash BINARY(32) NOT NULL,
    ma_tk BIGINT UNSIGNED NOT NULL,
    purpose ENUM('LOGIN', 'BOOTSTRAP_GRANT', 'RESET_GRANT', 'ROTATE_PROOF',
                 'REGEN_PROOF', 'ENROLL') NOT NULL,
    enroll_mode ENUM('BOOTSTRAP', 'RESET', 'RECOVERY', 'ROTATE') NULL,
    mfa_version BIGINT UNSIGNED NOT NULL,
    password_binding BINARY(32) NOT NULL,
    approval_ref VARCHAR(96) CHARACTER SET ascii COLLATE ascii_bin NULL,
    created_at DATETIME(6) NOT NULL,
    expires_at DATETIME(6) NOT NULL,
    used_at DATETIME(6) NULL,
    revoked_at DATETIME(6) NULL,
    failed_attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
    pending_factor_id BINARY(16) NULL,
    pending_key_id VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL,
    pending_iv BINARY(12) NULL,
    pending_ciphertext VARBINARY(64) NULL,
    pending_tag BINARY(16) NULL,
    PRIMARY KEY (token_hash),
    KEY idx_admin_mfa_challenge_account (ma_tk, purpose, expires_at),
    KEY idx_admin_mfa_challenge_expiry (expires_at),
    CONSTRAINT fk_admin_mfa_challenge FOREIGN KEY (ma_tk)
        REFERENCES admin_mfa_state (ma_tk) ON DELETE CASCADE,
    CONSTRAINT chk_admin_mfa_challenge_ttl CHECK (expires_at > created_at),
    CONSTRAINT chk_admin_mfa_challenge_terminal CHECK (used_at IS NULL OR revoked_at IS NULL),
    CONSTRAINT chk_admin_mfa_enroll_mode CHECK (
        (purpose = 'ENROLL' AND enroll_mode IS NOT NULL)
        OR (purpose <> 'ENROLL' AND enroll_mode IS NULL)
    ),
    CONSTRAINT chk_admin_mfa_pending_secret CHECK (
        (purpose = 'ENROLL' AND used_at IS NULL AND revoked_at IS NULL
          AND pending_factor_id IS NOT NULL AND pending_key_id IS NOT NULL
          AND pending_iv IS NOT NULL AND pending_ciphertext IS NOT NULL AND pending_tag IS NOT NULL)
        OR
        ((purpose <> 'ENROLL' OR used_at IS NOT NULL OR revoked_at IS NOT NULL)
          AND pending_factor_id IS NULL AND pending_key_id IS NULL
          AND pending_iv IS NULL AND pending_ciphertext IS NULL AND pending_tag IS NULL)
    )
) ENGINE=InnoDB;

CREATE TABLE admin_mfa_recovery_codes (
    ma_tk BIGINT UNSIGNED NOT NULL,
    recovery_set_id BINARY(16) NOT NULL,
    code_hash BINARY(32) NOT NULL,
    created_at DATETIME(6) NOT NULL,
    used_at DATETIME(6) NULL,
    PRIMARY KEY (ma_tk, recovery_set_id, code_hash),
    CONSTRAINT fk_admin_mfa_recovery FOREIGN KEY (ma_tk)
        REFERENCES admin_mfa_state (ma_tk) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE admin_mfa_otp_uses (
    ma_tk BIGINT UNSIGNED NOT NULL,
    factor_id BINARY(16) NOT NULL,
    otp_mac BINARY(32) NOT NULL,
    expires_at DATETIME(6) NOT NULL,
    PRIMARY KEY (ma_tk, factor_id, otp_mac),
    KEY idx_admin_mfa_otp_expiry (expires_at),
    CONSTRAINT fk_admin_mfa_otp_use FOREIGN KEY (ma_tk)
        REFERENCES admin_mfa_state (ma_tk) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE admin_mfa_audit (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    occurred_at DATETIME(6) NOT NULL,
    target_ma_tk BIGINT UNSIGNED NOT NULL,
    actor_kind ENUM('ACCOUNT', 'OPERATOR', 'SYSTEM') NOT NULL,
    actor_ma_tk BIGINT UNSIGNED NULL,
    operator_ref VARCHAR(96) CHARACTER SET ascii COLLATE ascii_bin NULL,
    approval_ref VARCHAR(96) CHARACTER SET ascii COLLATE ascii_bin NULL,
    request_id BINARY(16) NOT NULL,
    event_type VARCHAR(48) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    result_code VARCHAR(48) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    PRIMARY KEY (id),
    KEY idx_admin_mfa_audit_target (target_ma_tk, occurred_at),
    KEY idx_admin_mfa_audit_retention (occurred_at)
) ENGINE=InnoDB;
