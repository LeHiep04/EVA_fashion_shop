import { useRef, useState, type FormEvent } from "react";
import { isAxiosError } from "axios";
import { LockKeyhole, UserRound } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/useAuth";
import { useAuthRequest } from "../hooks/useAuthRequest";
import { changePassword, updateProfile, type AuthUser } from "../services/authService";
import { isNewPassword } from "../utils/authPassword";
import "../styles/profile.css";

const message = (error: unknown) => isAxiosError(error) && typeof error.response?.data?.message === "string"
  ? error.response.data.message : "Không thể thực hiện thao tác. Vui lòng thử lại.";

function ProfileForm({ user }: { user: AuthUser }) {
  const { updateUser, logout } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState(user.ho_ten ?? "");
  const [phone, setPhone] = useState(user.so_dien_thoai ?? "");
  const [gender, setGender] = useState<AuthUser["gioi_tinh"]>(user.gioi_tinh ?? null);
  const [birthday, setBirthday] = useState(user.ngay_sinh ?? "");
  const [today] = useState(() => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10));
  const [notice, setNotice] = useState("");
  const [profileError, setProfileError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const passwordRequest = useAuthRequest();
  const [busy, setBusy] = useState<"profile" | "password" | null>(null);
  const running = useRef(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (running.current) return;
    setNotice(""); setProfileError("");
    if (!name.trim() || [...name.trim()].length > 120) { setProfileError("Họ tên phải có từ 1 đến 120 ký tự."); return; }
    if (phone.trim() && !/^\+?[0-9]{8,15}$/.test(phone.trim())) { setProfileError("Số điện thoại không hợp lệ."); return; }
    running.current = true; setBusy("profile");
    try {
      const updated = await updateProfile({ ho_ten: name.trim(), so_dien_thoai: phone.trim() || null, gioi_tinh: gender, ngay_sinh: birthday || null });
      updateUser(updated);
      setName(updated.ho_ten ?? ""); setPhone(updated.so_dien_thoai ?? "");
      setNotice("Đã lưu thông tin cá nhân.");
    } catch (error) { setProfileError(message(error)); }
    finally { running.current = false; setBusy(null); }
  }

  async function change(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (running.current || passwordRequest.waiting) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const old = String(values.get("current") ?? "");
    const next = String(values.get("new") ?? "");
    const confirmation = String(values.get("confirm") ?? "");
    setPasswordError("");
    if (!isNewPassword(next)) {
      setPasswordError("Mật khẩu mới cần ít nhất 8 ký tự và tối đa 72 byte."); return;
    }
    if (next !== confirmation) { setPasswordError("Xác nhận mật khẩu chưa khớp."); return; }
    await passwordRequest.run(async () => {
      running.current = true; setBusy("password");
      try {
        await changePassword({ mat_khau_cu: old, mat_khau_moi: next, xac_nhan_mat_khau: confirmation });
        form.reset();
        try { sessionStorage.setItem("eva_password_changed", "1"); } catch { /* Session revocation still applies. */ }
        logout();
        navigate("/login", { replace: true, state: { message: "Đã đổi mật khẩu. Vui lòng đăng nhập lại." } });
      } finally { running.current = false; setBusy(null); }
    }, "Không thể đổi mật khẩu. Vui lòng thử lại.");
  }

  return <section className="profile-page container">
    <header><h1>Tài khoản của tôi</h1><p>Quản lý thông tin cá nhân và mật khẩu đăng nhập.</p></header>
    <div className="profile-grid">
      <section className="profile-card" aria-labelledby="profile-heading">
        <h2 id="profile-heading"><UserRound size={20} aria-hidden="true" /> Thông tin cá nhân</h2>
        <form onSubmit={save}>
          <label>Họ và tên<input autoComplete="name" required maxLength={120} value={name} onChange={event => setName(event.target.value)} /></label>
          <label>Email đăng nhập<input type="email" autoComplete="email" value={user.email} readOnly aria-describedby="profile-email-note" /></label>
          <p id="profile-email-note" className="profile-hint">Email đăng nhập được giữ cố định cho đến khi có quy trình xác minh email mới.</p>
          <label>Số điện thoại<input type="tel" autoComplete="tel" maxLength={20} value={phone} onChange={event => setPhone(event.target.value)} /></label>
          <div className="profile-fields">
            <label>Giới tính<select value={gender ?? ""} onChange={event => setGender((event.target.value || null) as AuthUser["gioi_tinh"])}>
              <option value="">Chưa chọn</option><option value="NAM">Nam</option><option value="NU">Nữ</option><option value="KHAC">Khác</option>
            </select></label>
            <label>Ngày sinh<input type="date" min="1900-01-01" max={today}
              value={birthday} onChange={event => setBirthday(event.target.value)} /></label>
          </div>
          {notice && <p className="profile-success" role="status">{notice}</p>}
          {profileError && <p className="profile-error" role="alert">{profileError}</p>}
          <button type="submit" disabled={Boolean(busy)}>{busy === "profile" ? "Đang lưu…" : "Lưu thông tin"}</button>
        </form>
      </section>
      <section className="profile-card" aria-labelledby="password-heading">
        <h2 id="password-heading"><LockKeyhole size={20} aria-hidden="true" /> Đổi mật khẩu</h2>
        {user.has_password === false ? <p className="profile-hint">Tài khoản này đăng nhập bằng Google. Bạn có thể quản lý mật khẩu tại Google.</p> : <form onSubmit={change}>
          <label>Mật khẩu hiện tại<input type="password" autoComplete="current-password" name="current" required /></label>
          <label>Mật khẩu mới<input type="password" autoComplete="new-password" name="new" required minLength={8} /></label>
          <label>Xác nhận mật khẩu mới<input type="password" autoComplete="new-password" name="confirm" required /></label>
          <p className="profile-hint">Sau khi đổi mật khẩu, bạn cần đăng nhập lại trên các thiết bị.</p>
          {(passwordError || passwordRequest.error) && <p className="profile-error" role="alert">{passwordError || passwordRequest.error}</p>}
          <button type="submit" disabled={Boolean(busy) || passwordRequest.waiting}>{busy === "password" ? "Đang đổi…" : "Đổi mật khẩu"}</button>
        </form>}
      </section>
    </div>
  </section>;
}

export default function Profile() {
  const { user } = useAuth();
  return user ? <ProfileForm key={user.ma_tk} user={user} /> : null;
}
