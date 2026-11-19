
import { useEffect, useMemo, useState } from "react";
import {
  Search,
  Plus,
  Trash2,
  RefreshCw,
  Tags,
  RotateCcw,
  Pencil,
} from "lucide-react";

import {
  getCategories,
  createCategory,
  updateCategory,
  hideCategory,
  restoreCategory,
} from "../../services/categoryService";
import "../styles/category.css";
import type { Category } from "../../types/category";

function AdminCategories() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [keyword, setKeyword] = useState("");
  const [status, setStatus] = useState("ALL");

  const [showForm, setShowForm] = useState(false);
  const [categoryName, setCategoryName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [editingCategory, setEditingCategory] =
  useState<Category | null>(null);
  const loadCategories = async () => {
    try {
        setLoading(true);
        setError("");

        const data = await getCategories();
        setCategories(data);
    } catch (err) {
        console.error("Load categories error:", err);
        setError("Không thể tải danh sách danh mục.");
    } finally {
        setLoading(false);
    }
    };
    useEffect(() => {
    let isMounted = true;

    const fetchCategories = async () => {
        try {
        const data = await getCategories();

        if (isMounted) {
            setCategories(data);
            setError("");
        }
        } catch (err) {
        console.error("Load categories error:", err);

        if (isMounted) {
            setError("Không thể tải danh sách danh mục.");
        }
        } finally {
        if (isMounted) {
            setLoading(false);
        }
        }
    };

    void fetchCategories();

    return () => {
        isMounted = false;
    };
    }, []);

  const handleRefresh = async () => {
    setKeyword("");
    setStatus("ALL");
    await loadCategories();
  };

  const filteredCategories = useMemo(() => {
    return categories.filter((category) => {
      const matchesKeyword = category.ten_dm
        .toLowerCase()
        .includes(keyword.trim().toLowerCase());

      const matchesStatus =
        status === "ALL" ||
        (status === "ACTIVE" && category.trang_thai === 1) ||
        (status === "HIDDEN" && category.trang_thai === 0);

      return matchesKeyword && matchesStatus;
    });
  }, [categories, keyword, status]);

  const handleSubmit = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();

    if (!categoryName.trim()) {
      alert("Vui lòng nhập tên danh mục.");
      return;
    }

    const payload = {
      ten_dm: categoryName.trim(),
      mo_ta: description.trim() || null,
    };

    try {
      setSaving(true);

      if (editingCategory) {
        await updateCategory(editingCategory.ma_dm, payload);
        alert("Cập nhật danh mục thành công.");
      } else {
        await createCategory(payload);
        alert("Thêm danh mục thành công.");
      }

      setShowForm(false);
      setEditingCategory(null);
      setCategoryName("");
      setDescription("");

      await loadCategories();
    } catch (err) {
      alert(
        err instanceof Error
          ? err.message
          : "Không thể lưu danh mục."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleHide = async (category: Category) => {
    if (!window.confirm(`Bạn có chắc muốn ẩn "${category.ten_dm}"?`)) {
      return;
    }

    try {
      await hideCategory(category.ma_dm);
      alert("Đã ẩn danh mục thành công.");
      await loadCategories();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Không thể ẩn danh mục.");
    }
  };

  const handleRestore = async (category: Category) => {
    if (!window.confirm(`Khôi phục "${category.ten_dm}"?`)) {
      return;
    }

    try {
      await restoreCategory(category.ma_dm);
      alert("Khôi phục danh mục thành công.");
      await loadCategories();
    } catch (err) {
      alert(
        err instanceof Error
          ? err.message
          : "Không thể khôi phục danh mục."
      );
    }
  };
  const openCreateForm = () => {
    setEditingCategory(null);
    setCategoryName("");
    setDescription("");
    setShowForm(true);
  };

  const openEditForm = (category: Category) => {
    setEditingCategory(category);
    setCategoryName(category.ten_dm);
    setDescription(category.mo_ta || "");
    setShowForm(true);
  };

  const closeForm = () => {
    if (saving) return;

    setShowForm(false);
    setEditingCategory(null);
    setCategoryName("");
    setDescription("");
  };
  return (
    <div className="admin-categories">
      <div className="admin-page-heading">
        <div>
          <span className="admin-eyebrow">EVA MANAGEMENT</span>
          <h1>Danh mục</h1>
          <p>Quản lý các danh mục sản phẩm của cửa hàng EVA.</p>
        </div>

        <button
          type="button"
          className="admin-primary-button"
          onClick={openCreateForm}
        >
          <Plus size={17} />
          Thêm danh mục
        </button>
      </div>

      <div className="admin-product-toolbar">
        <div className="admin-product-search">
          <Search size={18} />
          <input
            type="text"
            placeholder="Tìm theo tên danh mục..."
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
          />
        </div>

        <select
          className="admin-product-filter"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
        >
          <option value="ALL">Tất cả trạng thái</option>
          <option value="ACTIVE">Đang hoạt động</option>
          <option value="HIDDEN">Đã ẩn</option>
        </select>

        <button
          type="button"
          className="admin-secondary-button"
          onClick={() => void handleRefresh()}
          disabled={loading}
        >
          <RefreshCw size={16} />
          Làm mới
        </button>
      </div>

      <div className="admin-product-summary">
        <span>
          Có <strong>{filteredCategories.length}</strong> danh mục
        </span>
        <span>Tổng cộng: {categories.length} danh mục</span>
      </div>

      <div className="admin-table-wrapper">
        {loading ? (
          <div className="admin-table-message">
            Đang tải danh sách danh mục...
          </div>
        ) : error ? (
          <div className="admin-table-message admin-table-error">
            {error}
            <button type="button" onClick={() => void loadCategories()}>
              Thử lại
            </button>
          </div>
        ) : filteredCategories.length === 0 ? (
          <div className="admin-table-message">
            <Tags size={30} />
            <strong>Không tìm thấy danh mục</strong>
            <span>Thử thay đổi từ khóa hoặc trạng thái lọc.</span>
          </div>
        ) : (
          <table className="admin-product-table">
            <thead>
              <tr>
                <th>MÃ DANH MỤC</th>
                <th>TÊN DANH MỤC</th>
                <th>MÔ TẢ</th>
                <th>SẢN PHẨM</th>
                <th>TRẠNG THÁI</th>
                <th>THAO TÁC</th>
              </tr>
            </thead>

            <tbody>
              {filteredCategories.map((category) => (
                <tr key={category.ma_dm}>
                  <td>DM{String(category.ma_dm).padStart(3, "0")}</td>

                  <td>
                    <strong>{category.ten_dm}</strong>
                  </td>

                  <td>{category.mo_ta || "Chưa có mô tả"}</td>

                  <td>{category.so_san_pham ?? 0}</td>

                  <td>
                    <span
                      className={`admin-category-status ${
                        category.trang_thai === 1
                          ? "active"
                          : "hidden"
                      }`}
                    >
                      {category.trang_thai === 1
                        ? "Đang hoạt động"
                        : "Đã ẩn"}
                    </span>
                  </td>

                  <td>
                    <div className="admin-product-actions">
                      <button
                        type="button"
                        title="Sửa danh mục"
                        aria-label="Sửa danh mục"
                        onClick={() => openEditForm(category)}
                      >
                        <Pencil size={16} />
                      </button>

                      {category.trang_thai === 0 ? (
                        <button
                          type="button"
                          title="Khôi phục danh mục"
                          aria-label="Khôi phục danh mục"
                          onClick={() => void handleRestore(category)}
                        >
                          <RotateCcw size={16} />
                        </button>
                      ) : (
                        <button
                          type="button"
                          title="Ẩn danh mục"
                          aria-label="Ẩn danh mục"
                          className="delete"
                          onClick={() => void handleHide(category)}
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {showForm && (
        <div
          className="category-modal-overlay"
          onClick={closeForm}
        >
          <form
            className="category-modal"
            onSubmit={handleSubmit}
            onClick={(event) => event.stopPropagation()}
          >
            <h2>
              {editingCategory ? "Sửa danh mục" : "Thêm danh mục"}
            </h2>

            <label htmlFor="category-name">Tên danh mục</label>
            <input
              id="category-name"
              value={categoryName}
              onChange={(event) => setCategoryName(event.target.value)}
              placeholder="Nhập tên danh mục..."
              maxLength={100}
              required
            />

            <label htmlFor="category-description">Mô tả</label>
            <textarea
              id="category-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Nhập mô tả danh mục..."
              maxLength={255}
              rows={4}
            />

            <div className="category-modal-actions">
              <button
                type="button"
                className="admin-secondary-button"
                onClick={closeForm}
                disabled={saving}
              >
                Đóng
              </button>

              <button
                type="submit"
                className="admin-primary-button"
                disabled={saving}
              >
                {saving
                  ? "Đang lưu..."
                  : editingCategory
                    ? "Lưu thay đổi"
                    : "Thêm danh mục"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default AdminCategories;
