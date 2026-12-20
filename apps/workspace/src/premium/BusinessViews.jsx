import { OrderPhone } from "./OrderPhone.jsx";
import { receivedLabel, requestTime, matchesTriage } from "./model.mjs";
import React, { useState } from "react";
import { orderBoardStages } from "./order-input.mjs";
import {
  Plus,
  ArrowUpRight,
  ArrowRight,
  ArrowLeft,
  MagnifyingGlass,
  PencilSimple,
  Phone,
  Paperclip,
  Receipt,
  Clock,
  UserCircle,
  Buildings,
  Cube,
  House,
  CheckCircle,
  WarningCircle,
  Check,
  NotePencil,
  Eye,
  Archive,
  Image,
  CalendarBlank,
  FileText,
} from "@phosphor-icons/react";
import { dueSales, SaleQueue } from "./SaleQueue.jsx";
import {
  Button,
  IconButton,
  Badge,
  Empty,
  Field,
  Notice,
  Section,
  Definition,
  Timeline,
  PageHeading,
  Tabs,
  ContextLink,
  FormError,
  Drawer,
} from "./ui.jsx";
import { ProductThumbnail } from "./ProductThumbnail.jsx";
import {linkedInvoices} from "./invoice-input.mjs";
import {
  TODAY,
  STATUS,
  STAGES,
  date,
  money,
  toMinor,
  uid,
  event,
  invoiceTotal,
  todayGroups,
  queueAssignee,
} from "./model.mjs";
const typeLabel = {
  STANDARD: "Готовое изделие",
  CONFIGURABLE: "Выбор исполнения",
  BESPOKE: "По проекту",
};
const tone = (s) =>
  ["done", "published", "Оплачено", "Готов к передаче"].includes(s)
    ? "positive"
    : ["waiting", "Не запланирована", "Согласовывается"].includes(s)
      ? "waiting"
      : ["new", "draft"].includes(s)
        ? "neutral"
        : "attention";
export function TodayView({ data, go, openPanel, mutate, notify, ...rest }) {
  const collections = dueSales(data);
  const groups = todayGroups(data),
    first = groups.flatMap((g) => g.items)[0];
  const [selected, setSelected] = useState(first?.id || ""),
    [mobileDetail, setMobileDetail] = useState(false);
  const row =
    groups.flatMap((g) => g.items).find((r) => r.id === selected) || first;
  const overdue =
      groups.find((g) => g.title === "Просрочено")?.items.length || 0,
    today = groups.find((g) => g.title === "На сегодня")?.items.length || 0;
  const open = (row) =>
    row.kind === "request"
      ? go("requests", row.id)
      : row.kind === "order"
        ? go("orders", row.id)
        : row.kind === "product"
          ? go("products", row.id)
          : row.kind === "reminder"
            ? go(
                {
                  person: "people",
                  request: "requests",
                  order: "orders",
                  company: "companies",
                }[data.reminders.find((r) => r.id === row.id)?.objectType] ||
                  "today",
                row.objectId,
              )
            : openPanel({ type: "help" });
  const item =
    data.requests.find((x) => x.id === row?.id) ||
    data.orders.find((x) => x.id === row?.id) ||
    data.products.find((x) => x.id === row?.id) ||
    data.reminders.find((x) => x.id === row?.id);
  const person = data.people.find((p) => p.id === item?.personId),
    company = data.companies.find((c) => c.id === person?.companyId);
  return (
    <div className="today-layout">
      <div className="today-main">
        <PageHeading
          title="Рабочая очередь"
          description={new Intl.DateTimeFormat("ru-RU", {
            weekday: "long",
            day: "numeric",
            month: "long",
            timeZone: "Europe/Moscow",
          }).format(new Date())}
          action={
            <Button
              disabled={!data.capabilities.crmCreate}
              title={
                !data.capabilities.crmCreate
                  ? "Создание будет доступно после подключения записи"
                  : undefined
              }
              icon={Plus}
              onClick={() => openPanel({ type: "create", kind: "request" })}
            >
              Новое обращение
            </Button>
          }
        />
        <div className="queue-summary">
          {overdue > 0 && (
            <span className="critical-text">
              <b>{overdue}</b> просрочено
            </span>
          )}
          {today > 0 && (
            <span>
              <b>{today}</b> на сегодня
            </span>
          )}
          <button onClick={() => openPanel({ type: "help" })}>
            Статус подключений <ArrowUpRight size={14} />
          </button>
        </div>
        <SaleQueue collections={collections} go={go} />
        {groups.length ? (
          groups.map((g) => (
            <section className={`queue-section ${g.tone}`} key={g.title}>
              <h2>
                {g.title}
                <span>{g.items.length}</span>
              </h2>
              <div>
                {g.items.slice(0, 8).map((r) => (
                  <button
                    className={`queue-row ${r.id === row?.id ? "selected" : ""}`}
                    key={r.id}
                    onClick={() => {
                      setSelected(r.id);
                      setMobileDetail(true);
                    }}
                    onDoubleClick={() => open(r)}
                  >
                    {r.kind === "product" ? (
                      <ProductThumbnail
                        product={data.products.find((p) => p.id === r.id)}
                      />
                    ) : (
                      <span className="queue-icon">
                        {r.kind === "order" ? (
                          <Cube size={25} weight="light" />
                        ) : r.kind === "reminder" ? (
                          <Clock size={25} weight="light" />
                        ) : r.waiting ? (
                          <UserCircle size={25} weight="light" />
                        ) : (
                          <FileText size={25} weight="light" />
                        )}
                      </span>
                    )}
                    <span className="queue-copy">
                      <b>{r.title}</b>
                      <small>{r.sub}</small>
                    </span>
                    <span
                      className={`queue-date ${r.due < TODAY ? "critical-text" : ""}`}
                    >
                      {r.due ? (r.due === TODAY ? "Сегодня" : date(r.due)) : ""}
                    </span>
                    <ArrowUpRight size={15} className="queue-arrow" />
                  </button>
                ))}
              </div>
              {g.items.length > 8 && (
                <button
                  className="queue-more text-button"
                  onClick={() =>
                    go(
                      g.items[0].kind === "product"
                        ? "products"
                        : g.items[0].kind === "order"
                          ? "orders"
                          : "requests",
                    )
                  }
                >
                  Ещё {g.items.length - 8} · открыть раздел{" "}
                  <ArrowUpRight size={15} />
                </button>
              )}
            </section>
          ))
        ) : collections.length ? null : (
          <Empty
            title="Очередь пуста"
            text="Нет просроченных обращений, напоминаний и вопросов каталога."
          />
        )}
      </div>
      {item && (
        <aside
          className={`today-inspector ${mobileDetail ? "mobile-open" : ""}`}
        >
          <div className="mobile-inspector-head">
            <b>Контекст</b>
            <IconButton
              icon={ArrowLeft}
              label="Вернуться к очереди"
              onClick={() => setMobileDetail(false)}
            />
          </div>
          <span className="eyebrow">
            {row?.kind === "request"
              ? "Обращение"
              : row?.kind === "order"
                ? "Заказ"
                : row?.kind === "product"
                  ? "Каталог"
                  : "Напоминание"}{" "}
            {item.id.startsWith("WR") ? item.id : ""}
          </span>
          <h2>{item.title || item.name}</h2>
          <p className="inspector-description">
            {item.next ||
              item.issues?.join(" · ") ||
              item.integrationWarnings?.[0]}
          </p>
          <Badge tone={row?.due && row.due < TODAY ? "critical" : "attention"}>
            {row?.due && row.due < TODAY
              ? "Просрочено"
              : row?.waiting
                ? "Ждём клиента"
                : row?.systemReview
                  ? "Техническая проверка"
                  : row?.kind === "product"
                    ? "Проверка Medusa"
                    : "Нужно действие"}
          </Badge>
          <Button className="full" icon={ArrowRight} onClick={() => open(row)}>
            {row.kind === "request"
              ? "Открыть обращение"
              : row.kind === "order"
                ? "Открыть заказ"
                : row.kind === "product"
                  ? "Открыть товар"
                  : "Открыть напоминание"}
          </Button>
          <Definition
            items={
              row?.kind === "product"
                ? [
                    ["Артикул", item.sku],
                    ["Коллекция", item.collection || "Не указана"],
                    ["Цена", item.priceLabel],
                    ["Проверки", "Данные текущей Medusa"],
                  ]
                : [
                    [
                      "Контакт",
                      person ? (
                        <button
                          className="inline-link"
                          onClick={() => go("people", person.id)}
                        >
                          {person.name}
                        </button>
                      ) : (
                        "Не указан"
                      ),
                    ],
                    ["Компания", company?.name || "Не указана"],
                    ["Ответственный", queueAssignee(row?.kind, item, person)],
                    ["Следующий шаг", item.next || "Проверить данные"],
                  ]
            }
          />
          <div className="context-links">
            <ContextLink
              icon={Paperclip}
              label={row?.kind === "product" ? "Фотографии" : "Файлы"}
              count={
                row?.kind === "product"
                  ? data.files.filter(
                      (f) => f.objectId === item.id && !f.archived,
                    ).length
                  : undefined
              }
              onClick={() =>
                row?.kind === "product" ? go("products", item.id) : open(row)
              }
            />
            {row?.kind !== "product" && (
              <ContextLink
                icon={Receipt}
                label="Счета"
                count={
                  data.capabilities.documents
                    ? linkedInvoices(data,item.id).length
                    : undefined
                }
                onClick={() =>
                  openPanel({ type: "invoices", objectId: item.id })
                }
              />
            )}
          </div>
          <Section title="Обновление данных">
            {["request", "order"].includes(row?.kind) && <p>{receivedLabel(item)}</p>}
            <p className="muted small">
              {["request", "order"].includes(row?.kind)
                ? requestTime(item.updatedAt) && Date.parse(item.updatedAt) > Date.parse(item.createdAt)
                  ? `Изменено ${requestTime(item.updatedAt)}` : null
                : item.updatedAt
                ? `Изменено ${date(item.updatedAt, true)}`
                : "История изменений ещё не подключена"}
            </p>
          </Section>
        </aside>
      )}
    </div>
  );
}
export function ObjectList({ kind, data, go, openPanel }) {
  const [query, setQuery] = useState(""),
    [filter, setFilter] = useState("all"),
    [assigneeFilter, setAssigneeFilter] = useState("all"),
    [view, setView] = useState("list");
  const source = data[kind] || [];
  const configs = {
    requests: {
      title: "Заявки",
      description:
        "Рабочие запросы клиентов: контекст, следующий шаг и история.",
      create: "Новое обращение",
      kind: "request",
      tabs: [
        ["all", "Все"],
        ["fresh", "Новые"],
        ["pendingTriage", "Необработанные"],
        ["working", "В работе"],
        ["waiting", "Ждём клиента"],
        ["overdue", "Просроченные"],
        ["done", "Завершённые"],
      ],
    },
    people: {
      title: "Люди",
      description:
        "Контакты клиентов и дизайнеров, их обращения и связанные заказы.",
      create: "Добавить человека",
      kind: "person",
      tabs: [
        ["all", "Все"],
        ["Покупатель", "Покупатели"],
        ["Дизайнер", "Дизайнеры"],
        ["Лид", "Лиды"],
      ],
    },
    companies: {
      title: "Компании",
      description: "Компании и студии, связанные с людьми и обращениями.",
      create: "Добавить компанию",
      kind: "company",
      tabs: [["all", "Все"]],
    },
    orders: {
      title: "Заказы",
      description:
        "Оплата, изготовление и доставка - три независимых состояния заказа.",
      create: "Создать заказ",
      kind: "order",
      tabs: [
        ["all", "Все"],
        ["fresh", "Новые"],
        ["pendingTriage", "Необработанные"],
        ["Требует подтверждения", "Подтверждение"],
        ["Изготовление", "В изготовлении"],
        ["Готов к передаче", "Готовы к передаче"],
        ...(data.access?.financial && data.orders.some(o=>o.sale) ? [
          ["saleDue","Срок оплаты"],["saleMine","Мои оплаты"],["saleLocal","Только в OS"],["saleWaiting","Для 1С"],["saleCheck","На сверку"]
        ] : []),
      ],
    },
    products: {
      title: "Товары",
      description:
        "Карточки, исполнения, цены, фотографии и готовность к витрине.",
      create: "Добавить товар",
      kind: "product",
      tabs: [
        ["all", "Все"],
        ["published", "На витрине"],
        ["draft", "Черновики"],
        ["issues", "Нужны данные"],
      ],
    },
    rooms: {
      title: "Комнаты",
      description: "Самостоятельные комплекты из связанных товаров каталога.",
      create: "Добавить комнату",
      kind: "room",
      tabs: [
        ["all", "Все"],
        ["draft", "Черновики"],
        ["published", "На витрине"],
      ],
    },
  };
  const c = configs[kind];
  const queue = kind === "requests" || kind === "orders";
  const workshop = data.access?.role === "production";
  const workerLabel = (row) => row.assignmentKnown && row.assignee === "Вы" ? "Вы" : "Нет данных";
  const state = data.sourceStates?.[kind];
  const unavailable = queue && (state?.ok === false || state?.restricted);
  const complete = !queue || (state?.ok === true && !state.restricted &&
    !state.truncated && state.count === source.length && state.total === source.length);
  const rows = source.filter((r) => {
    const person = data.people.find((p) => p.id === r.personId),
      text = `${r.id} ${r.title || r.name} ${r.sku || ""} ${person?.name || ""}`;
    const matches =
      filter === "all" ||
      matchesTriage(kind, r, filter) ||
      (kind === "requests" && (
        (filter === "working" && ["contacted", "paid", "in_production"].includes(r.status)) ||
        (filter === "waiting" && r.status === "quote_sent") ||
        (filter === "done" && r.status === "completed")
      )) ||
      (filter === "saleDue" ? r.sale?.dueNow && !r.sale.changed && !r.sale.blocked
        : filter === "saleMine" ? r.sale?.collector && r.sale.collector === data.session.id && r.sale.balance > 0
        : filter === "saleLocal" ? r.sale?.mode === "local"
        : filter === "saleWaiting" ? r.sale?.deliveries?.some(d=>!d.cancelled && d.status==="waiting") && !r.sale.changed && !r.sale.blocked
        : filter === "saleCheck" ? r.sale?.active && (r.sale.changed || r.sale.blocked)
        : filter === "overdue"
        ? r.due &&
          r.due < TODAY &&
          r.status !== "done" &&
          r.status !== "waiting"
        : filter === "issues"
          ? r.issues?.length > 0
          : r.status === filter || r.role === filter || r.stage === filter);
    return (
      matches &&
      (assigneeFilter === "all" ||
        (assigneeFilter === "mine"
          ? r.assigneeId === data.session.id
          : r.assignmentKnown !== false && !r.assigneeId)) &&
      text.toLowerCase().includes(query.toLowerCase())
    );
  });
  const filtered = query !== "" || filter !== "all" || (queue && assigneeFilter !== "all");
  const clearFilters = () => {
    setQuery("");
    setFilter("all");
    setAssigneeFilter("all");
  };
  const assigneeControl = (data.capabilities.assignments &&
        ["people", "requests", "orders"].includes(kind) && (
          <Field label={queue ? "Ответственный" : "Показать по ответственному"}>
            <select
              value={assigneeFilter}
              onChange={(e) => setAssigneeFilter(e.target.value)}
            >
              <option value="all">Вся команда</option>
              <option value="mine">Мои карточки</option>
              <option value="unassigned">Без ответственного</option>
            </select>
          </Field>
        )
  );
  return (
    <div className={queue ? "standard-page record-queue" : "standard-page"} data-queue={queue ? kind : undefined}>
      <PageHeading
        title={c.title}
        kicker={
          ["people", "companies"].includes(kind)
            ? "Продажи"
            : kind === "products" || kind === "rooms"
              ? "Каталог"
              : undefined
        }
        description={queue ? undefined : c.description}
        action={
          <Button
            disabled={
              c.kind === "order"
                ? !data.capabilities.orderCreate
                : c.kind === "product"
                ? !data.capabilities.catalogEdit
                : !data.capabilities.crmCreate ||
                  !["request", "person"].includes(c.kind)
            }
            title={
              c.kind === "product" && !data.capabilities.catalogEdit
                ? "Добавление товаров доступно полному администратору"
                : !data.capabilities.crmCreate
                  ? "Создание будет доступно после подключения записи"
                  : undefined
            }
            icon={Plus}
            onClick={() => openPanel({ type: "create", kind: c.kind })}
          >
            {c.create}
          </Button>
        }
      />
      {kind === "orders" && (
        <div className="view-switch">
          <button
            className={view === "list" ? "active" : ""}
            onClick={() => setView("list")}
          >
            Список
          </button>
          <button
            className={view === "production" ? "active" : ""}
            onClick={() => setView("production")}
          >
            Изготовление
          </button>
        </div>
      )}
      <Tabs
        items={c.tabs.map(([value, label]) => ({
          value,
          label,
          count: value === "all" && complete ? source.length : undefined,
        }))}
        value={filter}
        onChange={setFilter}
      />
      {!queue && assigneeControl}
      <div className="list-toolbar">
        <div className="input-search">
          <MagnifyingGlass size={18} />
          <input
            aria-label={`Поиск: ${c.title}`}
            placeholder={`Найти ${kind === "requests" ? "по имени или тексту" : kind === "people" ? "человека" : kind === "companies" ? "компанию" : kind === "orders" ? "заказ" : kind === "products" ? "товар" : "запись"}`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {queue && (
          <label className="field queue-status-select">
            <span>Статус</span>
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              {c.tabs.map(([value, label]) => <option key={value} value={value}>{value === "all" ? "Все статусы" : label}</option>)}
            </select>
          </label>
        )}
        {queue && assigneeControl}
        {queue ? (
          <div className="queue-result" role="status">
            {unavailable ? <span>Список недоступен</span>
              : !complete ? <span>Неполный список · загружено {source.length}{filtered && ` · найдено ${rows.length}`}</span>
              : filtered ? <span>Найдено: {rows.length} из {source.length}</span>
              : <span className="queue-total">Всего: {source.length}</span>}
            {filtered && rows.length > 0 && <button type="button" className="inline-link" onClick={clearFilters}>Сбросить</button>}
          </div>
        ) : <span className="muted small">Найдено: {rows.length}</span>}
      </div>
      {!rows.length ? (
        <Empty
          title={
            !complete ? (unavailable ? "Не удалось загрузить записи" : "Нет совпадений среди загруженных записей")
              : !source.length
              ? `${c.title}: записей пока нет`
              : "Ничего не найдено"
          }
          text={
            !complete ? "Обновите страницу для повторной загрузки."
              : !source.length
              ? "Рабочая система вернула пустой список."
              : "Измените поиск или фильтр."
          }
          action={
            filtered ? (
              <Button
                variant="secondary"
                onClick={clearFilters}
              >
                Сбросить фильтры
              </Button>
            ) : null
          }
        />
      ) : kind === "orders" && view === "production" ? (
        <div className="production-board">
          {orderBoardStages(STAGES, rows).map((stage) => (
            <section key={stage}>
              <h3>
                {stage}
                <small>{rows.filter((r) => r.stage === stage).length}</small>
              </h3>
              {rows
                .filter((r) => r.stage === stage)
                .map((o) => (
                  <button
                    className="production-item"
                    key={o.id}
                    onClick={() => go("orders", o.id)}
                  >
                    <b>{o.id}</b>
                    <small>{receivedLabel(o)}</small>
                    <span>{o.title}</span>
                    <small>
                      {workshop ? `Исполнитель производства · ${workerLabel(o)}` : data.people.find((p) => p.id === o.personId)?.name}
                    </small>
                    {data.access?.financial !== false && <Badge tone={tone(o.payment)}>{o.payment}</Badge>}
                  </button>
                ))}
            </section>
          ))}
        </div>
      ) : kind === "orders" ? (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Заказ</th>
                <th>{workshop ? "Исполнитель производства" : "Клиент"}</th>
                {data.access?.financial !== false && <th>Оплата</th>}
                <th>Изготовление</th>
                <th>Доставка</th>
                {data.access?.financial !== false && <th>Сумма</th>}
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <button
                      className="table-link"
                      onClick={() => go(kind, r.id)}
                    >
                      {r.title || r.id}
                    </button>
                    {r.draft && <Badge>Черновик</Badge>}
                    <small>{requestTime(r.createdAt) || receivedLabel(r)}</small>
                  </td>
                  {workshop ? <td data-label="Исполнитель производства">{workerLabel(r)}</td> : <td>
                    {r.phone && <small><OrderPhone value={r.phone} /></small>}
                    {r.email && !r.phone && <small>{r.email}</small>}
                    <small>
                      {data.people.find((p) => p.id === r.personId)?.name}
                    </small>
                  </td>}
                  {data.access?.financial !== false && <td data-label="Оплата">
                    <Badge tone={tone(r.payment)}>{r.payment}</Badge>
                    {r.sale?.active && <small>{r.sale.changed || r.sale.blocked ? "Сверить состав" : r.sale.dueNow ? "Срок оплаты наступил" : r.sale.balance === 0 ? "По журналу OS оплачено" : "Остаток OS " + (r.sale.balance / 100).toLocaleString("ru-RU") + " ₽"}</small>}
                    {r.sale?.mode === "local" && <small>Только в OS</small>}
                  </td>}
                  <td data-label="Изготовление">
                    <Badge tone={tone(r.stage)}>{r.stage}</Badge>
                  </td>
                  <td data-label="Доставка">
                    <Badge tone="waiting">{r.delivery}</Badge>
                  </td>
                  {data.access?.financial !== false && <td data-label="Сумма" className="money">
                    {r.totalMinor == null
                      ? "Не указана"
                      : new Intl.NumberFormat("ru-RU", {
                          style: "currency",
                          currency: r.currency || "RUB",
                        }).format(r.totalMinor / 100)}
                  </td>}
                  <td>
                    <IconButton
                      icon={ArrowUpRight}
                      label={`Открыть ${r.id}`}
                      onClick={() => go(kind, r.id)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : kind === "requests" ? (
        <div className="request-register">
          <div className="register-head" aria-hidden="true"><span>Запрос</span><span>Контакт</span><span>Поступила</span><span>Ответственный</span><span>Статус</span></div>
          {rows.map((r) => {
            const person = data.people.find((p) => p.id === r.personId);
            const [day, clock] = requestTime(r.createdAt).split(", ");
            return <button className="register-row" key={r.id} onClick={() => go(kind, r.id)}>
              <span className="register-brief"><strong title={r.title}>{r.title}</strong><small>{r.source}</small></span>
              <span className="register-contact">{person?.name || "Без контакта"}<small>{r.phone || r.email}</small></span>
              <span className="register-time">{day || "Нет даты"}{clock && <small>{clock}</small>}</span>
              <span className="register-owner" data-vacant={!r.assigneeId}>{r.assignee || "Не назначен"}{r.next && <small>{r.next}</small>}</span>
              <span className="register-state"><Badge tone={r.status === "completed" ? "positive" : tone(r.status)}>{r.status === "new" ? "Новая" : r.status === "completed" ? "Завершена" : r.statusLabel || "Статус не указан"}</Badge>{r.due && <small className={r.due < TODAY && r.status !== "done" ? "critical-text" : ""}>{date(r.due)}</small>}</span>
            </button>;
          })}
        </div>
      ) : (
        <div className="object-list">
          {rows.map((r) => {
            const person = data.people.find((p) => p.id === r.personId);
            return (
              <button
                className="object-list-row"
                key={r.id}
                onClick={() => go(kind, r.id)}
              >
                {kind === "products" ? (
                  <ProductThumbnail product={r} />
                ) : (
                  <span
                    className={`object-icon ${kind === "people" ? "avatar" : ""}`}
                  >
                    {kind === "people" ? (
                      r.initials || r.name.slice(0, 2)
                    ) : kind === "companies" ? (
                      <Buildings size={24} weight="light" />
                    ) : kind === "rooms" ? (
                      <House size={24} weight="light" />
                    ) : (
                      <FileText size={24} weight="light" />
                    )}
                  </span>
                )}
                <span className="object-list-copy">
                  <b>{r.title || r.name}</b>
                  <small>
                    {kind === "people"
                        ? `${r.role} · ${r.assignee}`
                        : kind === "companies"
                          ? `${r.type} · ${data.people.filter((p) => p.companyId === r.id).length} контактов`
                          : kind === "products"
                            ? `${r.sku} · ${typeLabel[r.type]} · ${r.collection}`
                            : `${r.compositionAvailable === false ? "Состав не передан" : r.productIds.length + " товаров"} · ${r.description}`}
                  </small>
                </span>
                <span className="object-list-end">
                  {kind === "products" && (
                    <b className="money">
                      {r.priceLabel ||
                        (r.price ? money(Number(r.price) * 100) : "По запросу")}
                    </b>
                  )}
                  {r.status && (
                    <Badge tone={tone(r.status)}>
                      {r.statusLabel || STATUS[r.status] || r.status}
                    </Badge>
                  )}

                </span>
                <ArrowUpRight size={17} />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
