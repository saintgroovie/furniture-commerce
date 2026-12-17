import React, { useState } from "react";
import { Button, Field, Badge, Section } from "./ui.jsx";
import { ClipboardText, Factory, Receipt } from "@phosphor-icons/react";
import "./oral-order.css";

const fields = {
  custom: "Нестандарт и размеры",
  color: "Цвет и отделка",
  painting: "Роспись",
  comment: "Комментарий к изделию",
};
const date = (value) =>
  value ? value.split("-").reverse().join(".") : "Согласовать";
const customer = "ООО «РОЭЛ Техник»";
function Memo({ label, value, onChange, placeholder }) {
  return (
    <Field label={label}>
      <textarea
        rows={2}
        maxLength={800}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
    </Field>
  );
}
export function Instructions({ workshop, line }) {
  const row = workshop?.lines.find((r) => r.id === line.id);
  if (!row) return null;
  return (
    <div className="oral-notes">
      {Object.entries(fields).map(
        ([key, title]) =>
          row[key] && (
            <p key={key}>
              <b>{title}</b> · {row[key]}
            </p>
          ),
      )}
    </div>
  );
}
export function Workshop({ brief }) {
  if (!brief) return null;
  return (
    <section className="sc-box oral-block">
      <h2>
        <Factory />
        Задание для Кластера
      </h2>
      <div className="sc-pair">
        <span>Готовность</span>
        <strong>{date(brief.ready)}</strong>
      </div>
      <div className="sc-pair">
        <span>Доставка</span>
        <strong>{date(brief.deliveryDate)}</strong>
      </div>
      {brief.shipment && (
        <p>
          <b>Отгрузка</b> · {brief.shipment}
        </p>
      )}
      {brief.notes && (
        <p>
          <b>Общее задание</b> · {brief.notes}
        </p>
      )}
    </section>
  );
}
export function OralOrder({ item, data, lock, save, due, dueField }) {
  const staff = data.staff.filter(
    (u) =>
      u.access?.enabled === true &&
      u.access.role === "production" &&
      (u.access.expiresAt == null ||
        Date.parse(u.access.expiresAt) > Date.now()),
  );
  const [target, setTarget] = useState(
    staff.find((u) => u.id === item.assigneeId)?.id || "",
  );
  const [oral, setOral] = useState(true),
    [suggest, setSuggest] = useState(false),
    [why, setWhy] = useState("");
  const [b, setB] = useState(() => ({
    lines: item.sale.lines.map((l) => ({
      id: l.id,
      custom: "",
      color: "",
      painting: "",
      comment: "",
    })),
    ready: "",
    deliveryDate: "",
    shipment: "",
    notes: "",
    office: "",
    delivery: "",
    invoice: true,
  }));
  const update = (k, v) => setB((prev) => ({ ...prev, [k]: v }));
  const [confirmed, confirm] = useState(false);
  const invalidDates = b.ready && b.deliveryDate && b.ready > b.deliveryDate;
  return (
    <div className="oral-form">
      <section className="sc-box oral-block">
        <h2>
          <ClipboardText />
          Оформление заказа
        </h2>
        <div className="sc-choice">
          <button aria-pressed={oral} onClick={() => setOral(true)}>
            Устный заказ
          </button>
          <button aria-pressed={!oral} onClick={() => setOral(false)}>
            Только продажа
          </button>
        </div>
        {oral && (
          <>
            <p className="sc-note">
              Продавец — {customer}. Исполнитель — Кластер. Уточнения не меняют
              согласованную цену. Изменения расчёта оформите в разделе «Состав и
              условия».
            </p>
            {item.sale.lines.map((l, i) => (
              <details key={l.id} open={i === 0}>
                <summary>
                  {i + 1}. {l.name} · {l.variant || l.sku} · {l.qty} шт.
                </summary>
                <div className="oral-pair">
                  {Object.entries(fields).map(([key, title]) => (
                    <Memo
                      key={key}
                      label={title}
                      value={b.lines[i][key]}
                      onChange={(v) =>
                        update(
                          "lines",
                          b.lines.map((line, n) =>
                            n === i ? { ...line, [key]: v } : line,
                          ),
                        )
                      }
                    />
                  ))}
                </div>
              </details>
            ))}
            <h3>Производство и сроки</h3>
            <Field label="Ответственный в Кластере">
              <select
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              >
                <option value="">Выберите сотрудника</option>
                {staff.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </Field>
            <div className="oral-pair">
              <Field label="Изготовить к">
                <input
                  type="date"
                  value={b.ready}
                  onChange={(e) => update("ready", e.target.value)}
                />
              </Field>
              <Field label="Доставить к">
                <input
                  type="date"
                  value={b.deliveryDate}
                  onChange={(e) => update("deliveryDate", e.target.value)}
                />
              </Field>
            </div>
            {invalidDates && (
              <p role="alert">Доставка раньше готовности. Проверьте даты.</p>
            )}
            <div className="oral-pair">
              <Memo
                label="Упаковка и отгрузка"
                placeholder="Например, разделить на две партии"
                value={b.shipment}
                onChange={(v) => update("shipment", v)}
              />
              <Memo
                label="Общие указания для Кластера"
                placeholder="Без сумм и личных данных клиента"
                value={b.notes}
                onChange={(v) => update("notes", v)}
              />
            </div>
          </>
        )}
      </section>
      <section className="sc-box oral-block">
        <h2>
          <Receipt />
          Только для РОЭЛ
        </h2>
        {oral && (
          <>
            <Memo
              label="Адрес и условия доставки"
              placeholder="Адрес, интервал, подъём, сборка"
              value={b.delivery}
              onChange={(v) => update("delivery", v)}
            />
            <Memo
              label="Комментарий для бухгалтерии"
              placeholder="Плательщик, аванс, условия расчёта"
              value={b.office}
              onChange={(v) => update("office", v)}
            />
            <label>
              <input
                type="checkbox"
                checked={b.invoice}
                onChange={(e) => update("invoice", e.target.checked)}
              />{" "}
              Подготовить счёт клиенту
            </label>
          </>
        )}
        {dueField}
        <label>
          <input
            type="checkbox"
            checked={suggest}
            onChange={(e) => setSuggest(e.target.checked)}
          />{" "}
          Рекомендовать «не включать в 1С»
        </label>
        {suggest && (
          <Field label="Основание рекомендации">
            <input
              maxLength={120}
              value={why}
              onChange={(e) => setWhy(e.target.value)}
            />
          </Field>
        )}
        <p className="sc-note">
          Решение принимает директор или бухгалтер РОЭЛ. Продажа остаётся в
          журнале OS.
        </p>
        {oral && (
          <label>
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => confirm(e.target.checked)}
            />{" "}
            Сверил с клиентом состав, цену и указания
          </label>
        )}
        <Button
          disabled={
            lock ||
            (suggest && !why.trim()) ||
            (oral &&
              (!confirmed ||
                !target ||
                !item.assignmentKnown ||
                !item.assignmentVersion ||
                Boolean(invalidDates)))
          }
          onClick={() =>
            save(
              oral ? "handoff" : "start",
              {
                mode: suggest ? "local" : "later",
                recommendation: suggest ? why : "",
                due,
                confirm: true,
                ...(oral
                  ? {
                      brief: b,
                      assigneeId: target,
                      assignmentVersion: item.assignmentVersion,
                    }
                  : {}),
              },
              oral
                ? "Передать заказ в производство и бухгалтерию? Выбранный сотрудник станет ответственным за заказ. За оплату будете отвечать вы."
                : "Сохранить продажу без передачи задания?",
            )
          }
        >
          {oral ? "В производство и бухгалтерию" : "Сохранить продажу"}
        </Button>
      </section>
    </div>
  );
}
export function Office({ item, data, save, lock, openPanel }) {
  const s = item.sale,
    o = s.office,
    r = data.access.role;
  const [reason, setReason] = useState(""),
    [tax, setTax] = useState(""),
    [vat, setVat] = useState("");
  const decider = ["accountant", "director"].includes(r);
  const invoice = data.invoices?.find(
    (i) =>
      i.sourceType === "order" &&
      i.sourceId === item.id &&
      i.status !== "archived",
  );
  const choose = (mode) =>
    save(
      "routing",
      { confirm: true, mode, reason },
      mode === "local"
        ? "Исключить все передачи из подготовки к обмену? Записи останутся в OS."
        : "Подготовить все действующие и будущие передачи заказа для 1С? Обмен пока отключён.",
    );
  return (
    <>
      <section className="sc-box oral-block">
        <h2>
          <Receipt />
          Решение РОЭЛ по 1С
        </h2>
        <Badge tone={s.mode === "later" ? "attention" : "neutral"}>
          {s.mode === "later"
            ? "Ожидает решения"
            : s.mode === "local"
              ? "Только в OS"
              : "Подготовка для 1С"}
        </Badge>
        {s.recommendation && (
          <p>
            <b>Рекомендация продавца</b> · не включать в 1С. {s.recommendation}
          </p>
        )}
        {s.decision && (
          <p>
            {s.decision.role === "director" ? "Директор" : "Бухгалтер"} ·{" "}
            {s.decision.reason}
          </p>
        )}
        {decider && (
          <>
            <Field label="Основание решения">
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={120}
              />
            </Field>
            <div className="oral-actions">
              {s.mode !== "prepare" && (
                <Button
                  disabled={lock || !reason.trim()}
                  onClick={() => choose("prepare")}
                >
                  Подготовить для 1С
                </Button>
              )}
              {s.mode !== "local" && (
                <Button
                  variant="secondary"
                  disabled={lock || !reason.trim()}
                  onClick={() => choose("local")}
                >
                  не включать в 1С
                </Button>
              )}
            </div>
          </>
        )}
        <small>
          Обмен отключён. Решение не отменяет продажу, оплату или документы.
        </small>
      </section>
      {o && (
        <section className="sc-box oral-block">
          <h2>
            <Receipt />
            Бухгалтерия РОЭЛ
          </h2>
          <p>Продавец · {o.seller}</p>
          <p>Исполнитель · {o.executor}</p>
          {o.delivery && (
            <p>
              <b>Доставка</b> · {o.delivery}
            </p>
          )}
          {o.note && (
            <p>
              <b>Условия оплаты</b> · {o.note}
            </p>
          )}
          <p>{o.invoice ? "Запрошен счёт клиенту" : "Счёт пока не запрошен"}</p>
          {o.reviewed ? (
            <p>
              {o.reviewed.tax} · {o.reviewed.vat}
            </p>
          ) : r === "accountant" ? (
            <>
              <Field label="Налоговый режим РОЭЛ">
                <input
                  maxLength={120}
                  value={tax}
                  onChange={(e) => setTax(e.target.value)}
                />
              </Field>
              <Field label="НДС по заказу">
                <input
                  maxLength={120}
                  value={vat}
                  onChange={(e) => setVat(e.target.value)}
                />
              </Field>
              <Button
                disabled={lock || !tax.trim() || !vat.trim()}
                onClick={() =>
                  save(
                    "book",
                    { tax, vat, confirm: true },
                    "Зафиксировать проверенные условия в карточке РОЭЛ? Суммы автоматически не пересчитываются.",
                  )
                }
              >
                Подтвердить условия
              </Button>
            </>
          ) : (
            <small>Налоги и НДС проверяет бухгалтер</small>
          )}
          {r === "accountant" &&
            data.capabilities.invoiceDraft &&
            o.invoice && (
              <Button
                variant="secondary"
                disabled={
                  lock || !o.reviewed || (!!item.revision?.approved && !invoice)
                }
                onClick={() =>
                  openPanel(
                    invoice
                      ? { type: "invoices", objectId: item.id }
                      : { type: "invoiceEditor", objectId: item.id },
                  )
                }
              >
                {invoice ? "Открыть счета" : "Новый черновик счёта"}
              </Button>
            )}
          {item.revision?.approved && (
            <small>Сверьте согласованную редакцию перед созданием счёта.</small>
          )}
          <small>
            Условия хранятся в карточке. Реквизиты и налоги в счёте проверяются
            отдельно.
          </small>
        </section>
      )}
    </>
  );
}
export function Incoming({ data, go }) {
  const role = data.access.role;
  if (!["production", "accountant", "director"].includes(role)) return null;
  const orders = data.orders.filter(
    ({ sale: s, id }) =>
      s &&
      (role === "production"
        ? s.workshop && !s.cluster
        : s.mode === "later" ||
          (role === "accountant" &&
            s.office &&
            (!s.office.reviewed ||
              (s.office.invoice &&
                !data.invoices?.some(
                  (i) =>
                    i.sourceType === "order" &&
                    i.sourceId === id &&
                    i.status !== "archived",
                ))))),
  );
  if (!orders.length) return null;
  return (
    <Section
      title={role === "production" ? "Задания Кластера" : "Заказы на проверку"}
    >
      <ul className="desk-items">
        {orders.map((o) => (
          <li key={o.id}>
            <button className="inline-link" onClick={() => go("orders", o.id)}>
              {o.title}
            </button>
            <span>
              {o.sale.changed || o.sale.blocked
                ? "Требуется сверка"
                : role === "production"
                  ? "Готовность · " + date(o.sale.workshop.ready)
                  : [
                      o.sale.mode === "later" ? "Решение по 1С" : "",
                      role === "accountant" && o.sale.office?.invoice
                        ? "Счёт клиенту"
                        : "",
                    ]
                      .filter(Boolean)
                      .join(" · ") || "Проверить условия"}
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );
}
