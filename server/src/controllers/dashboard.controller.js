import db from "../config/database.js";

const monthCount = 12;
const vietnamCalendar = new Intl.DateTimeFormat("en", {
  timeZone: "Asia/Ho_Chi_Minh",
  year: "numeric",
  month: "numeric",
});

function reportingMonths(now) {
  const parts = vietnamCalendar.formatToParts(now);
  const year = Number(parts.find((part) => part.type === "year").value);
  const month = Number(parts.find((part) => part.type === "month").value);
  const months = Array.from({ length: monthCount }, (_, index) =>
    new Date(Date.UTC(year, month - monthCount + index, 1)).toISOString().slice(0, 7),
  );
  return {
    months,
    from: `${months[0]}-01`,
    until: new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10),
  };
}

export async function getDashboardStats(req, res, next) {
  try {
    const { months, from, until } = reportingMonths(new Date());
    const [summaryResult, monthlyResult] = await Promise.all([
      db.query(`
        SELECT
          (SELECT COUNT(*) FROM san_pham WHERE trang_thai <> 'HIDDEN') AS product_count,
          (SELECT COUNT(*) FROM khach_hang) AS customer_count,
          COUNT(*) AS order_count,
          COALESCE(SUM(CASE WHEN trang_thai = 'COMPLETED' THEN tong_tien ELSE 0 END), 0) AS completed_revenue,
          COUNT(CASE WHEN trang_thai = 'PENDING' THEN 1 END) AS PENDING,
          COUNT(CASE WHEN trang_thai = 'CONFIRMED' THEN 1 END) AS CONFIRMED,
          COUNT(CASE WHEN trang_thai = 'PACKING' THEN 1 END) AS PACKING,
          COUNT(CASE WHEN trang_thai = 'SHIPPING' THEN 1 END) AS SHIPPING,
          COUNT(CASE WHEN trang_thai = 'COMPLETED' THEN 1 END) AS COMPLETED,
          COUNT(CASE WHEN trang_thai = 'CANCELLED' THEN 1 END) AS CANCELLED
        FROM don_hang
      `),
      db.query(`
        SELECT DATE_FORMAT(ngay_dat, '%Y-%m') AS order_month, SUM(tong_tien) AS revenue
        FROM don_hang
        WHERE trang_thai = 'COMPLETED' AND ngay_dat >= ? AND ngay_dat < ?
        GROUP BY order_month
        ORDER BY order_month
      `, [from, until]),
    ]);

    const [[summary]] = summaryResult;
    const [revenueRows] = monthlyResult;
    const { product_count, customer_count, order_count, completed_revenue, ...orders_by_status } = summary;
    const revenueByMonth = new Map(revenueRows.map(({ order_month, revenue }) => [order_month, String(revenue)]));

    res.set("Cache-Control", "no-store").json({
      success: true,
      data: {
        product_count,
        customer_count,
        order_count,
        completed_revenue: String(completed_revenue),
        orders_by_status,
        monthly_revenue: months.map((month) => ({ month, revenue: revenueByMonth.get(month) ?? "0.00" })),
      },
    });
  } catch (error) {
    next(error);
  }
}
