/**
 * [File]: AdminProducts.tsx
 * [Khu vực]: Admin Page
 * [Mô tả]: Trang quản lý danh sách sản phẩm, tìm kiếm, lọc trạng thái và mở ProductFormModal
 * [Hàm / Thành phần chính]: AdminProducts, loadProducts, data, handleRefresh, reloadProducts, handleDelete, confirmed, result
 */

import { useEffect, useMemo, useState } from "react";
import {
  Search,
  Plus,
  Pencil,
  Trash2,
  RefreshCw,
  Package,
} from "lucide-react";

import {
  getAdminProducts,
  formatPrice,
  getProductImage,
  deleteProduct,
} from "../../services/productService";

import ProductFormModal from "../components/ProductFormModal";
import type { Product } from "../../types/product";

type StatusFilter = "ALL" | Product["trang_thai"];

function AdminProducts() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [keyword, setKeyword] = useState("");
  const [status, setStatus] = useState<StatusFilter>("ALL");
  const [showProductForm, setShowProductForm] = useState(false);
  const [editingProductId, setEditingProductId] = useState<number | undefined>();
  // Tải danh sách sản phẩm khi mở trang
  useEffect(() => {
    let isMounted = true;

    const loadProducts = async () => {
      try {
        const data = await getAdminProducts();

        if (isMounted) {
          setProducts(data);
          setError("");
        }
      } catch (err) {
        console.error("Load admin products error:", err);

        if (isMounted) {
          setError("Không thể tải danh sách sản phẩm. Vui lòng thử lại.");
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    void loadProducts();

    return () => {
      isMounted = false;
    };
  }, []);

  // Làm mới danh sách sản phẩm
  const handleRefresh = async () => {
    try {
      setLoading(true);
      setError("");
      setKeyword("");
      setStatus("ALL");

      const data = await getAdminProducts();
      setProducts(data);
    } catch (err) {
      console.error("Refresh admin products error:", err);
      setError("Không thể tải danh sách sản phẩm. Vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  };

  const reloadProducts = async () => {
  try {
    const data = await getAdminProducts();
    setProducts(data);
    setError("");
  } catch (err) {
    console.error("Reload admin products error:", err);
    setError("Không thể tải danh sách sản phẩm. Vui lòng thử lại.");
  }
};

  const handleDelete = async (product: Product) => {
    const confirmed = window.confirm(
      `Bạn có chắc muốn xóa vĩnh viễn sản phẩm "${product.ten_sp}" không?`
    );

    if (!confirmed) return;

    try {
      const result = await deleteProduct(product.ma_sp);

      alert(result?.message || "Đã xóa sản phẩm thành công.");

      await reloadProducts();
    } catch (err) {
      console.error("Delete product error:", err);

      alert(
        err instanceof Error
          ? err.message
          : "Không thể xóa sản phẩm. Vui lòng thử lại."
      );
    }
  };
  // Lọc sản phẩm theo từ khóa và trạng thái
  const filteredProducts = useMemo(() => {
    return products.filter((product) => {
      const matchesKeyword = product.ten_sp
        .toLowerCase()
        .includes(keyword.trim().toLowerCase());

      const matchesStatus =
        status === "ALL" || product.trang_thai === status;

      return matchesKeyword && matchesStatus;
    });
  }, [products, keyword, status]);

  
  const getStatusLabel = (value: Product["trang_thai"]) => {
    const labels: Record<Product["trang_thai"], string> = {
      NEW: "Mới",
      ON_SALE: "Đang kinh doanh",
      OUT_OF_STOCK: "Hết hàng",
      HIDDEN: "Đã ẩn",
    };

    return labels[value] ?? value;
  };

  return (
    <div className="admin-products">
      <div className="admin-page-heading">
        <div>
          <span className="admin-eyebrow">EVA MANAGEMENT</span>
          <h1>Sản phẩm</h1>
          <p>Quản lý danh sách sản phẩm của cửa hàng EVA.</p>
        </div>

        <button
          type="button"
          className="admin-primary-button"
          onClick={() => {
            setEditingProductId(undefined);
            setShowProductForm(true);
          }}
        >
          <Plus size={17} />
          Thêm sản phẩm
        </button>
      </div>

      <div className="admin-product-toolbar">
        <div className="admin-product-search">
          <Search size={18} />
          <input
            type="text"
            placeholder="Tìm theo tên sản phẩm..."
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
          />
        </div>

        <select
          className="admin-product-filter"
          value={status}
          onChange={(event) =>
            setStatus(event.target.value as StatusFilter)
          }
        >
          <option value="ALL">Tất cả trạng thái</option>
          <option value="NEW">Mới</option>
          <option value="ON_SALE">Đang kinh doanh</option>
          <option value="OUT_OF_STOCK">Hết hàng</option>
        </select>

        <button
          type="button"
          className="admin-secondary-button"
          onClick={() => void handleRefresh()}
          disabled={loading}
          title="Làm mới"
        >
          <RefreshCw size={16} />
          Làm mới
        </button>
      </div>

      <div className="admin-product-summary">
        <span>
          Có <strong>{filteredProducts.length}</strong> sản phẩm
        </span>
        <span>Tổng cộng: {products.length} sản phẩm</span>
      </div>

      <div className="admin-table-wrapper">
        {loading ? (
          <div className="admin-table-message">
            Đang tải danh sách sản phẩm...
          </div>
        ) : error ? (
          <div className="admin-table-message admin-table-error">
            {error}
            <button
              type="button"
              onClick={() => void handleRefresh()}
            >
              Thử lại
            </button>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="admin-table-message">
            <Package size={30} />
            <strong>Không tìm thấy sản phẩm</strong>
            <span>Thử thay đổi từ khóa hoặc trạng thái lọc.</span>
          </div>
        ) : (
          <table className="admin-product-table">
            <thead>
              <tr>
                <th>SẢN PHẨM</th>
                <th>GIÁ BÁN</th>
                <th>TRẠNG THÁI</th>
                <th>LƯỢT BÁN</th>
                <th>THAO TÁC</th>
              </tr>
            </thead>

            <tbody>
              {filteredProducts.map((product) => (
                <tr key={product.ma_sp}>
                  <td>
                    <div className="admin-product-cell">
                      <img
                        src={getProductImage(product)}
                        alt={product.ten_sp}
                      />
                      <div>
                        <strong>{product.ten_sp}</strong>
                        <span>Mã SP: {product.ma_sp}</span>
                      </div>
                    </div>
                  </td>

                  <td>
                    <div className="admin-product-price">
                      <strong>
                        {formatPrice(
                          product.gia_khuyen_mai ?? product.gia
                        )}
                      </strong>

                      {product.gia_khuyen_mai !== null &&
                        product.gia_khuyen_mai !== undefined && (
                          <del>{formatPrice(product.gia)}</del>
                        )}
                    </div>
                  </td>

                  <td>
                    <span
                      className={`admin-product-status status-${product.trang_thai.toLowerCase()}`}
                    >
                      {getStatusLabel(product.trang_thai)}
                    </span>
                  </td>

                  <td>{product.luot_ban ?? 0}</td>

                  <td>
                    <div className="admin-product-actions">
                      {/* Nút sửa */}
                      <button
                        type="button"
                        aria-label="Sửa sản phẩm"
                        title="Sửa sản phẩm"
                        onClick={() => {
                          setEditingProductId(product.ma_sp);
                          setShowProductForm(true);
                        }}
                      >
                        <Pencil size={16} />
                      </button>

                      {/* Nút xóa sản phẩm */}
                      <button
                        type="button"
                        aria-label="Xóa sản phẩm"
                        title="Xóa sản phẩm"
                        className="delete"
                        onClick={() => void handleDelete(product)}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {showProductForm && (
        <ProductFormModal
          productId={editingProductId}
          onClose={() => {
            setShowProductForm(false);
            setEditingProductId(undefined);
          }}
          onSuccess={() => {
            setShowProductForm(false);
            setEditingProductId(undefined);
            void handleRefresh();
          }}
        />
      )}
    </div>
  );
}

export default AdminProducts;
