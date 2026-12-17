import React from "react";
import { Receipt } from "@phosphor-icons/react";
export function dueSales(data) {
  return data.access?.financial === true &&
    data.access?.role !== "production" &&
    data.session?.id
    ? data.orders
        .filter(
          (o) =>
            o.sale?.dueNow &&
            !o.sale.changed &&
            !o.sale.blocked &&
            o.sale.collector === data.session.id,
        )
        .sort((a, b) => a.sale.due.localeCompare(b.sale.due))
    : [];
}
export function SaleQueue({ collections, go }) {
  if (!collections.length) return null;
  return (
    <section className="queue-section">
      <h2>
        Проверить оплату <span>{collections.length}</span>
      </h2>
      {collections.map((o) => (
        <button
          key={o.id}
          className="queue-row"
          onClick={() => go("orders", o.id)}
        >
          <span className="queue-icon">
            <Receipt size={25} />
          </span>
          <span className="queue-copy">
            <b>{o.title}</b>
            <small>Срок {o.sale.due} · Журнал OS</small>
          </span>
          <strong>{(o.sale.balance / 100).toLocaleString("ru-RU")} ₽</strong>
        </button>
      ))}
    </section>
  );
}
