import { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Power, Search, Trash2 } from "lucide-react";
import SaleFormModal from "../components/SaleFormModal";
import { notifyFlashSaleChanged, subscribeToFlashSaleChanges, useFlashSaleSchedule } from "../../hooks/useFlashSale";
import { useProductQuery } from "../../hooks/useProductQuery";
import { getCategories } from "../../services/categoryService";
import { formatPrice } from "../../services/productService";
import {
  deleteAdminVoucher,
  getAdminVouchers,
  getVoucherError,
  saveAdminVoucher,
  setAdminVoucherStatus,
  type CampaignStatus,
  type CampaignType,
  type Voucher,
} from "../../services/voucherService";
import "../styles/sales.css";

const statuses: Record<CampaignStatus, string> = {
  ACTIVE: "Đang diễn ra",
  UPCOMING: "Sắp diễn ra",
  EXPIRED: "Đã kết thúc",
  DISABLED: "Đã tạm dừng",
  EXHAUSTED: "Hết lượt",
};
const dateTime = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" });
const loadCategories = async (signal: AbortSignal) =>
  (await getCategories("", signal)).filter((category) => category.trang_thai === 1);
const loadError = (error: unknown) => getVoucherError(error, "Không thể tải chương trình.");

export default function AdminSales() {
  const { quoteVersion } = useFlashSaleSchedule();
  const [keyword, setKeyword] = useState("");
  const [status, setStatus] = useState<CampaignStatus | "ALL">("ALL");
  const [type, setType] = useState<CampaignType>("ALL");
  const [editor, setEditor] = useState<{ voucher: Voucher | null }>();
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback((signal: AbortSignal) =>
    getAdminVouchers({ keyword, status, type }, signal), [keyword, status, type]);
  const { data: vouchers, loading, error, retry } = useProductQuery(load, loadError, quoteVersion);
  const { data: categories, error: categoryError, retry: retryCategories } =
    useProductQuery(loadCategories, "Không thể tải danh mục áp dụng.");

  useEffect(() => {
    window.addEventListener("focus", retry);
    const unsubscribe = subscribeToFlashSaleChanges(retry);
    return () => {
      window.removeEventListener("focus", retry);
      unsubscribe();
    };
  }, [retry]);

  const openEditor = (voucher: Voucher | null) => {
    setActionError("");
    setNotice("");
    setEditor({ voucher });
  };

  async function mutate(action: () => Promise<void>, message: string, closeEditor = false) {
    setBusy(true);
    setActionError("");
    setNotice("");
    try {
      await action();
      if (closeEditor) setEditor(undefined);
      setNotice(message);
      notifyFlashSaleChanged();
    } catch (err) {
      setActionError(getVoucherError(err, "Không thể cập nhật chương trình."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-sales">
      <div className="admin-page-heading">
        <div><h1>Flash Sale &amp; Voucher</h1><p>Quản lý chương trình giảm giá của cửa hàng.</p></div>
        <button type="button" className="admin-primary-button" disabled={busy} onClick={() => openEditor(null)}>
          <Plus size={16} aria-hidden="true" /> Thêm chương trình
        </button>
      </div>

      {notice && <p role="status">{notice}</p>}
      {actionError && !editor && <p className="admin-sale-error" role="alert">{actionError}</p>}
      {categoryError && (
        <p className="admin-sale-error" role="alert">
          {categoryError} <button type="button" className="admin-secondary-button" onClick={retryCategories}>Thử lại</button>
        </p>
      )}

      <div className="admin-product-toolbar admin-sales-toolbar">
        <label className="admin-product-search">
          <Search size={17} aria-hidden="true" />
          <input aria-label="Tìm theo mã hoặc tên" placeholder="Tìm theo mã hoặc tên…" maxLength={150}
            value={keyword} onChange={(event) => setKeyword(event.target.value)} />
        </label>
        <select aria-label="Loại chương trình" className="admin-product-filter"
          value={type} onChange={(event) => setType(event.target.value as CampaignType)}>
          <option value="ALL">Tất cả loại chương trình</option>
          <option value="FLASH_SALE">Flash Sale</option>
          <option value="VOUCHER">Voucher</option>
        </select>
        <select aria-label="Trạng thái chương trình" className="admin-product-filter"
          value={status} onChange={(event) => setStatus(event.target.value as CampaignStatus | "ALL")}>
          <option value="ALL">Tất cả trạng thái</option>
          {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <button type="button" className="admin-secondary-button" disabled={loading} onClick={retry}>Làm mới</button>
      </div>

      <div className="admin-table-wrapper">
        {loading ? (
          <p className="admin-table-message" role="status">Đang tải chương trình…</p>
        ) : error ? (
          <div className="admin-table-message" role="alert">
            {error} <button type="button" className="admin-secondary-button" onClick={retry}>Thử lại</button>
          </div>
        ) : vouchers?.length ? (
          <table className="admin-product-table">
            <thead>
              <tr>
                <th scope="col">Chương trình</th><th scope="col">Mức giảm</th><th scope="col">Phạm vi</th>
                <th scope="col">Thời gian</th><th scope="col">Lượt dùng</th>
                <th scope="col">Trạng thái</th><th scope="col">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {vouchers.map((voucher) => {
                const enabled = voucher.trang_thai === 1;
                const used = voucher.da_su_dung > 0 || Boolean(voucher.has_orders);
                const toggleLabel = enabled ? "Tạm dừng" : "Bật";
                return (
                  <tr key={voucher.ma_voucher}>
                    <td>
                      <strong>{voucher.ten_voucher}</strong>
                      <small>{voucher.is_flash_sale ? "Flash Sale" : "Voucher"} · {voucher.ma_code}</small>
                    </td>
                    <td>{voucher.loai_giam === "PERCENT"
                      ? `${Number(voucher.gia_tri_giam)}%` : formatPrice(voucher.gia_tri_giam)}</td>
                    <td>{voucher.pham_vi_ap_dung === "CATEGORY" ? voucher.ten_dm : "Toàn cửa hàng"}</td>
                    <td>
                      <span>{dateTime.format(new Date(voucher.ngay_bat_dau))}</span>
                      <small>đến {dateTime.format(new Date(voucher.ngay_ket_thuc))}</small>
                    </td>
                    <td>
                      Đã dùng {voucher.da_su_dung.toLocaleString("vi-VN")} / {voucher.so_luong.toLocaleString("vi-VN")}
                      <small>Còn {Math.max(0, voucher.so_luong - voucher.da_su_dung).toLocaleString("vi-VN")} lượt</small>
                    </td>
                    <td><span className="admin-product-status" data-campaign-status={voucher.campaign_status}>
                      {statuses[voucher.campaign_status]}
                    </span></td>
                    <td>
                      <div className="admin-product-actions">
                        <button type="button" disabled={busy} onClick={() => openEditor(voucher)}
                          title="Chỉnh sửa" aria-label={`Chỉnh sửa ${voucher.ten_voucher}`}><Pencil size={15} /></button>
                        <button type="button" disabled={busy} title={toggleLabel} aria-label={`${toggleLabel} ${voucher.ten_voucher}`}
                          onClick={() => void mutate(() => setAdminVoucherStatus(voucher.ma_voucher, enabled ? 0 : 1),
                            enabled ? "Đã tạm dừng chương trình." : "Đã bật chương trình.")}><Power size={15} /></button>
                        <button type="button" className="delete" disabled={busy || used}
                          title={used ? "Chương trình đã được sử dụng" : "Xóa chương trình"}
                          aria-label={`Xóa ${voucher.ten_voucher}`} onClick={() => {
                            if (window.confirm(`Xóa chương trình “${voucher.ten_voucher}”?`)) {
                              void mutate(() => deleteAdminVoucher(voucher.ma_voucher), "Đã xóa chương trình.");
                            }
                          }}><Trash2 size={15} /></button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : <p className="admin-table-message">Không tìm thấy chương trình.</p>}
      </div>

      {editor && (
        <SaleFormModal voucher={editor.voucher} categories={categories ?? []} busy={busy} error={actionError}
          onClose={() => { setEditor(undefined); setActionError(""); }}
          onSave={(form) => void mutate(() => saveAdminVoucher(form, editor.voucher?.ma_voucher), "Đã lưu chương trình.", true)} />
      )}
    </div>
  );
}
