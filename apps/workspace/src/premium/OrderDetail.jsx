import React, { useEffect, useState } from "react";
import { ArrowLeft, ArrowUpRight, Receipt } from "@phosphor-icons/react";
import { mayReadContacts } from "../server/order-contacts.mjs";
import { requestTime } from "./model.mjs";
import { linkedInvoices } from "./invoice-input.mjs";
import { OrderPhone } from "./OrderPhone.jsx";
import { Badge, Button, Notice, Section } from "./ui.jsx";
import { Assignment } from "./Team.jsx";
import { DeskTools } from "./DeskTools.jsx";
import { History } from "./History.jsx";
import "./order-detail.css";

const statusNames = {
  pending: "Ожидает обработки",
  completed: "Завершён",
  canceled: "Отменён",
  requires_action: "Требуется действие",
  archived: "В архиве",
};

function money(value, currency) {
  if (value == null || value === "" || !Number.isFinite(Number(value)))
    return "Не указано";
  try {
    return new Intl.NumberFormat("ru-RU", {
      style: "currency",
      currency: currency || "RUB",
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(Number(value));
  } catch {
    return "Валюта не указана";
  }
}

function OrderLines({ item, financial }) {
  const lines = item.lines || [];
  return (
    <Section
      className="order-card order-products"
      title="Состав заказа"
      action={<span className="order-count">{lines.length}</span>}
    >
      {lines.length ? (
        <table className="order-products-table">
          <thead>
            <tr>
              <th scope="col">Товар и вариант</th>
              <th scope="col">Кол-во</th>
              {financial && <th scope="col">Цена за ед.</th>}
            </tr>
          </thead>
          <tbody>
            {lines.map((line, i) => (
              <tr key={line.id || i}>
                <th scope="row">
                  <strong>{line.name}</strong>
                  {line.variantTitle && line.variantTitle !== line.name && (
                    <span>
                      {line.variantTitle === "Default"
                        ? "Базовое исполнение"
                        : line.variantTitle}
                    </span>
                  )}
                  {line.sku && <small>Артикул {line.sku}</small>}
                </th>
                <td>{line.qty}</td>
                {financial && <td>{money(line.price, item.currency)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="muted">Состав заказа не передан.</p>
      )}
    </Section>
  );
}

function Customer({ item, person, go }) {
  const [expanded, setExpanded] = useState(true);
  useEffect(() => {
    const mobile = window.matchMedia("(max-width: 680px)");
    const sync = () => setExpanded(!mobile.matches);
    sync();
    mobile.addEventListener("change", sync);
    return () => mobile.removeEventListener("change", sync);
  }, []);
  const recipient = item.recipient || item.customerName;
  const customer = person?.name || item.customerName;
  return (
    <Section className="order-card order-customer" title="Контакт и доставка">
      <dl className="order-contact-fields">
        <div>
          <dt>Телефон</dt>
          <dd className="order-phone">
            {item.contactUnavailable && !item.phone ? (
              "Не загрузился"
            ) : (
              <OrderPhone value={item.phone} />
            )}
          </dd>
        </div>
      </dl>
      <details
        className="order-contact-details"
        open={expanded}
        onToggle={(event) => setExpanded(event.currentTarget.open)}
      >
        <summary>Получатель и адрес</summary>
        <dl className="order-contact-fields">
          <div>
            <dt>Получатель</dt>
            <dd>
              {person && person.name === recipient ? (
                <button
                  className="inline-link"
                  onClick={() => go("people", person.id)}
                >
                  {recipient}
                </button>
              ) : (
                recipient || "Не указан"
              )}
            </dd>
          </div>
          {customer && customer !== recipient && (
            <div>
              <dt>Заказчик</dt>
              <dd>
                {person ? (
                  <button
                    className="inline-link"
                    onClick={() => go("people", person.id)}
                  >
                    {customer}
                  </button>
                ) : (
                  customer
                )}
              </dd>
            </div>
          )}
          {item.email && (
            <div>
              <dt>Почта</dt>
              <dd>{item.email}</dd>
            </div>
          )}
          <div>
            <dt>Адрес доставки</dt>
            <dd>
              {item.address ||
                (item.contactUnavailable ? "Не загрузился" : "Не указан")}
            </dd>
          </div>
        </dl>
      </details>
    </Section>
  );
}

export function OrderDetail({ item, data, go, openPanel, refresh, notify }) {
  const showContact = mayReadContacts(data.access);
  const financial = data.access?.financial !== false;
  const canOpenInvoices =
    !data.access || data.access.pages.includes("invoices");
  const invoices = canOpenInvoices && data.capabilities.documents
    ? linkedInvoices(data, item.id)
    : [];
  const person = showContact && data.people.find((p) => p.id === item.personId);
  const received = requestTime(item.createdAt);
  const statuses = [
    ...(financial ? [["Оплата", item.payment]] : []),
    ["Изготовление", item.stage],
    ["Доставка", item.delivery],
  ];
  const linkedRequest = data.requests.find((r) => r.id === item.requestId);
  const notes = [
    ["Комментарий", item.comment],
    ["Спецификация", item.notes],
    ["Заметка производства", item.note],
  ].filter(([, text]) => text?.trim());
  const distinctNotes = notes.filter(
    ([, text], index) =>
      notes.findIndex(([, other]) => other.trim() === text.trim()) === index,
  );
  return (
    <article className="standard-page order-detail">
      <button className="order-back text-button" onClick={() => go("orders")}>
        <ArrowLeft size={15} /> Заказы
      </button>
      <header className="order-summary">
        <div className="order-heading">
          <div className="order-title">
            <h1>Заказ № {item.displayId ?? item.id}</h1>
            <Badge>
              {item.draft
                ? "Черновик"
                : statusNames[item.status] || item.status || "Статус не указан"}
            </Badge>
          </div>
          <div className="order-meta">
            {received && <time dateTime={item.createdAt}>{received}</time>}
            {item.source && <span>{item.source}</span>}
            {linkedRequest && (
              <button
                className="inline-link"
                onClick={() => go("requests", item.requestId)}
              >
                Исходная заявка <ArrowUpRight size={14} />
              </button>
            )}
          </div>
        </div>
        {financial && (
          <div className="order-amount">
            <small>Сумма заказа</small>
            <strong>
              {item.totalMinor == null
                ? "Не передана"
                : money(item.totalMinor / 100, item.currency)}
            </strong>
          </div>
        )}
        {canOpenInvoices && (
          <Button
            variant="secondary"
            icon={Receipt}
            onClick={() => openPanel({ type: "invoices", objectId: item.id })}
          >
            Счета
          </Button>
        )}
      </header>
      {item.setupPending && data.capabilities.orderCreate && (
        <Notice>
          <p>Сохранение назначения не завершено.</p>
          <Button
            onClick={() =>
              openPanel({ type: "orderCreate", requestId: item.requestId })
            }
          >
            Завершить сохранение заказа
          </Button>
        </Notice>
      )}
      {item.draft && (
        <Notice>
          Оплата, резерв и передача черновика в производство требуют отдельных
          подтверждений.
        </Notice>
      )}
      <dl className="order-statuses">
        {statuses.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value || "Не указано"}</dd>
          </div>
        ))}
      </dl>
      <div className="order-columns">
        <div className="order-primary">
          <OrderLines item={item} financial={financial} />
          {(distinctNotes.length > 0 || item.estimate) && (
            <Section
              className="order-card order-notes"
              title="Детали исполнения"
            >
              {item.estimate && (
                <div>
                  <h3>Ориентир производства</h3>
                  <p>{item.estimate}</p>
                </div>
              )}
              {distinctNotes.map(([label, text]) => (
                <div key={label}>
                  <h3>{label}</h3>
                  <p className="preserve-lines">{text}</p>
                </div>
              ))}
            </Section>
          )}
        </div>
        <div className="order-side">
          {showContact && <Customer item={item} person={person} go={go} />}
          <div className="order-card order-owner">
            {data.capabilities.assignments ? (
              <details>
                <summary>
                  <span>
                    <small>Ответственный</small>
                    <strong>{item.assignee || "Не назначен"}</strong>
                  </span>
                </summary>
                <Assignment
                  kind="orders"
                  item={item}
                  data={data}
                  refresh={refresh}
                  notify={notify}
                />
              </details>
            ) : (
              <Assignment
                kind="orders"
                item={item}
                data={data}
                refresh={refresh}
                notify={notify}
              />
            )}
          </div>
          {invoices.length > 0 && (
            <Section className="order-card" title="Привязанные счета">
              <div className="form-stack">
                {invoices.map((invoice) => (
                  <button
                    className="inline-link"
                    key={invoice.id}
                    onClick={() => go("invoices", invoice.id)}
                  >
                    {invoice.number ? `Счёт №${invoice.number}` : "Черновик счёта"}
                    {invoice.payer?.name && ` · ${invoice.payer.name}`}
                  </button>
                ))}
              </div>
            </Section>
          )}
        </div>
      </div>
      <DeskTools
        kind="orders"
        id={item.id}
        data={data}
        refresh={refresh}
        notify={notify}
      />
      {data.capabilities.history && (
        <History
          data={data}
          type="order"
          id={item.id}
          updatedAt={data.loadedAt}
        />
      )}
      {String(item.displayId) !== item.id && (
        <details className="order-system">
          <summary>Служебный ID</summary>
          <code>{item.id}</code>
        </details>
      )}
    </article>
  );
}
