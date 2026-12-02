-- Đơn cũ giữ mặc định 0 và NULL vì chưa có dữ liệu đối soát.
ALTER TABLE don_hang
    ADD COLUMN da_ghi_nhan_kho_va_luot TINYINT(1) NOT NULL DEFAULT 0;

ALTER TABLE chi_tiet_don_hang
    ADD COLUMN ma_flash_sale BIGINT UNSIGNED DEFAULT NULL,
    ADD INDEX idx_chi_tiet_don_hang_flash_sale (ma_flash_sale),
    ADD CONSTRAINT fk_chi_tiet_don_hang_flash_sale
        FOREIGN KEY (ma_flash_sale) REFERENCES voucher(ma_voucher)
        ON DELETE RESTRICT ON UPDATE CASCADE;
