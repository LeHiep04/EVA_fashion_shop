export const bankingSettlementJoin = `LEFT JOIN giao_dich_sepay g ON g.ma_yeu_cau_da_ap = y.ma_yeu_cau`;
export const bankingSettlementProof = `COALESCE(tt.trang_thai = 'PAID' AND y.trang_thai = 'SETTLED'
  AND y.tien_vnd = tt.so_tien AND y.tien_vnd = dh.tong_tien
  AND g.tien_vnd = y.tien_vnd
  AND g.provider = y.provider AND g.ma_merchant = y.ma_merchant
  AND g.moi_truong = y.moi_truong AND g.pham_vi_nhan = y.pham_vi_nhan
  AND g.ma_chuyen_khoan = y.ma_chuyen_khoan
  AND g.nguon = 'WEBHOOK' AND g.chieu = 'IN'
  AND tt.thoi_gian = g.giao_dich_luc
  AND g.giao_dich_luc >= y.tao_luc
  AND g.giao_dich_luc + INTERVAL 1 SECOND <= y.het_han_luc
  AND CAST(tt.ma_giao_dich AS BINARY) = CONCAT('SEPAY-', y.moi_truong, '-', CAST(g.ma_giao_dich_sepay AS CHAR)), 0)`;

// Fulfillment callers hold the order and payment locks at READ COMMITTED.
// Cancellation and webhook settlement share that parent lock. Receipts are
// immutable evidence, apart from retry/conflict metadata.
export async function getBankingLifecycle(connection, orderId) {
  try {
    const [[row]] = await connection.execute(`
      SELECT
        DATE_FORMAT(y.het_han_luc, '%Y-%m-%dT%H:%i:%s.%fZ') AS expires_at,
        ${bankingSettlementProof} AS verified,
        EXISTS (SELECT 1 FROM giao_dich_sepay r WHERE r.ma_yeu_cau = y.ma_yeu_cau
          AND (r.ket_qua = 'REVIEW' OR r.xung_dot_cuoi_luc IS NOT NULL)) AS has_review,
        COALESCE(dh.trang_thai = 'PENDING' AND tt.trang_thai = 'PENDING' AND y.trang_thai = 'OPEN'
          AND y.tien_vnd = tt.so_tien AND y.tien_vnd = dh.tong_tien, 0) AS open_order,
        dh.da_ghi_nhan_kho_va_luot = 1 AND g.ma_giao_dich_sepay IS NULL
          AND NOT EXISTS (SELECT 1 FROM giao_dich_sepay r WHERE r.ma_yeu_cau = y.ma_yeu_cau
            AND r.ket_qua = 'REVIEW' AND r.chieu = 'IN') AS cancellable
      FROM don_hang dh
      JOIN thanh_toan tt ON tt.ma_dh = dh.ma_dh
      LEFT JOIN yeu_cau_thanh_toan y ON y.ma_thanh_toan = tt.ma_thanh_toan
      ${bankingSettlementJoin}
      WHERE dh.ma_dh = CAST(? AS UNSIGNED) AND tt.phuong_thuc = 'BANKING'`,
    [orderId]);
    return {
      verified: Boolean(row?.verified),
      expires_at: row?.expires_at ?? null,
      has_review: Boolean(row?.has_review),
      cancellable: Boolean(row?.open_order && row?.cancellable),
    };
  } catch (error) {
    if (["ER_NO_SUCH_TABLE", "ER_BAD_FIELD_ERROR"].includes(error.code)) return null;
    throw error;
  }
}
