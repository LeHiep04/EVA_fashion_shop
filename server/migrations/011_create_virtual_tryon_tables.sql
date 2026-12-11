-- Virtual Try-On tables and guards. Apply with a DELIMITER-aware runner.
-- This migration is additive and intentionally fails on a duplicate application.
-- All DATETIME(6) values are UTC, set explicitly by writers.
CREATE TABLE luot_su_dung_thu_do (
    ma_luot BINARY(16) NOT NULL,
    loai ENUM('LOCK','REQUEST') NOT NULL,
    ma_kh BIGINT UNSIGNED NULL,
    ma_sp BIGINT UNSIGNED NULL,
    khoa_yeu_cau BINARY(16) NULL,
    dau_vet BINARY(32) NULL,
    phien_ban_dau_vet SMALLINT UNSIGNED NULL,
    phien_ban_dong_y VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL,
    model_id VARCHAR(96) CHARACTER SET ascii COLLATE ascii_bin NULL,
    category ENUM('auto','tops','bottoms','one-pieces') NULL,
    provider_scope ENUM('MOCK','FAL_LIVE') NULL,
    provider_request_id VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NULL,
    ngay_quota DATE NULL,
    trang_thai ENUM('LOCK','RESERVED','SUBMITTING','PROCESSING','UNKNOWN',
      'STORING','SUCCEEDED','FAILED','STORAGE_FAILED') NOT NULL,
    quota ENUM('HELD','COUNTED','RELEASED') NULL,
    tinh_phi ENUM('NOT_SENT','POSSIBLE','NO_CHARGE','OUTPUT_CONFIRMED','UNDETERMINED','BILLED') NULL,
    giu_slot TINYINT UNSIGNED NOT NULL DEFAULT 0,
    uoc_tinh_usd DECIMAL(10,6) NULL,
    thuc_te_usd DECIMAL(10,6) NULL,
    doi_soat_luc DATETIME(6) NULL,
    bang_chung_ref VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NULL,
    doi_soat_boi VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NULL,
    doi_soat_ly_do VARCHAR(48) CHARACTER SET ascii COLLATE ascii_bin NULL,
    don_dep_anh ENUM('NONE','PENDING','VERIFIED') NOT NULL DEFAULT 'NONE',
    ma_loi VARCHAR(48) CHARACTER SET ascii COLLATE ascii_bin NULL,
    ma_dispatch BINARY(16) NULL,
    giu_cho_den DATETIME(6) NULL,
    tao_luc DATETIME(6) NOT NULL,
    cho_phep_gui_luc DATETIME(6) NULL,
    da_nhan_id_luc DATETIME(6) NULL,
    provider_xong_luc DATETIME(6) NULL,
    dong_luc DATETIME(6) NULL,
    cap_nhat_luc DATETIME(6) NOT NULL,
    xu_ly_tiep_luc DATETIME(6) NULL,
    lease_token BINARY(16) NULL,
    lease_den DATETIME(6) NULL,
    phien_ban BIGINT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY (ma_luot),
    UNIQUE KEY uq_tryon_idempotency (ma_kh, khoa_yeu_cau),
    UNIQUE KEY uq_tryon_provider (provider_scope, provider_request_id),
    KEY idx_tryon_product (ma_sp),
    KEY idx_tryon_quota_global (ngay_quota, quota),
    KEY idx_tryon_quota_customer (ma_kh, ngay_quota, quota),
    KEY idx_tryon_slots (giu_slot, ma_kh),
    KEY idx_tryon_history_owner (ma_kh, tao_luc DESC, ma_luot DESC),
    KEY idx_tryon_reconcile (trang_thai, xu_ly_tiep_luc, ma_luot),
    KEY idx_tryon_reservation (trang_thai, giu_cho_den, ma_luot),
    KEY idx_tryon_retention (dong_luc, ma_luot),
    KEY idx_tryon_orphan_cleanup (don_dep_anh, xu_ly_tiep_luc, ma_luot),
    CONSTRAINT fk_tryon_customer FOREIGN KEY (ma_kh) REFERENCES khach_hang (ma_kh)
      ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT fk_tryon_product FOREIGN KEY (ma_sp) REFERENCES san_pham (ma_sp)
      ON DELETE SET NULL ON UPDATE RESTRICT,
    CONSTRAINT chk_tryon_row_kind CHECK (
      (loai = 'LOCK' AND ma_luot = X'00000000000000000000000000000000'
        AND trang_thai = 'LOCK' AND khoa_yeu_cau IS NULL AND dau_vet IS NULL
        AND ngay_quota IS NULL AND quota IS NULL AND tinh_phi IS NULL
        AND provider_scope IS NULL AND provider_request_id IS NULL AND giu_slot = 0
        AND phien_ban_dau_vet IS NULL AND phien_ban_dong_y IS NULL
        AND model_id IS NULL AND category IS NULL
        AND uoc_tinh_usd IS NULL AND thuc_te_usd IS NULL AND doi_soat_luc IS NULL
        AND bang_chung_ref IS NULL AND doi_soat_boi IS NULL AND ma_loi IS NULL
        AND doi_soat_ly_do IS NULL AND don_dep_anh = 'NONE'
        AND ma_dispatch IS NULL AND giu_cho_den IS NULL AND cho_phep_gui_luc IS NULL
        AND da_nhan_id_luc IS NULL AND provider_xong_luc IS NULL AND dong_luc IS NULL
        AND xu_ly_tiep_luc IS NULL AND lease_token IS NULL AND lease_den IS NULL
        AND phien_ban = 0 AND cap_nhat_luc = tao_luc)
      OR (loai = 'REQUEST' AND ma_luot <> X'00000000000000000000000000000000'
        AND trang_thai <> 'LOCK' AND khoa_yeu_cau IS NOT NULL AND dau_vet IS NOT NULL
        AND phien_ban_dau_vet IS NOT NULL AND phien_ban_dong_y IS NOT NULL
        AND ngay_quota IS NOT NULL AND quota IS NOT NULL AND tinh_phi IS NOT NULL
        AND provider_scope IS NOT NULL AND model_id IS NOT NULL AND category IS NOT NULL
        AND uoc_tinh_usd IS NOT NULL AND uoc_tinh_usd >= 0)
    ),
    CONSTRAINT chk_tryon_state CHECK ((
      loai = 'LOCK'
      OR (trang_thai = 'RESERVED' AND quota = 'HELD' AND tinh_phi = 'NOT_SENT'
        AND giu_slot = 1 AND ma_dispatch IS NULL AND provider_request_id IS NULL
        AND cho_phep_gui_luc IS NULL AND giu_cho_den IS NOT NULL
        AND provider_xong_luc IS NULL AND dong_luc IS NULL)
      OR (trang_thai IN ('SUBMITTING','PROCESSING','UNKNOWN')
        AND quota = 'HELD' AND tinh_phi = 'POSSIBLE' AND giu_slot = 1
        AND ma_dispatch IS NOT NULL AND cho_phep_gui_luc IS NOT NULL
        AND provider_xong_luc IS NULL AND dong_luc IS NULL
        AND (trang_thai <> 'PROCESSING' OR provider_request_id IS NOT NULL))
      OR (trang_thai IN ('STORING','SUCCEEDED','STORAGE_FAILED')
        AND quota = 'COUNTED' AND tinh_phi = 'OUTPUT_CONFIRMED' AND giu_slot = 0
        AND provider_request_id IS NOT NULL AND ma_dispatch IS NOT NULL
        AND cho_phep_gui_luc IS NOT NULL AND provider_xong_luc IS NOT NULL
        AND ((trang_thai = 'STORING' AND dong_luc IS NULL)
          OR (trang_thai <> 'STORING' AND dong_luc IS NOT NULL)))
      OR (trang_thai = 'FAILED' AND giu_slot = 0 AND dong_luc IS NOT NULL
        AND (
          (quota = 'RELEASED' AND tinh_phi = 'NOT_SENT' AND ma_dispatch IS NULL
            AND cho_phep_gui_luc IS NULL AND provider_request_id IS NULL AND provider_xong_luc IS NULL)
          OR (ma_dispatch IS NOT NULL AND cho_phep_gui_luc IS NOT NULL AND provider_xong_luc IS NOT NULL
            AND bang_chung_ref IS NOT NULL AND doi_soat_boi IS NOT NULL AND doi_soat_ly_do IS NOT NULL
            AND ((quota = 'RELEASED' AND tinh_phi = 'NO_CHARGE' AND doi_soat_luc IS NOT NULL)
              OR (quota = 'COUNTED' AND tinh_phi IN ('BILLED','UNDETERMINED'))))
        ))
    ) IS TRUE),
    CONSTRAINT chk_tryon_ack CHECK ((provider_request_id IS NULL) = (da_nhan_id_luc IS NULL)),
    CONSTRAINT chk_tryon_lease CHECK (
      (lease_token IS NULL AND lease_den IS NULL)
      OR (lease_token IS NOT NULL AND lease_den IS NOT NULL
        AND trang_thai IN ('RESERVED','SUBMITTING','PROCESSING','UNKNOWN','STORING'))
    ),
    CONSTRAINT chk_tryon_billing CHECK ((
      (thuc_te_usd IS NULL OR (thuc_te_usd >= 0 AND doi_soat_luc IS NOT NULL))
      AND (doi_soat_luc IS NULL OR (bang_chung_ref IS NOT NULL AND doi_soat_boi IS NOT NULL
        AND doi_soat_ly_do IS NOT NULL))
      AND (tinh_phi IS NULL OR tinh_phi <> 'BILLED' OR (thuc_te_usd IS NOT NULL AND thuc_te_usd > 0))
      AND (tinh_phi IS NULL OR tinh_phi <> 'UNDETERMINED' OR (thuc_te_usd IS NULL AND doi_soat_luc IS NULL))
    ) IS TRUE),
    CONSTRAINT chk_tryon_time CHECK (
      cap_nhat_luc >= tao_luc
      AND (giu_cho_den IS NULL OR giu_cho_den > tao_luc)
      AND (cho_phep_gui_luc IS NULL OR cho_phep_gui_luc >= tao_luc)
      AND (da_nhan_id_luc IS NULL OR (cho_phep_gui_luc IS NOT NULL AND da_nhan_id_luc >= cho_phep_gui_luc))
      AND (provider_xong_luc IS NULL OR (cho_phep_gui_luc IS NOT NULL AND provider_xong_luc >= cho_phep_gui_luc))
      AND (dong_luc IS NULL OR dong_luc >= COALESCE(provider_xong_luc, tao_luc))
      AND (doi_soat_luc IS NULL OR (provider_xong_luc IS NOT NULL AND doi_soat_luc >= provider_xong_luc))
    )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One permanent InnoDB lock row. Runtime must fail closed if this row is missing.
INSERT INTO luot_su_dung_thu_do
  (ma_luot, loai, trang_thai, tao_luc, cap_nhat_luc)
VALUES
  (X'00000000000000000000000000000000', 'LOCK', 'LOCK', UTC_TIMESTAMP(6), UTC_TIMESTAMP(6));

CREATE TABLE lich_su_thu_do (
    ma_luot BINARY(16) NOT NULL,
    storage_key VARCHAR(191) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    mime ENUM('image/jpeg','image/png','image/webp') NOT NULL,
    kich_thuoc_byte INT UNSIGNED NOT NULL,
    chieu_rong SMALLINT UNSIGNED NOT NULL,
    chieu_cao SMALLINT UNSIGNED NOT NULL,
    ten_sp_snapshot VARCHAR(180) COLLATE utf8mb4_unicode_ci NULL,
    tao_luc DATETIME(6) NOT NULL,
    het_han_luc DATETIME(6) NOT NULL,
    trang_thai_anh ENUM('READY','DELETE_PENDING','EXPIRED','DELETED','MISSING') NOT NULL,
    ly_do_xoa ENUM('USER','EXPIRY','ACCOUNT') NULL,
    yeu_cau_xoa_luc DATETIME(6) NULL,
    xoa_xong_luc DATETIME(6) NULL,
    xu_ly_tiep_luc DATETIME(6) NULL,
    lease_token BINARY(16) NULL,
    lease_den DATETIME(6) NULL,
    phien_ban BIGINT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY (ma_luot),
    UNIQUE KEY uq_tryon_storage (storage_key),
    KEY idx_tryon_history_page (tao_luc DESC, ma_luot DESC),
    KEY idx_tryon_expiry (trang_thai_anh, het_han_luc, ma_luot),
    KEY idx_tryon_delete_retry (trang_thai_anh, xu_ly_tiep_luc, ma_luot),
    CONSTRAINT fk_tryon_history_usage FOREIGN KEY (ma_luot) REFERENCES luot_su_dung_thu_do (ma_luot)
      ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT chk_tryon_image_metadata CHECK (kich_thuoc_byte > 0 AND chieu_rong > 0 AND chieu_cao > 0),
    CONSTRAINT chk_tryon_retention CHECK ((het_han_luc = DATE_ADD(tao_luc, INTERVAL 30 DAY)) IS TRUE),
    CONSTRAINT chk_tryon_delete_intent CHECK ((
      (trang_thai_anh IN ('READY','MISSING') AND ly_do_xoa IS NULL
        AND yeu_cau_xoa_luc IS NULL AND xoa_xong_luc IS NULL)
      OR (trang_thai_anh = 'DELETE_PENDING' AND ly_do_xoa IS NOT NULL
        AND yeu_cau_xoa_luc IS NOT NULL AND xoa_xong_luc IS NULL)
      OR (trang_thai_anh = 'EXPIRED' AND ly_do_xoa IS NOT NULL AND ly_do_xoa = 'EXPIRY'
        AND yeu_cau_xoa_luc IS NOT NULL AND xoa_xong_luc IS NOT NULL)
      OR (trang_thai_anh = 'DELETED' AND ly_do_xoa IS NOT NULL AND ly_do_xoa IN ('USER','ACCOUNT')
        AND yeu_cau_xoa_luc IS NOT NULL AND xoa_xong_luc IS NOT NULL)
    ) IS TRUE),
    CONSTRAINT chk_tryon_history_lease CHECK (
      (lease_token IS NULL AND lease_den IS NULL)
      OR (lease_token IS NOT NULL AND lease_den IS NOT NULL AND trang_thai_anh = 'DELETE_PENDING')
    ),
    CONSTRAINT chk_tryon_history_time CHECK (
      (yeu_cau_xoa_luc IS NULL OR yeu_cau_xoa_luc >= tao_luc)
      AND (xoa_xong_luc IS NULL OR (yeu_cau_xoa_luc IS NOT NULL AND xoa_xong_luc >= yeu_cau_xoa_luc))
    )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Trigger bodies must be sent as individual statements by the migration runner.
-- DELIMITER is mysql client syntax only.
DELIMITER $$
CREATE TRIGGER bi_tryon_owner_guard BEFORE INSERT ON luot_su_dung_thu_do
FOR EACH ROW
BEGIN
    IF NEW.loai = 'LOCK' OR NEW.ma_kh IS NULL OR NEW.ma_sp IS NULL THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Try-On requires customer and product; lock row is seeded only';
    END IF;
END$$

CREATE TRIGGER bu_tryon_identity_guard BEFORE UPDATE ON luot_su_dung_thu_do
FOR EACH ROW
BEGIN
    IF OLD.loai = 'LOCK' OR NEW.loai <> OLD.loai OR NEW.ma_luot <> OLD.ma_luot
       OR NOT (NEW.ma_kh <=> OLD.ma_kh) OR NOT (NEW.ma_sp <=> OLD.ma_sp)
       OR NOT (NEW.ngay_quota <=> OLD.ngay_quota) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Try-On identity is immutable';
    END IF;
END$$

CREATE TRIGGER bd_tryon_lock_guard BEFORE DELETE ON luot_su_dung_thu_do
FOR EACH ROW
BEGIN
    IF OLD.loai = 'LOCK' THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Try-On lock row cannot be deleted';
    END IF;
    IF OLD.trang_thai NOT IN ('SUCCEEDED','FAILED','STORAGE_FAILED')
       OR OLD.dong_luc IS NULL
       OR (OLD.tinh_phi <> 'NOT_SENT' AND OLD.doi_soat_luc IS NULL)
       OR OLD.don_dep_anh <> 'VERIFIED'
       OR OLD.ngay_quota >= DATE(UTC_TIMESTAMP(6) + INTERVAL 7 HOUR)
       OR UTC_TIMESTAMP(6) < DATE_ADD(GREATEST(OLD.dong_luc, COALESCE(OLD.doi_soat_luc, OLD.dong_luc)), INTERVAL 90 DAY) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Try-On usage is not eligible for purge';
    END IF;
END$$

CREATE TRIGGER bi_tryon_history_guard BEFORE INSERT ON lich_su_thu_do
FOR EACH ROW
BEGIN
    IF NEW.ma_luot = X'00000000000000000000000000000000'
       OR NEW.trang_thai_anh <> 'READY'
       OR NOT EXISTS (
         SELECT 1 FROM luot_su_dung_thu_do
         WHERE ma_luot = NEW.ma_luot AND loai = 'REQUEST'
           AND ma_kh IS NOT NULL AND trang_thai = 'SUCCEEDED'
       ) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Try-On history requires an owned successful job';
    END IF;
END$$

CREATE TRIGGER bu_tryon_history_identity BEFORE UPDATE ON lich_su_thu_do
FOR EACH ROW
BEGIN
    IF NEW.ma_luot <> OLD.ma_luot OR NEW.storage_key <> OLD.storage_key
       OR NEW.tao_luc <> OLD.tao_luc OR NEW.het_han_luc <> OLD.het_han_luc THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Try-On history identity is immutable';
    END IF;
END$$
DELIMITER ;
