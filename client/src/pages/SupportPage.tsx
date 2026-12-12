import { Link } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  CreditCard,
  Mail,
  MapPin,
  PackageCheck,
  Phone,
  RefreshCcw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Truck,
} from "lucide-react";
import { useStoreSettings } from "../contexts/storeSettingsContext";
import { formatShippingMoney } from "../utils/shippingPolicy";
import "../styles/support-page.css";

export type SupportPageType =
  | "shopping-guide"
  | "return-policy"
  | "shipping-policy"
  | "contact"
  | "terms";

interface SupportPageProps {
  type: SupportPageType;
}

const navItems: { type: SupportPageType; to: string; label: string }[] = [
  { type: "shopping-guide", to: "/huong-dan-mua-hang", label: "Hướng dẫn mua hàng" },
  { type: "return-policy", to: "/chinh-sach-doi-tra", label: "Chính sách đổi trả" },
  { type: "shipping-policy", to: "/chinh-sach-van-chuyen", label: "Chính sách vận chuyển" },
  { type: "contact", to: "/lien-he", label: "Liên hệ hỗ trợ" },
  { type: "terms", to: "/dieu-khoan-su-dung", label: "Điều khoản sử dụng" },
];

const SupportPage = ({ type }: SupportPageProps) => {
  const { settings, shippingPolicy } = useStoreSettings();

  const brandName = settings.brand_name?.trim() || "EVA";
  const email = settings.contact_email?.trim() || "Chưa cập nhật";
  const phone = settings.contact_phone?.trim() || "Chưa cập nhật";
  const address = settings.address?.trim() || "Chưa cập nhật";

  const meta: Record<SupportPageType, { eyebrow: string; title: string; lead: string }> = {
    "shopping-guide": {
      eyebrow: "HỖ TRỢ KHÁCH HÀNG",
      title: "Hướng dẫn mua hàng",
      lead: `Quy trình đặt hàng nhanh chóng, an toàn và tích hợp thử đồ ảo AI tại ${brandName}.`,
    },
    "return-policy": {
      eyebrow: "HỖ TRỢ KHÁCH HÀNG",
      title: "Chính sách đổi trả",
      lead: `${brandName} hỗ trợ đổi size, đổi mẫu linh hoạt trong vòng 7 ngày để bạn luôn an tâm mua sắm.`,
    },
    "shipping-policy": {
      eyebrow: "HỖ TRỢ KHÁCH HÀNG",
      title: "Chính sách vận chuyển",
      lead: "Theo dõi minh bạch từng chặng xử lý đơn hàng và giao hàng toàn quốc qua Giao Hàng Nhanh (GHN).",
    },
    contact: {
      eyebrow: `VỀ ${brandName.toUpperCase()}`,
      title: "Liên hệ với chúng tôi",
      lead: "Đội ngũ tư vấn phong cách và chăm sóc khách hàng luôn sẵn sàng hỗ trợ bạn.",
    },
    terms: {
      eyebrow: `VỀ ${brandName.toUpperCase()}`,
      title: "Điều khoản sử dụng",
      lead: `Quy định chung khi truy cập, đặt hàng và sử dụng dịch vụ tại ${brandName}.`,
    },
  };

  const current = meta[type];

  return (
    <main className="support-page">
      <section className="support-hero">
        <div className="support-container">
          <div className="support-breadcrumb">
            <Link to="/">Trang chủ</Link>
            <span>/</span>
            <span>{current.title}</span>
          </div>
          <span className="support-eyebrow">{current.eyebrow}</span>
          <h1>
            {current.title}
            <span>.</span>
          </h1>
          <p>{current.lead}</p>
        </div>
      </section>

      <section className="support-body">
        <div className="support-container support-layout">
          <aside className="support-sidebar" aria-label="Danh mục hỗ trợ">
            <h3>Trung tâm hỗ trợ</h3>
            <nav>
              {navItems.map((item) => (
                <Link
                  key={item.type}
                  to={item.to}
                  className={item.type === type ? "active" : undefined}
                >
                  {item.label}
                </Link>
              ))}
              <Link to="/about">Về {brandName}</Link>
            </nav>
          </aside>

          <div className="support-content">
            {type === "shopping-guide" && (
              <>
                <div className="support-steps">
                  <article className="support-step-card">
                    <div className="support-step-icon">
                      <Search size={20} />
                    </div>
                    <div>
                      <span className="support-step-num">Bước 01</span>
                      <h2>Tìm kiếm & lựa chọn sản phẩm</h2>
                      <p>
                        Truy cập mục <Link to="/products">Sản phẩm</Link>, dùng thanh tìm kiếm
                        hoặc bộ lọc danh mục, mức giá để chọn thiết kế yêu thích. Bạn cũng có thể
                        hỏi <strong>Trợ lý AI</strong> ở góc phải màn hình để nhận gợi ý phối đồ
                        và chọn size theo chiều cao, cân nặng.
                      </p>
                    </div>
                  </article>

                  <article className="support-step-card">
                    <div className="support-step-icon">
                      <Sparkles size={20} />
                    </div>
                    <div>
                      <span className="support-step-num">Bước 02</span>
                      <h2>Chọn kích thước, màu sắc & Thử đồ ảo AI</h2>
                      <p>
                        Tại trang chi tiết sản phẩm, chọn <strong>Kích thước</strong> và{" "}
                        <strong>Màu sắc</strong> phù hợp. Bấm nút{" "}
                        <strong>“Thử đồ ảo bằng AI”</strong> để tải ảnh của bạn và xem trước
                        trang phục khi mặc lên người.
                      </p>
                    </div>
                  </article>

                  <article className="support-step-card">
                    <div className="support-step-icon">
                      <ShoppingBag size={20} />
                    </div>
                    <div>
                      <span className="support-step-num">Bước 03</span>
                      <h2>Kiểm tra giỏ hàng & áp dụng mã giảm giá</h2>
                      <p>
                        Nhấn <strong>Thêm vào giỏ hàng</strong>, mở{" "}
                        <Link to="/cart">Giỏ hàng</Link> để điều chỉnh số lượng hoặc xóa sản phẩm
                        trước khi chuyển sang bước thanh toán.
                      </p>
                    </div>
                  </article>

                  <article className="support-step-card">
                    <div className="support-step-icon">
                      <CreditCard size={20} />
                    </div>
                    <div>
                      <span className="support-step-num">Bước 04</span>
                      <h2>Nhập địa chỉ & chọn phương thức thanh toán</h2>
                      <p>
                        Chọn hoặc thêm địa chỉ giao hàng, áp dụng mã <strong>Voucher</strong> (nếu
                        có) và chọn 1 trong 2 hình thức thanh toán:
                      </p>
                      <ul>
                        <li>
                          <strong>Thanh toán khi nhận hàng (COD):</strong> Kiểm tra kiện hàng và
                          thanh toán tiền mặt trực tiếp cho nhân viên giao hàng.
                        </li>
                        <li>
                          <strong>Chuyển khoản VietQR (SePay):</strong> Quét mã QR trên màn hình,
                          hệ thống xác nhận thanh toán sau khi đối soát giao dịch thành công.
                        </li>
                      </ul>
                    </div>
                  </article>

                  <article className="support-step-card">
                    <div className="support-step-icon">
                      <PackageCheck size={20} />
                    </div>
                    <div>
                      <span className="support-step-num">Bước 05</span>
                      <h2>Theo dõi vận chuyển trực tuyến</h2>
                      <p>
                        Vào mục <Link to="/orders">Đơn hàng của tôi</Link> để theo dõi chi tiết
                        từng giai đoạn xử lý: <em>Chờ xác nhận → Đã xác nhận → Đang đóng gói →
                        Chờ đơn vị vận chuyển lấy hàng → Đang giao hàng → Hoàn thành</em>.
                      </p>
                    </div>
                  </article>
                </div>

                <div className="support-cta">
                  <div>
                    <h3>Sẵn sàng khám phá bộ sưu tập mới?</h3>
                    <p>Trải nghiệm mua sắm thông minh cùng trợ lý thời trang AI của {brandName}.</p>
                  </div>
                  <Link to="/products" className="support-cta-btn">
                    Mua sắm ngay
                    <ArrowRight size={17} />
                  </Link>
                </div>
              </>
            )}

            {type === "return-policy" && (
              <div className="support-article">
                <div className="support-highlight-grid">
                  <div className="support-highlight-box">
                    <RefreshCcw size={22} />
                    <h3>Đổi trả trong 7 ngày</h3>
                    <p>Tính từ thời điểm bạn nhận được đơn hàng thành công.</p>
                  </div>
                  <div className="support-highlight-box">
                    <ShieldCheck size={22} />
                    <h3>Miễn phí khi lỗi NSX</h3>
                    <p>Hỗ trợ 100% phí vận chuyển nếu sản phẩm lỗi hoặc giao nhầm.</p>
                  </div>
                </div>

                <h2>1. Điều kiện áp dụng đổi trả</h2>
                <ul>
                  <li>Sản phẩm còn nguyên tem mác, chưa qua giặt ủi, chỉnh sửa và không có mùi lạ.</li>
                  <li>Có hóa đơn điện tử hoặc mã đơn hàng đặt trực tiếp trên hệ thống {brandName}.</li>
                  <li>Hỗ trợ đổi kích thước, đổi màu sắc hoặc đổi sang sản phẩm khác có giá trị tương đương trở lên.</li>
                </ul>

                <h2>2. Quy trình yêu cầu đổi trả</h2>
                <ol>
                  <li>Liên hệ Hotline <strong>{phone}</strong> hoặc Email <strong>{email}</strong> kèm mã đơn hàng và ảnh sản phẩm.</li>
                  <li>Nhân viên {brandName} xác nhận tình trạng và hướng dẫn gửi hàng hoàn về kho.</li>
                  <li>Ngay khi nhận lại hàng đạt điều kiện, {brandName} gửi sản phẩm đổi mới hoặc hoàn tiền trong 1–3 ngày làm việc.</li>
                </ol>
              </div>
            )}

            {type === "shipping-policy" && (
              <div className="support-article">
                <div className="support-highlight-grid">
                  <div className="support-highlight-box">
                    <Truck size={22} />
                    <h3>Đối tác Giao Hàng Nhanh</h3>
                    <p>Phí vận chuyển được ước tính tự động theo địa chỉ nhận hàng thực tế.</p>
                  </div>
                  <div className="support-highlight-box">
                    <Clock size={22} />
                    <h3>Giao hàng 1 – 4 ngày</h3>
                    <p>Nội thành TP.HCM 1–2 ngày; các tỉnh thành khác 2–4 ngày làm việc.</p>
                  </div>
                </div>

                <h2>1. Phí vận chuyển</h2>
                {shippingPolicy ? <p>
                  {brandName} miễn phí vận chuyển khi tổng tiền sản phẩm sau mọi khoản giảm giá hợp lệ đạt từ{" "}
                  <strong>{formatShippingMoney(shippingPolicy.threshold)}</strong>, chưa gồm phí vận chuyển.
                  Dưới ngưỡng này, khách hàng trả phí theo báo giá GHN tại Checkout.
                </p> : <p>Vui lòng kiểm tra chính sách miễn phí và phí vận chuyển theo địa chỉ tại Checkout.</p>}
                <p>{brandName} chịu cước GHN cho đơn đủ điều kiện sau khi địa chỉ và báo giá được xác nhận.</p>

                <h2>2. Quy trình xử lý & giao nhận đơn hàng</h2>
                <ol>
                  <li><strong>Chờ xác nhận:</strong> Đơn hàng mới được ghi nhận trên hệ thống.</li>
                  <li><strong>Đã xác nhận:</strong> Cửa hàng xác thực đơn hàng và tồn kho.</li>
                  <li><strong>Đang đóng gói:</strong> Kiểm tra chất lượng sản phẩm và đóng gói tiêu chuẩn.</li>
                  <li><strong>Chờ đơn vị vận chuyển lấy hàng:</strong> Đã hoàn tất đóng gói, tạo mã vận đơn và chờ bưu tá tới nhận.</li>
                  <li><strong>Đang giao hàng:</strong> Bưu tá đang giao kiện hàng tới địa chỉ của bạn.</li>
                  <li><strong>Hoàn thành:</strong> Khách hàng đã nhận hàng thành công.</li>
                </ol>

                <h2>3. Quyền lợi kiểm tra hàng</h2>
                <p>
                  Khách hàng có thể kiểm tra tình trạng bên ngoài kiện hàng khi nhận.
                  Việc mở kiện hàng thực hiện theo chính sách giao nhận của cửa hàng.
                </p>
              </div>
            )}

            {type === "contact" && (
              <div className="support-article">
                <div className="support-contact-grid">
                  <div className="support-contact-card">
                    <Phone size={22} />
                    <h3>Hotline hỗ trợ</h3>
                    <strong>{phone}</strong>
                    <p>8:30 – 21:30 tất cả các ngày trong tuần</p>
                  </div>

                  <div className="support-contact-card">
                    <Mail size={22} />
                    <h3>Email chăm sóc khách hàng</h3>
                    <strong>{email}</strong>
                    <p>Phản hồi trong vòng 24 giờ làm việc</p>
                  </div>

                  <div className="support-contact-card">
                    <MapPin size={22} />
                    <h3>Địa chỉ cửa hàng</h3>
                    <strong>{address}</strong>
                    <p>Chào đón khách hàng đến trải nghiệm trực tiếp</p>
                  </div>
                </div>

                <div className="support-note-box">
                  <CheckCircle2 size={20} />
                  <p>
                    Cần tư vấn nhanh về kích thước, phối đồ hoặc tìm sản phẩm? Hãy bấm vào biểu
                    tượng <strong>Chat AI</strong> ở góc dưới bên phải để được hỗ trợ ngay lập tức!
                  </p>
                </div>
              </div>
            )}

            {type === "terms" && (
              <div className="support-article">
                <h2>1. Tài khoản & bảo mật</h2>
                <p>
                  Khách hàng có trách nhiệm bảo mật thông tin đăng nhập và cung cấp chính xác địa
                  chỉ, số điện thoại khi đặt hàng để đảm bảo việc giao nhận thuận lợi.
                </p>

                <h2>2. Giá bán & khuyến mãi</h2>
                <p>
                  Giá sản phẩm hiển thị đã bao gồm các chương trình khuyến mãi đang áp dụng tại
                  thời điểm đặt hàng. Mã giảm giá (Voucher) được áp dụng theo điều kiện đơn tối
                  thiểu và thời hạn hiệu lực.
                </p>

                <h2>3. Thanh toán & xử lý đơn hàng</h2>
                <p>
                  Với đơn chuyển khoản VietQR (SePay), đơn hàng được tự động xác nhận thanh toán
                  ngay khi hệ thống nhận đúng số tiền và nội dung chuyển khoản. {brandName} có quyền
                  liên hệ xác minh với các đơn hàng có dấu hiệu bất thường.
                </p>

                <h2>4. Quyền riêng tư dữ liệu</h2>
                <p>
                  Khi sử dụng tính năng thử đồ ảo AI, hình ảnh được gửi đến
                  dịch vụ xử lý AI sau khi khách hàng đồng ý. Hệ thống EVA
                  không lưu trữ lâu dài ảnh cá nhân gốc. Ảnh kết quả được
                  lưu riêng tư tối đa 30 ngày và khách hàng có thể chủ động
                  xóa ảnh trong lịch sử thử đồ.
                </p>
              </div>
            )}
          </div>
        </div>
      </section>
    </main>
  );
};

export default SupportPage;
