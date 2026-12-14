/**
 * [File]: StatCard.tsx
 * [Khu vực]: Admin Component
 * [Mô tả]: Thẻ hiển thị số liệu thống kê (doanh thu, đơn hàng, khách hàng...)
 * [Hàm / Thành phần chính]: StatCard
 */
import type { LucideIcon } from "lucide-react";

interface StatCardProps {
  title: string;
  value: string;
  description: string;
  icon: LucideIcon;
}

function StatCard({
  title,
  value,
  description,
  icon: Icon,
}: StatCardProps) {
  return (
    <div className="admin-stat-card">
      <div className="admin-stat-top">
        <span>{title}</span>
        <div className="admin-stat-icon">
          <Icon size={20} strokeWidth={1.7} />
        </div>
      </div>

      <strong className="admin-stat-value">{value}</strong>
      <span className="admin-stat-description">{description}</span>
    </div>
  );
}

export default StatCard;