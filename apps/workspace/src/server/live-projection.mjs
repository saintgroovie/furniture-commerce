import { orderContacts, mayReadContacts } from "./order-contacts.mjs";
// Presentation only. Medusa facts stay in Medusa; never seed or persist this snapshot.
const text = (value) => (typeof value === "string" ? value : "");
const array = (value) => (Array.isArray(value) ? value : []);
const initials = (value) =>
  value
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((x) => x[0])
    .join("")
    .toUpperCase();
export const stageLabels = {
  new: "Не начато",
  needs_confirmation: "Требует подтверждения",
  specification_in_progress: "Уточнение спецификации",
  awaiting_customer_approval: "Ждём согласования",
  confirmed: "Подтверждён",
  in_production: "Изготовление",
  quality_control: "Контроль качества",
  ready_for_delivery: "Готов к передаче",
  handed_over: "Передан",
  paused: "Приостановлен",
  canceled: "Отменён",
};
const paymentLabels = {
  not_paid: "Не оплачено",
  awaiting: "Ожидается оплата",
  // The storefront can authorize a manual payment without receiving any money.
  authorized: "Поступление не подтверждено",
  partially_authorized: "Часть суммы согласована, поступление не подтверждено",
  captured: "Оплачено",
  partially_captured: "Частично оплачено",
  refunded: "Средства возвращены",
  partially_refunded: "Частичный возврат",
  canceled: "Оплата отменена",
  requires_action: "Нужно подтверждение",
};
const deliveryLabels = {
  not_fulfilled: "Не начата",
  partially_fulfilled: "Часть заказа подготовлена",
  fulfilled: "Заказ подготовлен",
  partially_shipped: "Часть заказа отправлена",
  shipped: "Заказ отправлен",
  partially_delivered: "Часть заказа доставлена",
  delivered: "Доставлено",
  canceled: "Доставка отменена",
};
const statusText = (labels, code) =>
  Object.hasOwn(labels, code) ? labels[code] : "Статус не указан";
const requestLabels = {
  new: "Новое",
  contacted: "Связались",
  quote_sent: "Расчёт отправлен",
  paid: "Оплачено",
  in_production: "В производстве",
  completed: "Завершено",
};
const orderLine = (l) => ({
        id: l.id,
        name: text(l.title) || text(l.product_title) || "Позиция",
        variantId: text(l.variant_id),
        variantTitle: l.metadata?.woodright_quote_origin ? `Индивидуальное исполнение · основа: ${text(l.metadata.woodright_quote_origin.variant_title)}` : text(l.variant_title),
        sku: text(l.metadata?.woodright_quote_origin?.variant_sku) || text(l.variant_sku),
        quoteReference: text(l.metadata?.woodright_quote_origin?.reference),
        specification: l.specification && typeof l.specification === "object"
          ? Object.fromEntries(["dimensions", "finish", "configuration"]
              .filter((key) => text(l.specification[key]).trim())
              .map((key) => [key, text(l.specification[key])]))
          : null,
        specificationStatus: ["confirmed", "needs_confirmation"].includes(l.specification_status)
          ? l.specification_status : null,
        qty: Number(l.quantity),
        price: l.unit_price == null ? "" : String(l.unit_price),
});
function technicalSale(sale) {
  if (!sale) return null;
  const brief = sale.workshop;
  return {
    workVersion: sale.workVersion, active: sale.active === true, version: sale.version, cluster: text(sale.cluster),
    changed: sale.changed === true, blocked: sale.blocked ? "Требуется сверка заказа" : "",
    ...(brief && { workshop: {
      lines: array(brief.lines).map(({ id, custom, color, painting, comment }) => ({ id, custom, color, painting, comment })),
      ready: text(brief.ready), deliveryDate: text(brief.deliveryDate), shipment: text(brief.shipment), notes: text(brief.notes),
    } }),
  };
}
const orderRevision = (r, technical = false) => r ? ({
  id: text(r.id), number: r.number, notes: text(r.notes), hash: technical ? "" : text(r.hash),
  reason: technical ? "" : text(r.reason), approvedAt: technical ? "" : text(r.approvedAt),
  createdBy: technical ? "" : text(r.createdBy), approvedBy: technical ? "" : text(r.approvedBy),
  inputLines: technical ? [] : array(r.lines),
  lines: array(r.items).map((line) => technical ? orderLine({
    id: line.id, title: line.title, quantity: line.quantity, variant_title: line.variant_title, variant_sku: line.variant_sku,
    specification: line.specification, specification_status: line.specification_status,
  }) : orderLine(line)),
}) : null;
export function projectLive(
  sources,
  session,
  sourceStates,
  identity,
  features = {},
) {
  const people = array(sources.people?.leads).map((p) => ({
    id: text(p.id),
    name: text(p.name) || "Имя не указано",
    initials: initials(text(p.name)) || "?",
    email: text(p.email),
    phone: mayReadContacts(features.access) ? text(p.phone) : "",
    source: text(p.source),
    role: "Лид",
    companyId: "",
    assignee: "Не назначен",
    history: [],
    comment: text(p.comment),
    updatedAt: text(p.updated_at),
  }));
  const leads = new Map(people.map((p) => [p.id, p]));
  const role = features.access?.role;
  const technical = role === "production";
  const business = ["seller", "director", "god", "accountant"].includes(role);
  const contacts = orderContacts(features.access, sourceStates.shipping?.ok ? sources.shipping?.orders : []);
  const requests = array(sources.requests?.bespoke_requests).map((r) => ({
    id: text(r.id),
    title:
      text(r.comment).split("\n")[0].slice(0, 140) ||
      "Запрос индивидуального расчёта",
    personId: text(r.lead_id),
    phone: mayReadContacts(features.access) ? text(leads.get(r.lead_id)?.phone) : "",
    email: mayReadContacts(features.access) ? text(leads.get(r.lead_id)?.email) : "",
    status: text(r.status),
    statusLabel: requestLabels[r.status] || text(r.status),
    source:
      sources.people?.leads?.find((p) => p.id === r.lead_id)?.payload
        ?.origin === "woodright_os"
        ? "Woodright OS"
        : ({ bespoke: "Индивидуальный расчёт", room_adapt: "Адаптация комнаты", contact: "Форма связи" }[leads.get(r.lead_id)?.source] || "Не указано"),
    next: "",
    due: "",
    note: text(r.comment),
    internalNotes: text(r.internal_notes),
    createdAt: text(r.created_at),
    updatedAt: text(r.updated_at),
    dimensions: text(r.dimensions),
    materials: text(r.materials),
    budget: text(r.budget),
    productId: text(r.product_id),
    roomId: text(r.room_set_id),
    history: r.internal_notes
      ? [
          {
            id: `${r.id}-notes`,
            text: text(r.internal_notes),
            at: text(r.updated_at),
            kind: "Внутренние заметки",
            author: "Команда",
          },
        ]
      : [],
  }));
  const processes = new Map(
    array(sources.processes?.order_processes).map((p) => [
      p.medusa_order_id || p.order_id,
      p,
    ]),
  );
  const orders = array(sources.orders?.orders).map((o) => {
    const process = processes.get(o.id);
    const contact = contacts.get(o.id);
    return {
      id: text(o.id),
      title: `№ ${o.display_id ?? o.id}`,
      displayId: o.display_id ?? o.id,
      personId: text(o.metadata?.woodright_os?.person_id),
      customerName: text(o.metadata?.woodright_os?.customer_name),
      email: text(o.email),
      createdAt: text(o.created_at),
      phone: contact?.phone || (mayReadContacts(features.access) ? text(o.phone) : ""),
      comment: mayReadContacts(features.access) ? text(o.metadata?.comment) : "",
      recipient: contact?.recipient || "",
      address: contact?.address || "",
      source: o.metadata?.woodright_os?.request_id ? "Заявка Woodright OS" : contact?.channel || "",
      contactUnavailable: Boolean(mayReadContacts(features.access) && !o.is_draft_order && !contact),
      stage: process
        ? statusText(stageLabels, process.current_stage)
        : "Не начато",
      stageCode: process?.current_stage ?? null,
      processVersion: process?.version ?? null,
      payment: statusText(paymentLabels, o.payment_status),
      delivery: statusText(deliveryLabels, o.fulfillment_status),
      currency: text(o.currency_code).toUpperCase(),
      totalMinor: o.total == null ? null : Math.round(Number(o.total) * 100),
      requestId: text(o.metadata?.woodright_os?.request_id),
      status: text(o.status),
      draft: o.is_draft_order === true || o.status === "draft",
      notes: technical ? "" : text(o.metadata?.woodright_os?.notes),
      creationInput: features.orderCreate === true ? o.metadata?.woodright_os?.creation_input || null : null,
      estimate: text(process?.estimated_completion_date),
      due: "",
      next: "",
      note: text(process?.internal_note),
      history: [],
      sale: features.sales === true && technical ? technicalSale(o.sale) : features.sales === true && business ? o.sale || null : null,
      revision: business && o.revision ? {
        installed: o.revision.installed === true, version: o.revision.version ?? 0,
        pendingChange: o.revision.pendingChange === true || Boolean(o.revision.pending),
        manualHold: business ? text(o.revision.manualHold) : "",
        approved: orderRevision(o.revision.approved, technical), pending: business ? orderRevision(o.revision.pending) : null,
      } : null,
      lines: array(o.items).map(orderLine),
    };
  });
  const files = [];
  const products = array(sources.products?.products).map((p) => {
    const urls = [
      ...new Set(
        [p.thumbnail, ...array(p.image_urls)].filter(
          (x) => typeof x === "string" && x,
        ),
      ),
    ];
    const photos = urls.map((url, index) => ({
      id: `${p.id}:photo:${index}`,
      objectId: p.id,
      name: `${text(p.title) || "Товар"} · фото ${index + 1}.jpg`,
      originalName: "",
      mediaIndex: index,
      type: "image/jpeg",
      size: 0,
      category: "Фотография товара",
      at: text(p.updated_at),
      author: "Каталог Medusa",
      archived: false,
      remote: true,
    }));
    files.push(...photos);
    const prices = p.price_display || {};
    const price =
      prices.kind === "single"
        ? prices.amount
        : prices.kind === "range"
          ? prices.min
          : null;
    const priceLabel =
      prices.kind === "range"
        ? `${Number(prices.min).toLocaleString("ru-RU")} – ${Number(prices.max).toLocaleString("ru-RU")} ₽`
        : price == null
          ? "Цена не задана"
          : `${Number(price).toLocaleString("ru-RU")} ₽`;
    return {
      id: text(p.id),
      name: text(p.title),
      sku: array(p.skus).join(" · "),
      type: text(p.classification) || "UNKNOWN",
      collection: text(p.collection_label),
      price: price == null ? "" : String(price),
      priceLabel,
      variants: array(p.variants),
      status: text(p.status),
      description: text(p.description),
      issues: array(p.publish?.blockers)
        .filter(
          (x) => !(x.code === "missing_collection" && text(p.collection_label)),
        )
        .map((x) => text(x.message)),
      integrationWarnings: array(p.publish?.blockers)
        .filter(
          (x) => x.code === "missing_collection" && text(p.collection_label),
        )
        .map(
          () =>
            "Коллекция заполнена в карточке, но проверка публикации Medusa её не распознаёт. Требуется сверка подключения.",
        ),
      warnings: array(p.publish?.warnings).map((x) => text(x.message)),
      publishReady: p.publish?.ready === true,
      mainFileId: photos[0]?.id || "",
      photoOrder: photos.map((f) => f.id),
      width: p.dimensions?.width_mm ? String(p.dimensions.width_mm / 10) : "",
      height: p.dimensions?.height_mm
        ? String(p.dimensions.height_mm / 10)
        : "",
      depth: p.dimensions?.depth_mm ? String(p.dimensions.depth_mm / 10) : "",
      history: [],
      updatedAt: text(p.updated_at),
    };
  });
  const rooms = array(sources.rooms?.room_sets).map((r) => ({
    id: text(r.id),
    name: text(r.title),
    description: text(r.description),
    productIds: [],
    status: r.is_active ? "published" : "draft",
    history: [],
    compositionAvailable: false,
  }));
  const staff = array(sources.staff?.staff).map((u) => ({
    access: u.access || null,
    id: text(u.id),
    email: text(u.email),
    name:
      [text(u.first_name), text(u.last_name)].filter(Boolean).join(" ") ||
      text(u.email),
  }));
  const companies = array(sources.companies?.companies).map((c) => ({
    id: text(c.id),
    name: text(c.name),
    legalName: text(c.legal_name),
    taxId: text(c.tax_id),
    kpp: text(c.kpp),
    email: text(c.email),
    phone: text(c.phone),
    address: text(c.address),
    notes: text(c.notes),
    status: text(c.status),
    version: c.version,
    updatedAt: text(c.updated_at),
  }));
  const records = new Map(
    array(sources.records?.records).map((r) => [
      `${r.entity_type}:${r.entity_id}`,
      r,
    ]),
  );
  for (const [type, rows] of [
    ["person", people],
    ["request", requests],
    ["order", orders],
    ["company", companies],
  ]) {
    for (const item of rows) {
      if (type === "order" && technical) {
        // Only the actor-scoped workload identifies the worker, never the sales record.
        const state = sourceStates.orders;
        const ownJob = state?.ok === true && state.completeness === "assigned" &&
          item.sale?.active === true && Number.isSafeInteger(item.sale.workVersion) && item.sale.workVersion > 0;
        item.assignee = ownJob ? "Вы" : "Нет данных";
        item.assignmentKnown = ownJob;
        item.assigneeId = "";
        item.companyId = "";
        continue;
      }
      const record = records.get(`${type}:${item.id}`);
      if (role === "god" || (type === "order" && business)) item.operatingOrg = text(record?.operating_org);
      item.companyId = text(record?.company_id);
      item.assigneeId = text(record?.assignee_id);
      item.assignmentVersion = record?.version ?? 0;
      item.assignmentKnown = Boolean(
        record ||
        (sourceStates.records?.ok && !sourceStates.records?.truncated),
      );
      if (type === "order") item.setupPending = Boolean(item.creationInput && item.assignmentKnown && !record);
      item.assignee = item.assigneeId
        ? staff.find((s) => s.id === item.assigneeId)?.name ||
          "Сотрудник недоступен"
        : item.assignmentKnown
          ? "Не назначен"
          : "Назначение не загружено";
    }
  }
  return {
    jobs: ["director","god"].includes(role) ? array(sources.assignments?.jobs) : [],
    version: 2,
    access: features.access || null,
    mode: "live",
    people,
    requests,
    orders,
    products,
    rooms,
    companies,
    staff,
    invoices: array(sources.invoices?.invoices).map((i) => ({
      id: text(i.id),
      sourceType: text(i.source_type),
      sourceId: text(i.source_id),
      companyId: text(i.company_id),
      payer: i.payer,
      lines: array(i.lines),
      totalMinor: Number(i.total_minor),
      currency: text(i.currency),
      notes: text(i.notes),
      status: text(i.status),
      number: text(i.accounting_number),
      documentDate: text(i.accounting_date).slice(0, 10),
      accountingRef: text(i.accounting_ref),
      attachmentId: text(i.pdf_attachment_id),
      registrationSource: text(i.registration_source),
      registeredBy: text(i.registered_by),
      registeredAt: text(i.registered_at),
      createdBy: text(i.created_by),
      version: i.version,
      createdAt: text(i.created_at),
      updatedAt: text(i.updated_at),
    })),
    files,
    reminders: array(sources.reminders?.reminders).map((r) => ({
      id: text(r.id),
      title: text(r.summary),
      objectId: text(r.entity_id),
      objectType: text(r.entity_type),
      due: text(r.due_at).slice(0, 10),
      completed: r.status !== "open",
      status: text(r.status),
      version: r.version,
      assigneeId: text(r.assignee_id),
    })),
    activity: [],
    prefs: { density: "comfortable" },
    session: {
      email: session.email,
      id: text(features.actor_id),
    },
    sourceStates,
    identity,
    loadedAt: new Date().toISOString(),
    capabilities: {
      orderCreate:
        features.contract === "woodright-desk-v1" &&
        features.writesEnabled === true &&
        features.orderCreate === true &&
        sourceStates.products?.ok === true &&
        sourceStates.requests?.ok === true &&
        sourceStates.orders?.ok === true,
      sales: (business || technical) && features.contract === "woodright-desk-v1" && features.writesEnabled === true && features.sales === true,
      orderRevisions:
        features.contract === "woodright-desk-v1" && features.writesEnabled === true &&
        features.orderRevisions === true && sourceStates.orders?.ok === true &&
        // Orders.jsx validates its own order-catalog response. Scoped roles do not load the global feed.
        !sourceStates.orders.restricted && ["seller", "director", "god"].includes(features.access?.role) &&
        (features.access.role !== "god" || sourceStates.products?.ok === true),
      catalogEdit:
        features.access?.role === "god" &&
        features.writesEnabled === true &&
        sourceStates.products?.ok === true,
      requestUpdate:
        features.contract === "woodright-desk-v1" &&
        features.writesEnabled === true &&
        features.requestUpdate === true,
      manufacturingTransition: false,
      documents:
        features.contract === "woodright-desk-v1" &&
        features.invoiceRead === true,
      invoiceDraft:
        features.contract === "woodright-desk-v1" &&
        features.writesEnabled === true &&
        features.invoiceDraft === true &&
        sourceStates.invoices?.ok === true,
      invoiceRegister:
        features.contract === "woodright-desk-v1" &&
        features.writesEnabled === true &&
        features.invoiceRegister === true &&
        sourceStates.invoices?.ok === true,
      fileVisibility: features.fileVisibility === true,
      attachments:
        features.contract === "woodright-desk-v1" &&
        features.writesEnabled === true &&
        features.attachments === true,
      attachmentRead:
        features.contract === "woodright-desk-v1" &&
        features.attachments === true,
      crmCreate:
        features.contract === "woodright-desk-v1" &&
        features.writesEnabled === true &&
        features.crmCreate === true,
      personUpdate:
        features.contract === "woodright-desk-v1" &&
        features.writesEnabled === true &&
        features.personUpdate === true,
      history:
        features.contract === "woodright-desk-v1" && features.history === true,
      companies:
        features.contract === "woodright-desk-v1" &&
        features.companies === true &&
        features.writesEnabled === true &&
        sourceStates.companies?.ok === true,
      assignments:
        features.contract === "woodright-desk-v1" &&
        features.assignments === true &&
        features.writesEnabled === true &&
        sourceStates.records?.ok === true &&
        !sourceStates.records?.truncated &&
        sourceStates.staff?.ok === true &&
        !sourceStates.staff?.truncated,
      reminders:
        features.contract === "woodright-desk-v1" &&
        features.writesEnabled === true &&
        features.reminders === true &&
        sourceStates.reminders?.ok === true,
      mail: false,
    },
  };
}
