import db from "../config/database.js";

// Thống kê tổng số khách hàng
export const getCustomerStats = async (req, res, next) => {
  try {
    const [rows] = await db.query(`
      SELECT COUNT(*) AS tong_khach_hang
      FROM nguoi_dung
      WHERE vai_tro = 'CUSTOMER'
    `);

    res.json({
      success: true,
      data: {
        tong_khach_hang: rows[0].tong_khach_hang,
      },
    });
  } catch (error) {
    next(error);
  }
};

// Lấy danh sách và tìm kiếm khách hàng
export const getCustomers = async (req, res, next) => {
  try {
    const { keyword = "" } = req.query;

    let sql = `
      SELECT
        nd.ma_nd,
        nd.ma_nd AS ma_kh,
        nd.email,
        nd.ho_ten,
        nd.so_dien_thoai,
        nd.gioi_tinh,
        nd.ngay_sinh,
        nd.trang_thai,
        COUNT(DISTINCT dh.ma_dh) AS tong_don
      FROM nguoi_dung nd
      LEFT JOIN don_hang dh ON dh.ma_nd = nd.ma_nd
      WHERE nd.vai_tro = 'CUSTOMER'
    `;

    const params = [];

    if (keyword) {
      sql += `
        AND (
          nd.ho_ten LIKE ?
          OR nd.so_dien_thoai LIKE ?
          OR nd.email LIKE ?
        )
      `;
      params.push(`%${keyword}%`, `%${keyword}%`, `%${keyword}%`);
    }

    sql += `
      GROUP BY
        nd.ma_nd,
        nd.email,
        nd.ho_ten,
        nd.so_dien_thoai,
        nd.gioi_tinh,
        nd.ngay_sinh,
        nd.trang_thai
      ORDER BY nd.ma_nd DESC
    `;

    const [customers] = await db.query(sql, params);

    res.json({
      success: true,
      data: customers,
    });
  } catch (error) {
    next(error);
  }
};

// Xem chi tiết khách hàng
export const getCustomerById = async (req, res, next) => {
  try {
    const { id } = req.params;

    const [customers] = await db.query(
      `SELECT
         ma_nd,
         ma_nd AS ma_kh,
         email,
         vai_tro,
         trang_thai,
         ho_ten,
         so_dien_thoai,
         gioi_tinh,
         ngay_sinh,
         anh_dai_dien,
         chieu_cao,
         can_nang,
         dang_nguoi,
         gu_thoi_trang,
         ngay_tao
       FROM nguoi_dung
       WHERE ma_nd = ?`,
      [id]
    );

    if (customers.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy khách hàng",
      });
    }

    const [addresses] = await db.query(
      `
        SELECT *
        FROM dia_chi
        WHERE ma_nd = ?
        ORDER BY mac_dinh DESC, ma_dia_chi DESC
      `,
      [id]
    );

    const [orders] = await db.query(
      `
        SELECT
          ma_dh,
          ngay_dat,
          tam_tinh,
          tien_giam,
          phi_van_chuyen,
          tong_tien,
          trang_thai
        FROM don_hang
        WHERE ma_nd = ?
        ORDER BY ngay_dat DESC
      `,
      [id]
    );

    res.json({
      success: true,
      data: {
        ...customers[0],
        dia_chi: addresses,
        don_hang: orders,
      },
    });
  } catch (error) {
    next(error);
  }
};
