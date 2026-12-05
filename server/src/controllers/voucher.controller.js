import db from "../config/database.js";

/**
 * 1. Lấy danh sách Voucher / Sale đang hoạt động (Public cho khách hàng)
 */
export const getActiveVouchers = async (req, res, next) => {
  try {
    const [rows] = await db.query(
      `
        SELECT
          ma_km,
          ma_km AS ma_voucher,
          ma_code,
          ten_km,
          ten_km AS ten_voucher,
          loai_giam,
          gia_tri_giam,
          don_toi_thieu,
          giam_toi_da,
          so_luong,
          da_su_dung,
          ngay_bat_dau,
          ngay_ket_thuc,
          trang_thai,
          is_flash_sale,
          pham_vi_ap_dung
        FROM khuyen_mai
        WHERE trang_thai = 1
          AND ngay_bat_dau <= NOW()
          AND ngay_ket_thuc >= NOW()
          AND so_luong > da_su_dung
        ORDER BY is_flash_sale DESC, gia_tri_giam DESC
      `
    );

    const now = Date.now();
    const enriched = rows.map((v) => {
      const endTime = new Date(v.ngay_ket_thuc).getTime();
      return {
        ...v,
        remaining_ms: Math.max(0, endTime - now),
      };
    });

    res.json({
      success: true,
      data: enriched,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * 2. Lấy chiến dịch Flash Sale tiêu biểu đang diễn ra kèm thời gian đếm ngược
 */
export const getFeaturedFlashSale = async (req, res, next) => {
  try {
    const [rows] = await db.query(
      `
        SELECT
          ma_km,
          ma_km AS ma_voucher,
          ma_code,
          ten_km,
          ten_km AS ten_voucher,
          loai_giam,
          gia_tri_giam,
          don_toi_thieu,
          giam_toi_da,
          ngay_bat_dau,
          ngay_ket_thuc,
          is_flash_sale
        FROM khuyen_mai
        WHERE trang_thai = 1
          AND is_flash_sale = 1
          AND ngay_ket_thuc >= NOW()
        ORDER BY ngay_bat_dau ASC
        LIMIT 1
      `
    );

    if (rows.length === 0) {
      return res.json({
        success: true,
        data: null,
      });
    }

    const sale = rows[0];
    const now = Date.now();
    const startTime = new Date(sale.ngay_bat_dau).getTime();
    const endTime = new Date(sale.ngay_ket_thuc).getTime();

    const isRunning = now >= startTime && now <= endTime;
    const isUpcoming = now < startTime;

    res.json({
      success: true,
      data: {
        ...sale,
        is_running: isRunning,
        is_upcoming: isUpcoming,
        target_timestamp: isRunning ? endTime : startTime,
        remaining_ms: isRunning
          ? Math.max(0, endTime - now)
          : Math.max(0, startTime - now),
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * 3. Kiểm tra và áp dụng mã giảm giá (áp dụng tại Checkout)
 */
export const applyVoucher = async (req, res, next) => {
  try {
    const { code, tam_tinh, items } = req.body;

    if (!code || typeof code !== "string" || !code.trim()) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng nhập mã giảm giá.",
      });
    }

    const subtotal = Number(tam_tinh);
    if (!Number.isFinite(subtotal) || subtotal <= 0) {
      return res.status(400).json({
        success: false,
        message: "Giá trị đơn hàng không hợp lệ.",
      });
    }

    const cleanCode = code.trim().toUpperCase();

    const [vouchers] = await db.query(
      `SELECT v.*, v.ma_km AS ma_voucher, v.ten_km AS ten_voucher, dm.ten_dm
       FROM khuyen_mai v
       LEFT JOIN danh_muc dm ON v.ma_dm_ap_dung = dm.ma_dm
       WHERE v.ma_code = ? LIMIT 1`,
      [cleanCode]
    );

    if (vouchers.length === 0) {
      return res.status(404).json({
        success: false,
        message: `Mã giảm giá "${cleanCode}" không tồn tại.`,
      });
    }

    const v = vouchers[0];

    if (!v.trang_thai) {
      return res.status(400).json({
        success: false,
        message: `Mã giảm giá "${cleanCode}" đang tạm dừng áp dụng.`,
      });
    }

    const now = new Date();
    if (new Date(v.ngay_bat_dau) > now) {
      return res.status(400).json({
        success: false,
        message: `Chương trình giảm giá chưa bắt đầu (bắt đầu lúc ${new Date(
          v.ngay_bat_dau
        ).toLocaleString("vi-VN")}).`,
      });
    }

    if (new Date(v.ngay_ket_thuc) < now) {
      return res.status(400).json({
        success: false,
        message: `Mã giảm giá "${cleanCode}" đã hết hạn sử dụng.`,
      });
    }

    if (v.da_su_dung >= v.so_luong) {
      return res.status(400).json({
        success: false,
        message: `Mã giảm giá "${cleanCode}" đã hết lượt sử dụng.`,
      });
    }

    const minOrder = Number(v.don_toi_thieu) || 0;
    if (subtotal < minOrder) {
      return res.status(400).json({
        success: false,
        message: `Đơn hàng tối thiểu phải từ ${minOrder.toLocaleString(
          "vi-VN"
        )}đ mới có thể sử dụng mã này.`,
      });
    }

    // Xác định số tiền đủ điều kiện giảm giá (eligible subtotal) theo phạm vi áp dụng (CATEGORY hoặc ALL)
    let eligibleSubtotal = subtotal;

    if (v.pham_vi_ap_dung === "CATEGORY" && v.ma_dm_ap_dung) {
      if (Array.isArray(items) && items.length > 0) {
        // Lấy danh sách ma_bien_the từ items
        const variantIds = items.map((it) => it.ma_bien_the).filter(Boolean);
        if (variantIds.length > 0) {
          const [matchedVariants] = await db.query(
            `SELECT bt.ma_bien_the, bt.gia_rieng, sp.ma_dm, sp.gia, sp.gia_khuyen_mai
             FROM bien_the_san_pham bt
             INNER JOIN san_pham sp ON bt.ma_sp = sp.ma_sp
             WHERE bt.ma_bien_the IN (?)`,
            [variantIds]
          );

          let categoryTotal = 0;
          for (const item of items) {
            const found = matchedVariants.find((m) => m.ma_bien_the === item.ma_bien_the);
            if (found && found.ma_dm === Number(v.ma_dm_ap_dung)) {
              const itemPrice = Number(found.gia_rieng ?? found.gia_khuyen_mai ?? found.gia);
              categoryTotal += itemPrice * (Number(item.so_luong) || 1);
            }
          }

          if (categoryTotal <= 0) {
            return res.status(400).json({
              success: false,
              message: `Mã này chỉ áp dụng cho danh mục "${v.ten_dm || 'đã chỉ định'}". Trong giỏ hàng của bạn không có sản phẩm thuộc danh mục này.`,
            });
          }

          eligibleSubtotal = categoryTotal;
        }
      }
    }

    // Tính toán số tiền được giảm
    let discount = 0;
    const discountVal = Number(v.gia_tri_giam);
    const maxDiscount = Number(v.giam_toi_da) || Infinity;

    if (v.loai_giam === "PERCENT") {
      discount = (eligibleSubtotal * discountVal) / 100;
      if (discount > maxDiscount) {
        discount = maxDiscount;
      }
    } else {
      discount = Math.min(discountVal, eligibleSubtotal);
    }

    discount = Math.round(discount);

    res.json({
      success: true,
      message: `Áp dụng thành công mã giảm giá ${v.ma_code}!`,
      data: {
        ma_km: v.ma_km,
        ma_voucher: v.ma_km,
        ma_code: v.ma_code,
        ten_km: v.ten_km,
        ten_voucher: v.ten_km,
        loai_giam: v.loai_giam,
        gia_tri_giam: discountVal,
        tien_giam: discount,
        pham_vi_ap_dung: v.pham_vi_ap_dung,
        ma_dm_ap_dung: v.ma_dm_ap_dung,
        ten_dm: v.ten_dm,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * 4. Quản lý Admin: Lấy tất cả voucher / chương trình sale
 */
export const getAllVouchersAdmin = async (req, res, next) => {
  try {
    const { keyword = "", status = "ALL" } = req.query;

    let sql = `
      SELECT v.*, v.ma_km AS ma_voucher, v.ten_km AS ten_voucher, dm.ten_dm
      FROM khuyen_mai v
      LEFT JOIN danh_muc dm ON v.ma_dm_ap_dung = dm.ma_dm
      WHERE 1=1
    `;
    const params = [];

    if (keyword.trim()) {
      sql += ` AND (v.ma_code LIKE ? OR v.ten_km LIKE ?)`;
      params.push(`%${keyword.trim()}%`, `%${keyword.trim()}%`);
    }

    const now = new Date();

    if (status === "ACTIVE") {
      sql += ` AND v.trang_thai = 1 AND v.ngay_bat_dau <= NOW() AND v.ngay_ket_thuc >= NOW()`;
    } else if (status === "UPCOMING") {
      sql += ` AND v.trang_thai = 1 AND v.ngay_bat_dau > NOW()`;
    } else if (status === "EXPIRED") {
      sql += ` AND v.ngay_ket_thuc < NOW()`;
    } else if (status === "DISABLED") {
      sql += ` AND v.trang_thai = 0`;
    }

    sql += ` ORDER BY v.ngay_bat_dau DESC`;

    const [rows] = await db.query(sql, params);

    const nowMs = Date.now();
    const enriched = rows.map((v) => {
      const startMs = new Date(v.ngay_bat_dau).getTime();
      const endMs = new Date(v.ngay_ket_thuc).getTime();

      let campaignStatus = "EXPIRED";
      if (!v.trang_thai) {
        campaignStatus = "DISABLED";
      } else if (nowMs < startMs) {
        campaignStatus = "UPCOMING";
      } else if (nowMs >= startMs && nowMs <= endMs) {
        campaignStatus = "ACTIVE";
      }

      return {
        ...v,
        campaign_status: campaignStatus,
        remaining_ms: campaignStatus === "ACTIVE" ? Math.max(0, endMs - nowMs) : 0,
        upcoming_ms: campaignStatus === "UPCOMING" ? Math.max(0, startMs - nowMs) : 0,
      };
    });

    res.json({
      success: true,
      data: enriched,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * 5. Quản lý Admin: Thêm mới mã giảm giá / Sale
 */
export const createVoucher = async (req, res, next) => {
  try {
    const {
      ma_code,
      ten_voucher,
      ten_km,
      loai_giam = "PERCENT",
      gia_tri_giam,
      don_toi_thieu = 0,
      giam_toi_da = null,
      so_luong = 100,
      ngay_bat_dau,
      ngay_ket_thuc,
      is_flash_sale = 0,
      trang_thai = 1,
      pham_vi_ap_dung = "ALL",
      ma_dm_ap_dung = null,
    } = req.body;
    const promoName = ten_km ?? ten_voucher;

    if (!ma_code || !promoName || !gia_tri_giam || !ngay_bat_dau || !ngay_ket_thuc) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng nhập đầy đủ các trường bắt buộc.",
      });
    }

    const cleanCode = ma_code.trim().toUpperCase();

    // Kiểm tra trùng mã
    const [existing] = await db.query(
      `SELECT ma_km FROM khuyen_mai WHERE ma_code = ? LIMIT 1`,
      [cleanCode]
    );

    if (existing.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Mã code "${cleanCode}" đã tồn tại. Vui lòng chọn mã khác.`,
      });
    }

    if (new Date(ngay_ket_thuc) <= new Date(ngay_bat_dau)) {
      return res.status(400).json({
        success: false,
        message: "Thời gian kết thúc phải diễn ra sau thời gian bắt đầu.",
      });
    }

    const [result] = await db.query(
      `
        INSERT INTO khuyen_mai
        (ma_code, ten_km, loai_giam, gia_tri_giam, don_toi_thieu,
         giam_toi_da, so_luong, da_su_dung, ngay_bat_dau, ngay_ket_thuc,
         trang_thai, is_flash_sale, pham_vi_ap_dung, ma_dm_ap_dung)
        VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)
      `,
      [
        cleanCode,
        promoName.trim(),
        loai_giam,
        Number(gia_tri_giam),
        Number(don_toi_thieu) || 0,
        giam_toi_da ? Number(giam_toi_da) : null,
        Number(so_luong) || 100,
        new Date(ngay_bat_dau),
        new Date(ngay_ket_thuc),
        trang_thai ? 1 : 0,
        is_flash_sale ? 1 : 0,
        pham_vi_ap_dung === "CATEGORY" ? "CATEGORY" : "ALL",
        pham_vi_ap_dung === "CATEGORY" && ma_dm_ap_dung ? Number(ma_dm_ap_dung) : null,
      ]
    );

    res.status(201).json({
      success: true,
      message: "Tạo chương trình Sale / Mã giảm giá thành công.",
      data: { ma_km: result.insertId, ma_voucher: result.insertId },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * 6. Quản lý Admin: Cập nhật mã giảm giá
 */
export const updateVoucher = async (req, res, next) => {
  try {
    const { id } = req.params;
    const {
      ma_code,
      ten_voucher,
      ten_km,
      loai_giam,
      gia_tri_giam,
      don_toi_thieu,
      giam_toi_da,
      so_luong,
      ngay_bat_dau,
      ngay_ket_thuc,
      is_flash_sale,
      trang_thai,
      pham_vi_ap_dung = "ALL",
      ma_dm_ap_dung = null,
    } = req.body;
    const promoName = ten_km ?? ten_voucher ?? "";

    const cleanCode = ma_code.trim().toUpperCase();

    // Kiểm tra trùng mã với khuyến mãi khác
    const [existing] = await db.query(
      `SELECT ma_km FROM khuyen_mai WHERE ma_code = ? AND ma_km <> ? LIMIT 1`,
      [cleanCode, id]
    );

    if (existing.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Mã code "${cleanCode}" đã bị trùng với chương trình khác.`,
      });
    }

    await db.query(
      `
        UPDATE khuyen_mai
        SET ma_code = ?,
            ten_km = ?,
            loai_giam = ?,
            gia_tri_giam = ?,
            don_toi_thieu = ?,
            giam_toi_da = ?,
            so_luong = ?,
            ngay_bat_dau = ?,
            ngay_ket_thuc = ?,
            trang_thai = ?,
            is_flash_sale = ?,
            pham_vi_ap_dung = ?,
            ma_dm_ap_dung = ?
        WHERE ma_km = ?
      `,
      [
        cleanCode,
        promoName.trim(),
        loai_giam,
        Number(gia_tri_giam),
        Number(don_toi_thieu) || 0,
        giam_toi_da ? Number(giam_toi_da) : null,
        Number(so_luong) || 100,
        new Date(ngay_bat_dau),
        new Date(ngay_ket_thuc),
        trang_thai ? 1 : 0,
        is_flash_sale ? 1 : 0,
        pham_vi_ap_dung === "CATEGORY" ? "CATEGORY" : "ALL",
        pham_vi_ap_dung === "CATEGORY" && ma_dm_ap_dung ? Number(ma_dm_ap_dung) : null,
        id,
      ]
    );

    res.json({
      success: true,
      message: "Cập nhật chương trình Sale thành công.",
    });
  } catch (error) {
    next(error);
  }
};

/**
 * 7. Quản lý Admin: Bật/Tắt trạng thái nhanh
 */
export const toggleVoucherStatus = async (req, res, next) => {
  try {
    const { id } = req.params;

    const [rows] = await db.query(
      `SELECT trang_thai FROM khuyen_mai WHERE ma_km = ?`,
      [id]
    );

    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy chương trình khuyến mãi.",
      });
    }

    const newStatus = rows[0].trang_thai === 1 ? 0 : 1;

    await db.query(
      `UPDATE khuyen_mai SET trang_thai = ? WHERE ma_km = ?`,
      [newStatus, id]
    );

    res.json({
      success: true,
      message: newStatus ? "Đã kích hoạt chương trình Sale." : "Đã tạm dừng chương trình Sale.",
      data: { trang_thai: newStatus },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * 8. Quản lý Admin: Xóa voucher
 */
export const deleteVoucher = async (req, res, next) => {
  try {
    const { id } = req.params;

    await db.query(`DELETE FROM khuyen_mai WHERE ma_km = ?`, [id]);

    res.json({
      success: true,
      message: "Đã xóa chương trình Sale thành công.",
    });
  } catch (error) {
    next(error);
  }
};
