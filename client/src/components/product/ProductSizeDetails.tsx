import { ChevronDown, Ruler, ShieldCheck } from "lucide-react";
import type { Product, ProductSizeGuide } from "../../types/product";
import "./product-size-details.css";

const hasValue = (v: unknown) => v !== null && v !== undefined && v !== "";
const fmt = (v: number | string | null) => hasValue(v) ? String(Number(v)) : "—";
function range(min: number | string | null, max: number | string | null) {
  if (hasValue(min) && hasValue(max)) return `${fmt(min)} – ${fmt(max)}`;
  if (hasValue(min)) return `Từ ${fmt(min)}`;
  if (hasValue(max)) return `Đến ${fmt(max)}`;
  return "—";
}
export default function ProductSizeDetails({ product, selectedSizeId }: { product: Product; selectedSizeId: number | null }) {
  const rows = product.sizeGuides ?? [];
  const allColumns: { label: string; show: boolean; render: (r: ProductSizeGuide) => string }[] = [
    { label: "Chiều cao (cm)", show: rows.some(r => hasValue(r.chieu_cao_min) || hasValue(r.chieu_cao_max)), render: r => range(r.chieu_cao_min, r.chieu_cao_max) },
    { label: "Cân nặng (kg)", show: rows.some(r => hasValue(r.can_nang_min) || hasValue(r.can_nang_max)), render: r => range(r.can_nang_min, r.can_nang_max) },
    { label: "Ngực (cm)", show: rows.some(r => hasValue(r.vong_nguc)), render: r => fmt(r.vong_nguc) },
    { label: "Eo (cm)", show: rows.some(r => hasValue(r.vong_eo)), render: r => fmt(r.vong_eo) },
    { label: "Thông số / Ghi chú", show: rows.some(r => !!r.ghi_chu?.trim()) || !rows.some(r => [r.chieu_cao_min,r.chieu_cao_max,r.can_nang_min,r.can_nang_max,r.vong_nguc,r.vong_eo].some(hasValue)), render: r => r.ghi_chu?.trim() || "Chưa có thông số" },
  ];
  const columns = allColumns.filter(c => c.show);
  return <div className="eva-size-details">
    <details open>
      <summary><ShieldCheck size={17} /><span>Hướng dẫn bảo quản</span><ChevronDown size={16} className="eva-size-chevron" /></summary>
      <p className="eva-care-text">{product.huong_dan_bao_quan?.trim() || "Vui lòng xem hướng dẫn trên nhãn sản phẩm. Thông tin bảo quản riêng đang được cập nhật."}</p>
    </details>
    <details open>
      <summary><Ruler size={17} /><span>Chi tiết bảng size</span><ChevronDown size={16} className="eva-size-chevron" /></summary>
      {rows.length ? <><div className="eva-size-scroll"><table><thead><tr><th scope="col">Size</th>{columns.map(c => <th key={c.label} scope="col">{c.label}</th>)}</tr></thead><tbody>
        {rows.map(r => <tr key={r.ma_size} className={Number(r.ma_size) === Number(selectedSizeId) ? "eva-size-selected" : ""}><th scope="row">{r.ten_size}{r.available !== undefined && !Number(r.available) && <small>Hết hàng</small>}</th>{columns.map(c => <td key={c.label}>{c.render(r)}</td>)}</tr>)}
      </tbody></table></div><p className="eva-size-note">Thông số tham khảo, chưa bảo đảm vừa vặn thực tế. Hãy đối chiếu số đo và form sản phẩm trước khi chọn size.</p></> : <p className="eva-size-note">Sản phẩm chưa có bảng size tham khảo.</p>}
    </details>
  </div>;
}
