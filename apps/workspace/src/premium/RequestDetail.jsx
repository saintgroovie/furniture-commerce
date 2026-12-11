import React, { useState } from "react";
import { ArrowLeft, Receipt } from "@phosphor-icons/react";
import { Badge, Button, Definition, Field, FormError, Notice } from "./ui.jsx";
import { linkedInvoices } from "./invoice-input.mjs";
import { OrderPhone } from "./OrderPhone.jsx";
import { Assignment } from "./Team.jsx";
import { RecordActivity, useDeskCommand } from "./DeskTools.jsx";
import { receivedLabel, requestTime } from "./model.mjs";

const requestStatuses = {
  new: "Новое",
  contacted: "Связались",
  quote_sent: "Расчёт отправлен",
  paid: "Оплачено",
  in_production: "В производстве",
  completed: "Завершено",
};

export function RequestDetail({ item, data, go, openPanel, refresh, notify }) {
  const id = item.id;
  const person = data.people.find((p) => p.id === item.personId);
  const orders = data.orders.filter((order) => order.requestId === id);
  const contacts = data.access?.pages?.includes("people");
  const canOpenInvoices =
    !data.access || data.access.pages.includes("invoices");
  const invoices =
    canOpenInvoices && data.capabilities.documents
      ? linkedInvoices(data, id)
      : [];
  const specs = [
    ["Размеры", item.dimensions],
    ["Материалы", item.materials],
    ["Бюджет", data.access?.financial !== false && item.budget],
  ].filter(([, value]) => value);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [status, setStatus] = useState(item.status || ""),
    [notes, setNotes] = useState(item.internalNotes || ""),
    [details, setDetails] = useState(() => ({
      comment: item.note || "",
      dimensions: item.dimensions || "",
      materials: item.materials || "",
      budget: item.budget || "",
    })),
    [expectedUpdatedAt, setExpectedUpdatedAt] = useState(item.updatedAt || "");
  const sendCommand = useDeskCommand();
  async function saveRequest(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await sendCommand({
        type: "request.update",
        id,
        status,
        notes,
        expectedUpdatedAt,
        ...(data.capabilities.crmCreate ? { details } : {}),
      });
      const latest = await refresh();
      const updated = latest?.requests?.find((r) => r.id === id);
      if (updated) setExpectedUpdatedAt(updated.updatedAt);
      notify("Обращение обновлено");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="standard-page record-sheet request-sheet">
      <button
        className="text-button record-back"
        onClick={() => go("requests")}
      >
        <ArrowLeft size={15} /> Заявки
      </button>
      <header className="record-mast">
        <div>
          <div className="record-title">
            <h1>
              {item.source && item.source !== "Не указано"
                ? item.source
                : "Заявка"}
            </h1>
            <Badge>{item.statusLabel}</Badge>
          </div>
          <div className="record-meta">
            <time dateTime={item.createdAt}>{receivedLabel(item)}</time>
            {requestTime(item.updatedAt) &&
              Date.parse(item.updatedAt) > Date.parse(item.createdAt) && (
                <span>Изменено {requestTime(item.updatedAt)}</span>
              )}
          </div>
        </div>
        <div className="record-actions">
          {orders.map((order) => (
            <Button
              key={order.id}
              variant="secondary"
              onClick={() => go("orders", order.id)}
            >
              Заказ {order.title}
            </Button>
          ))}
          {!orders.length && data.capabilities.orderCreate && (
            <Button
              onClick={() => openPanel({ type: "orderCreate", requestId: id })}
            >
              Создать заказ
            </Button>
          )}
          {canOpenInvoices && (
            <Button
              variant="secondary"
              icon={Receipt}
              onClick={() => openPanel({ type: "invoices", objectId: id })}
            >
              Счета
            </Button>
          )}
        </div>
      </header>
      <div className="request-overview">
        <section className="brief-panel">
          <h2>Запрос клиента</h2>
          <p className="brief-message">
            {item.note || item.title || "Описание не передано"}
          </p>
          {specs.length > 0 && <Definition items={specs} />}
          {item.internalNotes && (
            <div className="brief-notes">
              <h3>Заметки команды</h3>
              <p className="preserve-lines">{item.internalNotes}</p>
            </div>
          )}
          {invoices.length > 0 && (
            <div className="brief-notes">
              <h3>Привязанные счета</h3>
              <div className="record-actions">
                {invoices.map((invoice) => (
                  <button
                    className="inline-link"
                    key={invoice.id}
                    onClick={() => go("invoices", invoice.id)}
                  >
                    {invoice.number
                      ? `Счёт №${invoice.number}`
                      : "Черновик счёта"}
                    {invoice.payer?.name && ` · ${invoice.payer.name}`}
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
        <aside className="brief-panel brief-contact">
          {contacts && (
            <>
              <h2>Контакт</h2>
              <div className="brief-phone">
                <OrderPhone value={item.phone} />
              </div>
              {person && (
                <button
                  className="inline-link"
                  onClick={() => go("people", person.id)}
                >
                  {person.name}
                </button>
              )}
              {item.email && <span>{item.email}</span>}
            </>
          )}
          <details className="assignment-fold">
            <summary>
              <span>Ответственный</span>
              <strong>{item.assignee || "Не назначен"}</strong>
            </summary>
            <Assignment
              kind="requests"
              item={item}
              data={data}
              refresh={refresh}
              notify={notify}
            />
          </details>
        </aside>
      </div>
      {data.capabilities.requestUpdate && (
        <details className="edit-fold">
          <summary>Редактировать заявку</summary>
          <form className="form-stack request-edit-form" onSubmit={saveRequest}>
            {data.capabilities.crmCreate && (
              <>
                <Field label="Запрос и описание">
                  <textarea
                    rows={3}
                    maxLength={10201}
                    required
                    value={details.comment}
                    onChange={(e) =>
                      setDetails({ ...details, comment: e.target.value })
                    }
                  />
                </Field>
                <Field label="Размеры">
                  <input
                    maxLength={500}
                    value={details.dimensions}
                    onChange={(e) =>
                      setDetails({
                        ...details,
                        dimensions: e.target.value,
                      })
                    }
                  />
                </Field>
                <Field label="Материалы">
                  <textarea
                    rows={3}
                    maxLength={2000}
                    value={details.materials}
                    onChange={(e) =>
                      setDetails({
                        ...details,
                        materials: e.target.value,
                      })
                    }
                  />
                </Field>
                <Field label="Бюджет">
                  <input
                    maxLength={500}
                    value={details.budget}
                    onChange={(e) =>
                      setDetails({ ...details, budget: e.target.value })
                    }
                  />
                </Field>
              </>
            )}
            <Field label="Статус обращения">
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                disabled={!data.capabilities.requestUpdate}
              >
                {Object.entries(requestStatuses).map(([value, label]) => (
                  <option
                    key={value}
                    value={value}
                    disabled={
                      (value === "paid" && item.status !== "paid") ||
                      (data.access?.role === "production" &&
                        !["in_production", "completed"].includes(value))
                    }
                  >
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Заметки команды">
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                maxLength={20000}
                readOnly={!data.capabilities.requestUpdate}
              />
            </Field>
            <FormError>{error}</FormError>
            {item.updatedAt !== expectedUpdatedAt &&
              data.capabilities.requestUpdate && (
                <Notice tone="warning">
                  <p>
                    Карточка изменилась. Текущий статус: {item.statusLabel}.
                  </p>
                  <p className="preserve-lines">
                    Заметки в базе: {item.internalNotes || "не добавлены"}
                  </p>
                  {data.capabilities.crmCreate && (
                    <p className="preserve-lines">
                      Запрос в базе: {item.note}
                      <br />
                      Размеры: {item.dimensions || "не указаны"}
                      <br />
                      Материалы: {item.materials || "не указаны"}
                      <br />
                      Бюджет: {item.budget || "не указан"}
                    </p>
                  )}
                  <div className="desk-row-actions">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        setNotes(item.internalNotes);
                        setStatus(item.status);
                        setDetails({
                          comment: item.note,
                          dimensions: item.dimensions,
                          materials: item.materials,
                          budget: item.budget,
                        });
                        setExpectedUpdatedAt(item.updatedAt);
                        setError("");
                      }}
                    >
                      Загрузить новую версию
                    </Button>
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => {
                        setExpectedUpdatedAt(item.updatedAt);
                        setError("");
                      }}
                    >
                      Продолжить с моим текстом
                    </button>
                  </div>
                </Notice>
              )}
            <Button
              type="submit"
              disabled={
                !data.capabilities.requestUpdate ||
                busy ||
                item.updatedAt !== expectedUpdatedAt
              }
            >
              {busy ? "Сохраняем…" : "Сохранить"}
            </Button>
          </form>
        </details>
      )}
      <RecordActivity
        kind="requests"
        id={id}
        data={data}
        refresh={refresh}
        notify={notify}
      />
      <details className="order-system">
        <summary>Служебный ID</summary>
        <code>{id}</code>
      </details>
    </article>
  );
}
