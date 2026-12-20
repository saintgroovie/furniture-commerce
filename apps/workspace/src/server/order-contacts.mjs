// Merge only on an order's immutable ID. No customer-directory fallback.
export function mayReadContacts(access) {
  return ["seller", "director", "god"].includes(access?.role) &&
    Array.isArray(access.pages) && access.pages.includes("orders") && access.pages.includes("people");
}

export const shippingQuery = "/admin/orders?fields=id,created_at,shipping_address.phone,shipping_address.first_name,shipping_address.last_name,shipping_address.postal_code,shipping_address.province,shipping_address.city,shipping_address.address_1,shipping_address.address_2,shipping_address.country_code,sales_channel.name,cart.completed_at&order=-created_at";

const text = (value) => typeof value === "string" ? value.trim() : "";
export function orderContacts(access, rows) {
  const result = new Map();
  if (!mayReadContacts(access) || !Array.isArray(rows)) return result;
  for (const row of rows) {
    if (!text(row?.id)) continue;
    if (result.has(row.id)) {
      result.set(row.id, null);
      continue;
    }
    const a = row.shipping_address || {};
    const channel = text(row.sales_channel?.name);
    // Medusa's default channel is shared. Only a completed, linked cart proves checkout.
    const completed = text(row.cart?.completed_at);
    const checkout = !Array.isArray(row.cart) && /^\d{4}-\d{2}-\d{2}T/.test(completed) &&
      Number.isFinite(Date.parse(completed));
    result.set(row.id, {
      phone: text(a.phone) || text(row.phone),
      recipient: [a.first_name, a.last_name].map(text).filter(Boolean).join(" "),
      address: [...new Set([a.postal_code, a.country_code, a.province, a.city,
        a.address_1, a.address_2].map(text).filter(Boolean))].join(", "),
      channel: checkout ? "Через корзину"
        : /^default sales channel$/i.test(channel) ? "Источник не указан" : channel,
    });
  }
  return result;
}
