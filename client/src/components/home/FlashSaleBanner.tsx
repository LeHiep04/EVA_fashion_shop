/**
 * [File]: FlashSaleBanner.tsx
 * [Khu vực]: Component Trang chủ
 * [Mô tả]: Banner Flash Sale đếm ngược thời gian thực và nút copy nhanh mã giảm giá
 * [Hàm / Thành phần chính]: parseCountdown, totalSeconds, days, hours, minutes, seconds, FlashSaleBanner, fetchSale
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Flame, Copy, Check, ArrowRight, Clock } from "lucide-react";
import {
  getFeaturedFlashSale,
  type FlashSaleCampaign,
} from "../../services/voucherService";

function parseCountdown(ms: number) {
  if (ms <= 0) return { days: 0, hours: 0, minutes: 0, seconds: 0 };
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return { days, hours, minutes, seconds };
}

function FlashSaleBanner() {
  const [sale, setSale] = useState<FlashSaleCampaign | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const fetchSale = async () => {
      try {
        const data = await getFeaturedFlashSale();
        if (!cancelled && data) {
          setSale(data);
        }
      } catch (err) {
        console.warn("Không tải được Flash Sale:", err);
      }
    };

    void fetchSale();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  if (!sale) return null;

  const targetMs = sale.target_timestamp;
  const remainingMs = Math.max(0, targetMs - now);

  if (remainingMs <= 0 && sale.is_running) {
    return null;
  }

  const { days, hours, minutes, seconds } = parseCountdown(remainingMs);
  const pad = (n: number) => String(n).padStart(2, "0");

  const isPercent = sale.loai_giam === "PERCENT";
  const discountText = isPercent
    ? `GIẢM ${Number(sale.gia_tri_giam)}%`
    : `GIẢM ${Number(sale.gia_tri_giam).toLocaleString("vi-VN")}Đ`;

  const handleCopy = () => {
    navigator.clipboard.writeText(sale.ma_code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <section className="flash-sale-home-section container">
      <div className="flash-sale-home-card">
        <div className="flash-sale-content">
          <div className="flash-sale-badge">
            <Flame size={18} className="flame-icon" />
            <span>SỰ KIỆN FLASH SALE ĐẶC BIỆT</span>
          </div>

          <h2 className="flash-sale-title">{sale.ten_voucher}</h2>

          <div className="flash-sale-highlight">
            <span className="flash-sale-tag">{discountText}</span>
            <span className="flash-sale-desc">
              Áp dụng cho tất cả sản phẩm thời trang thiết kế EVA
            </span>
          </div>

          <div className="flash-sale-actions">
            <button
              type="button"
              className="flash-sale-copy-btn"
              onClick={handleCopy}
            >
              <span>Mã giảm giá:</span>
              <strong>{sale.ma_code}</strong>
              {copied ? <Check size={16} /> : <Copy size={16} />}
              {copied && <span className="copy-tooltip">Đã copy!</span>}
            </button>

            <Link to="/products" className="flash-sale-cta-btn">
              <span>Săn Sale ngay</span>
              <ArrowRight size={16} />
            </Link>
          </div>
        </div>

        <div className="flash-sale-countdown-side">
          <span className="countdown-side-title">
            <Clock size={16} />
            {sale.is_running
              ? "KẾT THÚC SAU"
              : "SẮP BẮT ĐẦU TRONG"}
          </span>

          <div className="flash-sale-clock">
            <div className="clock-col">
              <span className="clock-num">{pad(days)}</span>
              <span className="clock-label">Ngày</span>
            </div>
            <span className="clock-sep">:</span>
            <div className="clock-col">
              <span className="clock-num">{pad(hours)}</span>
              <span className="clock-label">Giờ</span>
            </div>
            <span className="clock-sep">:</span>
            <div className="clock-col">
              <span className="clock-num">{pad(minutes)}</span>
              <span className="clock-label">Phút</span>
            </div>
            <span className="clock-sep">:</span>
            <div className="clock-col">
              <span className="clock-num">{pad(seconds)}</span>
              <span className="clock-label">Giây</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default FlashSaleBanner;
