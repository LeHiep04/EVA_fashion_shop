/**
 * [File]: AdminClothingRack.tsx
 * [Khu vực]: Admin Page
 * [Mô tả]: Trang quản lý Giá treo đồ trang chủ (liên kết SP, 2 góc ảnh, sắp xếp thứ tự)
 * [Hàm / Thành phần chính]: AdminClothingRack, loadData, resetModal, openCreateModal, openEditModal, handleProductChange, found, handleMove
 */
import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import {
  createClothingRackItem,
  deleteClothingRackItem,
  getAdminClothingRack,
  reorderClothingRackItems,
  toggleClothingRackItem,
  updateClothingRackItem,
  type ClothingRackItem,
} from "../../services/clothingRackService";
import { getAdminProducts } from "../../services/productService";
import type { Product } from "../../types/product";
import "../styles/clothing-rack-admin.css";

function AdminClothingRack() {
  const [items, setItems] = useState<ClothingRackItem[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusMessage, setStatusMessage] = useState<{
    type: "info" | "error";
    text: string;
  } | null>(null);

  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [editingItem, setEditingItem] = useState<ClothingRackItem | null>(null);
  const [saving, setSaving] = useState(false);

  const [maSp, setMaSp] = useState<string>("");
  const [tenHienThi, setTenHienThi] = useState("");
  const [nhanHienThi, setNhanHienThi] = useState("");
  const [anhTruocUrl, setAnhTruocUrl] = useState("");
  const [anhNghiengUrl, setAnhNghiengUrl] = useState("");
  const [frontFile, setFrontFile] = useState<File | null>(null);
  const [sideFile, setSideFile] = useState<File | null>(null);
  const [frontPreview, setFrontPreview] = useState("");
  const [sidePreview, setSidePreview] = useState("");
  const [trangThai, setTrangThai] = useState<number>(1);

  const loadData = async () => {
    try {
      setLoading(true);
      const [rackData, productData] = await Promise.all([
        getAdminClothingRack(),
        getAdminProducts().catch(() => [] as Product[]),
      ]);
      setItems(rackData);
      setProducts(productData);
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Không thể tải danh sách Clothing Rack.",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let mounted = true;
    Promise.all([
      getAdminClothingRack(),
      getAdminProducts().catch(() => [] as Product[]),
    ])
      .then(([rackData, productData]) => {
        if (mounted) {
          setItems(rackData);
          setProducts(productData);
        }
      })
      .catch((err) => {
        if (mounted) {
          setStatusMessage({
            type: "error",
            text:
              err instanceof Error
                ? err.message
                : "Không thể tải danh sách Clothing Rack.",
          });
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const resetModal = () => {
    setEditingItem(null);
    setMaSp("");
    setTenHienThi("");
    setNhanHienThi("");
    setAnhTruocUrl("");
    setAnhNghiengUrl("");
    setFrontFile(null);
    setSideFile(null);
    setFrontPreview("");
    setSidePreview("");
    setTrangThai(1);
  };

  const openCreateModal = () => {
    resetModal();
    setShowModal(true);
  };

  const openEditModal = (item: ClothingRackItem) => {
    setEditingItem(item);
    setMaSp(item.ma_sp ? String(item.ma_sp) : "");
    setTenHienThi(item.ten_hien_thi);
    setNhanHienThi(item.nhan_hien_thi || "");
    setAnhTruocUrl(item.anh_truoc);
    setAnhNghiengUrl(item.anh_nghieng);
    setFrontFile(null);
    setSideFile(null);
    setFrontPreview(item.anh_truoc);
    setSidePreview(item.anh_nghieng);
    setTrangThai(item.trang_thai);
    setShowModal(true);
  };

  const handleProductChange = (selectedId: string) => {
    setMaSp(selectedId);
    if (!tenHienThi.trim() && selectedId) {
      const found = products.find((p) => String(p.ma_sp) === selectedId);
      if (found) {
        setTenHienThi(found.ten_sp);
      }
    }
  };

  const handleMove = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= items.length) return;

    const nextItems = [...items];
    const [moved] = nextItems.splice(index, 1);
    nextItems.splice(targetIndex, 0, moved);
    const reindexed = nextItems.map((it, idx) => ({ ...it, thu_tu: idx + 1 }));
    setItems(reindexed);

    try {
      const msg = await reorderClothingRackItems(reindexed.map((it) => it.ma_item));
      setStatusMessage({ type: "info", text: msg || "Đã đổi thứ tự" });
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Không thể đổi thứ tự.",
      });
      void loadData();
    }
  };

  const handleToggle = async (item: ClothingRackItem) => {
    try {
      const msg = await toggleClothingRackItem(item.ma_item);
      setStatusMessage({ type: "info", text: msg });
      await loadData();
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Không thể đổi trạng thái.",
      });
    }
  };

  const handleDelete = async (item: ClothingRackItem) => {
    if (!window.confirm(`Xóa "${item.ten_hien_thi}" khỏi Clothing Rack?`)) return;

    try {
      await deleteClothingRackItem(item.ma_item);
      setStatusMessage({ type: "info", text: `Đã xóa "${item.ten_hien_thi}"` });
      await loadData();
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Không thể xóa trang phục.",
      });
    }
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();

    if (!tenHienThi.trim()) {
      alert("Vui lòng nhập tên hiển thị.");
      return;
    }

    if (!frontFile && !anhTruocUrl.trim()) {
      alert("Vui lòng chọn hoặc nhập URL ảnh góc chính diện.");
      return;
    }

    try {
      setSaving(true);
      const formData = new FormData();
      formData.append("ma_sp", maSp);
      formData.append("ten_hien_thi", tenHienThi.trim());
      formData.append("nhan_hien_thi", nhanHienThi.trim());
      formData.append("anh_truoc", anhTruocUrl.trim());
      formData.append("anh_nghieng", anhNghiengUrl.trim());
      formData.append("trang_thai", String(trangThai));

      if (frontFile) {
        formData.append("front_image", frontFile);
      }
      if (sideFile) {
        formData.append("side_image", sideFile);
      }

      if (editingItem) {
        await updateClothingRackItem(editingItem.ma_item, formData);
        setStatusMessage({ type: "info", text: `Đã cập nhật "${tenHienThi.trim()}"` });
      } else {
        await createClothingRackItem(formData);
        setStatusMessage({ type: "info", text: `Đã thêm "${tenHienThi.trim()}" vào Clothing Rack` });
      }

      setShowModal(false);
      await loadData();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Không thể lưu trang phục.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="admin-rack-page">
      <div className="admin-rack-header">
        <div>
          <h1>Clothing Rack</h1>
          <p>Quản lý trang phục trong tủ đồ EVA trên trang chủ.</p>
        </div>

        <button type="button" className="admin-rack-add-btn" onClick={openCreateModal}>
          <Plus size={16} />
          <span>Thêm trang phục</span>
        </button>
      </div>

      {statusMessage && (
        <div
          className={`admin-rack-status-bar ${statusMessage.type === "error" ? "error" : ""}`}
        >
          {statusMessage.text}
        </div>
      )}

      <div className="admin-rack-table-card">
        <table className="admin-rack-table">
          <thead>
            <tr>
              <th>Thứ tự</th>
              <th>Hai góc ảnh</th>
              <th>Tên hiển thị</th>
              <th>Sản phẩm</th>
              <th>Trạng thái</th>
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6} style={{ textAlign: "center", padding: "32px", color: "#858585" }}>
                  Đang tải dữ liệu tủ đồ...
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: "center", padding: "32px", color: "#858585" }}>
                  Chưa có trang phục nào trong Clothing Rack.
                </td>
              </tr>
            ) : (
              items.map((item, index) => (
                <tr key={item.ma_item}>
                  <td>
                    <div className="rack-order-cell">
                      <span className="rack-order-num">{index + 1}</span>
                      <button
                        type="button"
                        className="rack-move-btn"
                        disabled={index === 0}
                        onClick={() => handleMove(index, -1)}
                        title="Đưa lên trên"
                        aria-label="Đưa lên trên"
                      >
                        <ArrowUp size={13} />
                      </button>
                      <button
                        type="button"
                        className="rack-move-btn"
                        disabled={index === items.length - 1}
                        onClick={() => handleMove(index, 1)}
                        title="Đưa xuống dưới"
                        aria-label="Đưa xuống dưới"
                      >
                        <ArrowDown size={13} />
                      </button>
                    </div>
                  </td>

                  <td>
                    <div className="rack-thumbs">
                      <div className="rack-thumb-box" title="Góc chính diện">
                        <img src={item.anh_truoc} alt={`${item.ten_hien_thi} góc chính diện`} />
                      </div>
                      <div className="rack-thumb-box" title="Góc nghiêng">
                        <img src={item.anh_nghieng} alt={`${item.ten_hien_thi} góc nghiêng`} />
                      </div>
                    </div>
                  </td>

                  <td>
                    <div className="rack-name-cell">
                      <strong>{item.ten_hien_thi}</strong>
                      {item.nhan_hien_thi && <span>{item.nhan_hien_thi}</span>}
                    </div>
                  </td>

                  <td>
                    <span className="rack-product-ref">
                      {item.ma_sp
                        ? `#${item.ma_sp} · ${item.ten_san_pham || item.ten_hien_thi}`
                        : "Chưa gắn sản phẩm"}
                    </span>
                  </td>

                  <td>
                    <span
                      className={`rack-status-badge ${item.trang_thai ? "active" : "hidden"}`}
                    >
                      {item.trang_thai ? "Hiện" : "Ẩn"}
                    </span>
                  </td>

                  <td>
                    <div className="rack-actions">
                      <button
                        type="button"
                        className="rack-action-btn"
                        onClick={() => openEditModal(item)}
                      >
                        Sửa
                      </button>
                      <button
                        type="button"
                        className="rack-action-btn"
                        onClick={() => handleToggle(item)}
                      >
                        {item.trang_thai ? "Ẩn" : "Hiện"}
                      </button>
                      <button
                        type="button"
                        className="rack-action-btn danger"
                        onClick={() => handleDelete(item)}
                      >
                        Xóa
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {showModal && (
        <div className="rack-modal-overlay" onClick={() => setShowModal(false)}>
          <div className="rack-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="rack-modal-header">
              <h2>{editingItem ? "Chỉnh sửa trang phục" : "Thêm trang phục mới"}</h2>
              <button
                type="button"
                className="rack-modal-close"
                onClick={() => setShowModal(false)}
                aria-label="Đóng"
              >
                <X size={20} />
              </button>
            </div>

            <form className="rack-modal-form" onSubmit={handleSave}>
              <div className="rack-form-field">
                <label htmlFor="rack-product-select">Sản phẩm liên kết</label>
                <select
                  id="rack-product-select"
                  value={maSp}
                  onChange={(e) => handleProductChange(e.target.value)}
                >
                  <option value="">-- Không gắn sản phẩm cụ thể --</option>
                  {products.map((product) => (
                    <option key={product.ma_sp} value={product.ma_sp}>
                      #{product.ma_sp} · {product.ten_sp}
                    </option>
                  ))}
                </select>
              </div>

              <div className="rack-form-grid-2">
                <div className="rack-form-field">
                  <label htmlFor="rack-name">Tên hiển thị *</label>
                  <input
                    id="rack-name"
                    type="text"
                    value={tenHienThi}
                    onChange={(e) => setTenHienThi(e.target.value)}
                    placeholder="VD: Váy sơ mi be"
                    required
                  />
                </div>

                <div className="rack-form-field">
                  <label htmlFor="rack-tag">Nhãn phong cách</label>
                  <input
                    id="rack-tag"
                    type="text"
                    value={nhanHienThi}
                    onChange={(e) => setNhanHienThi(e.target.value)}
                    placeholder="VD: MỀM MẠI, TỐI GIẢN..."
                  />
                </div>
              </div>

              <div className="rack-upload-pair">
                <div className="rack-upload-card">
                  <label>Ảnh góc chính diện *</label>
                  <div className="rack-upload-preview">
                    {frontPreview || anhTruocUrl ? (
                      <img src={frontPreview || anhTruocUrl} alt="Xem trước góc chính diện" />
                    ) : (
                      <span>Chưa có ảnh</span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={anhTruocUrl}
                    onChange={(e) => {
                      setAnhTruocUrl(e.target.value);
                      if (!frontFile) setFrontPreview(e.target.value);
                    }}
                    placeholder="URL ảnh hoặc /images/..."
                  />
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      setFrontFile(f);
                      if (f) setFrontPreview(URL.createObjectURL(f));
                    }}
                  />
                </div>

                <div className="rack-upload-card">
                  <label>Ảnh góc nghiêng</label>
                  <div className="rack-upload-preview">
                    {sidePreview || anhNghiengUrl ? (
                      <img src={sidePreview || anhNghiengUrl} alt="Xem trước góc nghiêng" />
                    ) : (
                      <span>Chưa có ảnh</span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={anhNghiengUrl}
                    onChange={(e) => {
                      setAnhNghiengUrl(e.target.value);
                      if (!sideFile) setSidePreview(e.target.value);
                    }}
                    placeholder="URL ảnh hoặc /images/..."
                  />
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      setSideFile(f);
                      if (f) setSidePreview(URL.createObjectURL(f));
                    }}
                  />
                </div>
              </div>

              <div className="rack-form-field">
                <label htmlFor="rack-status">Trạng thái hiển thị</label>
                <select
                  id="rack-status"
                  value={String(trangThai)}
                  onChange={(e) => setTrangThai(Number(e.target.value))}
                >
                  <option value="1">Hiện trên trang chủ</option>
                  <option value="0">Ẩn</option>
                </select>
              </div>

              <div className="rack-modal-footer">
                <button
                  type="button"
                  className="rack-btn-cancel"
                  onClick={() => setShowModal(false)}
                >
                  Hủy
                </button>
                <button type="submit" className="rack-btn-save" disabled={saving}>
                  {saving ? "Đang lưu..." : "Lưu trang phục"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminClothingRack;
