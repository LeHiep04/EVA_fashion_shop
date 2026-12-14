/**
 * [File]: category.controller.js
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module category.controller.js trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: getCategories, keyword, createCategory, updateCategory, deleteCategory, activeCount
 */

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
        ORDER BY dm.ma_dm ASC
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

// Xóa vĩnh viễn danh mục (chặn nếu vẫn còn sản phẩm đang hiển thị thuộc danh mục đó)
export async function deleteCategory(req, res) {
  let connection;
  let transactionStarted = false;

  try {
    const id = Number(req.params.id);

    if (!Number.isSafeInteger(id) || id <= 0) {
      return res.status(400).json({
        success: false,
        message: "Mã danh mục không hợp lệ.",
      });
    }

    connection = await db.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    const [existing] = await connection.query(
      `SELECT ma_dm, ten_dm FROM danh_muc WHERE ma_dm = ?`,
      [id]
    );

    if (!existing.length) {
      await connection.rollback();
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy danh mục.",
      });
    }

    const [activeProductRows] = await connection.query(
      `SELECT COUNT(*) AS total
       FROM san_pham
       WHERE ma_dm = ? AND trang_thai <> 'HIDDEN'`,
      [id]
    );

    const activeCount = Number(activeProductRows[0]?.total || 0);
    if (activeCount > 0) {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: `Không thể xóa danh mục "${existing[0].ten_dm}" vì vẫn còn ${activeCount} sản phẩm đang thuộc danh mục này. Vui lòng xóa hoặc chuyển sản phẩm sang danh mục khác trước.`,
      });
    }

    // Nếu còn sản phẩm lịch sử (HIDDEN) dính khóa ngoại ma_dm, tự chuyển sang danh mục còn lại trước khi xóa
    const [hiddenProductRows] = await connection.query(
      `SELECT COUNT(*) AS total
       FROM san_pham
       WHERE ma_dm = ? AND trang_thai = 'HIDDEN'`,
      [id]
    );

    if (Number(hiddenProductRows[0]?.total || 0) > 0) {
      const [fallbackCats] = await connection.query(
        `SELECT ma_dm FROM danh_muc WHERE ma_dm <> ? ORDER BY ma_dm ASC LIMIT 1`,
        [id]
      );

      if (!fallbackCats.length) {
        await connection.rollback();
        return res.status(400).json({
          success: false,
          message: "Không thể xóa danh mục cuối cùng khi vẫn còn dữ liệu đơn hàng cũ liên kết.",
        });
      }

      await connection.query(
        `UPDATE san_pham SET ma_dm = ? WHERE ma_dm = ? AND trang_thai = 'HIDDEN'`,
        [fallbackCats[0].ma_dm, id]
      );
    }

    await connection.query(`DELETE FROM danh_muc WHERE ma_dm = ?`, [id]);
    await connection.commit();

    return res.json({
      success: true,
      message: `Đã xóa vĩnh viễn danh mục "${existing[0].ten_dm}".`,
    });
  } catch (error) {
    if (connection && transactionStarted) {
      await connection.rollback();
    }
    console.error("Delete category error:", error);

    return res.status(500).json({
      success: false,
      message: "Không thể xóa danh mục.",
    });
  } finally {
    connection?.release();
  }
}
