CREATE TABLE checkout_intent (
  ma_kh BIGINT UNSIGNED NOT NULL,
  intent_key BINARY(16) NOT NULL,
  fingerprint BINARY(32) NULL,
  ma_dh BIGINT UNSIGNED NULL,
  receipt JSON NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (ma_kh, intent_key),
  KEY idx_checkout_intent_owner_created (ma_kh, created_at),
  UNIQUE KEY uq_checkout_intent_order (ma_dh),
  CONSTRAINT fk_checkout_intent_owner FOREIGN KEY (ma_kh) REFERENCES khach_hang (ma_kh),
  CONSTRAINT fk_checkout_intent_order FOREIGN KEY (ma_dh) REFERENCES don_hang (ma_dh),
  CONSTRAINT chk_checkout_intent_result CHECK (
    (fingerprint IS NULL AND ma_dh IS NULL AND receipt IS NULL) OR
    (fingerprint IS NOT NULL AND ma_dh IS NOT NULL AND receipt IS NOT NULL)
  )
) ENGINE=InnoDB;

CREATE TABLE checkout_shipping_quote (
  quote_id BINARY(32) NOT NULL,
  ma_kh BIGINT UNSIGNED NOT NULL,
  fingerprint BINARY(32) NOT NULL,
  expires_ms BIGINT UNSIGNED NOT NULL,
  payload JSON NOT NULL,
  consumed BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (quote_id),
  KEY idx_checkout_quote_expiry (expires_ms),
  KEY idx_checkout_quote_owner (ma_kh),
  CONSTRAINT fk_checkout_quote_owner FOREIGN KEY (ma_kh) REFERENCES khach_hang (ma_kh) ON DELETE CASCADE
) ENGINE=InnoDB;

ALTER TABLE bien_the_san_pham ADD COLUMN stock_version BIGINT UNSIGNED NOT NULL DEFAULT 0;

CREATE TRIGGER bu_variant_stock_version BEFORE UPDATE ON bien_the_san_pham
FOR EACH ROW SET NEW.stock_version = OLD.stock_version + IF(NEW.so_luong_ton <=> OLD.so_luong_ton, 0, 1);
