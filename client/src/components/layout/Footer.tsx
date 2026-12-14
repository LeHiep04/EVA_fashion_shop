/**
 * [File]: Footer.tsx
 * [Khu vực]: Layout Dùng chung
 * [Mô tả]: Chân trang: logo, slogan, link chính sách hỗ trợ, thông tin liên hệ và bản quyền từ StoreSettings
 * [Hàm / Thành phần chính]: Footer, brandName, tagline, description, email, phone, address, copyright
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { useStoreSettings } from "../../contexts/store-settings-context";

const Footer = () => {
  const { settings } = useStoreSettings();
  const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);

  const brandName = settings.ten_thuong_hieu?.trim() || "EVA";
  const tagline = settings.tagline?.trim() || "Thanh lịch & phong cách";
  const description =
    settings.mo_ta?.trim() || "Tôn vinh vẻ đẹp riêng của bạn qua từng phong cách.";
  const email = settings.email_lien_he?.trim() || "support@eva-fashion.vn";
  const phone = settings.so_dien_thoai?.trim() || "1900 0000";
  const address = settings.dia_chi?.trim() || "";
  const copyright =
    settings.copyright_footer?.trim() || `© 2026 ${brandName}. Bảo lưu mọi quyền.`;
  const hasImageLogo =
    Boolean(settings.url_logo?.trim()) && failedLogoUrl !== settings.url_logo;

  return (
    <footer className="footer">
      <div className="footer-content">
        <div className="footer-brand">
          {hasImageLogo ? (
            <img
              src={settings.url_logo}
              alt={brandName}
              className="footer-logo-image"
              onError={() => setFailedLogoUrl(settings.url_logo)}
            />
          ) : (
            <h2>{brandName}.</h2>
          )}
          {tagline && <p>{tagline}</p>}
          {description && <span>{description}</span>}
        </div>

        <div>
          <h3>Hỗ trợ khách hàng</h3>
          <p>
            <Link to="/huong-dan-mua-hang" className="footer-link">
              Hướng dẫn mua hàng
            </Link>
          </p>
          <p>
            <Link to="/chinh-sach-doi-tra" className="footer-link">
              Chính sách đổi trả
            </Link>
          </p>
          <p>
            <Link to="/chinh-sach-van-chuyen" className="footer-link">
              Chính sách vận chuyển
            </Link>
          </p>
        </div>

        <div>
          <h3>Về {brandName}</h3>
          <p>
            <Link to="/about" className="footer-link">
              Giới thiệu
            </Link>
          </p>
          <p>
            <Link to="/lien-he" className="footer-link">
              Liên hệ
            </Link>
          </p>
          <p>
            <Link to="/dieu-khoan-su-dung" className="footer-link">
              Điều khoản sử dụng
            </Link>
          </p>
        </div>

        <div>
          <h3>Liên hệ</h3>
          {email && <p>Email: {email}</p>}
          {phone && <p>Đường dây hỗ trợ: {phone}</p>}
          {address && <p>Địa chỉ: {address}</p>}
        </div>
      </div>

      <div className="footer-bottom">{copyright}</div>
    </footer>
  );
};

export default Footer;
