import { useEffect, useState } from "react";
import StoreSettingsForm from "../components/StoreSettingsForm";
import { getAdminStoreSettings, saveStoreSettings } from "../../services/storeSettingsService";
import { contentApiError } from "../../services/contentApiError";
import type { StoreSettings } from "../../types/storeSettings";
import "../styles/content-editor.css";

export default function AdminStoreSettings() {
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [request, setRequest] = useState(0);
  const [revision, setRevision] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    getAdminStoreSettings(controller.signal).then((data) => {
      if (!controller.signal.aborted) setSettings(data);
    }).catch((err) => {
      if (!controller.signal.aborted) setLoadError(contentApiError(err, "Không thể tải cài đặt cửa hàng."));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [request]);

  const save = async (data: FormData) => {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      setSettings(await saveStoreSettings(data));
      setRevision((value) => value + 1);
      setNotice("Đã lưu cài đặt cửa hàng.");
    } catch (err) {
      setError(contentApiError(err, "Không thể lưu cài đặt cửa hàng."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="admin-content-editor">
      <div className="admin-page-heading">
        <div><h1>Cài đặt cửa hàng</h1><p>Thông tin thương hiệu, Header và Footer trên trang cửa hàng.</p></div>
      </div>
      {loading && <p className="admin-editor-message" role="status">Đang tải cài đặt…</p>}
      {loadError && (
        <div className="admin-editor-message is-error">
          <p role="alert">{loadError}</p>
          <button type="button" className="admin-editor-button" onClick={() => {
            setLoadError("");
            setLoading(true);
            setRequest((value) => value + 1);
          }}>Thử lại</button>
        </div>
      )}
      {error && <p className="admin-editor-message is-error" role="alert">{error}</p>}
      {notice && <p className="admin-editor-message" role="status">{notice}</p>}
      {settings && <StoreSettingsForm key={revision} settings={settings} busy={busy} onSave={(data) => void save(data)} />}
    </div>
  );
}
