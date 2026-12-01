import { useState } from "react";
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
          <p>Hướng dẫn mua hàng</p>
          <p>Chính sách đổi trả</p>
          <p>Chính sách vận chuyển</p>
        </div>

        <div>
          <h3>Về {brandName}</h3>
          <p>Giới thiệu</p>
          <p>Liên hệ</p>
          <p>Điều khoản sử dụng</p>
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
