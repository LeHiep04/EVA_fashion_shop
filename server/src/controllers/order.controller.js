/**
 * [File]: order.controller.js
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module order.controller.js trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: ORDER_STATUSES, ensureOrderStatusSchema, colType, getOrders, search, params, getOrderById, orderData
 */

import db from "../config/database.js";
import ghnService from "../services/ghn.service.js";

const ORDER_STATUSES = [
  "PENDING",
  "CONFIRMED",
  "PACKING",
  "READY_TO_SHIP",
  "SHIPPING",
  "COMPLETED",
  "CANCELLED",
];

let orderStatusSchemaReady = false;
async function ensureOrderStatusSchema() {
  if (orderStatusSchemaReady) return;
  try {
    const [cols] = await db.query(
      `SELECT COLUMN_TYPE
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = 'don_hang'
         AND COLUMN_NAME = 'trang_thai'`
    );
    const colType = String(cols[0]?.COLUMN_TYPE || "");
    if (!colType.includes("READY_TO_SHIP")) {
      await db.query(
        `ALTER TABLE don_hang
         MODIFY COLUMN trang_thai
         ENUM('PENDING','CONFIRMED','PACKING','READY_TO_SHIP','SHIPPING','COMPLETED','CANCELLED')
         NOT NULL DEFAULT 'PENDING'`
      );
    }
    orderStatusSchemaReady = true;
  } catch (err) {
    console.warn("Không thể tự động cập nhật ENUM trang_thai:", err.message);
  }
}

// Lấy danh sách đơn hàng
export const getOrders = async (req, res, next) => {
  try {
    const {
      keyword = "",
      status = "ALL",
    } = req.query;

    let sql = `
      SELECT
        dh.ma_dh,
        dh.ma_kh,
        kh.ho_ten,
        kh.so_dien_thoai,
        dh.ngay_dat,
        dh.tam_tinh,
        dh.tien_giam,
        dh.phi_van_chuyen,
        dh.tong_tien,
        dh.trang_thai,
        dh.ghi_chu,
        dh.ma_van_don,
        dh.ngay_giao_du_kien,
        dh.trang_thai_ghn,
        dc.nguoi_nhan,
        dc.so_dien_thoai AS sdt_nguoi_nhan,
        dc.dia_chi_chi_tiet,
        dc.phuong_xa,
        dc.quan_huyen,
        dc.tinh_thanh,
        tt.phuong_thuc,
        tt.trang_thai AS trang_thai_thanh_toan,
        (
          SELECT COUNT(*)
          FROM chi_tiet_don_hang ct
          WHERE ct.ma_dh = dh.ma_dh
        ) AS so_loai_san_pham
      FROM don_hang dh
      INNER JOIN khach_hang kh ON dh.ma_kh = kh.ma_kh
      LEFT JOIN dia_chi dc ON dh.ma_dia_chi = dc.ma_dia_chi
      LEFT JOIN thanh_toan tt ON dh.ma_dh = tt.ma_dh
      WHERE (
        CAST(dh.ma_dh AS CHAR) LIKE ?
        OR kh.ho_ten LIKE ?
        OR kh.so_dien_thoai LIKE ?
      )
    `;

    const search = `%${keyword}%`;
    const params = [search, search, search];

    if (status !== "ALL") {
      if (!ORDER_STATUSES.includes(status)) {
        return res.status(400).json({
          success: false,
          message: "Trạng thái đơn hàng không hợp lệ",
        });
      }

      sql += " AND dh.trang_thai = ?";
      params.push(status);
    }

    sql += " ORDER BY dh.ngay_dat DESC";

    const [rows] = await db.query(sql, params);

    res.json({
      success: true,
      data: rows,
    });
  } catch (error) {
    next(error);
  }
};

// Xem chi tiết đơn hàng
export const getOrderById = async (req, res, next) => {
  try {
    const { id } = req.params;

    const [orders] = await db.query(
      `
        SELECT
          dh.*,
          kh.ho_ten,
          kh.so_dien_thoai,
          (
          SELECT COUNT(*)
          FROM chi_tiet_don_hang ct
          WHERE ct.ma_dh = dh.ma_dh
          ) AS so_loai_san_pham,
          dc.nguoi_nhan,
          dc.so_dien_thoai AS sdt_nguoi_nhan,
          dc.dia_chi_chi_tiet,
          dc.phuong_xa,
          dc.quan_huyen,
          dc.tinh_thanh,
          tt.phuong_thuc,
          tt.ma_giao_dich,
          tt.so_tien,
          tt.trang_thai AS trang_thai_thanh_toan,
          tt.thoi_gian AS thoi_gian_thanh_toan
        FROM don_hang dh
        INNER JOIN khach_hang kh ON dh.ma_kh = kh.ma_kh
        LEFT JOIN dia_chi dc ON dh.ma_dia_chi = dc.ma_dia_chi
        LEFT JOIN thanh_toan tt ON dh.ma_dh = tt.ma_dh
        WHERE dh.ma_dh = ?
      `,
      
      [id]
    );

    if (orders.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy đơn hàng",
      });
    }

    const [details] = await db.query(
      `
        SELECT
          ct.ma_bien_the,
          ct.ten_san_pham,
          ct.sku,
          ct.don_gia,
          ct.so_luong,
          ct.thanh_tien,
          ms.ten_mau,
          ks.ten_size
        FROM chi_tiet_don_hang ct
        INNER JOIN bien_the_san_pham bt
          ON ct.ma_bien_the = bt.ma_bien_the
        INNER JOIN mau_sac ms ON bt.ma_mau = ms.ma_mau
        INNER JOIN kich_thuoc ks ON bt.ma_size = ks.ma_size
        WHERE ct.ma_dh = ?
      `,
      [id]
    );

    let ghn_tracking = null;
    const orderData = orders[0];
    if (orderData.ma_van_don) {
      try {
        ghn_tracking = await ghnService.getShippingDetail(orderData.ma_van_don);
      } catch (ghnErr) {
        console.warn("Không lấy được tracking GHN:", ghnErr.message);
        ghn_tracking = {
          order_code: orderData.ma_van_don,
          status_name: "Chờ lấy hàng",
          current_step: 1,
          leadtime: orderData.ngay_giao_du_kien,
          raw_status: "ready_to_pick",
        };
      }
    }

    res.json({
      success: true,
      data: {
        ...orderData,
        ghn_tracking,
        chi_tiet: details,
      },
    });
  } catch (error) {
    next(error);
  }
};

// Thống kê đơn hàng
export const getOrderStats = async (req, res, next) => {
  try {
    await ensureOrderStatusSchema();
    const [rows] = await db.query(`
      SELECT
        COUNT(*) AS tong_don,
        COALESCE(SUM(CASE WHEN trang_thai = 'PENDING' THEN 1 ELSE 0 END), 0) AS cho_xac_nhan,
        COALESCE(SUM(CASE WHEN trang_thai = 'CONFIRMED' THEN 1 ELSE 0 END), 0) AS da_xac_nhan,
        COALESCE(SUM(CASE WHEN trang_thai = 'PACKING' THEN 1 ELSE 0 END), 0) AS dang_dong_goi,
        COALESCE(SUM(CASE WHEN trang_thai = 'READY_TO_SHIP' THEN 1 ELSE 0 END), 0) AS cho_lay_hang,
        COALESCE(SUM(CASE WHEN trang_thai = 'SHIPPING' THEN 1 ELSE 0 END), 0) AS dang_giao,
        COALESCE(SUM(CASE WHEN trang_thai = 'COMPLETED' THEN 1 ELSE 0 END), 0) AS hoan_thanh,
        COALESCE(SUM(CASE WHEN trang_thai = 'CANCELLED' THEN 1 ELSE 0 END), 0) AS da_huy
      FROM don_hang
    `);

    res.json({
      success: true,
      data: rows[0],
    });
  } catch (error) {
    next(error);
  }
};

// Hoàn tồn kho & giảm lượt bán khi đơn hàng bị hủy
const restoreOrderInventory = async (executor, orderId) => {
  const [items] = await executor.query(
    `SELECT ct.ma_bien_the, ct.so_luong, bt.ma_sp
     FROM chi_tiet_don_hang ct
     INNER JOIN bien_the_san_pham bt ON ct.ma_bien_the = bt.ma_bien_the
     WHERE ct.ma_dh = ?`,
    [orderId]
  );

  for (const item of items) {
    const qty = Number(item.so_luong) || 0;
    if (qty <= 0) continue;

    await executor.query(
      `UPDATE bien_the_san_pham
       SET so_luong_ton = so_luong_ton + ?
       WHERE ma_bien_the = ?`,
      [qty, item.ma_bien_the]
    );

    await executor.query(
      `UPDATE san_pham
       SET luot_ban = GREATEST(0, COALESCE(luot_ban, 0) - ?)
       WHERE ma_sp = ?`,
      [qty, item.ma_sp]
    );
  }
};

// Cập nhật trạng thái đơn hàng
export const updateOrderStatus = async (req, res, next) => {
  try {
    await ensureOrderStatusSchema();
    const id = Number(req.params.id);
    const { trang_thai } = req.body;

    if (!Number.isSafeInteger(id) || id <= 0) {
      return res.status(400).json({
        success: false,
        message: "Mã đơn hàng không hợp lệ.",
      });
    }

    if (!ORDER_STATUSES.includes(trang_thai)) {
      return res.status(400).json({
        success: false,
        message: "Trạng thái đơn hàng không hợp lệ.",
      });
    }

    const [orders] = await db.query(
      `SELECT trang_thai FROM don_hang WHERE ma_dh = ?`,
      [id]
    );

    if (orders.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy đơn hàng.",
      });
    }

    const currentStatus = orders[0].trang_thai;

    if (currentStatus === trang_thai) {
      return res.json({
        success: true,
        message: "Trạng thái đơn hàng không thay đổi.",
      });
    }

    const allowedTransitions = {
      PENDING: ["CONFIRMED", "CANCELLED"],
      CONFIRMED: ["PACKING", "CANCELLED"],
      PACKING: ["READY_TO_SHIP", "SHIPPING", "CANCELLED"],
      READY_TO_SHIP: ["SHIPPING", "CANCELLED"],
      SHIPPING: ["COMPLETED"],
      COMPLETED: [],
      CANCELLED: [],
    };

    if (!allowedTransitions[currentStatus]?.includes(trang_thai)) {
      return res.status(400).json({
        success: false,
        message: `Không thể chuyển đơn hàng từ ${currentStatus} sang ${trang_thai}.`,
      });
    }

    const [result] = await db.query(
      `UPDATE don_hang
       SET trang_thai = ?
       WHERE ma_dh = ? AND trang_thai = ?`,
      [trang_thai, id, currentStatus]
    );

    if (result.affectedRows === 0) {
      return res.status(409).json({
        success: false,
        message: "Đơn hàng đã được cập nhật bởi thao tác khác. Vui lòng tải lại.",
      });
    }

    // Nếu Admin chuyển sang Đã hủy -> hoàn lại tồn kho cho các biến thể
    if (trang_thai === "CANCELLED" && currentStatus !== "CANCELLED") {
      try {
        await restoreOrderInventory(db, id);
      } catch (restoreErr) {
        console.warn("Không thể hoàn tồn kho khi hủy đơn:", restoreErr.message);
      }
    }

    // Tự động tạo mã vận đơn GHN nếu đơn hàng chưa có
    if (["CONFIRMED", "PACKING", "READY_TO_SHIP", "SHIPPING"].includes(trang_thai)) {
      try {
        const [existing] = await db.query(
          `SELECT dh.ma_dh, dh.ma_van_don, dh.tong_tien, tt.phuong_thuc, tt.trang_thai AS trang_thai_thanh_toan, dc.*
           FROM don_hang dh
           LEFT JOIN dia_chi dc ON dh.ma_dia_chi = dc.ma_dia_chi
           LEFT JOIN thanh_toan tt ON dh.ma_dh = tt.ma_dh
           WHERE dh.ma_dh = ?`,
          [id]
        );

        if (existing.length > 0 && !existing[0].ma_van_don && existing[0].nguoi_nhan) {
          const isPrepaid =
            existing[0].phuong_thuc === "BANKING" ||
            existing[0].trang_thai_thanh_toan === "PAID";
          const ghnOrder = await ghnService.createShippingOrder({
            orderId: id,
            toName: existing[0].nguoi_nhan,
            toPhone: existing[0].so_dien_thoai,
            toAddress: `${existing[0].dia_chi_chi_tiet}, ${existing[0].phuong_xa}, ${existing[0].quan_huyen}, ${existing[0].tinh_thanh}`,
            tinh_thanh: existing[0].tinh_thanh,
            quan_huyen: existing[0].quan_huyen,
            phuong_xa: existing[0].phuong_xa,
            codAmount: isPrepaid ? 0 : existing[0].tong_tien,
          });

          if (ghnOrder?.order_code) {
            await db.query(
              `UPDATE don_hang SET ma_van_don = ?, ngay_giao_du_kien = COALESCE(?, ngay_giao_du_kien), trang_thai_ghn = 'ready_to_pick' WHERE ma_dh = ?`,
              [ghnOrder.order_code, ghnOrder.expected_delivery_time, id]
            );
          }
        }
      } catch (ghnErr) {
        console.warn("Không thể tạo đơn GHN khi duyệt:", ghnErr.message);
      }
    }

    res.json({
      success: true,
      message: "Cập nhật trạng thái đơn hàng thành công.",
    });
  } catch (error) {
    next(error);
  }
};

// Lấy danh sách đơn hàng của khách hàng đang đăng nhập
export const getMyOrders = async (req, res, next) => {
  try {
    const ma_tk = req.user.ma_tk;

    const [rows] = await db.query(
      `
        SELECT
          dh.ma_dh,
          dh.ngay_dat,
          dh.tam_tinh,
          dh.tien_giam,
          dh.phi_van_chuyen,
          dh.tong_tien,
          dh.trang_thai,
          dh.ma_van_don,
          dh.ngay_giao_du_kien,
          dh.trang_thai_ghn,
          tt.phuong_thuc,
          tt.trang_thai AS trang_thai_thanh_toan,
          (
            SELECT COUNT(*)
            FROM chi_tiet_don_hang ct
            WHERE ct.ma_dh = dh.ma_dh
          ) AS so_loai_san_pham,
          (
            SELECT COALESCE(SUM(ct.so_luong), 0)
            FROM chi_tiet_don_hang ct
            WHERE ct.ma_dh = dh.ma_dh
          ) AS tong_so_luong
        FROM don_hang dh
        INNER JOIN khach_hang kh
          ON dh.ma_kh = kh.ma_kh
        LEFT JOIN thanh_toan tt
          ON dh.ma_dh = tt.ma_dh
        WHERE kh.ma_tk = ?
        ORDER BY dh.ngay_dat DESC
      `,
      [ma_tk]
    );

    res.json({
      success: true,
      data: rows,
    });
  } catch (error) {
    next(error);
  }
};

// Khách hàng xem chi tiết đơn hàng của chính mình
export const getMyOrderById = async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const ma_tk = req.user.ma_tk;

    if (!Number.isSafeInteger(id) || id <= 0) {
      return res.status(400).json({
        success: false,
        message: "Mã đơn hàng không hợp lệ.",
      });
    }

    const [orders] = await db.query(
      `
        SELECT
          dh.*,
          kh.ho_ten,
          kh.so_dien_thoai,
          dc.nguoi_nhan,
          dc.so_dien_thoai AS sdt_nguoi_nhan,
          dc.dia_chi_chi_tiet,
          dc.phuong_xa,
          dc.quan_huyen,
          dc.tinh_thanh,
          tt.phuong_thuc,
          tt.ma_giao_dich,
          tt.so_tien,
          tt.trang_thai AS trang_thai_thanh_toan,
          tt.thoi_gian AS thoi_gian_thanh_toan
        FROM don_hang dh
        INNER JOIN khach_hang kh
          ON dh.ma_kh = kh.ma_kh
        LEFT JOIN dia_chi dc
          ON dh.ma_dia_chi = dc.ma_dia_chi
        LEFT JOIN thanh_toan tt
          ON dh.ma_dh = tt.ma_dh
        WHERE dh.ma_dh = ?
          AND kh.ma_tk = ?
      `,
      [id, ma_tk]
    );

    if (orders.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy đơn hàng.",
      });
    }

    const [details] = await db.query(
      `
        SELECT
          ct.ma_bien_the,
          ct.ten_san_pham,
          ct.sku,
          ct.don_gia,
          ct.so_luong,
          ct.thanh_tien,
          ms.ten_mau,
          ks.ten_size
        FROM chi_tiet_don_hang ct
        INNER JOIN bien_the_san_pham bt
          ON ct.ma_bien_the = bt.ma_bien_the
        INNER JOIN mau_sac ms
          ON bt.ma_mau = ms.ma_mau
        INNER JOIN kich_thuoc ks
          ON bt.ma_size = ks.ma_size
        WHERE ct.ma_dh = ?
      `,
      [id]
    );

    let ghn_tracking = null;
    const orderData = orders[0];
    if (orderData.ma_van_don) {
      try {
        ghn_tracking = await ghnService.getShippingDetail(orderData.ma_van_don);
      } catch (ghnErr) {
        console.warn("Không lấy được tracking GHN:", ghnErr.message);
        ghn_tracking = {
          order_code: orderData.ma_van_don,
          status_name: "Chờ lấy hàng",
          current_step: 1,
          leadtime: orderData.ngay_giao_du_kien,
          raw_status: "ready_to_pick",
        };
      }
    }

    res.json({
      success: true,
      data: {
        ...orderData,
        ghn_tracking,
        chi_tiet: details,
      },
    });
  } catch (error) {
    next(error);
  }
};

// Khách hàng tự hủy đơn hàng của chính mình (chỉ cho phép khi đang Chờ xác nhận hoặc Đã xác nhận)
export const cancelMyOrder = async (req, res, next) => {
  let connection;
  let transactionStarted = false;

  try {
    await ensureOrderStatusSchema();
    const id = Number(req.params.id);
    const ma_tk = req.user.ma_tk;
    const rawReason = String(req.body?.ly_do || req.body?.reason || "").trim();

    if (!Number.isSafeInteger(id) || id <= 0) {
      return res.status(400).json({
        success: false,
        message: "Mã đơn hàng không hợp lệ.",
      });
    }

    connection = await db.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    const [orders] = await connection.query(
      `
        SELECT
          dh.ma_dh,
          dh.trang_thai,
          dh.ghi_chu,
          tt.trang_thai AS trang_thai_thanh_toan
        FROM don_hang dh
        INNER JOIN khach_hang kh
          ON dh.ma_kh = kh.ma_kh
        LEFT JOIN thanh_toan tt
          ON dh.ma_dh = tt.ma_dh
        WHERE dh.ma_dh = ?
          AND kh.ma_tk = ?
        FOR UPDATE
      `,
      [id, ma_tk]
    );

    if (orders.length === 0) {
      await connection.rollback();
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy đơn hàng của bạn.",
      });
    }

    const order = orders[0];
    const cancellableStatuses = ["PENDING", "CONFIRMED"];

    if (order.trang_thai === "CANCELLED") {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: "Đơn hàng này đã được hủy trước đó.",
      });
    }

    if (!cancellableStatuses.includes(order.trang_thai)) {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message:
          "Đơn hàng đã chuyển sang bước đóng gói hoặc đang giao nên không thể tự hủy. Vui lòng liên hệ cửa hàng để được hỗ trợ.",
      });
    }

    const reasonText = rawReason || "Khách hàng yêu cầu hủy";
    const cancelNoteParts = [`[Khách hủy đơn: ${reasonText}]`];
    if (order.trang_thai_thanh_toan === "PAID") {
      cancelNoteParts.push("[Cần hoàn tiền thanh toán online]");
    }
    const nextNote = [order.ghi_chu?.trim(), cancelNoteParts.join(" ")]
      .filter(Boolean)
      .join("\n");

    await connection.query(
      `UPDATE don_hang
       SET trang_thai = 'CANCELLED',
           ghi_chu = ?
       WHERE ma_dh = ?`,
      [nextNote, id]
    );

    await restoreOrderInventory(connection, id);
    await connection.commit();

    return res.json({
      success: true,
      message:
        order.trang_thai_thanh_toan === "PAID"
          ? "Đã hủy đơn hàng thành công. Cửa hàng sẽ liên hệ hoàn tiền giao dịch online cho bạn."
          : "Đã hủy đơn hàng thành công.",
    });
  } catch (error) {
    if (connection && transactionStarted) {
      await connection.rollback();
    }
    next(error);
  } finally {
    connection?.release();
  }
};

/**
 * ADMIN: Xác nhận đã hoàn tiền thủ công cho đơn hàng đã hủy thanh toán online
 * PATCH /api/orders/:id/refund
 */
export const refundOrder = async (req, res, next) => {
  let connection;
  let transactionStarted = false;

  try {
    const { id } = req.params;

    connection = await db.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    const [orders] = await connection.query(
      `SELECT
        dh.ma_dh,
        dh.trang_thai,
        dh.ghi_chu,
        tt.ma_thanh_toan,
        tt.trang_thai AS trang_thai_thanh_toan
       FROM don_hang dh
       LEFT JOIN thanh_toan tt ON tt.ma_dh = dh.ma_dh
       WHERE dh.ma_dh = ?
       LIMIT 1
       FOR UPDATE`,
      [id]
    );

    if (!orders.length) {
      await connection.rollback();
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy đơn hàng.",
      });
    }

    const order = orders[0];
    if (order.trang_thai !== "CANCELLED") {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: "Chỉ xác nhận hoàn tiền cho đơn hàng đã hủy.",
      });
    }

    if (order.trang_thai_thanh_toan === "REFUNDED") {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: "Đơn hàng này đã được đánh dấu hoàn tiền trước đó.",
      });
    }

    if (order.trang_thai_thanh_toan !== "PAID") {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: "Đơn hàng chưa có giao dịch thanh toán thành công (PAID) để hoàn tiền.",
      });
    }

    await connection.query(
      `UPDATE thanh_toan
       SET trang_thai = 'REFUNDED'
       WHERE ma_dh = ?`,
      [id]
    );

    const nextNote = [order.ghi_chu?.trim(), "[Đã hoàn tiền thủ công]"]
      .filter(Boolean)
      .join("\n");

    await connection.query(
      `UPDATE don_hang
       SET ghi_chu = ?
       WHERE ma_dh = ?`,
      [nextNote, id]
    );

    await connection.commit();

    return res.json({
      success: true,
      message: `Đã xác nhận hoàn tiền cho đơn hàng #DH${id}.`,
    });
  } catch (error) {
    if (connection && transactionStarted) {
      await connection.rollback();
    }
    next(error);
  } finally {
    connection?.release();
  }
};
