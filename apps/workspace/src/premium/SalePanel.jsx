import { OralOrder, Workshop, Office, Instructions } from "./OralOrder.jsx";
import React, { useState } from "react";
import { Button, Badge, Notice, Field, FormError } from "./ui.jsx";
import {
  Package,
  Wallet,
  ClockCounterClockwise,
  Factory,
  CheckCircle,
  Truck,
  ArrowUpRight,
} from "@phosphor-icons/react";
import "./sale-card.css";
import { useDeskCommand } from "./DeskTools.jsx";

const money = (n) =>
  (n / 100).toLocaleString("ru-RU", { style: "currency", currency: "RUB" });
const status = {
  local: "Только в OS",
  later: "Отложено",
  waiting: "Подготовлено · ожидает подключения 1С",
};
export function SalePanel({
  item,
  data,
  refresh,
  notify,
  openPanel,
  showOrder,
}) {
  const s = item.sale,
    role = data.access?.role;
  const [date, setDate] = useState(""),
    [due, setDue] = useState(s.due || "");
  const [reference, setReference] = useState(""),
    [amount, setAmount] = useState(""),
    [reason, setReason] = useState("");
  const [quantities, setQuantities] = useState({}),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [collector, setCollector] = useState(s.collector || "");
  const send = useDeskCommand();
  const sales = ["seller", "god", "director"].includes(role),
    finance = ["accountant", "god"].includes(role);
  const technical = role === "production";
  async function save(action, fields = {}, question) {
    if (busy || (question && !window.confirm(question))) return;
    setError("");
    setBusy(true);
    try {
      await send({
        type: "order.sale",
        orderId: item.id,
        expectedVersion: s.version,
        sourceHash: s.sourceHash,
        ...(technical ? {workVersion:s.workVersion} : {}),
        action,
        ...fields,
      });
      await refresh();
      notify("Запись сохранена в Woodright OS");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const lock = busy || !data.capabilities.sales || Boolean(s.blocked);
  const [undo, setUndo] = useState(null);
  const [task, setTask] = useState(finance ? "payment" : "ship");
  const items = (s.lines || [])
    .filter((l) => Number(quantities[l.id]) > 0)
    .map((l) => ({ id: l.id, qty: Number(quantities[l.id]) }));
  const editable = s.active && !s.changed;
  const allowedStaff = data.staff.filter(
    (u) =>
      u.access?.enabled === true &&
      ["seller", "director", "god", "accountant"].includes(u.access.role) &&
      (u.access.expiresAt == null ||
        Date.parse(u.access.expiresAt) > Date.now()),
  );
  const assigned = data.staff.find((u) => u.id === s.collector)?.name;
  const shipment =
    !technical &&
    editable &&
    sales &&
    task === "ship" &&
    s.lines.some((l) => l.remaining > 0);
  const receipt = editable && finance && task === "payment" && s.balance > 0;
  const qtyOK =
    items.length > 0 &&
    s.lines.every((l) => {
      const n = Number(quantities[l.id] || 0);
      return Number.isSafeInteger(n) && n >= 0 && n <= l.remaining;
    });
  const minor = Math.round(Number(amount.replace(",", ".")) * 100);
  const dated = (t) => t?.split("-").reverse().join(".");
  const journal = [
    ...(s.payments || []).map((p) => ({ ...p, kind: "payment" })),
    ...(s.deliveries || []).map((d) => ({ ...d, kind: "ship" })),
  ]
    .reverse()
    .sort((a, b) => b.date.localeCompare(a.date));
  const alert = (
    <>
      {s.blocked && (
        <Notice>
          {s.blocked}{" "}
          <button className="inline-link" onClick={showOrder}>
            Состав и условия
          </button>
        </Notice>
      )}
      {s.changed && (
        <Notice>
          Состав заказа изменился.{" "}
          <button className="inline-link" onClick={showOrder}>
            Сверить редакцию
          </button>
          {sales &&
            !s.workshop &&
            !s.cluster &&
            !s.payments.length &&
            !s.deliveries.length && (
              <Button
                disabled={lock}
                onClick={() =>
                  save(
                    "rebase",
                    { confirm: true },
                    "Обновить продажу по текущей редакции заказа?",
                  )
                }
              >
                Обновить состав
              </Button>
            )}
        </Notice>
      )}
      <FormError>{error}</FormError>
    </>
  );
  const cluster = (
    <section className="sc-box">
      <Heading icon={Factory}>Передача в производство</Heading>
      {s.cluster ? (
        <div className="sc-success">
          <CheckCircle size={20} /> <strong>{s.cluster}</strong> · передано
        </div>
      ) : !s.active ? (
        <p>Ожидает оформления продажи</p>
      ) : !s.changed && (technical || role === "god") ? (
        <Cluster disabled={lock} save={save} />
      ) : (
        <p>Передача не подтверждена</p>
      )}
    </section>
  );
  if (technical) {
    const original = item.revision?.approved || item;
    return (
      <div className="sc-wrap">
        {alert}
        <div className="sc-grid">
          <section className="sc-box">
            <Heading icon={Package} side={<Badge>{item.stage}</Badge>}>
              Спецификация
            </Heading>
            {item.draft && (
              <p className="sc-note">
                Черновик. До запуска подтвердите передачу в производство.
              </p>
            )}
            {original.notes && (
              <p className="preserve-lines">{original.notes}</p>
            )}
            {original.lines.map((l, i) => (
              <div className="sc-tech" key={l.id || i}>
                <div>
                  <strong>{l.name}</strong>
                  <small>
                    {[l.variantTitle, l.sku].filter(Boolean).join(" · ")}
                  </small>
                  {l.specificationStatus === "needs_confirmation" && (
                    <Badge tone="attention">Нужно согласование</Badge>
                  )}
                  <Specs line={l} />
                  <Instructions workshop={s.workshop} line={l} />
                </div>
                <b>{l.qty > 0 ? l.qty + " шт." : "Уточнить количество"}</b>
              </div>
            ))}
            <button className="inline-link sc-link" onClick={showOrder}>
              Открыть условия заказа <ArrowUpRight />
            </button>
          </section>
          <aside className="sc-stack">
            <Workshop brief={s.workshop} />
            {cluster}
            <section className="sc-box">
              <Heading icon={Truck}>Изготовление</Heading>
              <div className="sc-pair">
                <span>Ориентир</span>
                <strong>{item.estimate || "Не назначен"}</strong>
              </div>
              <div className="sc-pair">
                <span>Доставка</span>
                <strong>{item.delivery}</strong>
              </div>
              {item.note && <p>{item.note}</p>}
            </section>
          </aside>
        </div>
      </div>
    );
  }
  const dueField = (
    <Field label="Срок оплаты">
      <input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
    </Field>
  );
  return (
    <div className="sc-wrap" aria-label="Продажа в Woodright OS">
      {alert}
      <div className="sc-mobile-summary">
        <span>К оплате</span>
        <strong>{money(s.balance)}</strong>
        {s.dueNow && <Badge tone="critical">Срок наступил</Badge>}
      </div>
      <div className="sc-grid">
        <div className="sc-stack">
          <section className="sc-box">
            <Heading
              icon={Package}
              side={
                <button className="sc-link inline-link" onClick={showOrder}>
                  Условия <ArrowUpRight />
                </button>
              }
            >
              Состав продажи
            </Heading>
            <div className={"sc-lines" + (shipment ? " sc-send" : "")}>
              <div className="sc-head">
                <span>Изделие</span>
                <span>Кол-во</span>
                <span>Сумма</span>
                {shipment && <span>Передать</span>}
              </div>
              {s.lines.map((l) => (
                <div key={l.id} className="sc-line">
                  <div>
                    <strong>{l.name}</strong>
                    <small>
                      {[l.variant, l.sku].filter(Boolean).join(" · ")}
                    </small>
                    <Specs line={l} />
                    <Instructions workshop={s.workshop} line={l} />
                  </div>
                  <div>
                    {l.qty} шт.<small>{money(l.priceMinor)} / шт.</small>
                  </div>
                  <b>{money(l.qty * l.priceMinor)}</b>
                  {shipment && (
                    <div>
                      {l.remaining > 0 ? (
                        <input
                          aria-label={
                            "Передать сейчас " +
                            l.name +
                            " " +
                            l.variant +
                            ", шт. (осталось " +
                            l.remaining +
                            ")"
                          }
                          type="number"
                          min="0"
                          max={l.remaining}
                          step="1"
                          placeholder="0"
                          value={quantities[l.id] ?? ""}
                          onChange={(e) =>
                            setQuantities({
                              ...quantities,
                              [l.id]: e.target.value,
                            })
                          }
                        />
                      ) : (
                        <CheckCircle size={18} />
                      )}
                      <small>
                        {l.remaining > 0 ? "из " + l.remaining : "Передано"}
                      </small>
                    </div>
                  )}
                </div>
              ))}
            </div>
            <p className="sc-note">
              Доставку и скидки вне позиций сверьте отдельно.
              {item.draft
                ? " Черновик Medusa. Резерв и производство требуют подтверждения."
                : ""}
            </p>
            {editable && sales && finance && (
              <div className="sc-choice">
                {[
                  ["payment", "Оплата"],
                  ["ship", "Передача"],
                ].map(([key, title]) => (
                  <button
                    key={key}
                    aria-pressed={task === key}
                    onClick={() => {
                      setTask(key);
                      setReference("");
                      setDate("");
                      setAmount("");
                      setQuantities({});
                    }}
                  >
                    {title}
                  </button>
                ))}
              </div>
            )}
            {(shipment || receipt) && (
              <div className="sc-action">
                <h3>{shipment ? "Передача покупателю" : "Внести оплату"}</h3>
                <div className={"sc-fields" + (receipt ? " sc-receipt" : "")}>
                  {receipt && (
                    <Field label="Поступление, ₽">
                      <input
                        inputMode="decimal"
                        placeholder="0,00"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                      />
                    </Field>
                  )}
                  <Field label="Дата операции">
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                    />
                  </Field>
                  <Field label="Номер документа или основание">
                    <input
                      placeholder="Укажите основание"
                      maxLength={120}
                      value={reference}
                      onChange={(e) => setReference(e.target.value)}
                    />
                  </Field>
                </div>
                <div className="sc-foot">
                  {shipment ? (
                    <>
                      <small>
                        {items.length
                          ? "К передаче · " +
                            items.reduce((n, i) => n + i.qty, 0) +
                            " шт."
                          : "Укажите количество в таблице"}
                      </small>
                      <Button
                        icon={Truck}
                        disabled={lock || !qtyOK || !date || !reference.trim()}
                        onClick={() =>
                          save(
                            "ship",
                            { date, reference, items, confirm: true },
                            "Подтверждаете фактическую передачу выбранных изделий покупателю?",
                          )
                        }
                      >
                        Отметить передачу покупателю
                      </Button>
                    </>
                  ) : (
                    <>
                      <button
                        className="inline-link"
                        onClick={() =>
                          setAmount(
                            (s.balance / 100).toFixed(2).replace(".", ","),
                          )
                        }
                      >
                        Весь остаток
                      </button>
                      <Button
                        icon={Wallet}
                        disabled={
                          lock ||
                          !date ||
                          !reference.trim() ||
                          !/^\d+([.,]\d{1,2})?$/.test(amount) ||
                          minor <= 0 ||
                          minor > s.balance
                        }
                        onClick={() =>
                          save(
                            "payment",
                            { reference, date, amount: minor },
                            "Подтвердить поступление " +
                              money(minor) +
                              " по журналу OS?",
                          )
                        }
                      >
                        Внести оплату вручную
                      </Button>
                    </>
                  )}
                </div>
                {receipt && minor > s.balance && (
                  <FormError>Сумма больше остатка</FormError>
                )}
              </div>
            )}
          </section>
          <Workshop brief={s.workshop} />
          {journal.length > 0 && (
            <section className="sc-box">
              <Heading
                icon={ClockCounterClockwise}
                side={<span className="sc-count">{journal.length}</span>}
              >
                Операции
              </Heading>
              {journal.map((row) => {
                const pay = row.kind === "payment",
                  key = row.kind + ":" + row.reference,
                  cancelled = row.cancelled || row.reversed;
                return (
                  <div className="sc-event" key={key}>
                    <div className="sc-event-line">
                      <div>
                        <strong>
                          {pay ? "Оплата" : "Передача"} · {row.reference}
                        </strong>
                        <small>
                          {dated(row.date)}
                          {!pay && !cancelled && " · " + status[row.status]}
                        </small>
                      </div>
                      <b>
                        {pay
                          ? money(row.amount)
                          : row.items.reduce((n, i) => n + i.qty, 0) + " шт."}
                      </b>
                      {finance && !cancelled && (
                        <button
                          className="sc-cancel"
                          disabled={busy || !data.capabilities.sales}
                          onClick={() => {
                            setUndo(undo === key ? null : key);
                            setReason("");
                          }}
                        >
                          {undo === key
                            ? "Закрыть"
                            : pay
                              ? "Отменить платёж"
                              : "Отменить передачу"}
                        </button>
                      )}
                    </div>
                    {!pay && (
                      <small>
                        {row.items
                          .map((i) => {
                            const l = s.lines.find((l) => l.id === i.id);
                            return (
                              [l?.name, l?.variant].filter(Boolean).join(" ") +
                              " × " +
                              i.qty
                            );
                          })
                          .join(", ")}
                      </small>
                    )}
                    {cancelled ? (
                      <small className="sc-danger">
                        Отменено · {cancelled}
                      </small>
                    ) : (
                      finance && (
                        <>
                          {undo === key && (
                            <div className="sc-edit">
                              <Field label="Причина отмены записи">
                                <input
                                  autoFocus
                                  maxLength={120}
                                  value={reason}
                                  onChange={(e) => setReason(e.target.value)}
                                />
                              </Field>
                              <Button
                                disabled={
                                  busy ||
                                  !data.capabilities.sales ||
                                  !reason.trim()
                                }
                                onClick={() =>
                                  pay
                                    ? save(
                                        "reverse",
                                        { reference: row.reference, reason },
                                        "Отменить запись об оплате " +
                                          money(row.amount) +
                                          "?",
                                      )
                                    : save(
                                        "cancel",
                                        {
                                          deliveryId: row.id,
                                          reason,
                                          confirm: true,
                                        },
                                        "Отменить запись о передаче в OS?",
                                      )
                                }
                              >
                                Подтвердить отмену
                              </Button>
                            </div>
                          )}
                        </>
                      )
                    )}
                  </div>
                );
              })}
            </section>
          )}
        </div>
        <aside className="sc-stack">
          <section className="sc-box sc-money">
            <Heading
              icon={Wallet}
              side={
                s.dueNow ? (
                  <Badge tone="critical">Срок наступил</Badge>
                ) : s.active && !s.balance ? (
                  <Badge tone="positive">Оплачено</Badge>
                ) : null
              }
            >
              Оплата
            </Heading>
            <span className="sc-label">Остаток к оплате</span>
            <strong className="sc-total">{money(s.balance)}</strong>
            <div className="sc-meter">
              <span
                style={{
                  width: s.total
                    ? Math.min(100, (s.paid / s.total) * 100) + "%"
                    : "0%",
                }}
              />
            </div>
            <div className="sc-pair">
              <span>По позициям</span>
              <b>{money(s.total)}</b>
            </div>
            <div className="sc-pair">
              <span>Внесено в OS</span>
              <b>{money(s.paid)}</b>
            </div>
            {s.active && (
              <div className="sc-control">
                {editable && (sales || finance) ? (
                  <div className="sc-edit">
                    {dueField}
                    {due && due !== s.due && (
                      <Button
                        disabled={lock}
                        onClick={() => save("deadline", { due })}
                      >
                        Установить срок
                      </Button>
                    )}
                  </div>
                ) : (
                  <div className="sc-pair">
                    <span>Срок оплаты</span>
                    {dated(s.due) || "Не указан"}
                  </div>
                )}
                {editable && sales ? (
                  <div className="sc-edit">
                    <Field label="Ответственный за оплату">
                      <select
                        value={collector}
                        onChange={(e) => setCollector(e.target.value)}
                      >
                        <option value="">Не назначен</option>
                        {s.collector &&
                          !allowedStaff.some((u) => u.id === s.collector) && (
                            <option disabled value={s.collector}>
                              Сотрудник недоступен
                            </option>
                          )}
                        {allowedStaff.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                    {collector && collector !== s.collector && (
                      <Button
                        disabled={lock}
                        onClick={() => save("assign", { collector })}
                      >
                        Назначить
                      </Button>
                    )}
                  </div>
                ) : (
                  <div>
                    <span className="sc-label">Ответственный за оплату</span>
                    <p>
                      {assigned ||
                        (s.collector ? "Сотрудник недоступен" : "Не назначен")}
                    </p>
                  </div>
                )}
              </div>
            )}
          </section>
          {s.active && (
            <Office
              item={item}
              data={data}
              lock={lock || s.changed}
              save={save}
              openPanel={openPanel}
            />
          )}
          {!s.active && (
            <section className="sc-box">
              <Heading icon={Truck}>Заказ</Heading>
              <div className="sc-pair">
                <span>Изготовление</span>
                <strong>{item.stage}</strong>
              </div>
              <div className="sc-pair">
                <span>Доставка</span>
                <strong>{item.delivery}</strong>
              </div>
              {item.notes && (
                <p className="sc-note preserve-lines">{item.notes}</p>
              )}
            </section>
          )}
          {(s.cluster || (role === "god" && s.active)) && cluster}
        </aside>
        {!s.active && sales && (
          <OralOrder
            item={item}
            data={data}
            lock={lock}
            save={save}
            due={due}
            dueField={dueField}
          />
        )}
      </div>
    </div>
  );
}
function Heading({ icon: Icon, children, side }) {
  return (
    <div className="sc-heading">
      <h2>
        <Icon size={20} />
        {children}
      </h2>
      {side}
    </div>
  );
}
function Specs({ line }) {
  return Object.entries(line.specification || {}).map(([k, v]) => (
    <small key={k}>
      {{
        dimensions: "Размеры",
        finish: "Отделка",
        configuration: "Комплектация",
      }[k] || k}{" "}
      · {v}
    </small>
  ));
}
function Cluster({ disabled, save }) {
  const [reference, setReference] = useState("");
  return (
    <>
      <Field label="Номер задания в производстве">
        <input
          value={reference}
          maxLength={120}
          onChange={(e) => setReference(e.target.value)}
        />
      </Field>
      <Button
        disabled={disabled || !reference.trim()}
        onClick={() =>
          save(
            "cluster",
            { reference },
            "Отметить уже выполненную передачу в производство?",
          )
        }
      >
        Подтвердить передачу в производство
      </Button>
    </>
  );
}
