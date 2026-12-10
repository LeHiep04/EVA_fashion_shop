-- SePay payment requests and transaction evidence. No legacy rows are backfilled.
CREATE TABLE yeu_cau_thanh_toan (
    ma_yeu_cau BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    ma_thanh_toan BIGINT UNSIGNED NOT NULL,
    khoa_dat_hang BINARY(16) NOT NULL,
    dau_vet_yeu_cau BINARY(32) NOT NULL,
    ma_chuyen_khoan CHAR(23) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    provider ENUM('SEPAY') NOT NULL DEFAULT 'SEPAY',
    ma_merchant VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    moi_truong ENUM('TEST', 'LIVE') NOT NULL,
    pham_vi_nhan VARCHAR(48) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    tien_vnd DECIMAL(15,2) NOT NULL,
    trang_thai ENUM('OPEN', 'SETTLED', 'EXPIRED', 'CANCELLED') NOT NULL DEFAULT 'OPEN',
    tao_luc DATETIME(6) NOT NULL,
    het_han_luc DATETIME(6) NOT NULL,
    thanh_toan_luc DATETIME(6) NULL,
    dong_luc DATETIME(6) NULL,
    ly_do_dong ENUM('PAID', 'EXPIRED', 'EXPIRED_WITH_REVIEW', 'ADMIN_CANCEL') NULL,
    thu_lai_sau DATETIME(6) NOT NULL,
    so_lan_loi SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    ma_loi_cuoi VARCHAR(48) CHARACTER SET ascii COLLATE ascii_bin NULL,
    cap_nhat_luc DATETIME(6) NOT NULL,

    PRIMARY KEY (ma_yeu_cau),
    UNIQUE KEY uq_yctt_payment (ma_thanh_toan),
    UNIQUE KEY uq_yctt_checkout_key (khoa_dat_hang),
    UNIQUE KEY uq_yctt_transfer_code (ma_chuyen_khoan),
    KEY idx_yctt_expiry (provider, moi_truong, ma_merchant, trang_thai, thu_lai_sau, het_han_luc, ma_yeu_cau),
    CONSTRAINT fk_yctt_payment FOREIGN KEY (ma_thanh_toan)
        REFERENCES thanh_toan (ma_thanh_toan) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT chk_yctt_scope CHECK (
        provider = 'SEPAY' AND moi_truong IN ('TEST', 'LIVE')
        AND CHAR_LENGTH(TRIM(ma_merchant)) > 0 AND CHAR_LENGTH(TRIM(pham_vi_nhan)) > 0
    ),
    CONSTRAINT chk_yctt_code CHECK (REGEXP_LIKE(ma_chuyen_khoan, '^EVA[0-9A-F]{20}$', 'c')),
    CONSTRAINT chk_yctt_amount CHECK (tien_vnd > 0 AND tien_vnd = TRUNCATE(tien_vnd, 0)),
    CONSTRAINT chk_yctt_deadline CHECK (
        DATE_ADD(tao_luc, INTERVAL 15 MINUTE) IS NOT NULL
        AND het_han_luc = DATE_ADD(tao_luc, INTERVAL 15 MINUTE)
        AND thu_lai_sau >= het_han_luc AND cap_nhat_luc >= tao_luc
    ),
    CONSTRAINT chk_yctt_terminal CHECK (
        (trang_thai = 'OPEN' AND thanh_toan_luc IS NULL AND dong_luc IS NULL AND ly_do_dong IS NULL)
        OR (trang_thai = 'SETTLED' AND thanh_toan_luc IS NOT NULL AND dong_luc IS NOT NULL
            AND dong_luc = thanh_toan_luc AND thanh_toan_luc >= tao_luc AND cap_nhat_luc >= dong_luc
            AND ly_do_dong IS NOT NULL AND ly_do_dong = 'PAID')
        OR (trang_thai = 'EXPIRED' AND thanh_toan_luc IS NULL AND dong_luc IS NOT NULL
            AND dong_luc >= het_han_luc AND cap_nhat_luc >= dong_luc AND ly_do_dong IS NOT NULL
            AND ly_do_dong IN ('EXPIRED', 'EXPIRED_WITH_REVIEW'))
        OR (trang_thai = 'CANCELLED' AND thanh_toan_luc IS NULL AND dong_luc IS NOT NULL
            AND dong_luc >= tao_luc AND cap_nhat_luc >= dong_luc AND ly_do_dong IS NOT NULL
            AND ly_do_dong = 'ADMIN_CANCEL')
    )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

-- The generated unique key reserves one settlement per request. Review and ignored rows remain independent.
CREATE TABLE giao_dich_sepay (
    ma_giao_dich_sepay BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    ma_yeu_cau BIGINT UNSIGNED NULL,
    ma_yeu_cau_da_ap BIGINT UNSIGNED GENERATED ALWAYS AS (
        CASE WHEN ket_qua = 'APPLIED' THEN ma_yeu_cau END
    ) STORED,
    provider ENUM('SEPAY') NOT NULL DEFAULT 'SEPAY',
    ma_merchant VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    moi_truong ENUM('TEST', 'LIVE') NOT NULL,
    pham_vi_nhan VARCHAR(48) CHARACTER SET ascii COLLATE ascii_bin NULL,
    webhook_id BIGINT UNSIGNED NULL,
    api_v2_id BINARY(16) NULL,
    nguon ENUM('WEBHOOK', 'API_V2') NOT NULL,
    chieu ENUM('IN', 'OUT') NOT NULL,
    tien_vnd DECIMAL(22,2) NOT NULL,
    ma_ngan_hang VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL,
    ma_tham_chieu VARCHAR(150) COLLATE utf8mb4_bin NULL,
    ma_chuyen_khoan CHAR(23) CHARACTER SET ascii COLLATE ascii_bin NULL,
    tom_tat_noi_dung VARCHAR(160) NULL,
    dau_vet_bang_chung BINARY(32) NOT NULL,
    giao_dich_luc DATETIME NOT NULL,
    nhan_luc DATETIME(6) NOT NULL,
    xu_ly_luc DATETIME(6) NOT NULL,
    ket_qua ENUM('APPLIED', 'REVIEW', 'IGNORED') NOT NULL,
    ma_ly_do VARCHAR(48) CHARACTER SET ascii COLLATE ascii_bin NULL,
    so_lan_nhan INT UNSIGNED NOT NULL DEFAULT 1,
    nhan_cuoi_luc DATETIME(6) NOT NULL,
    xung_dot_cuoi_luc DATETIME(6) NULL,
    dau_vet_xung_dot BINARY(32) NULL,

    PRIMARY KEY (ma_giao_dich_sepay),
    UNIQUE KEY uq_gds_webhook (provider, ma_merchant, moi_truong, webhook_id),
    UNIQUE KEY uq_gds_api_v2 (provider, ma_merchant, moi_truong, api_v2_id),
    UNIQUE KEY uq_gds_applied_intent (ma_yeu_cau_da_ap),
    KEY idx_gds_intent (ma_yeu_cau, ket_qua, pham_vi_nhan, chieu),
    KEY idx_gds_scope (provider, moi_truong, ma_merchant, nhan_luc, ma_giao_dich_sepay),
    KEY idx_gds_review (provider, moi_truong, ma_merchant, ket_qua, nhan_luc, ma_giao_dich_sepay),
    KEY idx_gds_conflict (provider, moi_truong, ma_merchant, xung_dot_cuoi_luc, ma_giao_dich_sepay),
    CONSTRAINT fk_gds_candidate FOREIGN KEY (ma_yeu_cau)
        REFERENCES yeu_cau_thanh_toan (ma_yeu_cau) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT chk_gds_scope CHECK (
        provider = 'SEPAY' AND moi_truong IN ('TEST', 'LIVE') AND CHAR_LENGTH(TRIM(ma_merchant)) > 0
        AND (pham_vi_nhan IS NULL OR CHAR_LENGTH(TRIM(pham_vi_nhan)) > 0)
    ),
    CONSTRAINT chk_gds_source CHECK (
        (nguon = 'WEBHOOK' AND webhook_id IS NOT NULL AND webhook_id > 0 AND api_v2_id IS NULL)
        OR (nguon = 'API_V2' AND webhook_id IS NULL AND api_v2_id IS NOT NULL)
    ),
    CONSTRAINT chk_gds_amount CHECK (
        chieu IN ('IN', 'OUT') AND tien_vnd BETWEEN 1 AND 18446744073709551615
        AND tien_vnd = TRUNCATE(tien_vnd, 0) AND so_lan_nhan >= 1
    ),
    CONSTRAINT chk_gds_times CHECK (xu_ly_luc >= nhan_luc AND nhan_cuoi_luc >= nhan_luc),
    CONSTRAINT chk_gds_conflict CHECK (
        (xung_dot_cuoi_luc IS NULL AND dau_vet_xung_dot IS NULL)
        OR (xung_dot_cuoi_luc IS NOT NULL AND xung_dot_cuoi_luc >= nhan_luc AND dau_vet_xung_dot IS NOT NULL)
    ),
    CONSTRAINT chk_gds_outcome CHECK (
        (ket_qua = 'APPLIED' AND nguon = 'WEBHOOK' AND chieu = 'IN' AND ma_yeu_cau IS NOT NULL
            AND pham_vi_nhan IS NOT NULL AND ma_ly_do IS NULL)
        OR (ket_qua IN ('REVIEW', 'IGNORED') AND ma_ly_do IS NOT NULL AND CHAR_LENGTH(TRIM(ma_ly_do)) > 0)
    )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
