import { useEffect, useRef, useState } from "react";
import { LocateFixed, MapPin } from "lucide-react";
import L from "leaflet";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerIconRetina from "leaflet/dist/images/marker-icon-2x.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";
import type { MapCoordinates } from "../../services/checkoutService";
import "leaflet/dist/leaflet.css";
import "../../styles/address-map-picker.css";

const markerStyle = L.icon({
  iconUrl: markerIcon, iconRetinaUrl: markerIconRetina, shadowUrl: markerShadow,
  iconSize: [25, 41], iconAnchor: [12, 41], shadowSize: [41, 41],
});

function readPoint(point: L.LatLng): MapCoordinates {
  return {
    latitude: Number(point.lat.toFixed(6)),
    longitude: Number(point.wrap().lng.toFixed(6)),
  };
}

interface Props {
  value: MapCoordinates | null;
  onChange: (value: MapCoordinates | null) => void;
}

export default function AddressMapPicker({ value, onChange }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map>(null);
  const markerRef = useRef<L.Marker>(null);
  const initialPosition = useRef(value);
  const [mapError, setMapError] = useState("");
  const [gpsError, setGpsError] = useState("");
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    const container = host.current;
    if (!container) return;
    let map: L.Map | undefined;
    let observer: ResizeObserver | undefined;
    try {
      const saved = initialPosition.current;
      map = L.map(container, { scrollWheelZoom: false });
      mapRef.current = map;
      map.setView(saved ? [saved.latitude, saved.longitude] : [15.9, 107.8], saved ? 16 : 5);
      const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      });
      tiles.on("loading", () => setMapError(""));
      tiles.on("tileerror", () => setMapError("Không tải được bản đồ. Bạn vẫn có thể nhập địa chỉ thủ công."));
      tiles.addTo(map);
      map.on("click", (event: L.LeafletMouseEvent) => onChange(readPoint(event.latlng)));
      observer = new ResizeObserver(() => map?.invalidateSize({ pan: false }));
      observer.observe(container);
    } catch {
      queueMicrotask(() => {
        if (host.current === container) setMapError("Không mở được bản đồ. Bạn vẫn có thể nhập địa chỉ thủ công.");
      });
    }
    return () => {
      observer?.disconnect();
      map?.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, [onChange]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!value) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }
    const point: L.LatLngTuple = [value.latitude, value.longitude];
    if (markerRef.current) {
      markerRef.current.setLatLng(point);
      return;
    }
    const marker = L.marker(point, { icon: markerStyle, draggable: true, title: "Vị trí giao hàng" }).addTo(map);
    marker.on("dragend", () => onChange(readPoint(marker.getLatLng())));
    markerRef.current = marker;
  }, [value, onChange]);

  const locate = () => {
    setGpsError("");
    if (!navigator.geolocation) {
      setGpsError("Thiết bị không hỗ trợ GPS. Bạn vẫn có thể nhập địa chỉ thủ công.");
      return;
    }
    const container = host.current;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (!container || host.current !== container) return;
      const position = readPoint(L.latLng(coords.latitude, coords.longitude));
      onChange(position);
      mapRef.current?.setView([position.latitude, position.longitude], 16);
      setLocating(false);
    }, (error) => {
      if (!container || host.current !== container) return;
      setGpsError(error.code === 1
        ? "Bạn chưa cấp quyền vị trí. Bạn vẫn có thể nhập địa chỉ thủ công."
        : "Không lấy được vị trí hiện tại. Bạn vẫn có thể nhập địa chỉ thủ công.");
      setLocating(false);
    }, { timeout: 8000 });
  };

  return (
    <div className="address-map">
      <div className="address-map-toolbar">
        <span>Chạm vào bản đồ hoặc kéo ghim để chọn vị trí.</span>
        <button type="button" onClick={locate} disabled={locating}>
          <LocateFixed size={16} /> {locating ? "Đang tìm vị trí…" : "Dùng vị trí hiện tại"}
        </button>
      </div>
      <div ref={host} className="address-map-canvas" role="region" aria-label="Bản đồ chọn vị trí giao hàng" />
      <div className="address-map-status">
        <span aria-live="polite">
          <MapPin size={15} /> {value ? `${value.latitude.toFixed(6)}, ${value.longitude.toFixed(6)}` : "Chưa chọn tọa độ"}
        </span>
        {value && <button type="button" onClick={() => onChange(null)}>Xóa tọa độ</button>}
      </div>
      {mapError && <p className="address-map-error" role="status">{mapError}</p>}
      {gpsError && <p className="address-map-error" role="status">{gpsError}</p>}
    </div>
  );
}
