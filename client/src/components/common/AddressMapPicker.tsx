/**
 * [File]: AddressMapPicker.tsx
 * [Khu vực]: Component Bản đồ
 * [Mô tả]: Bản đồ Leaflet tương tác 2 chiều + Nominatim OpenStreetMap tự dịch tọa độ <-> địa chỉ
 * [Hàm / Thành phần chính]: createEvaMarkerIcon, parseAddressFromNominatim, addr, streetParts, phuong_xa, quan_huyen, tinh_thanh, AddressMapPicker
 */
import { useEffect, useRef, useState, useCallback } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Search, MapPin, Navigation, Loader2, X } from "lucide-react";
import "../../styles/address-map-picker.css";

export interface AddressMapResult {
  dia_chi_chi_tiet: string;
  phuong_xa: string;
  quan_huyen: string;
  tinh_thanh: string;
  full_address: string;
  lat: number;
  lng: number;
}

interface AddressMapPickerProps {
  initialAddress?: string;
  syncAddress?: string;
  onAddressSelect: (result: AddressMapResult) => void;
}

interface NominatimPlace {
  place_id: number;
  lat: string;
  lon: string;
  display_name: string;
  name?: string;
  address?: Record<string, string>;
}

// Custom Marker Pin với màu thương hiệu EVA (#9a795c)
const createEvaMarkerIcon = () =>
  L.divIcon({
    className: "custom-map-marker",
    html: `
      <div style="
        position: relative;
        width: 32px;
        height: 32px;
        display: flex;
        align-items: center;
        justify-content: center;
        background: #9a795c;
        border-radius: 50% 50% 50% 0;
        transform: rotate(-45deg);
        box-shadow: 0 4px 12px rgba(0,0,0,0.3);
        border: 2px solid #ffffff;
      ">
        <div style="
          width: 10px;
          height: 10px;
          background: #ffffff;
          border-radius: 50%;
          transform: rotate(45deg);
        "></div>
      </div>
    `,
    iconSize: [32, 32],
    iconAnchor: [16, 32],
    popupAnchor: [0, -32],
  });

function parseAddressFromNominatim(
  place: NominatimPlace,
  lat: number,
  lng: number
): AddressMapResult {
  const addr = place.address || {};

  // 1. Địa chỉ chi tiết (Số nhà + Tên đường hoặc Tên địa danh)
  const streetParts = [
    addr.house_number,
    addr.road ||
      addr.street ||
      addr.pedestrian ||
      addr.footway ||
      addr.path ||
      addr.amenity ||
      addr.shop ||
      addr.building,
  ].filter(Boolean);

  let dia_chi_chi_tiet = streetParts.join(" ").trim();
  if (!dia_chi_chi_tiet && place.name) {
    dia_chi_chi_tiet = place.name.trim();
  }

  // 2. Phường / Xã
  const phuong_xa = (
    addr.suburb ||
    addr.quarter ||
    addr.neighbourhood ||
    addr.village ||
    addr.hamlet ||
    addr.ward ||
    ""
  ).trim();

  // 3. Quận / Huyện
  const quan_huyen = (
    addr.city_district ||
    addr.district ||
    addr.county ||
    addr.subdistrict ||
    ""
  ).trim();

  // 4. Tỉnh / Thành phố
  const tinh_thanh = (
    addr.city ||
    addr.province ||
    addr.state ||
    addr.region ||
    ""
  ).trim();

  return {
    dia_chi_chi_tiet,
    phuong_xa,
    quan_huyen,
    tinh_thanh,
    full_address: place.display_name || "",
    lat,
    lng,
  };
}

// Vị trí mặc định: TP. Hồ Chí Minh
const DEFAULT_POS: [number, number] = [10.7769, 106.7009];

export default function AddressMapPicker({
  initialAddress,
  syncAddress,
  onAddressSelect,
}: AddressMapPickerProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const lastMapSyncedTextRef = useRef<string>("");

  const [searchQuery, setSearchQuery] = useState(initialAddress || "");
  const [suggestions, setSuggestions] = useState<NominatimPlace[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isGeocoding, setIsGeocoding] = useState(false);
  const [currentAddressText, setCurrentAddressText] = useState(initialAddress || "");
  const [showDropdown, setShowDropdown] = useState(false);

  // Hàm Reverse Geocoding: Tọa độ -> Địa chỉ
  const reverseGeocode = useCallback(
    async (lat: number, lng: number) => {
      setIsGeocoding(true);
      try {
        const response = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&addressdetails=1&zoom=18`,
          {
            headers: {
              "Accept-Language": "vi,en;q=0.9",
              "User-Agent": "EvaFashionShop/1.0 (contact: support@evafashion.vn)",
            },
          }
        );

        if (!response.ok) return;

        const data: NominatimPlace = await response.json();
        const parsed = parseAddressFromNominatim(data, lat, lng);

        const summaryText = parsed.dia_chi_chi_tiet
          ? `${parsed.dia_chi_chi_tiet}, ${parsed.phuong_xa}, ${parsed.quan_huyen}, ${parsed.tinh_thanh}`.replace(
              /(,\s*)+/g,
              ", "
            )
          : parsed.full_address;
        lastMapSyncedTextRef.current = [
          parsed.dia_chi_chi_tiet,
          parsed.phuong_xa,
          parsed.quan_huyen,
          parsed.tinh_thanh,
        ]
          .filter(Boolean)
          .join(", ");
        setCurrentAddressText(summaryText);

        onAddressSelect(parsed);
      } catch (err) {
        console.warn("Reverse geocode error:", err);
      } finally {
        setIsGeocoding(false);
      }
    },
    [onAddressSelect]
  );

  // Khởi tạo bản đồ Leaflet
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: DEFAULT_POS,
      zoom: 15,
      zoomControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);

    const marker = L.marker(DEFAULT_POS, {
      draggable: true,
      icon: createEvaMarkerIcon(),
    }).addTo(map);

    // Kéo ghim đi chỗ khác -> Dịch ngược tọa độ thành địa chỉ
    marker.on("dragend", () => {
      const position = marker.getLatLng();
      void reverseGeocode(position.lat, position.lng);
    });

    // Click vào bất kỳ vị trí nào trên bản đồ -> Di chuyển ghim và dịch địa chỉ
    map.on("click", (e: L.LeafletMouseEvent) => {
      marker.setLatLng(e.latlng);
      void reverseGeocode(e.latlng.lat, e.latlng.lng);
    });

    mapInstanceRef.current = map;
    markerRef.current = marker;

    // Fix render size
    const resizeTimer = window.setTimeout(() => {
      if (mapInstanceRef.current === map) {
        map.invalidateSize();
      }
    }, 200);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapInstanceRef.current = null;
      markerRef.current = null;
    };
  }, [reverseGeocode]);

  // Đồng bộ ngược: khi người dùng gõ địa chỉ ở form bên dưới -> tự động di chuyển ghim trên bản đồ
  useEffect(() => {
    const trimmed = String(syncAddress || "").trim();
    if (!trimmed || trimmed.length < 5) return;
    if (trimmed === lastMapSyncedTextRef.current) return;

    const timer = setTimeout(async () => {
      try {
        const parts = trimmed.split(",").map((p) => p.trim()).filter(Boolean);
        const streetRaw = parts[0] || "";
        const streetNoNum = streetRaw.replace(/^\d+[A-Za-z0-9/\-\s]*\s+/, "").trim();
        const cityPart = parts.length > 1 ? parts[parts.length - 1] : "";

        const candidates = Array.from(
          new Set(
            [
              trimmed,
              streetNoNum && cityPart ? `${streetNoNum}, ${cityPart}` : "",
              streetRaw && cityPart ? `${streetRaw}, ${cityPart}` : "",
              parts.length >= 2 ? parts.slice(1).join(", ") : "",
            ].filter((q) => q.length >= 4)
          )
        );

        let found: NominatimPlace | undefined;
        for (const query of candidates) {
          const res = await fetch(
            `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&countrycodes=vn&limit=1`,
            {
              headers: {
                "Accept-Language": "vi,en;q=0.9",
              },
            }
          );
          if (!res.ok) continue;
          const data: NominatimPlace[] = await res.json();
          if (data[0]) {
            found = data[0];
            break;
          }
        }

        if (!found) return;

        const lat = parseFloat(found.lat);
        const lng = parseFloat(found.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

        lastMapSyncedTextRef.current = trimmed;
        markerRef.current?.setLatLng([lat, lng]);
        mapInstanceRef.current?.flyTo([lat, lng], 16, { duration: 0.6 });
        setCurrentAddressText(found.display_name || trimmed);
      } catch {
        // Bỏ qua lỗi mạng khi đang gõ
      }
    }, 850);

    return () => clearTimeout(timer);
  }, [syncAddress]);

  // Tìm kiếm địa chỉ qua Nominatim khi người dùng gõ
  useEffect(() => {
    const trimmed = searchQuery.trim();
    const timer = setTimeout(async () => {
      if (!trimmed || trimmed.length < 3) {
        setSuggestions([]);
        setShowDropdown(false);
        return;
      }

      setIsSearching(true);
      try {
        const response = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
            searchQuery.trim()
          )}&addressdetails=1&countrycodes=vn&limit=5`,
          {
            headers: {
              "Accept-Language": "vi,en;q=0.9",
              "User-Agent": "EvaFashionShop/1.0",
            },
          }
        );

        if (response.ok) {
          const results: NominatimPlace[] = await response.json();
          setSuggestions(results);
          setShowDropdown(results.length > 0);
        }
      } catch (err) {
        console.warn("Nominatim search error:", err);
      } finally {
        setIsSearching(false);
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Khi chọn một địa chỉ từ danh sách gợi ý
  const handleSelectPlace = (place: NominatimPlace) => {
    const lat = parseFloat(place.lat);
    const lng = parseFloat(place.lon);

    if (mapInstanceRef.current && markerRef.current) {
      mapInstanceRef.current.flyTo([lat, lng], 16, { duration: 1.2 });
      markerRef.current.setLatLng([lat, lng]);
    }

    const parsed = parseAddressFromNominatim(place, lat, lng);
    lastMapSyncedTextRef.current = [
      parsed.dia_chi_chi_tiet,
      parsed.phuong_xa,
      parsed.quan_huyen,
      parsed.tinh_thanh,
    ]
      .filter(Boolean)
      .join(", ");
    setCurrentAddressText(place.display_name);
    setSearchQuery(place.name || place.display_name.split(",")[0]);
    setShowDropdown(false);

    onAddressSelect(parsed);
  };

  // Định vị GPS hiện tại của người dùng
  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      alert("Trình duyệt của bạn không hỗ trợ định vị GPS.");
      return;
    }

    setIsGeocoding(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;

        if (mapInstanceRef.current && markerRef.current) {
          mapInstanceRef.current.flyTo([lat, lng], 16, { duration: 1.2 });
          markerRef.current.setLatLng([lat, lng]);
        }

        void reverseGeocode(lat, lng);
      },
      (err) => {
        console.warn("GPS error:", err);
        setIsGeocoding(false);
        alert("Không thể lấy vị trí hiện tại. Vui lòng cho phép quyền truy cập vị trí.");
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  return (
    <div className="address-map-picker">
      <div className="map-picker-header">
        <div className="map-picker-title-row">
          <span className="map-picker-title">
            <MapPin size={17} />
            Định vị & Chọn địa chỉ trên bản đồ
          </span>

          <button
            type="button"
            className="map-locate-btn"
            onClick={handleLocateMe}
            title="Định vị vị trí GPS hiện tại"
          >
            <Navigation size={13} />
            Vị trí của tôi
          </button>
        </div>

        {/* Ô tìm kiếm địa chỉ */}
        <div className="map-search-wrapper">
          <div className="map-search-input-box">
            {isSearching ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <Search size={16} />
            )}
            <input
              type="text"
              placeholder="Gõ tìm địa chỉ (ví dụ: Âu Cơ, Tân Bình)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onFocus={() => suggestions.length > 0 && setShowDropdown(true)}
            />
            {searchQuery && (
              <button
                type="button"
                className="map-search-clear"
                onClick={() => {
                  setSearchQuery("");
                  setSuggestions([]);
                  setShowDropdown(false);
                }}
              >
                <X size={15} />
              </button>
            )}
          </div>

          {/* Dropdown danh sách gợi ý */}
          {showDropdown && suggestions.length > 0 && (
            <ul className="map-suggestions-dropdown">
              {suggestions.map((item) => (
                <li
                  key={item.place_id}
                  className="map-suggestion-item"
                  onClick={() => handleSelectPlace(item)}
                >
                  <MapPin size={15} />
                  <div>
                    <div className="map-suggestion-title">
                      {item.name || item.display_name.split(",")[0]}
                    </div>
                    <div className="map-suggestion-subtitle">
                      {item.display_name}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Vùng hiển thị bản đồ Leaflet */}
      <div className="map-canvas-container" ref={mapContainerRef} />

      {/* Thanh trạng thái địa chỉ đang ghim */}
      <div className="map-status-bar">
        <span className="map-status-text">
          {isGeocoding ? (
            <span className="map-loading-indicator">
              <Loader2 size={13} className="animate-spin" />
              Đang xác định địa chỉ từ vị trí ghim...
            </span>
          ) : currentAddressText ? (
            <>
              <strong>Đang ghim:</strong> {currentAddressText}
            </>
          ) : (
            "Kéo ghim hoặc click trên bản đồ để chọn địa chỉ chính xác"
          )}
        </span>
      </div>
    </div>
  );
}
