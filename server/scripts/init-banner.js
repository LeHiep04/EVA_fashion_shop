import db from "../src/config/database.js";

async function run() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS banner (
      ma_banner INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      tieu_de VARCHAR(255) NOT NULL,
      mo_ta TEXT NULL,
      eyebrow VARCHAR(150) NULL,
      url_anh VARCHAR(500) NOT NULL,
      duong_dan_local VARCHAR(500) NULL,
      link_dieu_huong VARCHAR(255) NOT NULL DEFAULT '/products',
      nut_bam VARCHAR(100) NOT NULL DEFAULT 'KHÁM PHÁ NGAY',
      thu_tu INT NOT NULL DEFAULT 1,
      trang_thai TINYINT(1) NOT NULL DEFAULT 1,
      ngay_tao DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      ngay_cap_nhat DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // Kiểm tra xem bảng có dữ liệu chưa
  const [rows] = await db.query("SELECT COUNT(*) as count FROM banner");
  if (rows[0].count === 0) {
    await db.query(`
      INSERT INTO banner (tieu_de, mo_ta, eyebrow, url_anh, duong_dan_local, link_dieu_huong, nut_bam, thu_tu, trang_thai)
      VALUES 
      (
        'Vẻ đẹp của bạn, phong cách của riêng bạn.',
        'Khám phá những thiết kế tinh tế, hiện đại và tìm thấy phiên bản tuyệt vời nhất của chính mình.',
        'BỘ SƯU TẬP MỚI · 2026',
        'https://images.unsplash.com/photo-1483985988355-763728e1935b?w=2000',
        '/assets/banner-1.jpg',
        '/products',
        'KHÁM PHÁ NGAY',
        1,
        1
      ),
      (
        'Tự tin thể hiện cá tính.',
        'Khẳng định phong cách riêng với những thiết kế trẻ trung và năng động.',
        'PHONG CÁCH ĐƯỜNG PHỐ EVA',
        'https://images.unsplash.com/photo-1529139574466-a303027c1d8b?w=2000',
        '/assets/banner-2.jpg',
        '/products',
        'MUA SẮM NGAY',
        2,
        1
      ),
      (
        'Đơn giản nhưng khác biệt.',
        'Tìm kiếm vẻ đẹp tinh tế từ những thiết kế tối giản và thanh lịch.',
        'BỘ SƯU TẬP TỐI GIẢN EVA',
        'https://images.unsplash.com/photo-1490481651871-ab68de25d43d?w=2000',
        '/assets/banner-3.jpg',
        '/#phong-cach',
        'KHÁM PHÁ PHONG CÁCH',
        3,
        1
      )
    `);
    console.log("Seeded 3 initial banners.");
  }

  console.log("Banner table setup complete.");
  process.exit(0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
