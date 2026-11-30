import type { DashboardStats } from "../../types/dashboard";
import type { OrderStatus } from "../../types/order";
import { formatPrice } from "../../services/productService";
import { orderStatusLabels } from "../../utils/orderStatus";

const countFormat = new Intl.NumberFormat("vi-VN");
const compactFormat = new Intl.NumberFormat("vi-VN", { notation: "compact", maximumFractionDigits: 1 });
const statuses = Object.keys(orderStatusLabels) as OrderStatus[];

export default function DashboardOverview({ stats }: { stats: DashboardStats }) {
  const peak = Math.max(0, ...stats.monthly_revenue.map(({ revenue }) => Number(revenue)));

  return (
    <div className="dashboard-overview">
      <figure className="dashboard-revenue">
        <figcaption>Doanh thu theo tháng</figcaption>
        <p>12 tháng gần nhất theo ngày đặt của các đơn đã hoàn thành. Đơn COD có thể vẫn chờ thanh toán.</p>

        <div className="dashboard-chart-scroll" tabIndex={0} role="region" aria-label="Biểu đồ doanh thu theo tháng, đơn vị đồng">
          <ol className="dashboard-chart">
            {stats.monthly_revenue.map(({ month, revenue }) => {
              const [year, monthNumber] = month.split("-");
              const amount = Number(revenue);
              const label = `Tháng ${monthNumber}/${year} · ${formatPrice(revenue)}`;

              return (
                <li key={month} className="dashboard-chart-month" title={label}>
                  <span className="dashboard-visually-hidden">{label}</span>
                  <span className="dashboard-chart-amount" aria-hidden="true">{compactFormat.format(amount)}</span>
                  <div className="dashboard-chart-track" aria-hidden="true">
                    {amount > 0 && <span className="dashboard-chart-bar" style={{ height: `${amount / peak * 100}%` }} />}
                  </div>
                  <span className="dashboard-chart-label" aria-hidden="true">{monthNumber}/{year.slice(2)}</span>
                </li>
              );
            })}
          </ol>
        </div>
      </figure>

      <section className="dashboard-orders-summary" aria-labelledby="dashboard-orders-title">
        <h3 id="dashboard-orders-title">Đơn hàng theo trạng thái</h3>
        <dl className="dashboard-status-grid">
          {statuses.map((status) => (
            <div key={status} className="dashboard-status">
              <dt>{orderStatusLabels[status]}</dt>
              <dd>{countFormat.format(stats.orders_by_status[status])}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
