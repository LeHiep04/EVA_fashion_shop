CREATE TABLE IF NOT EXISTS banners (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  seed_key VARCHAR(32) DEFAULT NULL,
  image_url VARCHAR(2048) NOT NULL,
  title VARCHAR(180) NOT NULL,
  eyebrow VARCHAR(120) NOT NULL DEFAULT '',
  description VARCHAR(500) NOT NULL DEFAULT '',
  button VARCHAR(80) NOT NULL DEFAULT '',
  link VARCHAR(2048) NOT NULL DEFAULT '',
  thu_tu INT UNSIGNED NOT NULL DEFAULT 1,
  trang_thai ENUM('VISIBLE', 'HIDDEN') NOT NULL DEFAULT 'VISIBLE',
  deleted_at DATETIME DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_banners_seed_key (seed_key),
  KEY idx_banners_order (deleted_at, thu_tu, id),
  CONSTRAINT chk_banners_order CHECK (thu_tu > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO banners (seed_key, image_url, title, eyebrow, description, button, link, thu_tu)
VALUES
  ('original-1', 'https://images.unsplash.com/photo-1483985988355-763728e1935b?w=2000',
   'Vẻ đẹp của bạn, phong cách của riêng bạn.', 'BỘ SƯU TẬP MỚI · 2026',
   'Khám phá những thiết kế tinh tế, hiện đại và tìm thấy phiên bản tuyệt vời nhất của chính mình.',
   'KHÁM PHÁ NGAY', '/products', 1),
  ('original-2', 'https://images.unsplash.com/photo-1529139574466-a303027c1d8b?w=2000',
   'Tự tin thể hiện cá tính.', 'PHONG CÁCH ĐƯỜNG PHỐ EVA',
   'Khẳng định phong cách riêng với những thiết kế trẻ trung và năng động.',
   'MUA SẮM NGAY', '/products', 2),
  ('original-3', 'https://images.unsplash.com/photo-1490481651871-ab68de25d43d?w=2000',
   'Đơn giản nhưng khác biệt.', 'BỘ SƯU TẬP TỐI GIẢN EVA',
   'Tìm kiếm vẻ đẹp tinh tế từ những thiết kế tối giản và thanh lịch.',
   'KHÁM PHÁ PHONG CÁCH', '/#phong-cach', 3)
ON DUPLICATE KEY UPDATE seed_key = banners.seed_key;
