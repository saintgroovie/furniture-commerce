import { RoelPreview } from "./RoelPreview.jsx";
import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowUpRight, CaretLeft, CaretRight, PencilSimple, Receipt } from "@phosphor-icons/react";
import { mayReadContacts } from "../server/order-contacts.mjs";
import { requestTime } from "./model.mjs";
import { linkedInvoices } from "./invoice-input.mjs";
import { OrderPhone } from "./OrderPhone.jsx";
import { Badge, Button, Notice, Section } from "./ui.jsx";
import { Assignment } from "./Team.jsx";
import { RecordActivity } from "./DeskTools.jsx";
import { SalePanel } from "./SalePanel.jsx";
import { OrderRevisions } from "./OrderRevisions.jsx";
import "./order-detail.css";
import "./record-density.css";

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

const LINES_PER_PAGE = 10;

function OrderLines({ lines = [], currency, financial, title = "Состав заказа" }) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const longOrder = lines.length > LINES_PER_PAGE;
  const needle = longOrder ? query.trim().toLocaleLowerCase("ru") : "";
  const matches = needle ? lines.filter((line) =>
    [line.name, line.variantTitle === "Default" ? "Базовое исполнение" : line.variantTitle, line.sku]
      .some((value) => String(value ?? "").toLocaleLowerCase("ru").includes(needle))
  ) : lines;
  const lastPage = Math.max(0, Math.ceil(matches.length / LINES_PER_PAGE) - 1);
  const currentPage = Math.min(page, lastPage);
  const offset = currentPage * LINES_PER_PAGE;
  return (
    <Section
      className="order-card order-products"
      title={title}
      action={<span className="order-count">{lines.length}</span>}
    >
      {longOrder && (
        <div className="lines-toolbar">
          <input type="search" aria-label="Поиск по составу заказа" placeholder="Товар, вариант или артикул"
            value={query} onChange={(e) => { setQuery(e.target.value); setPage(0); }} />
          <div className="lines-paging">
            <span aria-live="polite">{matches.length ? `${offset + 1}–${Math.min(offset + LINES_PER_PAGE, matches.length)} из ${matches.length}` : "Найдено: 0"}</span>
            <button type="button" aria-label="Предыдущие позиции" disabled={!currentPage} onClick={() => setPage(currentPage - 1)}><CaretLeft size={17} /></button>
            <button type="button" aria-label="Следующие позиции" disabled={currentPage === lastPage} onClick={() => setPage(currentPage + 1)}><CaretRight size={17} /></button>
          </div>
        </div>
      )}
      {matches.length ? (
        <table className="order-products-table">
          <thead>
            <tr>
              <th scope="col">Товар и вариант</th>
              <th scope="col">Кол-во</th>
              {financial && <th scope="col">Цена за ед.</th>}
            </tr>
          </thead>
          <tbody>
            {matches.slice(offset, offset + LINES_PER_PAGE).map((line, i) => (
              <tr key={line.id || offset + i}>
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
                  {line.specificationStatus && (
                    <small>{line.specificationStatus === "confirmed" ? "Спецификация согласована" : "Перед изготовлением подтвердите спецификацию"}</small>
                  )}
                  {Object.entries(line.specification || {}).map(([field, value]) => (
                    <small className="preserve-lines" key={field}>
                      {{ dimensions: "Размеры", finish: "Отделка и материалы", configuration: "Комплектация" }[field]}: {value}
                    </small>
                  ))}
                  {financial && line.quoteReference && <small>Расчёт: {line.quoteReference}</small>}
                </th>
                <td>{line.qty}</td>
                {financial && <td>{money(line.price, currency)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="muted">{lines.length ? "Позиции не найдены." : "Состав заказа не передан."}</p>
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
  const orderContents = useRef(null);
  const [editingOwner, setEditingOwner] = useState(false);
  const workshop = data.access?.role === "production";
  const canAssign = !workshop && data.capabilities.assignments;
  const ownerName = workshop
    ? (item.assignmentKnown && item.assignee === "Вы" ? "Вы" : "Нет данных")
    : item.assignmentKnown === false ? "Нет данных" : item.assignee || "Не назначен";
  const company = data.companies.find((row) => row.id === item.companyId);
  const showContact = mayReadContacts(data.access);
  const financial = data.access?.financial === true;
  const approved = item.revision?.approved;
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
    ["Спецификация", approved ? null : item.notes],
    ["Заметка производства", item.note],
  ].filter(([, text]) => text?.trim());
  const distinctNotes = notes.filter(
    ([, text], index) =>
      notes.findIndex(([, other]) => other.trim() === text.trim()) === index,
  );
  return (
    <article className="standard-page order-detail record-sheet">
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
                : Object.hasOwn(statusNames, item.status) ? statusNames[item.status] : "Статус не указан"}
            </Badge>
          </div>
          <div className="order-meta">
            {received && <time dateTime={item.createdAt}>{received}</time>}
            {item.source && !linkedRequest && <span>{item.source}</span>}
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
            <small>{approved ? "Исходная сумма Medusa" : "Сумма заказа"}</small>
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
        <div className="order-assignment-value">
          <dt>{workshop ? "Исполнитель производства" : "Ответственный"}</dt>
          <dd>{canAssign ? (
            <button type="button" className="inline-link" aria-expanded={editingOwner} aria-controls="order-assignment"
              aria-label={`Изменить назначение: ${ownerName}`} onClick={() => setEditingOwner(!editingOwner)}>
              {ownerName} <PencilSimple size={14} aria-hidden="true" />
            </button>
          ) : ownerName}</dd>
          {!workshop && company && <dd className="order-company">{company.name}</dd>}
        </div>
      </dl>
      {canAssign && <div id="order-assignment" hidden={!editingOwner}>
        <Assignment kind="orders" item={item} data={data} refresh={refresh} notify={notify} />
      </div>}
      <RecordActivity
        saleSection={item.sale && {
          label: data.access?.role === "production" ? "Производство" : "Продажа",
          focusOrder: () => orderContents.current?.focus(),
          render: (showOrder, active) => (
            <>
            <SalePanel key={JSON.stringify([item.id, item.sale.version, item.sale.sourceHash])}
              item={item} data={data} refresh={refresh} notify={notify} openPanel={openPanel} showOrder={showOrder} />
            {active && <RoelPreview data={data} item={item} />}
            </>
          ),
        }}
        kind="orders"
        id={item.id}
        data={data}
        refresh={refresh}
        notify={notify}
      />
      <div className="order-columns">
        <div className="order-primary" ref={orderContents} tabIndex={-1} role="region" aria-label="Состав и условия заказа">
          {!approved && <OrderLines lines={item.lines} currency={item.currency} financial={financial} />}
          {item.revision?.installed && (
            <OrderRevisions key={JSON.stringify([item.id, item.revision.version])} item={item} data={data}
              openPanel={openPanel} refresh={refresh} notify={notify}
              renderLines={(snapshot) => <OrderLines lines={snapshot.lines} currency="RUB" financial={financial} />} />
          )}
          {approved && financial && (
            <details className="order-system">
              <summary>Исходный состав Medusa</summary>
              <OrderLines title="Исходные позиции" lines={item.lines} currency={item.currency} financial />
              {item.notes && <p className="preserve-lines">{item.notes}</p>}
            </details>
          )}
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
        {(showContact || invoices.length > 0) && <div className="order-side">
          {showContact && <Customer item={item} person={person} go={go} />}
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
        </div>}
      </div>
      {String(item.displayId) !== item.id && (
        <details className="order-system">
          <summary>Служебный ID</summary>
          <code>{item.id}</code>
        </details>
      )}
    </article>
  );
}
