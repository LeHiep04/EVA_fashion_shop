
import { useCallback, useEffect, useState } from "react";
import { isAxiosError } from "axios";
import {
  AlertTriangle,
  CheckCircle,
  Package,
  RefreshCw,
  Search,
  XCircle,
  Save,
} from "lucide-react";

import {
  getInventory,
  getInventoryStats,
  updateInventory,
} from "../../services/inventoryService";

import type {
  InventoryItem,
  InventoryStats,
} from "../../types/inventory";

import "../styles/inventory.css";

type InventoryStatus = "ALL" | "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";

const emptyStats: InventoryStats = {
  tong_bien_the: 0,
  con_hang: 0,
  sap_het: 0,
  het_hang: 0,
  tong_so_luong: 0,
};

function AdminInventory() {
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [stats, setStats] = useState<InventoryStats>(emptyStats);
  const [keyword, setKeyword] = useState("");
  const [status, setStatus] = useState<InventoryStatus>("ALL");
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<number | string | null>(null);
  const [staleIds, setStaleIds] = useState<Set<number | string>>(() => new Set());
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const [inventoryData, statsData] = await Promise.all([
        getInventory(keyword, status),
        getInventoryStats(),
      ]);

      setItems(inventoryData);
      setStats(statsData);

      const initialQuantities: Record<string, string> = {};
      inventoryData.forEach((item) => {
        initialQuantities[item.ma_bien_the] = String(item.so_luong_ton);
      });

      setQuantities(initialQuantities);
      setStaleIds(new Set());
    } catch (err) {
      console.error(err);
      setError("Không thể tải dữ liệu kho hàng. Vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  }, [keyword, status]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadData();
    }, 300);

    return () => clearTimeout(timer);
  }, [loadData]);

  const handleQuantityChange = (id: number | string, value: string) => {
    if (value !== "" && !/^\d+$/.test(value)) return;

    setQuantities((prev) => ({
      ...prev,
      [id]: value,
    }));
  };

  const handleUpdate = async (item: InventoryItem) => {
    if (staleIds.has(item.ma_bien_the)) return;
    const value = quantities[item.ma_bien_the];

    if (value === "" || !Number.isSafeInteger(Number(value))) {
      setError("Số lượng tồn phải là số nguyên không âm.");
      return;
    }

    const quantity = Number(value);

    if (quantity < 0) {
      setError("Số lượng tồn không được nhỏ hơn 0.");
      return;
    }

    if (quantity === item.so_luong_ton) {
      setMessage("Số lượng tồn kho chưa thay đổi.");
      return;
    }

    try {
      setSavingId(item.ma_bien_the);
      setError("");
      setMessage("");

      await updateInventory(item.ma_bien_the, quantity, item.stock_version);

      setMessage(`Đã cập nhật tồn kho sản phẩm "${item.ten_sp}".`);
      await loadData();
    } catch (err) {
      const stale = isAxiosError(err) && err.response?.data?.code === "STOCK_VERSION_CONFLICT";
      if (stale) setStaleIds(current => new Set(current).add(item.ma_bien_the));
      setError(stale
        ? "Tồn kho vừa thay đổi. Hãy bấm Làm mới để xem số lượng hiện tại trước khi điều chỉnh lại."
        : "Cập nhật tồn kho thất bại. Vui lòng thử lại.");
    } finally {
      setSavingId(null);
    }
  };

  const getStockStatus = (quantity: number) => {
    if (quantity === 0) {
      return { label: "Hết hàng", className: "out" };
    }

    if (quantity <= 5) {
      return { label: "Sắp hết", className: "low" };
    }

    return { label: "Còn hàng", className: "in" };
  };

  const formatNumber = (value: number) =>
    new Intl.NumberFormat("vi-VN").format(Number(value || 0));

  return (
    <div className="inventory-page">
      <div className="inventory-header">
        <div>
          <h1>Quản lý kho hàng</h1>
          <p>Theo dõi và cập nhật số lượng tồn kho theo từng biến thể.</p>
        </div>

        <button
          className="inventory-refresh"
          onClick={loadData}
          disabled={loading}
        >
          <RefreshCw size={17} />
          Làm mới
        </button>
      </div>

      <div className="inventory-stats">
        <div className="inventory-stat-card">
          <div className="inventory-stat-icon total">
            <Package size={22} />
          </div>
          <div>
            <span>Tổng biến thể</span>
            <strong>{formatNumber(stats.tong_bien_the)}</strong>
          </div>
        </div>

        <div className="inventory-stat-card">
          <div className="inventory-stat-icon available">
            <CheckCircle size={22} />
          </div>
          <div>
            <span>Còn hàng</span>
            <strong>{formatNumber(stats.con_hang)}</strong>
          </div>
        </div>

        <div className="inventory-stat-card">
          <div className="inventory-stat-icon warning">
            <AlertTriangle size={22} />
          </div>
          <div>
            <span>Sắp hết</span>
            <strong>{formatNumber(stats.sap_het)}</strong>
          </div>
        </div>

        <div className="inventory-stat-card">
          <div className="inventory-stat-icon danger">
            <XCircle size={22} />
          </div>
          <div>
            <span>Hết hàng</span>
            <strong>{formatNumber(stats.het_hang)}</strong>
          </div>
        </div>
      </div>

      <div className="inventory-total-stock">
        Tổng số lượng sản phẩm trong kho:
        <strong>{formatNumber(stats.tong_so_luong)}</strong>
      </div>

      <div className="inventory-toolbar">
        <div className="inventory-search">
          <Search size={18} />
          <input
            type="text"
            placeholder="Tìm tên sản phẩm hoặc SKU..."
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
          />
        </div>

        <select
          value={status}
          onChange={(event) =>
            setStatus(event.target.value as InventoryStatus)
          }
        >
          <option value="ALL">Tất cả trạng thái</option>
          <option value="IN_STOCK">Còn hàng</option>
          <option value="LOW_STOCK">Sắp hết</option>
          <option value="OUT_OF_STOCK">Hết hàng</option>
        </select>
      </div>

      {error && <div className="inventory-alert error">{error}</div>}
      {message && <div className="inventory-alert success">{message}</div>}

      <div className="inventory-table-wrapper">
        <table className="inventory-table">
          <thead>
            <tr>
              <th>Sản phẩm</th>
              <th>Màu sắc</th>
              <th>Size</th>
              <th>SKU</th>
              <th>Tồn kho</th>
              <th>Trạng thái</th>
              <th>Thao tác</th>
            </tr>
          </thead>

          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7} className="inventory-empty">
                  Đang tải dữ liệu...
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={7} className="inventory-empty">
                  Không tìm thấy biến thể sản phẩm nào.
                </td>
              </tr>
            ) : (
              items.map((item) => {
                const stockStatus = getStockStatus(item.so_luong_ton);
                const changed =
                  quantities[item.ma_bien_the] !==
                  String(item.so_luong_ton);

                return (
                  <tr key={item.ma_bien_the}>
                    <td className="inventory-product-name">
                      {item.ten_sp}
                    </td>

                    <td>
                      <span className="inventory-color">
                        <span
                          className="inventory-color-dot"
                          style={{
                            backgroundColor: item.ma_hex || "#eeeeee",
                          }}
                        />
                        {item.ten_mau}
                      </span>
                    </td>

                    <td>{item.ten_size}</td>

                    <td>
                      <span className="inventory-sku">{item.sku}</span>
                    </td>

                    <td>
                      <input
                        className="inventory-quantity-input"
                        type="number"
                        min="0"
                        step="1"
                        value={quantities[item.ma_bien_the] ?? ""}
                        onChange={(event) =>
                          handleQuantityChange(
                            item.ma_bien_the,
                            event.target.value
                          )
                        }
                      />
                    </td>

                    <td>
                      <span
                        className={`inventory-status ${stockStatus.className}`}
                      >
                        {stockStatus.label}
                      </span>
                    </td>

                    <td>
                      <button
                        className="inventory-save"
                        disabled={
                          !changed || savingId === item.ma_bien_the || staleIds.has(item.ma_bien_the)
                        }
                        onClick={() => handleUpdate(item)}
                      >
                        <Save size={15} />
                        {savingId === item.ma_bien_the
                          ? "Đang lưu"
                          : "Lưu"}
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="inventory-footer">
        Hiển thị {items.length} biến thể sản phẩm
      </div>
    </div>
  );
}

export default AdminInventory;
