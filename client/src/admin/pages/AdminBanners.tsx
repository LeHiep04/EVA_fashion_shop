import { useEffect, useState } from "react";
import {
  Plus,
  Edit,
  Trash2,
  Power,
  HardDrive,
  Cloud,
} from "lucide-react";
import {
  getAdminBanners,
  createAdminBanner,
  updateAdminBanner,
  toggleAdminBanner,
  deleteAdminBanner,
  type Banner,
} from "../../services/dashboardService";

function AdminBanners() {
  const [banners, setBanners] = useState<Banner[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  // Form state
  const [tieuDe, setTieuDe] = useState("");
  const [moTa, setMoTa] = useState("");
  const [eyebrow, setEyebrow] = useState("");
  const [linkDieuHuong, setLinkDieuHuong] = useState("/products");
  const [nutBam, setNutBam] = useState("KHÁM PHÁ NGAY");
  const [thuTu, setThuTu] = useState<number>(1);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>("");
  const [urlAnh, setUrlAnh] = useState("");

  const loadData = async () => {
    try {
      setLoading(true);
      setError("");
      const data = await getAdminBanners();
      setBanners(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi tải danh sách banner.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let mounted = true;
    getAdminBanners()
      .then((data) => {
        if (mounted) {
          setBanners(data);
          setError("");
        }
      })
      .catch((err) => {
        if (mounted) {
          setError(err instanceof Error ? err.message : "Lỗi tải danh sách banner.");
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleOpenCreate = () => {
    setEditingId(null);
    setTieuDe("");
    setMoTa("");
    setEyebrow("BỘ SƯU TẬP MỚI · 2026");
    setLinkDieuHuong("/products");
    setNutBam("KHÁM PHÁ NGAY");
    setThuTu(banners.length + 1);
    setSelectedFile(null);
    setPreviewUrl("");
    setUrlAnh("");
    setShowModal(true);
  };

  const handleOpenEdit = (b: Banner) => {
    setEditingId(b.ma_banner);
    setTieuDe(b.tieu_de);
    setMoTa(b.mo_ta || "");
    setEyebrow(b.eyebrow || "");
    setLinkDieuHuong(b.link_dieu_huong || "/products");
    setNutBam(b.nut_bam || "KHÁM PHÁ NGAY");
    setThuTu(b.thu_tu);
    setSelectedFile(null);
    setPreviewUrl(b.url_anh);
    setUrlAnh(b.url_anh);
    setShowModal(true);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setSelectedFile(file);
      setPreviewUrl(URL.createObjectURL(file));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tieuDe.trim()) {
      alert("Vui lòng nhập tiêu đề banner.");
      return;
    }

    if (!editingId && !selectedFile && !urlAnh.trim()) {
      alert("Vui lòng chọn ảnh banner tải lên từ máy tính.");
      return;
    }

    try {
      setSaving(true);
      const formData = new FormData();
      formData.append("tieu_de", tieuDe.trim());
      formData.append("mo_ta", moTa.trim());
      formData.append("eyebrow", eyebrow.trim());
      formData.append("link_dieu_huong", linkDieuHuong.trim());
      formData.append("nut_bam", nutBam.trim());
      formData.append("thu_tu", String(thuTu));

      if (selectedFile) {
        formData.append("image", selectedFile);
      } else if (urlAnh) {
        formData.append("url_anh", urlAnh);
      }

      if (editingId) {
        await updateAdminBanner(editingId, formData);
      } else {
        await createAdminBanner(formData);
      }

      setShowModal(false);
      void loadData();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Lỗi lưu banner.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (id: number) => {
    try {
      await toggleAdminBanner(id);
      void loadData();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Lỗi đổi trạng thái.");
    }
  };

  const handleDelete = async (id: number, title: string) => {
    if (confirm(`Bạn có chắc muốn xóa banner "${title}" không?`)) {
      try {
        await deleteAdminBanner(id);
        void loadData();
      } catch (err) {
        alert(err instanceof Error ? err.message : "Lỗi xóa banner.");
      }
    }
  };

  return (
    <div className="admin-page" style={{ padding: "30px" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "25px" }}>
        <div>
          <span style={{ fontSize: "11px", fontWeight: 700, color: "#ea580c", letterSpacing: "1px" }}>
            EVA MANAGEMENT
          </span>
          <h1 style={{ margin: "4px 0 0", fontSize: "28px", color: "#202a3d", fontFamily: "serif" }}>
            Quản lý Banner Slider Trang chủ
          </h1>
          <p style={{ margin: "4px 0 0", color: "#6b7280", fontSize: "14px" }}>
            Khi thay đổi hoặc tải banner mới lên, hệ thống sẽ tự động lưu vào máy tính (<code>client/public/assets</code>) và đồng bộ trên Cloudinary.
          </p>
        </div>

        <button
          onClick={handleOpenCreate}
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            background: "#ea580c",
            color: "#fff",
            border: "none",
            borderRadius: "8px",
            padding: "10px 18px",
            fontSize: "14px",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          <Plus size={18} /> Thêm Banner mới
        </button>
      </div>

      {error && (
        <div style={{ padding: "12px 16px", background: "#fee2e2", color: "#dc2626", borderRadius: "8px", marginBottom: "20px" }}>
          {error}
        </div>
      )}

      {loading && (
        <div style={{ textAlign: "center", padding: "40px", color: "#6b7280" }}>
          Đang tải danh sách banner...
        </div>
      )}

      {!loading && !error && banners.length === 0 && (
        <div
          style={{
            background: "#fff",
            border: "1px dashed #d1d5db",
            borderRadius: "12px",
            padding: "40px 24px",
            textAlign: "center",
            color: "#6b7280",
          }}
        >
          Chưa có banner nào trong cơ sở dữ liệu. Hãy bấm <strong>+ Thêm Banner mới</strong> để tạo banner hiển thị trên Trang chủ.
        </div>
      )}

      {/* Danh sách Banner */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(360px, 1fr))", gap: "20px" }}>
        {banners.map((b) => (
          <div
            key={b.ma_banner}
            style={{
              background: "#fff",
              borderRadius: "12px",
              border: "1px solid #eee9e5",
              overflow: "hidden",
              boxShadow: "0 4px 12px rgba(0,0,0,0.03)",
              display: "flex",
              flexDirection: "column",
            }}
          >
            <div style={{ position: "relative", width: "100%", height: "180px", background: "#f3f4f6" }}>
              <img
                src={b.url_anh}
                alt={b.tieu_de}
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
              <span
                style={{
                  position: "absolute",
                  top: "12px",
                  right: "12px",
                  background: b.trang_thai ? "#059669" : "#dc2626",
                  color: "#fff",
                  fontSize: "11px",
                  fontWeight: 700,
                  padding: "4px 8px",
                  borderRadius: "4px",
                }}
              >
                {b.trang_thai ? "HIỂN THỊ" : "ẨN"}
              </span>

              <span
                style={{
                  position: "absolute",
                  top: "12px",
                  left: "12px",
                  background: "rgba(0,0,0,0.7)",
                  color: "#fff",
                  fontSize: "11px",
                  fontWeight: 600,
                  padding: "3px 8px",
                  borderRadius: "4px",
                }}
              >
                Vị trí: {b.thu_tu}
              </span>
            </div>

            <div style={{ padding: "18px", flex: 1, display: "flex", flexDirection: "column" }}>
              {b.eyebrow && (
                <span style={{ fontSize: "11px", fontWeight: 700, color: "#ea580c", textTransform: "uppercase" }}>
                  {b.eyebrow}
                </span>
              )}
              <h3 style={{ margin: "6px 0", fontSize: "16px", color: "#111827" }}>
                {b.tieu_de}
              </h3>
              {b.mo_ta && (
                <p style={{ margin: 0, fontSize: "13px", color: "#6b7280", flex: 1 }}>
                  {b.mo_ta}
                </p>
              )}

              {/* Thông tin lưu trữ kép */}
              <div style={{ marginTop: "14px", padding: "10px", background: "#f9fafb", borderRadius: "6px", fontSize: "11px", color: "#4b5563" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "4px" }}>
                  <HardDrive size={13} color="#2563eb" />
                  <span>Laptop: <code>{b.duong_dan_local || "Chưa có"}</code></span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                  <Cloud size={13} color="#059669" />
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    Cloud: <a href={b.url_anh} target="_blank" rel="noreferrer" style={{ color: "#059669" }}>Xem ảnh trên Cloud</a>
                  </span>
                </div>
              </div>

              {/* Actions */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "16px", paddingTop: "12px", borderTop: "1px solid #f3f4f6" }}>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button
                    onClick={() => handleToggle(b.ma_banner)}
                    title={b.trang_thai ? "Tắt hiển thị" : "Bật hiển thị"}
                    style={{
                      padding: "6px 12px",
                      borderRadius: "6px",
                      border: "1px solid #e5e7eb",
                      background: "#fff",
                      cursor: "pointer",
                      fontSize: "12px",
                      fontWeight: 600,
                      color: b.trang_thai ? "#dc2626" : "#059669",
                      display: "flex",
                      alignItems: "center",
                      gap: "4px",
                    }}
                  >
                    <Power size={13} /> {b.trang_thai ? "Tắt" : "Bật"}
                  </button>

                  <button
                    onClick={() => handleOpenEdit(b)}
                    style={{
                      padding: "6px 12px",
                      borderRadius: "6px",
                      border: "1px solid #e5e7eb",
                      background: "#fff",
                      cursor: "pointer",
                      fontSize: "12px",
                      fontWeight: 600,
                      color: "#374151",
                      display: "flex",
                      alignItems: "center",
                      gap: "4px",
                    }}
                  >
                    <Edit size={13} /> Sửa
                  </button>
                </div>

                <button
                  onClick={() => handleDelete(b.ma_banner, b.tieu_de)}
                  style={{
                    padding: "6px",
                    borderRadius: "6px",
                    border: "none",
                    background: "transparent",
                    cursor: "pointer",
                    color: "#9ca3af",
                  }}
                  title="Xóa banner"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Modal Thêm / Sửa Banner */}
      {showModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: "20px" }}>
          <div style={{ background: "#fff", borderRadius: "12px", width: "100%", maxWidth: "600px", maxHeight: "90vh", overflowY: "auto", padding: "25px", boxShadow: "0 20px 40px rgba(0,0,0,0.2)" }}>
            <h2 style={{ margin: "0 0 16px", fontSize: "20px", color: "#202a3d" }}>
              {editingId ? "Chỉnh sửa Banner" : "Thêm Banner mới (Lưu Laptop & Cloudinary)"}
            </h2>

            <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              <div>
                <label style={{ display: "block", fontSize: "13px", fontWeight: 600, marginBottom: "4px" }}>Tiêu đề Banner *</label>
                <input
                  type="text"
                  required
                  value={tieuDe}
                  onChange={(e) => setTieuDe(e.target.value)}
                  placeholder="VD: Vẻ đẹp của bạn, phong cách của riêng bạn."
                  style={{ width: "100%", padding: "8px 12px", border: "1px solid #d1d5db", borderRadius: "6px", boxSizing: "border-box" }}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: "13px", fontWeight: 600, marginBottom: "4px" }}>Mô tả ngắn</label>
                <textarea
                  rows={2}
                  value={moTa}
                  onChange={(e) => setMoTa(e.target.value)}
                  placeholder="Khám phá những thiết kế tinh tế..."
                  style={{ width: "100%", padding: "8px 12px", border: "1px solid #d1d5db", borderRadius: "6px", boxSizing: "border-box" }}
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                <div>
                  <label style={{ display: "block", fontSize: "13px", fontWeight: 600, marginBottom: "4px" }}>Dòng nhãn nhỏ (Eyebrow)</label>
                  <input
                    type="text"
                    value={eyebrow}
                    onChange={(e) => setEyebrow(e.target.value)}
                    placeholder="VD: BỘ SƯU TẬP MỚI · 2026"
                    style={{ width: "100%", padding: "8px 12px", border: "1px solid #d1d5db", borderRadius: "6px", boxSizing: "border-box" }}
                  />
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "13px", fontWeight: 600, marginBottom: "4px" }}>Thứ tự hiển thị</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={thuTu}
                    onChange={(e) => {
                      const v = e.target.value.replace(/\D/g, "");
                      setThuTu(v ? Number(v) : 1);
                    }}
                    style={{ width: "100%", padding: "8px 12px", border: "1px solid #d1d5db", borderRadius: "6px", boxSizing: "border-box" }}
                  />
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                <div>
                  <label style={{ display: "block", fontSize: "13px", fontWeight: 600, marginBottom: "4px" }}>Tên nút bấm</label>
                  <input
                    type="text"
                    value={nutBam}
                    onChange={(e) => setNutBam(e.target.value)}
                    placeholder="VD: KHÁM PHÁ NGAY"
                    style={{ width: "100%", padding: "8px 12px", border: "1px solid #d1d5db", borderRadius: "6px", boxSizing: "border-box" }}
                  />
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "13px", fontWeight: 600, marginBottom: "4px" }}>Link điều hướng khi bấm nút</label>
                  <input
                    type="text"
                    value={linkDieuHuong}
                    onChange={(e) => setLinkDieuHuong(e.target.value)}
                    placeholder="/products hoặc /#phong-cach"
                    style={{ width: "100%", padding: "8px 12px", border: "1px solid #d1d5db", borderRadius: "6px", boxSizing: "border-box" }}
                  />
                </div>
              </div>

              {/* Upload ảnh */}
              <div>
                <label style={{ display: "block", fontSize: "13px", fontWeight: 600, marginBottom: "4px" }}>
                  Hình ảnh Banner (Tải lên từ laptop để lưu đồng bộ) *
                </label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  style={{ display: "block", width: "100%", padding: "8px", border: "1px dashed #d1d5db", borderRadius: "6px" }}
                />
                <small style={{ color: "#ea580c", display: "block", marginTop: "4px" }}>
                  * Tệp ảnh sẽ được lưu vào thư mục: <code>client/public/assets</code> và tự động đồng bộ lên Cloudinary.
                </small>
              </div>

              {previewUrl && (
                <div>
                  <span style={{ fontSize: "12px", fontWeight: 600, color: "#6b7280" }}>Xem trước ảnh:</span>
                  <img
                    src={previewUrl}
                    alt="Preview"
                    style={{ width: "100%", height: "160px", objectFit: "cover", borderRadius: "8px", marginTop: "6px" }}
                  />
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "14px", paddingTop: "14px", borderTop: "1px solid #e5e7eb" }}>
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  style={{ padding: "9px 18px", border: "1px solid #d1d5db", background: "#fff", borderRadius: "6px", cursor: "pointer", fontWeight: 600 }}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  style={{
                    padding: "9px 22px",
                    border: "none",
                    background: "#ea580c",
                    color: "#fff",
                    borderRadius: "6px",
                    cursor: saving ? "not-allowed" : "pointer",
                    fontWeight: 600,
                    opacity: saving ? 0.7 : 1,
                  }}
                >
                  {saving ? "Đang lưu và đồng bộ..." : editingId ? "Lưu thay đổi" : "Lưu Banner mới"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminBanners;
