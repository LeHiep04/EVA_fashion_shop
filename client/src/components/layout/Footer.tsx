import { Link } from "react-router-dom";
import { useStoreSettings } from "../../contexts/storeSettingsContext";
import StoreBrand from "./StoreBrand";

const Footer = () => {
  const { settings, status } = useStoreSettings();
  const phone = settings.contact_phone.replace(/[^\d+]/g, "");
  const email = encodeURIComponent(settings.contact_email).replace("%40", "@");

  return (
    <footer className="footer" aria-busy={status === "loading"}>
      <div className="footer-content">
        <div className="footer-brand">
          <h2><StoreBrand name={settings.brand_name} logoUrl={settings.logo_url} /></h2>
          {settings.tagline && <p>{settings.tagline}</p>}
          {settings.description && <span>{settings.description}</span>}
        </div>

        <div>
          <h3>Hỗ trợ khách hàng</h3>
          <p><Link to="/huong-dan-mua-hang">Hướng dẫn mua hàng</Link></p>
          <p><Link to="/chinh-sach-doi-tra">Chính sách đổi trả</Link></p>
          <p><Link to="/chinh-sach-van-chuyen">Chính sách vận chuyển</Link></p>
        </div>

        <div>
          <h3>Về {settings.brand_name}</h3>
          <p><Link to="/about">Giới thiệu</Link></p>
          <p><Link to="/lien-he">Liên hệ</Link></p>
          <p><Link to="/dieu-khoan-su-dung">Điều khoản sử dụng</Link></p>
        </div>

        {(settings.contact_email || settings.contact_phone || settings.address) && (
          <div className="footer-contact">
            <h3>Liên hệ</h3>
            {settings.contact_email && <p>Email: <a href={`mailto:${email}`}>{settings.contact_email}</a></p>}
            {settings.contact_phone && <p>Đường dây hỗ trợ: <a href={`tel:${phone}`}>{settings.contact_phone}</a></p>}
            {settings.address && <p>Địa chỉ: {settings.address}</p>}
          </div>
        )}
      </div>

      {(settings.footer_copyright || status === "error") && (
        <div className="footer-bottom">
          {settings.footer_copyright}
          {status === "error" && <small className="footer-settings-status" role="status">Đang hiển thị thông tin cửa hàng mặc định.</small>}
        </div>
      )}
    </footer>
  );
};

export default Footer;
