import { useEffect, useState } from "react";
import { ArrowRight, Clock, Flame } from "lucide-react";
import { Link } from "react-router-dom";
import { useFlashSale } from "../../hooks/useFlashSale";
import { formatPrice } from "../../services/productService";
import "../../styles/flash-sale.css";

export default function FlashSaleBanner() {
  const { schedule, clockOffset } = useFlashSale();
  const sale = schedule?.data;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!sale) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [sale]);

  if (!sale || sale.luot_con_lai <= 0 || now + clockOffset >= Number(sale.ends_at)) return null;

  const running = now + clockOffset >= Number(sale.starts_at);
  const target = Number(running ? sale.ends_at : sale.starts_at);
  const seconds = Math.max(0, Math.ceil((target - now - clockOffset) / 1000));
  const countdown = [
    [Math.floor(seconds / 86400), "Ngày"],
    [Math.floor(seconds / 3600) % 24, "Giờ"],
    [Math.floor(seconds / 60) % 60, "Phút"],
    [seconds % 60, "Giây"],
  ] as const;
  const discount = sale.loai_giam === "PERCENT"
    ? `${Number(sale.gia_tri_giam)}%`
    : formatPrice(sale.gia_tri_giam);
  const categoryId = sale.pham_vi_ap_dung === "CATEGORY" ? sale.ma_dm_ap_dung : null;
  const scope = categoryId ? sale.ten_dm : "Toàn cửa hàng";

  return (
    <section className="eva-flash-sale container" aria-label="Flash Sale">
      <div className="eva-flash-sale-card">
        <div className="eva-flash-sale-content">
          <span className="eva-flash-sale-label"><Flame size={17} aria-hidden="true" /> Flash Sale</span>
          <h2>{sale.ten_voucher}</h2>
          <p>
            Giảm {discount}{sale.loai_giam === "PERCENT" && sale.giam_toi_da != null
              ? ` (tối đa ${formatPrice(sale.giam_toi_da)})`
              : ""}
            {scope && <> · {scope}</>}
          </p>
          <p>Còn {sale.luot_con_lai.toLocaleString("vi-VN")} lượt</p>
          <Link to={categoryId ? `/products?categoryId=${categoryId}` : "/products"}>
            Xem sản phẩm <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
        <div className="eva-flash-sale-timer">
          <p><Clock size={16} aria-hidden="true" /> {running ? "Đang diễn ra · Kết thúc sau" : "Bắt đầu sau"}</p>
          <div className="eva-flash-sale-countdown" role="timer">
            {countdown.map(([value, label]) => (
              <div key={label}>
                <strong>{String(value).padStart(2, "0")}</strong>
                <span>{label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
