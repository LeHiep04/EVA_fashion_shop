-- Bổ sung thông tin Flash Sale và phạm vi áp dụng voucher

ALTER TABLE voucher
    ADD COLUMN is_flash_sale TINYINT(1)
        NOT NULL DEFAULT 0,

    ADD COLUMN pham_vi_ap_dung ENUM('ALL', 'CATEGORY')
        NOT NULL DEFAULT 'ALL',

    ADD COLUMN ma_dm_ap_dung INT UNSIGNED
        DEFAULT NULL,

    ADD CONSTRAINT fk_voucher_danh_muc
        FOREIGN KEY (ma_dm_ap_dung)
        REFERENCES danh_muc(ma_dm)
        ON DELETE RESTRICT
        ON UPDATE CASCADE;