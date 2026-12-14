CREATE TABLE tai_khoan (
  ma_tk BIGINT UNSIGNED PRIMARY KEY,
  email VARCHAR(150) NULL UNIQUE,
  mat_khau VARCHAR(128) NOT NULL DEFAULT 'fixture',
  vai_tro ENUM('CUSTOMER', 'ADMIN') NOT NULL DEFAULT 'CUSTOMER',
  trang_thai VARCHAR(16) NOT NULL DEFAULT 'ACTIVE'
) ENGINE=InnoDB;

CREATE TABLE khach_hang (
  ma_kh BIGINT UNSIGNED PRIMARY KEY,
  ma_tk BIGINT UNSIGNED NOT NULL UNIQUE,
  ho_ten VARCHAR(120),
  so_dien_thoai VARCHAR(20),
  gioi_tinh VARCHAR(4),
  ngay_sinh DATE,
  chieu_cao DECIMAL(6,2),
  can_nang DECIMAL(6,2),
  dang_nguoi VARCHAR(80),
  gu_thoi_trang VARCHAR(80)
) ENGINE=InnoDB;

CREATE TABLE tai_khoan_mang_xa_hoi (
  ma_tk BIGINT UNSIGNED NOT NULL,
  nha_cung_cap VARCHAR(30) NOT NULL,
  provider_user_id VARCHAR(255) NOT NULL,
  PRIMARY KEY (nha_cung_cap, provider_user_id)
) ENGINE=InnoDB;

CREATE TABLE danh_muc (
  ma_dm BIGINT UNSIGNED PRIMARY KEY,
  ten_dm VARCHAR(80) NOT NULL,
  trang_thai TINYINT NOT NULL DEFAULT 1
) ENGINE=InnoDB;

CREATE TABLE san_pham (
  ma_sp BIGINT UNSIGNED PRIMARY KEY,
  ma_dm BIGINT UNSIGNED NOT NULL,
  ten_sp VARCHAR(80) NOT NULL,
  gia DECIMAL(12,2) NOT NULL DEFAULT 1000,
  trang_thai VARCHAR(16) NOT NULL DEFAULT 'ACTIVE'
) ENGINE=InnoDB;

CREATE TABLE hinh_anh_san_pham (
  ma_anh BIGINT UNSIGNED PRIMARY KEY,
  ma_sp BIGINT UNSIGNED NOT NULL,
  url_anh VARCHAR(255) NOT NULL,
  la_anh_chinh TINYINT NOT NULL DEFAULT 1,
  thu_tu INT NOT NULL DEFAULT 0
) ENGINE=InnoDB;

CREATE TABLE mau_sac (
  ma_mau BIGINT UNSIGNED PRIMARY KEY,
  ten_mau VARCHAR(80) NOT NULL,
  ma_hex CHAR(7) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE kich_thuoc (
  ma_size BIGINT UNSIGNED PRIMARY KEY,
  ten_size VARCHAR(16) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE bien_the_san_pham (
  ma_bien_the BIGINT UNSIGNED PRIMARY KEY,
  ma_sp BIGINT UNSIGNED NOT NULL,
  ma_mau BIGINT UNSIGNED NOT NULL DEFAULT 1,
  ma_size BIGINT UNSIGNED NOT NULL DEFAULT 1,
  sku VARCHAR(32) NOT NULL DEFAULT 'FIXTURE',
  so_luong_ton INT NOT NULL DEFAULT 10,
  gia_rieng DECIMAL(12,2),
  trang_thai TINYINT NOT NULL DEFAULT 1
) ENGINE=InnoDB;

CREATE TABLE voucher (
  ma_voucher BIGINT UNSIGNED PRIMARY KEY,
  ma_code VARCHAR(32), ten_voucher VARCHAR(80), loai_giam VARCHAR(16),
  gia_tri_giam DECIMAL(12,2), don_toi_thieu DECIMAL(12,2), giam_toi_da DECIMAL(12,2),
  is_flash_sale TINYINT, pham_vi_ap_dung VARCHAR(16), ma_dm_ap_dung BIGINT UNSIGNED,
  so_luong INT, da_su_dung INT, ngay_bat_dau DATETIME, ngay_ket_thuc DATETIME, trang_thai TINYINT
) ENGINE=InnoDB;

CREATE TABLE bang_size_san_pham (
  ma_sp BIGINT UNSIGNED NOT NULL,
  ma_size BIGINT UNSIGNED NOT NULL,
  chieu_cao_min INT NULL, chieu_cao_max INT NULL,
  can_nang_min DECIMAL(6,2) NULL, can_nang_max DECIMAL(6,2) NULL,
  vong_nguc DECIMAL(6,2) NULL, vong_eo DECIMAL(6,2) NULL, ghi_chu VARCHAR(255) NULL,
  PRIMARY KEY (ma_sp, ma_size)
) ENGINE=InnoDB;

INSERT INTO danh_muc (ma_dm, ten_dm) VALUES (1, 'Áo'), (2, 'Quần'), (3, 'Váy'), (4, 'Phụ kiện');
INSERT INTO san_pham (ma_sp, ma_dm, ten_sp) VALUES
  (1, 1, 'Áo mẫu'), (2, 2, 'Quần mẫu'), (3, 3, 'Đầm mẫu'), (4, 4, 'Phụ kiện mẫu');
INSERT INTO hinh_anh_san_pham (ma_anh, ma_sp, url_anh) VALUES
  (1, 1, '/fixture.jpg'), (2, 2, '/fixture.jpg'), (3, 3, '/fixture.jpg'), (4, 4, '/fixture.jpg');
INSERT INTO mau_sac VALUES (1, 'Đỏ', '#ff0000');
INSERT INTO kich_thuoc VALUES (1, 'M');
INSERT INTO bien_the_san_pham (ma_bien_the, ma_sp) VALUES (1, 1), (2, 1), (3, 2);
