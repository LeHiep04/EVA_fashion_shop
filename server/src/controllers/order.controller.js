
import db from "../config/database.js";
import { readOrderId, serializeOrderId } from "../utils/order-id.js";
import { allowedTransitions, cancelOrder, cancelCustomerOrder } from "../services/order.service.js";
import { readCustomerTracking } from "../services/order-tracking.service.js";
import { getBankingLifecycle } from "../services/order-payment.service.js";
import { getPaymentRequest } from "../services/payment-request.service.js";
import {
  assertShipmentAllowsOrderStatus,
  assertShipmentAllowsReturnToPacking,
  withShipmentTransaction,
} from "../services/shipment.service.js";

const ORDER_STATUSES = Object.keys(allowedTransitions);
const statusLabels = {
  PENDING: "Chờ xác nhận",
  CONFIRMED: "Đã xác nhận",
  PACKING: "Đang đóng gói",
  SHIPPING: "Đang giao hàng",
  COMPLETED: "Đã hoàn thành",
  CANCELLED: "Đã hủy",
};

function statusChangeConflict(res) {
  return res.status(409).json({
    success: false,
    message: "Đơn hàng đã được cập nhật bởi thao tác khác. Vui lòng tải lại.",
  });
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

    const [rows] = await queryOrderDetail(sql, params);

    res.set("Cache-Control", "no-store").json({
      success: true,
      data: rows,
    });
  } catch (error) {
    next(error);
  }
};

// Xem chi tiết đơn hàng
function queryOrderDetail(sql, parameters) {
  return db.query({
    sql,
    typeCast(field, next) {
      if (field.name === "ma_dh" && field.type === "LONGLONG") return serializeOrderId(field.string());
      return field.name === "estimated_delivery_at" ? field.string() : next();
    },
  }, parameters);
}

function serializeOrderDetail(order) {
  const { shipping_address_snapshot = null, shipping_quote_snapshot = null, estimated_delivery_at, ...fields } = order;
  return {
    ...fields, shipping_address_snapshot, shipping_quote_snapshot,
    estimated_delivery_at: estimated_delivery_at ? new Date(estimated_delivery_at.replace(" ", "T") + "Z").toISOString() : null,
  };
}

export const getOrderById = async (req, res, next) => {
  try {
    const id = readOrderId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: "Mã đơn hàng không hợp lệ." });

    const [orders] = await queryOrderDetail(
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
        WHERE dh.ma_dh = CAST(? AS UNSIGNED)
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
        WHERE ct.ma_dh = CAST(? AS UNSIGNED)
      `,
      [id]
    );

    res.set("Cache-Control", "no-store").json({
      success: true,
      data: {
        ...serializeOrderDetail(orders[0]),
        ...(orders[0].phuong_thuc === "BANKING" && {
          banking: await getBankingLifecycle(db, id),
        }),
        chi_tiet: details,
        trang_thai_tiep_theo: allowedTransitions[orders[0].trang_thai] ?? [],
      },
    });
  } catch (error) {
    next(error);
  }
};

// Thống kê đơn hàng
export const getOrderStats = async (req, res, next) => {
  try {
    const [rows] = await db.query(`
      SELECT
        COUNT(*) AS tong_don,
        COALESCE(SUM(CASE WHEN trang_thai = 'PENDING' THEN 1 ELSE 0 END), 0) AS cho_xac_nhan,
        COALESCE(SUM(CASE WHEN trang_thai = 'CONFIRMED' THEN 1 ELSE 0 END), 0) AS da_xac_nhan,
        COALESCE(SUM(CASE WHEN trang_thai = 'PACKING' THEN 1 ELSE 0 END), 0) AS dang_dong_goi,
        COALESCE(SUM(CASE WHEN trang_thai = 'SHIPPING' THEN 1 ELSE 0 END), 0) AS dang_giao,
        COALESCE(SUM(CASE WHEN trang_thai = 'COMPLETED' THEN 1 ELSE 0 END), 0) AS hoan_thanh,
        COALESCE(SUM(CASE WHEN trang_thai = 'CANCELLED' THEN 1 ELSE 0 END), 0) AS da_huy
      FROM don_hang
    `);

    res.set("Cache-Control", "no-store").json({
      success: true,
      data: rows[0],
    });
  } catch (error) {
    next(error);
  }
};

// Cập nhật trạng thái đơn hàng
export const updateOrderStatus = async (req, res, next) => {
  try {
    const id = readOrderId(req.params.id);
    const { trang_thai, trang_thai_hien_tai } = req.body ?? {};

    if (!id) {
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

    if (trang_thai_hien_tai !== undefined && !ORDER_STATUSES.includes(trang_thai_hien_tai)) {
      return res.status(400).json({
        success: false,
        message: "Trạng thái hiện tại gửi lên không hợp lệ.",
      });
    }

    if (trang_thai === "CANCELLED") {
      const data = await cancelOrder(id, {
        role: req.user.vai_tro,
        expectedStatus: trang_thai_hien_tai,
      });
      return res.json({
        success: true,
        message: data.trang_thai_truoc === "CANCELLED"
          ? "Đơn hàng đã được hủy."
          : "Đã hủy đơn hàng và hoàn tồn kho cùng lượt khuyến mãi đã dùng.",
        data,
      });
    }

    const hasBanking = `EXISTS (SELECT 1 FROM thanh_toan tt WHERE tt.ma_dh = don_hang.ma_dh
       AND tt.phuong_thuc = 'BANKING')`;
    const [orders] = await db.query(
      `SELECT dh.trang_thai, tt.phuong_thuc, tt.trang_thai AS payment_status
       FROM don_hang dh LEFT JOIN thanh_toan tt ON tt.ma_dh = dh.ma_dh
       WHERE dh.ma_dh = CAST(? AS UNSIGNED)`,
      [id]
    );

    if (orders.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy đơn hàng.",
      });
    }

    const currentStatus = orders[0].trang_thai;
    if (trang_thai_hien_tai !== undefined && trang_thai_hien_tai !== currentStatus) {
      return statusChangeConflict(res);
    }

    const data = {
      ma_dh: serializeOrderId(id),
      trang_thai,
      trang_thai_truoc: currentStatus,
      trang_thai_tiep_theo: allowedTransitions[trang_thai],
    };

    if (currentStatus === trang_thai) {
      return res.json({
        success: true,
        message: "Trạng thái đơn hàng không thay đổi.",
        data,
      });
    }

    if (!allowedTransitions[currentStatus]?.includes(trang_thai)) {
      return res.status(400).json({
        success: false,
        message: `Không thể chuyển đơn hàng từ “${statusLabels[currentStatus] ?? currentStatus}” sang “${statusLabels[trang_thai]}”.`,
      });
    }

    const banking = orders[0].phuong_thuc === "BANKING";
    const unverified = () => res.status(409).json({
      success: false, code: "BANKING_NOT_VERIFIED", message: "Thanh toán chuyển khoản chưa được xác minh.",
    });
    // A pending read can reject early while a webhook is committing. PAID still requires locked proof.
    if (banking && orders[0].payment_status !== "PAID") return unverified();

    const updateStatus = async (connection, bankingVerified = false) => {
      const [result] = await connection.query(
        `UPDATE don_hang SET trang_thai = ? WHERE ma_dh = CAST(? AS UNSIGNED) AND trang_thai = ? AND (? OR NOT ${hasBanking})`,
        [trang_thai, id, currentStatus, bankingVerified],
      );
      return result.affectedRows === 1;
    };

    const returningToPacking =
      currentStatus === "SHIPPING" &&
      trang_thai === "PACKING";

    const requiresShipmentTransaction =
      banking || returningToPacking ||
      ["SHIPPING", "COMPLETED"].includes(
        trang_thai
      );

    const updated = requiresShipmentTransaction
      ? await withShipmentTransaction(
          async connection => {
            const [[locked]] =
              await connection.query(
                `SELECT trang_thai, ${hasBanking} AS banking
                FROM don_hang
                WHERE ma_dh = CAST(? AS UNSIGNED)
                FOR UPDATE`,
                [id]
              );

            if (
              locked?.trang_thai !== currentStatus
            ) {
              return false;
            }

            if (returningToPacking) {
              await assertShipmentAllowsReturnToPacking(
                connection,
                id
              );
            } else if (["SHIPPING", "COMPLETED"].includes(trang_thai)) {
              await assertShipmentAllowsOrderStatus(
                connection,
                id,
                trang_thai
              );
            }

            if (locked.banking) {
              await connection.execute("SELECT 1 FROM thanh_toan WHERE ma_dh = CAST(? AS UNSIGNED) FOR UPDATE", [id]);
              if (!(await getBankingLifecycle(connection, id))?.verified) return "BANKING_NOT_VERIFIED";
            }
            return updateStatus(connection, Boolean(locked.banking));
          }
        )
      : await updateStatus(db);


    if (updated === "BANKING_NOT_VERIFIED") return unverified();
    if (!updated) return statusChangeConflict(res);

    res.json({
      success: true,
      message: "Cập nhật trạng thái đơn hàng thành công.",
      data,
    });
  } catch (error) {
    next(error);
  }
};

// Lấy danh sách đơn hàng của khách hàng đang đăng nhập
export const getMyOrders = async (req, res, next) => {
  try {
    const ma_tk = req.user.ma_tk;
    const { keyword = "", status = "ALL" } = req.query;
    if (typeof keyword !== "string" || keyword.length > 120 || (status !== "ALL" && !ORDER_STATUSES.includes(status))) {
      return res.status(400).json({success:false,message:"Bộ lọc đơn hàng không hợp lệ."});
    }
    const search = keyword.trim().replace(/^#(?=\d+$)/, "");

    const [rows] = await queryOrderDetail(
      `
        SELECT
          dh.ma_dh,
          dh.ngay_dat,
          dh.tam_tinh,
          dh.tien_giam,
          dh.phi_van_chuyen,
          dh.tong_tien,
          dh.trang_thai,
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
        WHERE kh.ma_tk = CAST(? AS UNSIGNED)
        ${status === "ALL" ? "" : "AND dh.trang_thai = ?"}
        ${search ? `AND (LOCATE(?,CAST(dh.ma_dh AS CHAR)) > 0 OR EXISTS(SELECT 1 FROM chi_tiet_don_hang item
          WHERE item.ma_dh=dh.ma_dh AND (LOCATE(?,item.ten_san_pham)>0 OR LOCATE(?,item.sku)>0)))` : ""}
        ORDER BY dh.ngay_dat DESC, dh.ma_dh DESC
      `,
      [ma_tk, ...(status === "ALL" ? [] : [status]), ...(search ? [search,search,search] : [])]
    );

    res.set("Cache-Control", "no-store").json({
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
    const id = readOrderId(req.params.id);
    const ma_tk = req.user.ma_tk;

    if (!id) {
      return res.status(400).json({
        success: false,
        message: "Mã đơn hàng không hợp lệ.",
      });
    }

    const [orders] = await queryOrderDetail(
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
        WHERE dh.ma_dh = CAST(? AS UNSIGNED)
          AND kh.ma_tk = CAST(? AS UNSIGNED)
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
        LEFT JOIN bien_the_san_pham bt
          ON ct.ma_bien_the = bt.ma_bien_the
        LEFT JOIN mau_sac ms
          ON bt.ma_mau = ms.ma_mau
        LEFT JOIN kich_thuoc ks
          ON bt.ma_size = ks.ma_size
        WHERE ct.ma_dh = CAST(? AS UNSIGNED)
      `,
      [id]
    );

    const banking = orders[0].phuong_thuc === "BANKING" ? await getPaymentRequest(ma_tk, id, false).catch(error => {
      if ([404,503].includes(error.status)) return null;
      throw error;
    }) : null;
    res.set("Cache-Control", "no-store").json({
      success: true,
      data: {
        ...serializeOrderDetail(orders[0]),
        ...await readCustomerTracking(orders[0]),
        ...(orders[0].phuong_thuc === "BANKING" && {
          banking_status: banking?.display_status ?? "PAYMENT_UNAVAILABLE",
          banking_server_time: banking?.server_time ?? null,
          banking_payable_until: banking?.display_status === "PAYABLE" ? banking.expires_at : null,
        }),
        chi_tiet: details,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const cancelMyOrder = async (req,res,next) => {
  const id = readOrderId(req.params.id);
  if (!id || Object.keys(req.body ?? {}).length) return res.status(400).json({success:false,message:"Yêu cầu hủy đơn không hợp lệ."});
  try {
    const data = await cancelCustomerOrder(id,req.user.ma_tk);
    return res.set("Cache-Control","private, no-store").json({success:true,data});
  } catch (error) { return next(error); }
};
