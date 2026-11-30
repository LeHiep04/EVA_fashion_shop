import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import ClothingRackForm from "../components/ClothingRackForm";
import {
  deleteClothingRackItem,
  getAdminClothingRack,
  getClothingRackError,
  moveClothingRackItem,
  saveClothingRackItem,
  setClothingRackVisibility,
} from "../../services/clothingRackService";
import { getAdminProducts } from "../../services/productService";
import { MAX_CLOTHING_RACK_ORDER, type ClothingRackItem } from "../../types/clothingRack";
import type { Product } from "../../types/product";
import "../styles/clothing-rack.css";

export default function AdminClothingRack() {
  const [items, setItems] = useState<ClothingRackItem[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [revision, setRevision] = useState(0);
  const [form, setForm] = useState<{ item: ClothingRackItem | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    Promise.all([getAdminClothingRack(controller.signal), getAdminProducts()]).then(([rackItems, catalog]) => {
      if (controller.signal.aborted) return;
      setItems(rackItems);
      setProducts(catalog);
    }).catch(() => {
      if (!controller.signal.aborted) setLoadError("Không thể tải tủ đồ hoặc danh sách sản phẩm.");
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });

    return () => controller.abort();
  }, [revision]);

  const reload = () => {
    setLoadError("");
    setLoading(true);
    setRevision((value) => value + 1);
  };

  const showForm = (item: ClothingRackItem | null) => {
    setError("");
    setNotice("");
    setForm({ item });
  };

  const changeRack = async (action: () => Promise<void>, message: string, closeForm = false) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      if (closeForm) setForm(null);
      setNotice(message);
      reload();
    } catch (err) {
      setError(getClothingRackError(err, "Không thể cập nhật tủ đồ."));
    } finally {
      setBusy(false);
    }
  };

  const removeItem = (item: ClothingRackItem) => {
    if (window.confirm(`Xóa “${item.ten_hien_thi}” khỏi tủ đồ?`)) {
      void changeRack(() => deleteClothingRackItem(item.id), "Đã xóa trang phục khỏi tủ đồ.");
    }
  };

  const actionsDisabled = busy || loading || Boolean(loadError) || Boolean(form);
  const nextOrder = Math.min((items.at(-1)?.thu_tu ?? 0) + 1, MAX_CLOTHING_RACK_ORDER);

  return (
    <div className="admin-rack">
      <div className="admin-page-heading">
        <div>
          <h1>Clothing Rack</h1>
          <p>Quản lý trang phục trong tủ đồ EVA trên trang chủ.</p>
        </div>
        <button type="button" className="admin-primary-button" disabled={actionsDisabled || !products.length} onClick={() => showForm(null)}>
          <Plus size={17} /> Thêm trang phục
        </button>
      </div>

      {notice && <p className="admin-rack-status" role="status">{notice}</p>}
      {error && <p className="admin-rack-error" role="alert">{error}</p>}
      {loadError && (
        <div className="admin-rack-error">
          <p role="alert">{loadError}</p>
          <button type="button" className="admin-rack-button" onClick={reload}>Thử lại</button>
        </div>
      )}
      {loading && <p className="admin-rack-status" role="status">Đang tải tủ đồ…</p>}

      {form && (
        <ClothingRackForm
          key={form.item?.id ?? "new"}
          item={form.item}
          products={products}
          nextOrder={nextOrder}
          busy={busy}
          onSave={(data) => void changeRack(() => saveClothingRackItem(data, form.item?.id), "Đã lưu trang phục.", true)}
          onCancel={() => { setForm(null); setError(""); }}
        />
      )}

      {!loading && !loadError && (items.length ? (
        <div className="admin-rack-table-wrap">
          <table className="admin-rack-table">
            <thead>
              <tr>
                <th scope="col">Thứ tự</th>
                <th scope="col">Hai góc ảnh</th>
                <th scope="col">Tên hiển thị</th>
                <th scope="col">Sản phẩm</th>
                <th scope="col">Trạng thái</th>
                <th scope="col">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, index) => (
                <tr key={item.id}>
                  <td>
                    <div className="admin-rack-order">
                      <span>{item.thu_tu}</span>
                      <button type="button" className="admin-rack-button" aria-label={`Đưa ${item.ten_hien_thi} lên`} disabled={actionsDisabled || index === 0} onClick={() => void changeRack(() => moveClothingRackItem(item.id, "up"), "Đã đổi thứ tự.")}>
                        <ArrowUp size={15} />
                      </button>
                      <button type="button" className="admin-rack-button" aria-label={`Đưa ${item.ten_hien_thi} xuống`} disabled={actionsDisabled || index === items.length - 1} onClick={() => void changeRack(() => moveClothingRackItem(item.id, "down"), "Đã đổi thứ tự.")}>
                        <ArrowDown size={15} />
                      </button>
                    </div>
                  </td>
                  <td>
                    <div className="admin-rack-thumbnails">
                      <img src={item.front_image_url} alt="" loading="lazy" />
                      <img src={item.side_image_url} alt="" loading="lazy" />
                    </div>
                  </td>
                  <td>
                    <strong>{item.ten_hien_thi}</strong>
                    {item.nhan_mo_ta && <small>{item.nhan_mo_ta}</small>}
                  </td>
                  <td>
                    <span>#{item.ma_sp} · {item.product?.ten_sp ?? "Chưa có sản phẩm"}</span>
                    {(!item.product || item.product.trang_thai === "HIDDEN" || item.product.trang_thai === "OUT_OF_STOCK") && (
                      <small>Trang chi tiết không khả dụng từ tủ đồ</small>
                    )}
                  </td>
                  <td><span className={`admin-rack-visibility${item.trang_thai === "VISIBLE" ? " is-visible" : ""}`}>{item.trang_thai === "VISIBLE" ? "Hiện" : "Ẩn"}</span></td>
                  <td>
                    <div className="admin-rack-row-actions">
                      <button type="button" className="admin-rack-button" disabled={actionsDisabled} onClick={() => showForm(item)}>Sửa</button>
                      <button type="button" className="admin-rack-button" disabled={actionsDisabled} onClick={() => void changeRack(
                        () => setClothingRackVisibility(item.id, item.trang_thai === "VISIBLE" ? "HIDDEN" : "VISIBLE"),
                        item.trang_thai === "VISIBLE" ? "Đã ẩn trang phục." : "Đã hiện trang phục.",
                      )}>{item.trang_thai === "VISIBLE" ? "Ẩn" : "Hiện"}</button>
                      <button type="button" className="admin-rack-button admin-rack-danger" disabled={actionsDisabled} onClick={() => removeItem(item)}>Xóa</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="admin-rack-status">Chưa có trang phục trong tủ đồ.</p>)}
    </div>
  );
}
