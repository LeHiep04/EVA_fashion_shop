import { lazy, Suspense, useCallback, useState } from "react";
import type { FormEvent } from "react";
import { MapPin, Save } from "lucide-react";
import { useProductQuery } from "../../hooks/useProductQuery";
import {
  formatShippingAddress,
  getAddressError,
  type AddressCapabilities,
  type AddressFormData,
  type AddressVersion,
  type MapCoordinates,
  type ShippingAddress,
} from "../../services/checkoutService";
import { getDistricts, getProvinces, getWards, type AdministrativeOption } from "../../services/shippingService";
import "../../styles/addresses.css";

const AddressMapPicker = lazy(() => import("./AddressMapPicker").catch(() => ({
  default: () => <p role="status">Không mở được bản đồ. Bạn vẫn có thể nhập địa chỉ thủ công.</p>,
})));

interface Props {
  address?: ShippingAddress;
  capabilities: AddressCapabilities;
  defaultAddress?: boolean;
  hasSingleDefault: boolean;
  onSave: (data: AddressFormData) => Promise<void>;
  onCancel: () => void;
}

function catalogError(error: unknown) {
  return getAddressError(error, "Không thể tải danh mục địa chỉ. Vui lòng thử lại.");
}

interface CatalogSelectProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  query: {
    data: AdministrativeOption[] | undefined;
    error: string | undefined;
    loading: boolean;
    retry: () => void;
  };
  enabled?: boolean;
}

function CatalogSelect({ label, value, onChange, query, enabled = true }: CatalogSelectProps) {
  const selected = query.data?.some((item) => String(item.id) === value) ? value : "";
  return (
    <div className="address-catalog-field">
      <label>
        {label}
        <select value={selected} onChange={(event) => onChange(event.target.value)}
          required disabled={!enabled || query.loading || Boolean(query.error)}
          aria-busy={enabled && query.loading}>
          <option value="">{enabled && query.loading ? "Đang tải…" : `Chọn ${label.toLocaleLowerCase("vi")}`}</option>
          {query.data?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      {enabled && query.error && (
        <div className="address-catalog-error" role="status">
          <span>{query.error}</span>
          <button type="button" className="address-text-button" onClick={query.retry}>Thử lại</button>
        </div>
      )}
    </div>
  );
}

export default function ShippingAddressForm({ address, capabilities, defaultAddress, hasSingleDefault, onSave, onCancel }: Props) {
  const useCatalog = capabilities.schema_ready && capabilities.catalog_configured;
  const lockAdministrativeText = !useCatalog && address?.is_standardized;
  const isDefault = Number(address?.mac_dinh) === 1;
  const defaultLocked = Boolean(defaultAddress || (isDefault && hasSingleDefault));
  const [fields, setFields] = useState({
    nguoi_nhan: address?.nguoi_nhan ?? "",
    so_dien_thoai: address?.so_dien_thoai ?? "",
    dia_chi_chi_tiet: address?.dia_chi_chi_tiet ?? "",
    tinh_thanh: address?.tinh_thanh ?? "",
    quan_huyen: address?.quan_huyen ?? "",
    phuong_xa: address?.phuong_xa ?? "",
  });
  const [macDinh, setMacDinh] = useState<boolean>();
  const [version, setVersion] = useState<AddressVersion>(address?.ghn_address_version ?? (address?.quan_huyen ? 1 : 2));
  const [provinceId, setProvinceId] = useState(String(address?.ghn_province_id ?? ""));
  const [districtId, setDistrictId] = useState(String(address?.ghn_district_id ?? ""));
  const [wardId, setWardId] = useState(String(address?.ghn_ward_id_v2 ?? address?.ghn_ward_code ?? ""));
  const [coordinates, setCoordinates] = useState<MapCoordinates | null>(() =>
    typeof address?.latitude === "number" && typeof address.longitude === "number"
      ? { latitude: address.latitude, longitude: address.longitude }
      : null);
  const [mapOpen, setMapOpen] = useState(coordinates !== null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  const loadProvinces = useCallback((signal: AbortSignal) =>
    useCatalog ? getProvinces(version, signal) : Promise.resolve([]), [useCatalog, version]);
  const provinces = useProductQuery(loadProvinces, catalogError);
  const provinceSelected = provinces.data?.some((item) => String(item.id) === provinceId) ?? false;
  const loadDistricts = useCallback((signal: AbortSignal) =>
    provinceSelected && version === 1 ? getDistricts(provinceId, signal) : Promise.resolve([]),
  [provinceSelected, version, provinceId]);
  const districts = useProductQuery(loadDistricts, catalogError);
  const districtSelected = districts.data?.some((item) => String(item.id) === districtId) ?? false;
  const wardEnabled = provinceSelected && (version === 2 || districtSelected);
  const loadWards = useCallback((signal: AbortSignal) =>
    wardEnabled ? getWards(version, provinceId, districtId, signal) : Promise.resolve([]),
  [wardEnabled, version, provinceId, districtId]);
  const wards = useProductQuery(loadWards, catalogError);
  const ready = !useCatalog || (wardEnabled && wards.data?.some((item) => String(item.id) === wardId));

  function changeProvince(id: string) {
    setProvinceId(id);
    setDistrictId("");
    setWardId("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !ready) return;
    setSaving(true);
    setSaveError("");
    const { nguoi_nhan, so_dien_thoai, dia_chi_chi_tiet, tinh_thanh, quan_huyen, phuong_xa } = fields;
    const payload: AddressFormData = { nguoi_nhan, so_dien_thoai, dia_chi_chi_tiet };
    if (!defaultLocked && macDinh !== undefined) payload.mac_dinh = macDinh;
    if (useCatalog) {
      payload.ghn_address_version = version;
      payload.ghn_province_id = Number(provinceId);
      payload.ghn_district_id = version === 1 ? Number(districtId) : null;
      payload.ghn_ward_code = version === 1 ? wardId : null;
      payload.ghn_ward_id_v2 = version === 2 ? Number(wardId) : null;
    } else if (!lockAdministrativeText) {
      Object.assign(payload, { tinh_thanh, quan_huyen, phuong_xa });
    }
    if (capabilities.schema_ready) {
      payload.latitude = coordinates?.latitude ?? null;
      payload.longitude = coordinates?.longitude ?? null;
    }
    try {
      await onSave(payload);
    } catch (error) {
      setSaveError(getAddressError(error, "Không thể lưu địa chỉ. Vui lòng thử lại."));
    } finally {
      setSaving(false);
    }
  }

  function textField(name: keyof typeof fields, label: string, length: number, full = false) {
    return (
      <label className={full ? "address-field-full" : undefined}>
        {label}
        <input name={name} type={name === "so_dien_thoai" ? "tel" : "text"}
          value={fields[name]} onChange={(event) => setFields({ ...fields, [name]: event.target.value })}
          maxLength={length} required />
      </label>
    );
  }

  return (
    <form onSubmit={submit}>
      <fieldset className="address-form-fields" disabled={saving}>
        <div className="address-form-grid">
          {textField("nguoi_nhan", "Người nhận", 120)}
          {textField("so_dien_thoai", "Số điện thoại", 20)}
          {textField("dia_chi_chi_tiet", "Địa chỉ chi tiết", 255, true)}
          {useCatalog ? (
            <>
              {address && !address.is_standardized && (
                <p className="address-field-full address-form-note">
                  Địa chỉ hiện tại · {formatShippingAddress(address)}. Hãy chọn lại đơn vị hành chính.
                </p>
              )}
              <label className="address-field-full">
                Mô hình địa chỉ
                <select value={version} onChange={(event) => {
                  setVersion(event.target.value === "1" ? 1 : 2);
                  changeProvince("");
                }}>
                  <option value={2}>Hai cấp (hiện hành)</option>
                  <option value={1}>Ba cấp (cũ)</option>
                </select>
              </label>
              <CatalogSelect label="Tỉnh/thành phố" value={provinceId} onChange={changeProvince} query={provinces} />
              {version === 1 && (
                <CatalogSelect label="Quận/huyện" value={districtId} query={districts} enabled={provinceSelected}
                  onChange={(id) => { setDistrictId(id); setWardId(""); }} />
              )}
              <CatalogSelect label="Phường/xã" value={wardId} onChange={setWardId} query={wards} enabled={wardEnabled} />
            </>
          ) : (
            <>
              {lockAdministrativeText ? (
                <p className="address-field-full address-form-note">{formatShippingAddress(address)}</p>
              ) : (
                <>
                  {textField("tinh_thanh", "Tỉnh/thành phố", 120)}
                  {textField("quan_huyen", "Quận/huyện", 120)}
                  {textField("phuong_xa", "Phường/xã", 120)}
                </>
              )}
            </>
          )}
        </div>
        {capabilities.schema_ready && (
          <div className="address-map-section">
            <button type="button" className="address-text-button" aria-expanded={mapOpen}
              onClick={() => setMapOpen(!mapOpen)}>
              <MapPin size={16} /> {mapOpen ? "Ẩn bản đồ" : "Chọn vị trí trên bản đồ (tùy chọn)"}
            </button>
            {mapOpen && (
              <Suspense fallback={<p role="status">Đang mở bản đồ…</p>}>
                <AddressMapPicker value={coordinates} onChange={setCoordinates} />
              </Suspense>
            )}
          </div>
        )}
        <label className="address-default-checkbox">
          <input type="checkbox" checked={defaultLocked || (macDinh ?? isDefault)} disabled={defaultLocked}
            onChange={(event) => setMacDinh(event.target.checked)} />
          Đặt làm địa chỉ mặc định
        </label>
        {defaultLocked && <p className="address-form-note">
          {defaultAddress ? "Địa chỉ đầu tiên sẽ tự động làm mặc định." : "Để đổi mặc định, hãy chọn một địa chỉ khác."}
        </p>}
      </fieldset>
      {saveError && <div className="address-message address-message-error" role="alert">{saveError}</div>}
      <div className="address-form-actions">
        <button type="button" className="address-cancel-button" disabled={saving} onClick={onCancel}>Hủy</button>
        <button type="submit" className="address-save-button" disabled={saving || !ready}>
          <Save size={16} /> {saving ? "Đang lưu…" : "Lưu địa chỉ"}
        </button>
      </div>
    </form>
  );
}
