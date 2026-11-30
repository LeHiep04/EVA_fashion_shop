CREATE TABLE clothing_rack_items (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  ma_sp BIGINT UNSIGNED NOT NULL,
  ten_hien_thi VARCHAR(180) NOT NULL,
  nhan_mo_ta VARCHAR(120) NOT NULL DEFAULT '',
  front_image_url VARCHAR(2048) NOT NULL,
  side_image_url VARCHAR(2048) NOT NULL,
  thu_tu INT UNSIGNED NOT NULL DEFAULT 1,
  trang_thai ENUM('VISIBLE', 'HIDDEN') NOT NULL DEFAULT 'VISIBLE',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_clothing_rack_visibility_order (trang_thai, thu_tu, id),
  CONSTRAINT fk_clothing_rack_product FOREIGN KEY (ma_sp)
    REFERENCES san_pham (ma_sp) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT chk_clothing_rack_order CHECK (thu_tu > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The product slug is unique and resolves to the local ma_sp on each database.
INSERT INTO clothing_rack_items (
  ma_sp, ten_hien_thi, nhan_mo_ta, front_image_url, side_image_url, thu_tu
)
SELECT
  sp.ma_sp,
  seed.ten_hien_thi,
  seed.nhan_mo_ta,
  CONCAT('/images/clothing-rack/', seed.image_key, '_front.webp'),
  CONCAT('/images/clothing-rack/', seed.image_key, '_side.webp'),
  seed.thu_tu
FROM (
  SELECT 'ao-blazer-be' AS slug, 'Áo Blazer be' AS ten_hien_thi,
    'ĐƯỜNG MAY TINH TẾ' AS nhan_mo_ta, 'blazer_be' AS image_key, 1 AS thu_tu
  UNION ALL SELECT 'vay-so-mi-be', 'Váy sơ mi be', 'MỀM MẠI', 'vay_so_mi_be', 2
  UNION ALL SELECT 'vay-suong-minimal-den', 'Váy suông Minimal đen', 'TỐI GIẢN', 'vay_suong_minimal_den', 3
  UNION ALL SELECT 'chan-vay-xep-ly-den', 'Chân váy xếp ly đen', 'CƠ BẢN', 'chan_vay_xep_ly_den', 4
  UNION ALL SELECT 'vay-y2k-xam', 'Váy Y2K xám', 'PHONG CÁCH Y2K', 'vay_y2k_xam', 5
) AS seed
JOIN san_pham AS sp ON sp.slug = seed.slug
ORDER BY seed.thu_tu;
