/**
 * [File]: dashboard.controller.js
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module dashboard.controller.js trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: getDashboardStats
 */
import db from "../config/database.js";

/**
 * Lấy số liệu thống kê tổng quan cho trang Dashboard Admin
 */
export async function getDashboardStats(req, res, next) {
  try {
    // 1. Thống kê sản phẩm
    const [[productStats]] = await db.query(`
      SELECT 
        COUNT(*) AS total_products,
        SUM(CASE WHEN trang_thai = 'ON_SALE' OR trang_thai = 'NEW' THEN 1 ELSE 0 END) AS active_products,
        SUM(CASE WHEN trang_thai = 'OUT_OF_STOCK' THEN 1 ELSE 0 END) AS out_of_stock_products
      FROM san_pham
      WHERE trang_thai <> 'HIDDEN'
    `);

    // 2. Thống kê đơn hàng và doanh thu
    const [[orderStats]] = await db.query(`
      SELECT
        COUNT(*) AS total_orders,
        IFNULL(SUM(CASE WHEN trang_thai <> 'CANCELLED' THEN tong_tien ELSE 0 END), 0) AS total_revenue,
        SUM(CASE WHEN trang_thai = 'PENDING' THEN 1 ELSE 0 END) AS pending_orders,
        SUM(CASE WHEN trang_thai = 'CONFIRMED' THEN 1 ELSE 0 END) AS confirmed_orders,
        SUM(CASE WHEN trang_thai = 'SHIPPING' THEN 1 ELSE 0 END) AS shipping_orders,
        SUM(CASE WHEN trang_thai = 'COMPLETED' THEN 1 ELSE 0 END) AS completed_orders,
        SUM(CASE WHEN trang_thai = 'CANCELLED' THEN 1 ELSE 0 END) AS cancelled_orders
      FROM don_hang
    `);

    // 3. Thống kê khách hàng
    const [[customerStats]] = await db.query(`
      SELECT COUNT(*) AS total_customers FROM khach_hang
    `);

    // 4. Doanh thu theo 6 tháng gần nhất
    const [monthlyRevenue] = await db.query(`
      SELECT 
        DATE_FORMAT(ngay_dat, '%m/%Y') AS thang,
        COUNT(ma_dh) AS so_don,
        IFNULL(SUM(CASE WHEN trang_thai <> 'CANCELLED' THEN tong_tien ELSE 0 END), 0) AS doanh_thu
      FROM don_hang
      WHERE ngay_dat >= DATE_SUB(NOW(), INTERVAL 6 MONTH)
      GROUP BY DATE_FORMAT(ngay_dat, '%m/%Y')
      ORDER BY MIN(ngay_dat) ASC
    `);

    // 5. 5 đơn hàng mới nhất
    const [recentOrders] = await db.query(`
      SELECT 
        dh.ma_dh,
        dh.tong_tien,
        dh.trang_thai,
        dh.ngay_dat,
        kh.ho_ten AS ten_khach_hang,
        kh.so_dien_thoai
      FROM don_hang dh
      INNER JOIN khach_hang kh ON dh.ma_kh = kh.ma_kh
      ORDER BY dh.ngay_dat DESC
      LIMIT 5
    `);

    // 6. Top sản phẩm bán chạy nhất
    const [topProducts] = await db.query(`
      SELECT 
        sp.ma_sp,
        sp.ten_sp,
        sp.gia,
        sp.gia_khuyen_mai,
        (
          SELECT ha.url_anh
          FROM hinh_anh_san_pham ha
          WHERE ha.ma_sp = sp.ma_sp
          ORDER BY ha.la_anh_chinh DESC, ha.ma_anh ASC
          LIMIT 1
        ) AS hinh_anh,
        IFNULL(SUM(ct.so_luong), 0) AS da_ban
      FROM san_pham sp
      INNER JOIN bien_the_san_pham bt ON sp.ma_sp = bt.ma_sp
      INNER JOIN chi_tiet_don_hang ct ON bt.ma_bien_the = ct.ma_bien_the
      GROUP BY sp.ma_sp, sp.ten_sp, sp.gia, sp.gia_khuyen_mai
      ORDER BY da_ban DESC
      LIMIT 5
    `);

    res.json({
      success: true,
      data: {
        products: {
          total: Number(productStats.total_products || 0),
          active: Number(productStats.active_products || 0),
          outOfStock: Number(productStats.out_of_stock_products || 0),
        },
        orders: {
          total: Number(orderStats.total_orders || 0),
          pending: Number(orderStats.pending_orders || 0),
          confirmed: Number(orderStats.confirmed_orders || 0),
          shipping: Number(orderStats.shipping_orders || 0),
          completed: Number(orderStats.completed_orders || 0),
          cancelled: Number(orderStats.cancelled_orders || 0),
        },
        customers: {
          total: Number(customerStats.total_customers || 0),
        },
        revenue: {
          total: Number(orderStats.total_revenue || 0),
        },
        monthlyRevenue,
        recentOrders,
        topProducts,
      },
    });
  } catch (error) {
    next(error);
  }
}
