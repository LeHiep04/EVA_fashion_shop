CREATE TABLE IF NOT EXISTS store_settings (
  id TINYINT UNSIGNED NOT NULL DEFAULT 1,
  brand_name VARCHAR(80) NOT NULL,
  tagline VARCHAR(120) NOT NULL DEFAULT '',
  description VARCHAR(500) NOT NULL DEFAULT '',
  logo_url VARCHAR(2048) NOT NULL DEFAULT '',
  contact_email VARCHAR(254) NOT NULL DEFAULT '',
  contact_phone VARCHAR(40) NOT NULL DEFAULT '',
  address VARCHAR(255) NOT NULL DEFAULT '',
  header_announcement VARCHAR(200) NOT NULL DEFAULT '',
  footer_copyright VARCHAR(200) NOT NULL DEFAULT '',
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT chk_store_settings_singleton CHECK (id = 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO store_settings (
  id, brand_name, tagline, description, logo_url, contact_email, contact_phone,
  address, header_announcement, footer_copyright
) VALUES (
  1, 'EVA', 'Thanh lịch & phong cách', 'Tôn vinh vẻ đẹp riêng của bạn qua từng phong cách.',
  '', 'support@eva-fashion.vn', '1900 0000', '',
  'Miễn phí vận chuyển cho đơn hàng từ 500.000đ', '© 2026 EVA. Bảo lưu mọi quyền.'
)
ON DUPLICATE KEY UPDATE id = store_settings.id;
