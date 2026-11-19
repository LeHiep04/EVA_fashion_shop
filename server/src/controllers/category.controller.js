
import db from "../config/database.js";

// Lấy danh sách danh mục
export async function getCategories(req, res) {
  try {
    const keyword = req.query.keyword?.trim() || "";

    const [categories] = await db.query(
      `
        SELECT
          dm.ma_dm,
          dm.ten_dm,
          dm.mo_ta,
          dm.trang_thai,
          COUNT(sp.ma_sp) AS so_san_pham
        FROM danh_muc dm
        LEFT JOIN san_pham sp ON sp.ma_dm = dm.ma_dm
        WHERE dm.ten_dm LIKE ?
        GROUP BY
          dm.ma_dm,
          dm.ten_dm,
          dm.mo_ta,
          dm.trang_thai
        ORDER BY dm.ma_dm DESC
      `,
      [`%${keyword}%`]
    );

    res.json({
      success: true,
      data: categories,
    });
  } catch (error) {
    console.error("Get categories error:", error);

    res.status(500).json({
      success: false,
      message: "Không thể lấy danh sách danh mục.",
    });
  }
}

// Thêm danh mục
export async function createCategory(req, res) {
  try {
    const { ten_dm, mo_ta } = req.body;

    if (!ten_dm?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng nhập tên danh mục.",
      });
    }

    const [result] = await db.query(
      `
        INSERT INTO danh_muc (ten_dm, mo_ta)
        VALUES (?, ?)
      `,
      [ten_dm.trim(), mo_ta?.trim() || null]
    );

    res.status(201).json({
      success: true,
      message: "Thêm danh mục thành công.",
      data: {
        ma_dm: result.insertId,
        ten_dm: ten_dm.trim(),
        mo_ta: mo_ta?.trim() || null,
        trang_thai: 1,
      },
    });
  } catch (error) {
    console.error("Create category error:", error);

    res.status(error.code === "ER_DUP_ENTRY" ? 409 : 500).json({
      success: false,
      message:
        error.code === "ER_DUP_ENTRY"
          ? "Tên danh mục đã tồn tại."
          : "Không thể thêm danh mục.",
    });
  }
}

// Cập nhật danh mục
export async function updateCategory(req, res) {
  try {
    const { id } = req.params;
    const { ten_dm, mo_ta } = req.body;

    if (!ten_dm?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng nhập tên danh mục.",
      });
    }

    const [result] = await db.query(
      `
        UPDATE danh_muc
        SET ten_dm = ?, mo_ta = ?
        WHERE ma_dm = ?
      `,
      [ten_dm.trim(), mo_ta?.trim() || null, id]
    );

    if (result.affectedRows === 0) {
      const [existing] = await db.query(
        `SELECT ma_dm FROM danh_muc WHERE ma_dm = ?`,
        [id]
      );

      if (!existing.length) {
        return res.status(404).json({
          success: false,
          message: "Không tìm thấy danh mục.",
        });
      }
    }

    res.json({
      success: true,
      message: "Cập nhật danh mục thành công.",
    });
  } catch (error) {
    console.error("Update category error:", error);

    res.status(error.code === "ER_DUP_ENTRY" ? 409 : 500).json({
      success: false,
      message:
        error.code === "ER_DUP_ENTRY"
          ? "Tên danh mục đã tồn tại."
          : "Không thể cập nhật danh mục.",
    });
  }
}

// Ẩn danh mục
export async function hideCategory(req, res) {
  try {
    const { id } = req.params;

    const [result] = await db.query(
      `
        UPDATE danh_muc
        SET trang_thai = 0
        WHERE ma_dm = ? AND trang_thai = 1
      `,
      [id]
    );

    if (!result.affectedRows) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy danh mục đang hoạt động.",
      });
    }

    res.json({
      success: true,
      message: "Ẩn danh mục thành công.",
    });
  } catch (error) {
    console.error("Hide category error:", error);

    res.status(500).json({
      success: false,
      message: "Không thể ẩn danh mục.",
    });
  }
}

// Khôi phục danh mục
export async function restoreCategory(req, res) {
  try {
    const { id } = req.params;

    const [result] = await db.query(
      `
        UPDATE danh_muc
        SET trang_thai = 1
        WHERE ma_dm = ? AND trang_thai = 0
      `,
      [id]
    );

    if (!result.affectedRows) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy danh mục đã ẩn.",
      });
    }

    res.json({
      success: true,
      message: "Khôi phục danh mục thành công.",
    });
  } catch (error) {
    console.error("Restore category error:", error);

    res.status(500).json({
      success: false,
      message: "Không thể khôi phục danh mục.",
    });
  }
}
