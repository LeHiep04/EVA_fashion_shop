CREATE TABLE tai_khoan (
  ma_tk BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(150) NOT NULL UNIQUE,
  mat_khau VARCHAR(255) NOT NULL,
  vai_tro ENUM('CUSTOMER','ADMIN') NOT NULL,
  trang_thai ENUM('ACTIVE','LOCKED') NOT NULL
);

CREATE TABLE khach_hang (
  ma_kh BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  ma_tk BIGINT UNSIGNED NOT NULL UNIQUE,
  ho_ten VARCHAR(120) NOT NULL,
  so_dien_thoai VARCHAR(20) UNIQUE,
  gioi_tinh VARCHAR(4),
  ngay_sinh DATE,
  chieu_cao DECIMAL(6,2),
  can_nang DECIMAL(6,2),
  dang_nguoi VARCHAR(80),
  gu_thoi_trang VARCHAR(80),
  FOREIGN KEY (ma_tk) REFERENCES tai_khoan (ma_tk)
);

CREATE TABLE tai_khoan_mang_xa_hoi (
  ma_tk BIGINT UNSIGNED NOT NULL,
  nha_cung_cap VARCHAR(30) NOT NULL,
  provider_user_id VARCHAR(255) NOT NULL,
  PRIMARY KEY (nha_cung_cap, provider_user_id),
  FOREIGN KEY (ma_tk) REFERENCES tai_khoan (ma_tk)
);
