/**
 * [File]: Profile.tsx
 * [Khu vực]: Trang Khách hàng (Đăng nhập)
 * [Mô tả]: Trang hồ sơ cá nhân: đổi thông tin, upload avatar Cloudinary và đổi/tạo mật khẩu
 * [Hàm / Thành phần chính]: Profile, fileInputRef, requiresCurrentPassword, handleAvatarChange, file, msg, handleSubmit, updated
 */
import { useState, useRef } from "react";
import {
  User,
  Mail,
  Phone,
  Calendar,
  Camera,
  CheckCircle2,
  AlertCircle,
  Save,
  Loader2,
  Lock,
  Eye,
  EyeOff,
  KeyRound,
} from "lucide-react";
import { useAuth } from "../contexts/useAuth";
import {
  updateProfile,
  uploadAvatar,
  changePassword,
} from "../services/authService";
import "../styles/profile.css";

export default function Profile() {
  const { user, updateUser } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [hoTen, setHoTen] = useState(() => user?.ho_ten || "");
  const [soDienThoai, setSoDienThoai] = useState(() => user?.so_dien_thoai || "");
  const [gioiTinh, setGioiTinh] = useState(() => user?.gioi_tinh || "NU");
  const [ngaySinh, setNgaySinh] = useState(() =>
    user?.ngay_sinh ? String(user.ngay_sinh).split("T")[0] : ""
  );
  const [syncedUserId, setSyncedUserId] = useState<number | null>(
    () => user?.ma_tk ?? null
  );

  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  // State đổi mật khẩu
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [pwSuccessMsg, setPwSuccessMsg] = useState("");
  const [pwErrorMsg, setPwErrorMsg] = useState("");

  if (user && user.ma_tk !== syncedUserId) {
    setSyncedUserId(user.ma_tk);
    setHoTen(user.ho_ten || "");
    setSoDienThoai(user.so_dien_thoai || "");
    setGioiTinh(user.gioi_tinh || "NU");
    setNgaySinh(user.ngay_sinh ? String(user.ngay_sinh).split("T")[0] : "");
  }

  const requiresCurrentPassword = user?.has_password !== false;

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    e.target.value = "";

    setUploadingAvatar(true);
    setErrorMsg("");
    setSuccessMsg("");

    try {
      const res = await uploadAvatar(file);
      updateUser(res.user);
      setSuccessMsg("Đổi ảnh đại diện thành công!");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Tải ảnh lên thất bại.";
      setErrorMsg(msg);
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hoTen.trim()) {
      setErrorMsg("Vui lòng nhập họ và tên.");
      return;
    }

    setSaving(true);
    setErrorMsg("");
    setSuccessMsg("");

    try {
      const updated = await updateProfile({
        ho_ten: hoTen.trim(),
        so_dien_thoai: soDienThoai.trim(),
        gioi_tinh: gioiTinh,
        ngay_sinh: ngaySinh || undefined,
      });

      updateUser(updated);
      setSuccessMsg("Cập nhật thông tin tài khoản thành công!");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Cập nhật thất bại.";
      setErrorMsg(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwErrorMsg("");
    setPwSuccessMsg("");

    if (requiresCurrentPassword && !currentPassword) {
      setPwErrorMsg("Vui lòng nhập mật khẩu hiện tại.");
      return;
    }

    if (newPassword.length < 8) {
      setPwErrorMsg("Mật khẩu mới phải có ít nhất 8 ký tự.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setPwErrorMsg("Mật khẩu xác nhận không khớp.");
      return;
    }

    if (requiresCurrentPassword && currentPassword === newPassword) {
      setPwErrorMsg("Mật khẩu mới phải khác mật khẩu hiện tại.");
      return;
    }

    setChangingPassword(true);
    try {
      const res = await changePassword({
        mat_khau_cu: requiresCurrentPassword ? currentPassword : undefined,
        mat_khau_moi: newPassword,
        xac_nhan_mat_khau: confirmPassword,
      });
      if (res.user) {
        updateUser(res.user);
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPwSuccessMsg(
        requiresCurrentPassword
          ? "Đổi mật khẩu thành công!"
          : "Thiết lập mật khẩu thành công! Bạn đã có thể đăng nhập bằng Email và mật khẩu này."
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Không thể đổi mật khẩu.";
      setPwErrorMsg(msg);
    } finally {
      setChangingPassword(false);
    }
  };

  return (
    <div className="profile-page">
      <div className="profile-container">
        <div className="profile-heading">
          <span className="profile-eyebrow">Tài khoản của tôi</span>
          <h1>Hồ sơ cá nhân</h1>
          <p>Quản lý thông tin tài khoản, ảnh đại diện và bảo mật mật khẩu của bạn</p>
        </div>

        <div className="profile-card">
          {successMsg && (
            <div className="profile-message success">
              <CheckCircle2 size={18} />
              <span>{successMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="profile-message error">
              <AlertCircle size={18} />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Avatar Section */}
          <div className="profile-avatar-section">
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleAvatarChange}
              accept="image/png,image/jpeg,image/webp"
              style={{ display: "none" }}
            />

            <div
              className="profile-avatar-wrapper"
              onClick={() => fileInputRef.current?.click()}
              title="Bấm để đổi ảnh đại diện"
            >
              {user?.anh_dai_dien ? (
                <img
                  src={user.anh_dai_dien}
                  alt={user.ho_ten || "Avatar"}
                  className="profile-avatar-img"
                />
              ) : (
                <div className="profile-avatar-placeholder">
                  {hoTen ? hoTen.charAt(0).toUpperCase() : <User size={48} />}
                </div>
              )}

              <div className="profile-avatar-overlay">
                {uploadingAvatar ? (
                  <Loader2 size={24} className="animate-spin" />
                ) : (
                  <>
                    <Camera size={20} />
                    <span>Thay đổi</span>
                  </>
                )}
              </div>
            </div>

            <div className="profile-avatar-actions">
              <button
                type="button"
                className="profile-avatar-btn"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingAvatar}
              >
                {uploadingAvatar ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    Đang tải lên Cloudinary...
                  </>
                ) : (
                  <>
                    <Camera size={15} />
                    Đổi ảnh đại diện
                  </>
                )}
              </button>
              <p className="profile-avatar-hint">Hỗ trợ JPG, PNG, WEBP (Tối đa 5MB)</p>
            </div>
          </div>

          {/* Form Thông tin */}
          <form className="profile-form" onSubmit={handleSubmit}>
            <div className="profile-field">
              <label>Họ và tên</label>
              <div className="profile-input-wrapper">
                <User size={18} />
                <input
                  type="text"
                  placeholder="Nhập họ và tên của bạn"
                  value={hoTen}
                  onChange={(e) => setHoTen(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="profile-field">
              <label>Địa chỉ Email (Gmail)</label>
              <div className="profile-input-wrapper">
                <Mail size={18} />
                <input
                  type="email"
                  value={user?.email || ""}
                  disabled
                  title="Email gắn liền với tài khoản và không thể thay đổi"
                />
              </div>
            </div>

            <div className="profile-field">
              <label>Số điện thoại</label>
              <div className="profile-input-wrapper">
                <Phone size={18} />
                <input
                  type="tel"
                  placeholder="Ví dụ: 0912345678"
                  value={soDienThoai}
                  onChange={(e) => setSoDienThoai(e.target.value)}
                />
              </div>
            </div>

            <div className="profile-field">
              <label>Ngày sinh</label>
              <div className="profile-input-wrapper">
                <Calendar size={18} />
                <input
                  type="date"
                  value={ngaySinh}
                  onChange={(e) => setNgaySinh(e.target.value)}
                />
              </div>
            </div>

            <div className="profile-field">
              <label>Giới tính</label>
              <select
                value={gioiTinh}
                onChange={(e) => setGioiTinh(e.target.value)}
              >
                <option value="NU">Nữ</option>
                <option value="NAM">Nam</option>
                <option value="KHAC">Khác</option>
              </select>
            </div>

            <div className="profile-actions">
              <button
                type="submit"
                className="profile-save-btn"
                disabled={saving || uploadingAvatar}
              >
                {saving ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    Đang lưu...
                  </>
                ) : (
                  <>
                    <Save size={16} />
                    Lưu thay đổi
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* Card Đổi mật khẩu */}
        <div className="profile-card profile-password-card">
          <div className="profile-section-header">
            <div className="profile-section-icon">
              <KeyRound size={20} />
            </div>
            <div>
              <h2>
                {requiresCurrentPassword
                  ? "Đổi mật khẩu"
                  : "Thiết lập mật khẩu đăng nhập"}
              </h2>
              <p>
                {requiresCurrentPassword
                  ? "Để bảo mật tài khoản, vui lòng không chia sẻ mật khẩu cho người khác."
                  : "Tài khoản đang đăng nhập bằng Google. Bạn có thể tạo mật khẩu để đăng nhập thêm bằng Email."}
              </p>
            </div>
          </div>

          {pwSuccessMsg && (
            <div className="profile-message success">
              <CheckCircle2 size={18} />
              <span>{pwSuccessMsg}</span>
            </div>
          )}

          {pwErrorMsg && (
            <div className="profile-message error">
              <AlertCircle size={18} />
              <span>{pwErrorMsg}</span>
            </div>
          )}

          <form className="profile-form" onSubmit={handleChangePassword}>
            {requiresCurrentPassword && (
              <div className="profile-field profile-field-full">
                <label htmlFor="current-password">Mật khẩu hiện tại</label>
                <div className="profile-input-wrapper profile-password-wrapper">
                  <Lock size={18} />
                  <input
                    id="current-password"
                    type={showCurrentPw ? "text" : "password"}
                    placeholder="Nhập mật khẩu hiện tại"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    autoComplete="current-password"
                    required
                  />
                  <button
                    type="button"
                    className="profile-pw-toggle"
                    onClick={() => setShowCurrentPw((prev) => !prev)}
                    aria-label={showCurrentPw ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                  >
                    {showCurrentPw ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>
            )}

            <div className="profile-field">
              <label htmlFor="new-password">Mật khẩu mới</label>
              <div className="profile-input-wrapper profile-password-wrapper">
                <Lock size={18} />
                <input
                  id="new-password"
                  type={showNewPw ? "text" : "password"}
                  placeholder="Tối thiểu 8 ký tự"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  autoComplete="new-password"
                  minLength={8}
                  required
                />
                <button
                  type="button"
                  className="profile-pw-toggle"
                  onClick={() => setShowNewPw((prev) => !prev)}
                  aria-label={showNewPw ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                >
                  {showNewPw ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            <div className="profile-field">
              <label htmlFor="confirm-password">Xác nhận mật khẩu mới</label>
              <div className="profile-input-wrapper profile-password-wrapper">
                <Lock size={18} />
                <input
                  id="confirm-password"
                  type={showConfirmPw ? "text" : "password"}
                  placeholder="Nhập lại mật khẩu mới"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  minLength={8}
                  required
                />
                <button
                  type="button"
                  className="profile-pw-toggle"
                  onClick={() => setShowConfirmPw((prev) => !prev)}
                  aria-label={showConfirmPw ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                >
                  {showConfirmPw ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            <div className="profile-actions">
              <button
                type="submit"
                className="profile-save-btn"
                disabled={changingPassword}
              >
                {changingPassword ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    Đang cập nhật...
                  </>
                ) : (
                  <>
                    <Lock size={16} />
                    {requiresCurrentPassword
                      ? "Đổi mật khẩu"
                      : "Thiết lập mật khẩu"}
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
