const deliveryDayFormat = new Intl.DateTimeFormat("vi-VN", {
  day: "numeric",
  month: "numeric",
  year: "numeric",
  timeZone: "Asia/Ho_Chi_Minh",
});

export interface ShippingEta {
  estimated_delivery_at?: string | null;
  estimated_delivery_from?: string | null;
  estimated_delivery_to?: string | null;
}

function deliveryDay(value?: string | null) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.valueOf()) ? deliveryDayFormat.format(date) : null;
}

export function formatShippingEta(eta: ShippingEta) {
  const from = deliveryDay(eta.estimated_delivery_from);
  const to = deliveryDay(eta.estimated_delivery_to);
  if (from && to) return from === to ? from : from + " – " + to;
  return deliveryDay(eta.estimated_delivery_at) ?? from ?? to;
}
