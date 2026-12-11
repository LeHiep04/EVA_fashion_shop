
import { useCallback, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Eye, RefreshCw, Search, ShoppingBag } from "lucide-react";

import { getMyOrders } from "../services/orderService";
import { formatPrice } from "../services/productService";
import { useOrderQuery } from "../hooks/useOrderQuery";
import { getOrderPaymentStatusLabel, getOrderStatusLabel, orderStatusLabels } from "../utils/orderStatus";

import "../styles/my-orders.css";

function MyOrders() {
  const [params, setParams] = useSearchParams();
  const keyword = (params.get("keyword") ?? "").slice(0,120);
  const requestedStatus = params.get("status") ?? "ALL";
  const status = Object.hasOwn(orderStatusLabels, requestedStatus) ? requestedStatus : "ALL";
  const load = useCallback((signal: AbortSignal) => getMyOrders(signal,{keyword,status}),[keyword,status]);
  const { data: orders = [], loading, error, reload } = useOrderQuery(load, "Không thể tải danh sách đơn hàng.");
  const filtered = Boolean(keyword || status !== "ALL");

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const term = String(form.get("keyword") ?? "").trim();
    const stage = String(form.get("status") ?? "ALL");
    setParams({ ...(term && { keyword: term }), ...(stage !== "ALL" && { status: stage }) });
  }

  const formatDate = (date: string) => {
    return new Date(date).toLocaleString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Ho_Chi_Minh",
    });
  };

  return (
    <main className="my-orders-page">
      <div className="my-orders-container">
        <div className="my-orders-breadcrumb">
          <Link to="/">Trang chủ</Link>
          <span>/</span>
          <span>Đơn hàng của tôi</span>
        </div>

        <header className="my-orders-heading">
          <span>ĐƠN HÀNG</span>
          <h1>Đơn hàng của tôi<span>.</span></h1>
          <p>Theo dõi và quản lý các đơn hàng tại EVA.</p>
          <button type="button" className="order-query-refresh" onClick={reload} disabled={loading}>
            <RefreshCw size={16} /> {error ? "Thử lại" : "Làm mới"}
          </button>
        </header>

        <form className="my-order-filters" key={`${status}:${keyword}`} onSubmit={search}>
          <label>Tìm đơn hàng<input name="keyword" type="search" defaultValue={keyword} maxLength={120} placeholder="Mã đơn, tên sản phẩm hoặc SKU" /></label>
          <label>Trạng thái<select aria-label="Trạng thái" name="status" defaultValue={status}>
            <option value="ALL">Tất cả trạng thái</option>
            {Object.entries(orderStatusLabels).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <button type="submit" className="order-query-refresh"><Search size={16} /> Áp dụng</button>
          {filtered && <Link to="/orders">Xóa bộ lọc</Link>}
        </form>

        {loading ? (
          <div className="my-orders-message" role="status">Đang tải đơn hàng...</div>
        ) : error ? (
          <div className="my-orders-message error" role="alert">{error}</div>
        ) : orders.length === 0 ? (
          <div className="my-orders-empty">
            <ShoppingBag size={44} />
            <h2>{filtered ? "Không có đơn hàng phù hợp" : "Bạn chưa có đơn hàng nào"}</h2>
            {filtered ? <Link to="/orders">Xem tất cả đơn hàng</Link> : <Link to="/products">Khám phá sản phẩm</Link>}
          </div>
        ) : (
          <div className="my-orders-list">
            {orders.map((order) => (
              <article className="my-order-card" key={order.ma_dh}>
                <div className="my-order-top">
                  <div>
                    <span className="my-order-label">MÃ ĐƠN HÀNG</span>
                    <strong>#{order.ma_dh}</strong>
                  </div>

                  <span
                    className={`my-order-status status-${order.trang_thai.toLowerCase()}`}
                  >
                    {getOrderStatusLabel(order.trang_thai)}
                  </span>
                </div>

                <div className="my-order-info">
                  <div>
                    <span>Ngày đặt hàng</span>
                    <strong>{formatDate(order.ngay_dat)}</strong>
                  </div>

                  <div>
                    <span>Sản phẩm</span>
                    <strong>
                      {Number(order.tong_so_luong)} sản phẩm
                    </strong>
                  </div>

                  <div>
                    <span>Thanh toán</span>
                    <strong>
                      {order.phuong_thuc === "COD"
                        ? "Thanh toán khi nhận hàng"
                        : order.phuong_thuc === "BANKING" ? "Chuyển khoản ngân hàng" : order.phuong_thuc || "Chưa xác định"}
                    </strong>
                    <span>{order.phuong_thuc === "BANKING" && order.trang_thai_thanh_toan === "PAID"
                      ? "Xem xác minh trong chi tiết" : getOrderPaymentStatusLabel(order) ?? "Chưa xác định"}</span>
                  </div>
                </div>

                <div className="my-order-bottom">
                  <div>
                    <span>Tổng thanh toán</span>
                    <strong>{formatPrice(Number(order.tong_tien))}</strong>
                  </div>

                  <Link to={`/orders/${order.ma_dh}`}>
                    <Eye size={16} />
                    Xem chi tiết
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}

export default MyOrders;
