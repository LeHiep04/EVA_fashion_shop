import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import BannerForm from "../components/BannerForm";
import { deleteBanner, getAdminBanners, moveBanner, saveBanner, setBannerVisibility } from "../../services/bannerService";
import { contentApiError } from "../../services/contentApiError";
import { MAX_BANNER_ORDER, type AdminBanner } from "../../types/banner";
import "../styles/content-editor.css";

export default function AdminBanners() {
  const [banners, setBanners] = useState<AdminBanner[]>([]);
  const [editor, setEditor] = useState<{ banner: AdminBanner | null } | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    getAdminBanners(controller.signal).then((data) => {
      if (!controller.signal.aborted) setBanners(data);
    }).catch((err) => {
      if (!controller.signal.aborted) setLoadError(contentApiError(err, "Không thể tải danh sách banner."));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [revision]);

  const reload = () => {
    setLoadError("");
    setLoading(true);
    setRevision((value) => value + 1);
  };

  const editBanner = (banner: AdminBanner | null) => {
    setError("");
    setNotice("");
    setEditor({ banner });
  };

  const mutate = async (action: () => Promise<void>, message: string, close = false) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      if (close) setEditor(null);
      setNotice(message);
      reload();
    } catch (err) {
      setError(contentApiError(err, "Không thể cập nhật banner."));
    } finally {
      setBusy(false);
    }
  };

  const remove = (banner: AdminBanner) => {
    if (window.confirm(`Xóa banner “${banner.title}”?`)) {
      void mutate(() => deleteBanner(banner.id), "Đã xóa banner.");
    }
  };

  const disabled = busy || loading || Boolean(editor) || Boolean(loadError);
  const nextOrder = Math.min((banners.at(-1)?.thu_tu ?? 0) + 1, MAX_BANNER_ORDER);

  return (
    <div className="admin-content-editor">
      <div className="admin-page-heading">
        <div><h1>Banner</h1><p>Quản lý ảnh giới thiệu trên trang chủ.</p></div>
        <button type="button" className="admin-primary-button" onClick={() => editBanner(null)} disabled={disabled}>
          <Plus size={17} /> Thêm banner
        </button>
      </div>

      {notice && <p className="admin-editor-message" role="status">{notice}</p>}
      {error && <p className="admin-editor-message is-error" role="alert">{error}</p>}
      {loadError && (
        <div className="admin-editor-message is-error">
          <p role="alert">{loadError}</p>
          <button type="button" className="admin-editor-button" onClick={reload}>Thử lại</button>
        </div>
      )}
      {loading && <p className="admin-editor-message" role="status">Đang tải banner…</p>}

      {editor && (
        <BannerForm banner={editor.banner} nextOrder={nextOrder} busy={busy}
          onSave={(data) => void mutate(() => saveBanner(data, editor.banner?.id), "Đã lưu banner.", true)}
          onCancel={() => { setEditor(null); setError(""); }} />
      )}

      {banners.length ? (
        <div className="admin-editor-table-wrap">
          <table className="admin-editor-table">
            <thead><tr>
              <th scope="col">Thứ tự</th><th scope="col">Ảnh</th><th scope="col">Tiêu đề</th>
              <th scope="col">Trạng thái</th><th scope="col">Thao tác</th>
            </tr></thead>
            <tbody>
              {banners.map((banner, index) => {
                const visible = banner.trang_thai === "VISIBLE";
                return (
                  <tr key={banner.id}>
                    <td><div className="admin-editor-row-actions">
                      {banner.thu_tu}
                      <button type="button" className="admin-editor-button" aria-label={`Đưa ${banner.title} lên`} disabled={disabled || index === 0}
                        onClick={() => void mutate(() => moveBanner(banner.id, "up"), "Đã đổi thứ tự banner.")}><ArrowUp size={15} /></button>
                      <button type="button" className="admin-editor-button" aria-label={`Đưa ${banner.title} xuống`} disabled={disabled || index === banners.length - 1}
                        onClick={() => void mutate(() => moveBanner(banner.id, "down"), "Đã đổi thứ tự banner.")}><ArrowDown size={15} /></button>
                    </div></td>
                    <td><img className="admin-banner-thumbnail" src={banner.image_url} alt="" loading="lazy" /></td>
                    <td><strong>{banner.title}</strong>{banner.eyebrow && <small>{banner.eyebrow}</small>}</td>
                    <td><span className={`admin-editor-visibility${visible ? " is-visible" : ""}`}>{visible ? "Hiện" : "Ẩn"}</span></td>
                    <td><div className="admin-editor-row-actions">
                      <button type="button" className="admin-editor-button" disabled={disabled} onClick={() => editBanner(banner)}>Sửa</button>
                      <button type="button" className="admin-editor-button" disabled={disabled} onClick={() => void mutate(
                        () => setBannerVisibility(banner.id, visible ? "HIDDEN" : "VISIBLE"), visible ? "Đã ẩn banner." : "Đã hiện banner.",
                      )}>{visible ? "Ẩn" : "Hiện"}</button>
                      <button type="button" className="admin-editor-button is-danger" disabled={disabled} onClick={() => remove(banner)}>Xóa</button>
                    </div></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : !loading && !loadError && <p className="admin-editor-message">Chưa có banner.</p>}
    </div>
  );
}
