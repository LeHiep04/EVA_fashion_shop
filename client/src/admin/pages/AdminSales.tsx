/**
 * [File]: AdminSales.tsx
 * [Khu vực]: Admin Page
 * [Mô tả]: Trang quản lý Voucher & Flash Sale (chuẩn hóa giờ UTC+7 sang UTC trước khi gửi Railway)
 * [Hàm / Thành phần chính]: formatMsToCountdown, totalSeconds, days, hours, minutes, seconds, pad, parseCountdownParts
 */
import { useCallback, useEffect, useState } from "react";
import {
  Flame,
  Percent,
  Plus,
  Search,
  Clock,
  Copy,
  Edit,
  Trash2,
  Power,
  Check,
  Tag,
  Calendar,
  Zap,
} from "lucide-react";

import {
  getAdminVouchers,
  createAdminVoucher,
  updateAdminVoucher,
  toggleAdminVoucherStatus,
  deleteAdminVoucher,
  type Voucher,
  type CreateVoucherData,
} from "../../services/voucherService";
import { getCategories } from "../../services/categoryService";
import type { Category } from "../../types/category";
import SaleFormModal from "../components/SaleFormModal";

import "../styles/sales.css";

function formatMsToCountdown(ms: number) {
  if (ms <= 0) return "00:00:00";

  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const pad = (n: number) => String(n).padStart(2, "0");

  if (days > 0) {
    return `${days} ngày ${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

function parseCountdownParts(ms: number) {
  if (ms <= 0) return { days: 0, hours: 0, minutes: 0, seconds: 0 };
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return { days, hours, minutes, seconds };
}

const emptyForm: CreateVoucherData = {
  ma_code: "",
  ten_voucher: "",
  loai_giam: "PERCENT",
  gia_tri_giam: 20,
  don_toi_thieu: 0,
  giam_toi_da: 200000,
  so_luong: 100,
  ngay_bat_dau: "",
  ngay_ket_thuc: "",
  is_flash_sale: 0,
  trang_thai: 1,
  pham_vi_ap_dung: "ALL",
  ma_dm_ap_dung: null,
};

function AdminSales() {
  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [keyword, setKeyword] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [now, setNow] = useState(() => Date.now());

  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<CreateVoucherData>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Tải danh mục sản phẩm
  useEffect(() => {
    getCategories()
      .then((cats) => setCategories(cats))
      .catch((err) => console.error("Lỗi tải danh mục:", err));
  }, []);

  // Cập nhật đồng hồ đếm ngược mỗi 1 giây
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const data = await getAdminVouchers({
        keyword,
        status: statusFilter,
      });
      setVouchers(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi tải danh sách voucher.");
    } finally {
      setLoading(false);
    }
  }, [keyword, statusFilter]);

  useEffect(() => {
    let active = true;
    const fetchInitial = async () => {
      try {
        const data = await getAdminVouchers({ keyword, status: statusFilter });
        if (active) {
          setVouchers(data);
          setError("");
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Lỗi tải danh sách voucher.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void fetchInitial();
    return () => {
      active = false;
    };
  }, [keyword, statusFilter]);

  const handleCopy = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const handleOpenCreate = () => {
    setEditingId(null);
    const start = new Date();
    const end = new Date();
    end.setDate(end.getDate() + 3);

    const pad = (n: number) => String(n).padStart(2, "0");
    const formatDateTimeInput = (d: Date) =>
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
        d.getHours()
      )}:${pad(d.getMinutes())}`;

    setForm({
      ...emptyForm,
      ma_code: `SALE${Math.floor(100 + Math.random() * 900)}`,
      ngay_bat_dau: formatDateTimeInput(start),
      ngay_ket_thuc: formatDateTimeInput(end),
    });
    setError("");
    setShowModal(true);
  };

  const handleOpenEdit = (v: Voucher) => {
    setEditingId(v.ma_voucher);
    const pad = (n: number) => String(n).padStart(2, "0");
    const formatDateTimeInput = (dStr: string) => {
      const d = new Date(dStr);
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
        d.getHours()
      )}:${pad(d.getMinutes())}`;
    };

    setForm({
      ma_code: v.ma_code,
      ten_voucher: v.ten_voucher,
      loai_giam: v.loai_giam,
      gia_tri_giam: Number(v.gia_tri_giam),
      don_toi_thieu: Number(v.don_toi_thieu) || 0,
      giam_toi_da: v.giam_toi_da ? Number(v.giam_toi_da) : null,
      so_luong: v.so_luong,
      ngay_bat_dau: formatDateTimeInput(v.ngay_bat_dau),
      ngay_ket_thuc: formatDateTimeInput(v.ngay_ket_thuc),
      is_flash_sale: v.is_flash_sale,
      trang_thai: v.trang_thai,
      pham_vi_ap_dung: v.pham_vi_ap_dung || "ALL",
      ma_dm_ap_dung: v.ma_dm_ap_dung || null,
    });
    setError("");
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSaving(true);
      setError("");

      const payload: CreateVoucherData = {
        ...form,
        ngay_bat_dau: form.ngay_bat_dau
          ? new Date(form.ngay_bat_dau).toISOString()
          : form.ngay_bat_dau,
        ngay_ket_thuc: form.ngay_ket_thuc
          ? new Date(form.ngay_ket_thuc).toISOString()
          : form.ngay_ket_thuc,
      };

      if (editingId) {
        await updateAdminVoucher(editingId, payload);
      } else {
        await createAdminVoucher(payload);
      }

      setShowModal(false);
      void loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi lưu chương trình sale.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (id: number) => {
    try {
      await toggleAdminVoucherStatus(id);
      void loadData();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Lỗi đổi trạng thái.");
    }
  };

  const handleDelete = async (id: number, code: string) => {
    if (confirm(`Bạn có chắc muốn xóa mã giảm giá "${code}" không?`)) {
      try {
        await deleteAdminVoucher(id);
        void loadData();
      } catch (err) {
        alert(err instanceof Error ? err.message : "Lỗi xóa mã.");
      }
    }
  };

  // Tìm Flash Sale nổi bật nhất
  const featuredFlashSale = vouchers.find(
    (v) => v.is_flash_sale === 1 && v.trang_thai === 1
  );

  const featuredMs = featuredFlashSale
    ? Math.max(0, new Date(featuredFlashSale.ngay_ket_thuc).getTime() - now)
    : 0;
  const countdown = parseCountdownParts(featuredMs);

  // Thống kê
  const totalCount = vouchers.length;
  const activeCount = vouchers.filter(
    (v) =>
      v.trang_thai === 1 &&
      new Date(v.ngay_bat_dau).getTime() <= now &&
      new Date(v.ngay_ket_thuc).getTime() >= now
  ).length;
  const upcomingCount = vouchers.filter(
    (v) => v.trang_thai === 1 && new Date(v.ngay_bat_dau).getTime() > now
  ).length;
  const totalUsed = vouchers.reduce((sum, v) => sum + Number(v.da_su_dung || 0), 0);

  return (
    <div className="sales-page">
      {/* Header */}
      <div className="sales-header">
        <div>
          <h1>Quản lý Mã giảm giá & Flash Sale</h1>
          <p>Tạo chương trình khuyến mãi theo %, ngày sale và cơ chế đếm ngược thời gian thực.</p>
        </div>

        <button className="sales-create-btn" onClick={handleOpenCreate}>
          <Plus size={18} />
          <span>Tạo mã Sale mới</span>
        </button>
      </div>

      {/* Card Flash Sale nổi bật với đồng hồ đếm ngược */}
      {featuredFlashSale && (
        <div className="sales-featured-card">
          <div className="featured-left">
            <div className="featured-icon-box">
              <Flame size={32} />
            </div>
            <div className="featured-info">
              <h3>
                <span>FLASH SALE GIỜ VÀNG</span>
                <span className="featured-code-pill">{featuredFlashSale.ma_code}</span>
              </h3>
              <p>
                {featuredFlashSale.ten_voucher} — Giảm{" "}
                <strong>
                  {featuredFlashSale.loai_giam === "PERCENT"
                    ? `${Number(featuredFlashSale.gia_tri_giam)}%`
                    : `${Number(featuredFlashSale.gia_tri_giam).toLocaleString("vi-VN")}đ`}
                </strong>{" "}
                toàn bộ sản phẩm!
              </p>
            </div>
          </div>

          <div className="featured-countdown-wrap">
            <span className="countdown-title">⚡ Đang đếm ngược kết thúc</span>
            <div className="countdown-boxes">
              <div className="countdown-box">
                <span className="countdown-num">
                  {String(countdown.days).padStart(2, "0")}
                </span>
                <span className="countdown-lbl">Ngày</span>
              </div>
              <span className="countdown-separator">:</span>
              <div className="countdown-box">
                <span className="countdown-num">
                  {String(countdown.hours).padStart(2, "0")}
                </span>
                <span className="countdown-lbl">Giờ</span>
              </div>
              <span className="countdown-separator">:</span>
              <div className="countdown-box">
                <span className="countdown-num">
                  {String(countdown.minutes).padStart(2, "0")}
                </span>
                <span className="countdown-lbl">Phút</span>
              </div>
              <span className="countdown-separator">:</span>
              <div className="countdown-box">
                <span className="countdown-num">
                  {String(countdown.seconds).padStart(2, "0")}
                </span>
                <span className="countdown-lbl">Giây</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Thống kê nhanh */}
      <div className="sales-stats-grid">
        <div className="sales-stat-card">
          <div className="sales-stat-icon orange">
            <Tag size={20} />
          </div>
          <div className="sales-stat-content">
            <span>Tổng chương trình</span>
            <strong>{totalCount}</strong>
          </div>
        </div>

        <div className="sales-stat-card">
          <div className="sales-stat-icon green">
            <Zap size={20} />
          </div>
          <div className="sales-stat-content">
            <span>Đang diễn ra</span>
            <strong>{activeCount}</strong>
          </div>
        </div>

        <div className="sales-stat-card">
          <div className="sales-stat-icon blue">
            <Calendar size={20} />
          </div>
          <div className="sales-stat-content">
            <span>Sắp diễn ra</span>
            <strong>{upcomingCount}</strong>
          </div>
        </div>

        <div className="sales-stat-card">
          <div className="sales-stat-icon purple">
            <Percent size={20} />
          </div>
          <div className="sales-stat-content">
            <span>Tổng lượt đã dùng</span>
            <strong>{totalUsed}</strong>
          </div>
        </div>
      </div>

      {/* Toolbar tìm kiếm & lọc */}
      <div className="sales-toolbar">
        <div className="sales-search-box">
          <Search size={18} color="#9ca3af" />
          <input
            type="text"
            placeholder="Tìm theo mã code hoặc tên sale..."
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
          />
        </div>

        <select
          className="sales-filter-select"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="ALL">Tất cả trạng thái</option>
          <option value="ACTIVE">Đang diễn ra (Active)</option>
          <option value="UPCOMING">Sắp diễn ra (Upcoming)</option>
          <option value="EXPIRED">Đã kết thúc (Expired)</option>
          <option value="DISABLED">Đang tạm dừng (Disabled)</option>
        </select>
      </div>

      {/* Bảng danh sách Sale / Voucher */}
      <div className="sales-table-card">
        <div className="sales-table-wrapper">
          <table className="sales-table">
            <thead>
              <tr>
                <th>MÃ VOUCHER</th>
                <th>TÊN CHƯƠNG TRÌNH</th>
                <th>MỨC GIẢM</th>
                <th>THỜI GIAN & ĐẾM NGƯỢC</th>
                <th>ĐIỀU KIỆN ÁP DỤNG</th>
                <th>ĐÃ DÙNG / TỔNG</th>
                <th>FLASH SALE</th>
                <th>TRẠNG THÁI</th>
                <th>THAO TÁC</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: "center", padding: "40px" }}>
                    Đang tải dữ liệu mã giảm giá...
                  </td>
                </tr>
              ) : vouchers.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: "center", padding: "40px" }}>
                    Không tìm thấy chương trình Sale nào.
                  </td>
                </tr>
              ) : (
                vouchers.map((v) => {
                  const startMs = new Date(v.ngay_bat_dau).getTime();
                  const endMs = new Date(v.ngay_ket_thuc).getTime();

                  let statusBadgeClass = "expired";
                  let statusText = "Đã kết thúc";
                  let countdownText = "";
                  let countdownType = "expired";

                  if (!v.trang_thai) {
                    statusBadgeClass = "disabled";
                    statusText = "Tạm dừng";
                  } else if (now < startMs) {
                    statusBadgeClass = "upcoming";
                    statusText = "Sắp diễn ra";
                    countdownText = `Bắt đầu sau ${formatMsToCountdown(startMs - now)}`;
                    countdownType = "upcoming";
                  } else if (now >= startMs && now <= endMs) {
                    statusBadgeClass = "active";
                    statusText = "Đang diễn ra";
                    countdownText = `Còn ${formatMsToCountdown(endMs - now)}`;
                    countdownType = "active";
                  }

                  const isPercent = v.loai_giam === "PERCENT";

                  return (
                    <tr key={v.ma_voucher}>
                      <td>
                        <button
                          type="button"
                          className="sales-code-badge"
                          onClick={() => handleCopy(v.ma_code)}
                          title="Bấm để copy mã"
                        >
                          {copiedCode === v.ma_code ? (
                            <Check size={14} color="#059669" />
                          ) : (
                            <Copy size={14} />
                          )}
                          <strong>{v.ma_code}</strong>
                        </button>
                      </td>

                      <td>
                        <strong>{v.ten_voucher}</strong>
                        {v.pham_vi_ap_dung === "CATEGORY" && v.ten_dm && (
                          <div style={{ marginTop: "4px" }}>
                            <span style={{
                              display: "inline-block",
                              fontSize: "11px",
                              padding: "2px 8px",
                              background: "#fef3c7",
                              color: "#b45309",
                              borderRadius: "4px",
                              fontWeight: 600
                            }}>
                              Chỉ áp dụng: {v.ten_dm}
                            </span>
                          </div>
                        )}
                        {(!v.pham_vi_ap_dung || v.pham_vi_ap_dung === "ALL") && (
                          <div style={{ marginTop: "4px" }}>
                            <span style={{
                              display: "inline-block",
                              fontSize: "11px",
                              padding: "2px 8px",
                              background: "#f3f4f6",
                              color: "#4b5563",
                              borderRadius: "4px"
                            }}>
                              Tất cả sản phẩm
                            </span>
                          </div>
                        )}
                      </td>

                      <td>
                        <span className="sales-discount-tag">
                          {isPercent
                            ? `GIẢM ${Number(v.gia_tri_giam)}%`
                            : `GIẢM ${Number(v.gia_tri_giam).toLocaleString("vi-VN")}đ`}
                        </span>
                      </td>

                      <td>
                        <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                          <small style={{ color: "#6b7280" }}>
                            {new Date(v.ngay_bat_dau).toLocaleDateString("vi-VN")} →{" "}
                            {new Date(v.ngay_ket_thuc).toLocaleDateString("vi-VN")}
                          </small>

                          {countdownText && (
                            <span className={`sales-countdown-badge ${countdownType}`}>
                              <Clock size={12} />
                              {countdownText}
                            </span>
                          )}
                        </div>
                      </td>

                      <td>
                        <div style={{ fontSize: "12px", color: "#4b5563" }}>
                          <div>Đơn từ: {Number(v.don_toi_thieu).toLocaleString("vi-VN")}đ</div>
                          {v.giam_toi_da && (
                            <div>
                              Tối đa: {Number(v.giam_toi_da).toLocaleString("vi-VN")}đ
                            </div>
                          )}
                        </div>
                      </td>

                      <td>
                        <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                          <span>
                            <strong>{v.da_su_dung}</strong> / {v.so_luong}
                          </span>
                          <div
                            style={{
                              width: "80px",
                              height: "6px",
                              background: "#e5e7eb",
                              borderRadius: "3px",
                              overflow: "hidden",
                            }}
                          >
                            <div
                              style={{
                                width: `${Math.min(
                                  100,
                                  (v.da_su_dung / v.so_luong) * 100
                                )}%`,
                                height: "100%",
                                background: "#ea580c",
                              }}
                            />
                          </div>
                        </div>
                      </td>

                      <td>
                        {v.is_flash_sale ? (
                          <span
                            style={{
                              color: "#ea580c",
                              fontWeight: 700,
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "4px",
                            }}
                          >
                            <Flame size={15} /> BẬT
                          </span>
                        ) : (
                          <span style={{ color: "#9ca3af" }}>Tắt</span>
                        )}
                      </td>

                      <td>
                        <span className={`sales-status-badge ${statusBadgeClass}`}>
                          {statusText}
                        </span>
                      </td>

                      <td>
                        <div className="sales-actions-cell">
                          <button
                            type="button"
                            className="sales-action-btn"
                            onClick={() => handleToggle(v.ma_voucher)}
                            title={v.trang_thai ? "Tạm dừng" : "Kích hoạt"}
                          >
                            <Power
                              size={15}
                              color={v.trang_thai ? "#059669" : "#9ca3af"}
                            />
                          </button>

                          <button
                            type="button"
                            className="sales-action-btn"
                            onClick={() => handleOpenEdit(v)}
                            title="Chỉnh sửa"
                          >
                            <Edit size={15} />
                          </button>

                          <button
                            type="button"
                            className="sales-action-btn delete"
                            onClick={() => handleDelete(v.ma_voucher, v.ma_code)}
                            title="Xóa"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <SaleFormModal
        isOpen={showModal}
        editingId={editingId}
        form={form}
        categories={categories}
        error={error}
        saving={saving}
        onChangeForm={setForm}
        onClose={() => setShowModal(false)}
        onSubmit={handleSubmit}
      />
    </div>
  );
}

export default AdminSales;
