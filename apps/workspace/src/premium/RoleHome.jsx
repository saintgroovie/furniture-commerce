import {Incoming} from "./OralOrder.jsx";
import {dueSales,SaleQueue} from "./SaleQueue.jsx";
import React from "react";
import { Button, Section, PageHeading, Empty, Badge } from "./ui.jsx";
export const ROLE_LABELS = {
  seller: "Продавец",
  production: "Производство",
  accountant: "Бухгалтер",
  director: "Директор",
  god: "Полный администратор",
};
const JOURNEYS = {
  seller: { title: "Продажи", note: "Здесь видны заказы организаций, к которым вам открыт доступ." },
  production: { title: "Мои работы", note: "Откройте назначенный заказ, чтобы сверить состав и отделку." },
  accountant: { title: "Бухгалтерия", note: "Проверяйте суммы и статусы оплаты заказов своей организации." },
  director: { title: "Обзор работы", note: "Здесь видны заказы вашей организации и доступные производственные задания." },
};
export function RoleHome({ data, go, openPanel }) {
  const journey = JOURNEYS[data.access.role];
  const visible = (page) => data.access.pages.includes(page);
  const steps = [["orders", "Заказы"], ["profile", "Мой профиль"]].filter(([page]) => visible(page));
  const work = [
    ...(visible("requests") ? data.requests.map((x) => ({ ...x, kind: "requests" })) : []),
    ...(visible("orders") ? data.orders.map((x) => ({ ...x, kind: "orders" })) : []),
  ];
  return (
    <div className="standard-page">
      <PageHeading
        title={journey.title}
        description={data.access.role === "accountant" && data.capabilities.sales ? "Оплаты отмечаются вручную в журнале OS. Обмен с 1С отключён." : journey.note}
        action={
          visible("requests") && data.capabilities.crmCreate ? (
            <Button
              onClick={() => openPanel({ type: "create", kind: "request" })}
            >
              Новое обращение
            </Button>
          ) : null
        }
      />
      <Incoming data={data} go={go}/>
      <SaleQueue collections={dueSales(data)} go={go} />
      <Section title="Рабочий путь">
        <div className="role-journey">
          {steps.map(([page, label], index) => (
            <button key={page} className="role-step" onClick={() => go(page)}>
              <span className="muted small">{index + 1}</span>
              <strong>{label}</strong>
            </button>
          ))}
        </div>
      </Section>
      <Section
        title={data.access.assignedOnly ? "Назначено мне" : "Текущая работа"}
      >
        {work.length ? (
          <ul className="desk-items">
            {work.slice(0, 20).map((item) => (
              <li key={item.id}>
                <button
                  className="inline-link"
                  onClick={() => go(item.kind, item.id)}
                >
                  {item.title}
                </button>
                <span className="muted">{item.assignee}</span>
                <Badge>{item.statusLabel || item.stage}</Badge>
              </li>
            ))}
          </ul>
        ) : (
          <Empty
            title={
              data.access.assignedOnly
                ? "Работы пока не назначены"
                : "Доступных заказов пока нет"
            }
            text={
              data.access.assignedOnly
                ? "Когда вам назначат производственное задание, обновите список."
                : "Обновите список. Если заказ не появился, уточните доступ к его организации."
            }
          />
        )}
      </Section>
      {data.access.role === "director" && visible("orders") && (
        <Section title="Заказы организации">
          <p>Доступно заказов · {data.orders.length}</p>
        </Section>
      )}
    </div>
  );
}
