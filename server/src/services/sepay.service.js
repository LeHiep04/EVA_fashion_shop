/**
 * [File]: sepay.service.js
 * [Khu vực]: Backend Service SePay
 * [Mô tả]: Tạo VietQR SePay, xác thực Webhook Apikey, chống trùng sepay_tx_id và cập nhật PAID
 * [Hàm / Thành phần chính]: ensureSepayLogTable, getSepayConfig, bankCode, accountNumber, accountName, prefix, webhookApiKey, buildSepayPaymentInfo
 */
import db from "../config/database.js";

let sepayTableReady = false;

async function ensureSepayLogTable() {
  if (sepayTableReady) return;

  await db.query(`
    CREATE TABLE IF NOT EXISTS sepay_transactions (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      sepay_tx_id VARCHAR(100) NOT NULL UNIQUE,
      ma_dh BIGINT UNSIGNED NULL,
      gateway VARCHAR(100) NULL,
      transaction_date VARCHAR(60) NULL,
      account_number VARCHAR(60) NULL,
      reference_code VARCHAR(150) NULL,
      transfer_type VARCHAR(20) NULL,
      transfer_amount DECIMAL(15,2) NOT NULL DEFAULT 0,
      content TEXT NULL,
      raw_payload JSON NULL,
      ngay_tao DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  sepayTableReady = true;
}

export function getSepayConfig() {
  const bankCode = (process.env.SEPAY_BANK_CODE || "MBBank").trim();
  const accountNumber = (process.env.SEPAY_ACCOUNT_NUMBER || "").trim();
  const accountName = (process.env.SEPAY_ACCOUNT_NAME || "EVA FASHION SHOP").trim();
  const prefix = (process.env.SEPAY_PREFIX || "EVA").trim().toUpperCase();
  const webhookApiKey = (process.env.SEPAY_WEBHOOK_API_KEY || "").trim();

  return {
    configured: Boolean(bankCode && accountNumber),
    bankCode,
    accountNumber,
    accountName,
    prefix,
    webhookApiKey,
  };
}

/**
 * Tạo thông tin chuyển khoản và URL mã VietQR từ SePay cho 1 đơn hàng
 */
export function buildSepayPaymentInfo({ ma_dh, so_tien }) {
  const config = getSepayConfig();
  const amount = Math.max(0, Math.round(Number(so_tien) || 0));
  const transferContent = `${config.prefix}${ma_dh}`;

  const qrUrl = config.configured
    ? `https://qr.sepay.vn/img?acc=${encodeURIComponent(config.accountNumber)}&bank=${encodeURIComponent(
        config.bankCode
      )}&amount=${amount}&des=${encodeURIComponent(transferContent)}&template=compact`
    : "";

  return {
    configured: config.configured,
    bankCode: config.bankCode,
    accountNumber: config.accountNumber,
    accountName: config.accountName,
    amount,
    transferContent,
    qrUrl,
  };
}

/**
 * Trích xuất mã đơn hàng từ nội dung chuyển khoản (ví dụ: "EVA125" hoặc "EVA 125")
 */
function extractOrderIdFromContent(text, prefix) {
  if (!text) return null;
  const escapedPrefix = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`${escapedPrefix}[\\s\\-_]*(\\d+)`, "i");
  const match = String(text).match(regex);
  if (!match) return null;
  const orderId = Number(match[1]);
  return Number.isSafeInteger(orderId) && orderId > 0 ? orderId : null;
}

/**
 * Xác thực Header Authorization của SePay Webhook
 * SePay gửi dạng: "Authorization: Apikey <SEPAY_WEBHOOK_API_KEY>"
 */
export function verifySepayWebhookAuth(authHeader) {
  const { webhookApiKey } = getSepayConfig();
  // Nếu admin chưa cài SEPAY_WEBHOOK_API_KEY, chỉ cho phép nếu ở môi trường dev
  if (!webhookApiKey) {
    return process.env.NODE_ENV !== "production";
  }

  if (!authHeader || typeof authHeader !== "string") {
    return false;
  }

  const trimmed = authHeader.trim();
  if (trimmed === `Apikey ${webhookApiKey}` || trimmed === `Bearer ${webhookApiKey}`) {
    return true;
  }

  return false;
}

/**
 * Xử lý Webhook từ SePay khi có tiền chuyển vào tài khoản
 */
export async function processSepayWebhook(payload) {
  await ensureSepayLogTable();

  const {
    id,
    gateway,
    transactionDate,
    accountNumber,
    code,
    content,
    transferType,
    transferAmount,
    referenceCode,
  } = payload || {};

  // Chỉ xử lý giao dịch tiền vào
  if (String(transferType || "").toLowerCase() !== "in") {
    return {
      success: true,
      ignored: true,
      message: "Bỏ qua giao dịch không phải tiền vào.",
    };
  }

  const config = getSepayConfig();
  const txId = String(id || referenceCode || `sepay_${Date.now()}`);
  const amount = Number(transferAmount || 0);

  // Chống xử lý trùng lặp giao dịch khi SePay retry webhook
  const [existingTx] = await db.query(
    "SELECT id FROM sepay_transactions WHERE sepay_tx_id = ? LIMIT 1",
    [txId]
  );

  if (existingTx.length > 0) {
    return {
      success: true,
      duplicate: true,
      message: "Giao dịch đã được xử lý trước đó.",
    };
  }

  const ma_dh =
    extractOrderIdFromContent(code, config.prefix) ||
    extractOrderIdFromContent(content, config.prefix);

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    await connection.query(
      `
        INSERT INTO sepay_transactions
          (sepay_tx_id, ma_dh, gateway, transaction_date, account_number,
           reference_code, transfer_type, transfer_amount, content, raw_payload)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        txId,
        ma_dh,
        gateway || null,
        transactionDate || null,
        accountNumber || null,
        referenceCode || null,
        transferType || "in",
        amount,
        content || code || null,
        JSON.stringify(payload || {}),
      ]
    );

    if (!ma_dh) {
      await connection.commit();
      return {
        success: true,
        matched: false,
        message: "Đã ghi nhận giao dịch nhưng không tìm thấy mã đơn hàng trong nội dung.",
      };
    }

    const [payments] = await connection.query(
      `
        SELECT tt.ma_thanh_toan, tt.ma_dh, tt.so_tien, tt.trang_thai, dh.trang_thai AS trang_thai_dh
        FROM thanh_toan tt
        INNER JOIN don_hang dh ON tt.ma_dh = dh.ma_dh
        WHERE tt.ma_dh = ?
        FOR UPDATE
      `,
      [ma_dh]
    );

    if (!payments.length) {
      await connection.commit();
      return {
        success: true,
        matched: false,
        message: `Không tìm thấy đơn hàng #${ma_dh}.`,
      };
    }

    const payment = payments[0];

    if (payment.trang_thai === "PAID") {
      await connection.commit();
      return {
        success: true,
        alreadyPaid: true,
        ma_dh,
        message: `Đơn hàng #${ma_dh} đã được thanh toán trước đó.`,
      };
    }

    const expectedAmount = Math.round(Number(payment.so_tien || 0));
    if (amount < expectedAmount) {
      await connection.commit();
      return {
        success: true,
        matched: true,
        underpaid: true,
        ma_dh,
        message: `Số tiền chuyển (${amount}) nhỏ hơn tổng đơn hàng #${ma_dh} (${expectedAmount}).`,
      };
    }

    const transactionRef = String(referenceCode || `SEPAY-${txId}`).slice(0, 150);

    // Chuyển thanh toán sang PAID và tự động xác nhận đơn (CONFIRMED) nếu tiền đủ & đơn chưa hủy
    const [updateResult] = await connection.query(
      `
        UPDATE thanh_toan tt
        JOIN don_hang dh ON dh.ma_dh = tt.ma_dh
        SET tt.trang_thai = 'PAID',
            tt.ma_giao_dich = ?,
            tt.thoi_gian = NOW(),
            dh.trang_thai = CASE WHEN dh.trang_thai = 'PENDING' THEN 'CONFIRMED' ELSE dh.trang_thai END
        WHERE tt.ma_dh = ?
          AND tt.phuong_thuc = 'BANKING'
          AND tt.trang_thai = 'PENDING'
          AND dh.trang_thai <> 'CANCELLED'
      `,
      [transactionRef, ma_dh]
    );

    if (updateResult.affectedRows === 0) {
      await connection.query(
        `
          UPDATE don_hang
          SET ghi_chu = TRIM(CONCAT(COALESCE(ghi_chu, ''), '\n[Cần hoàn tiền thanh toán online - GD: ', ?, ']'))
          WHERE ma_dh = ?
            AND trang_thai = 'CANCELLED'
        `,
        [transactionRef, ma_dh]
      );
      await connection.commit();
      return {
        success: true,
        matched: true,
        paid: false,
        cancelledOrder: true,
        ma_dh,
        ma_giao_dich: transactionRef,
        message: `Đơn hàng #${ma_dh} đã hủy trước đó; đã ghi nhận giao dịch cần hoàn tiền.`,
      };
    }

    // Tự động xác nhận đơn hàng nếu đang ở trạng thái PENDING
    if (payment.trang_thai_dh === "PENDING") {
      await connection.query(
        `
          UPDATE don_hang
          SET trang_thai = 'CONFIRMED'
          WHERE ma_dh = ?
        `,
        [ma_dh]
      );
    }

    await connection.commit();

    return {
      success: true,
      matched: true,
      paid: true,
      ma_dh,
      ma_giao_dich: transactionRef,
      message: `Xác nhận thanh toán thành công cho đơn hàng #${ma_dh}.`,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

/**
 * Lấy trạng thái thanh toán của đơn hàng (dùng cho polling trên trang VietQR)
 */
export async function getOrderPaymentStatus(ma_dh, user) {
  const orderId = Number(ma_dh);
  if (!Number.isSafeInteger(orderId) || orderId <= 0) {
    const err = new Error("Mã đơn hàng không hợp lệ.");
    err.status = 400;
    throw err;
  }

  const [rows] = await db.query(
    `
      SELECT
        dh.ma_dh,
        dh.tong_tien,
        dh.tam_tinh,
        dh.phi_van_chuyen,
        dh.tien_giam,
        dh.trang_thai AS trang_thai_don_hang,
        dh.ma_van_don,
        dh.ngay_giao_du_kien,
        kh.ma_tk,
        tt.phuong_thuc,
        tt.so_tien,
        tt.trang_thai AS trang_thai_thanh_toan,
        tt.ma_giao_dich,
        tt.thoi_gian
      FROM don_hang dh
      INNER JOIN khach_hang kh ON dh.ma_kh = kh.ma_kh
      LEFT JOIN thanh_toan tt ON dh.ma_dh = tt.ma_dh
      WHERE dh.ma_dh = ?
      LIMIT 1
    `,
    [orderId]
  );

  if (!rows.length) {
    const err = new Error("Không tìm thấy đơn hàng.");
    err.status = 404;
    throw err;
  }

  const row = rows[0];
  const isOwner = Number(row.ma_tk) === Number(user.ma_tk);
  const isAdmin = user.vai_tro === "ADMIN";

  if (!isOwner && !isAdmin) {
    const err = new Error("Bạn không có quyền xem thông tin thanh toán của đơn hàng này.");
    err.status = 403;
    throw err;
  }

  const sepay =
    row.phuong_thuc === "BANKING"
      ? buildSepayPaymentInfo({ ma_dh: row.ma_dh, so_tien: row.so_tien ?? row.tong_tien })
      : null;

  return {
    ma_dh: row.ma_dh,
    tong_tien: Number(row.tong_tien),
    tam_tinh: Number(row.tam_tinh),
    phi_van_chuyen: Number(row.phi_van_chuyen),
    tien_giam: Number(row.tien_giam),
    trang_thai: row.trang_thai_don_hang,
    ma_van_don: row.ma_van_don,
    ngay_giao_du_kien: row.ngay_giao_du_kien,
    phuong_thuc: row.phuong_thuc || "COD",
    trang_thai_thanh_toan: row.trang_thai_thanh_toan || "PENDING",
    ma_giao_dich: row.ma_giao_dich,
    thoi_gian_thanh_toan: row.thoi_gian,
    sepay,
  };
}
