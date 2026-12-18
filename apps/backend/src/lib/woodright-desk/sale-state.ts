export type Line = {
  specification?: {dimensions?: string; finish?: string; configuration?: string} | null;
  id: string;
  name: string;
  qty: number;
  priceMinor: number;
  variant: string;
  sku: string;
};
export type Source = {
  hash: string;
  lines: Line[];
  blocked: string;
  revision: string;
};
type Delivery = {
  id: string;
  date: string;
  reference: string;
  items: { id: string; qty: number }[];
  status: "local" | "later" | "waiting";
  cancelled?: string;
};
type Payment = {
  reference: string;
  amount: number;
  date: string;
  reversed?: string;
};
type Brief = {
  workshop: {
    lines: {
      id: string;
      custom: string;
      color: string;
      painting: string;
      comment: string;
    }[];
    ready: string;
    deliveryDate: string;
    shipment: string;
    notes: string;
  };
  office: {
    seller: string;
    executor: string;
    invoice: boolean;
    note: string;
    delivery: string;
    reviewed?: { issuer: string; tax: string; vat: string };
  };
};
function memo(raw: unknown, limit = 800) {
  check(
    typeof raw === "string" &&
      raw.length <= limit &&
      !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(raw),
    "Проверьте длину и формат примечания",
  );
  return raw.trim();
}
function parseBrief(c: any, source: Source): Brief {
  const b = c.brief;
  check(
    b &&
      typeof b.invoice === "boolean" &&
      Array.isArray(b.lines) &&
      b.lines.length === source.lines.length,
    "Заполните задание по всем позициям",
  );
  const lines = source.lines.map((l, i) => {
    const row = b.lines[i];
    check(row?.id === l.id, "Состав задания изменился");
    return {
      id: l.id,
      custom: memo(row.custom),
      color: memo(row.color),
      painting: memo(row.painting),
      comment: memo(row.comment),
    };
  });
  const ready = b.ready ? date(b.ready) : "",
    deliveryDate = b.deliveryDate ? date(b.deliveryDate) : "";
  check(
    !ready || !deliveryDate || ready <= deliveryDate,
    "Проверьте порядок дат изготовления и доставки",
  );
  return {
    workshop: {
      lines,
      ready,
      deliveryDate,
      shipment: memo(b.shipment),
      notes: memo(b.notes),
    },
    office: {
      seller: "", // Set from the locked operating record before persistence.
      executor: "",
      invoice: b.invoice,
      note: memo(b.office),
      delivery: memo(b.delivery),
    },
  };
}
export type Sale = {
  brief?: Brief;
  recommendation?: string;
  decision?: { role: string; reason: string };
  source: Source;
  mode: "local" | "later" | "prepare";
  deliveries: Delivery[];
  payments: Payment[];
  collector?: string;
  due: string;
  cluster: string;
  version: number;
};
export class SaleError extends Error {}
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new SaleError(message);
}
function note(value: unknown) {
  check(
    typeof value === "string" &&
      value.trim() &&
      value.length <= 120 &&
      !/[\x00-\x1f]/.test(value),
    "Заполните основание или номер, до 120 символов",
  );
  return value.trim();
}
function date(value: unknown) {
  check(
    typeof value === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      Number.isFinite(Date.parse(value)) &&
      new Date(value).toISOString().slice(0, 10) === value,
    "Укажите корректную дату",
  );
  return value;
}
export function saleView(
  s: Sale | null,
  source: Source,
  technical: boolean,
  today: string,
) {
  const changed = Boolean(s && s.source.hash !== source.hash);
  const base = {
    version: s?.version ?? 0,
    cluster: s?.cluster ?? "",
    changed,
    blocked: source.blocked,
    sourceHash: source.hash,
    active: Boolean(s),
  };
  if (technical)
    return {
      ...(s?.brief ? { workshop: s.brief.workshop } : {}),
      active: base.active,
      version: base.version,
      cluster: base.cluster,
      changed,
      blocked: source.blocked ? "Требуется сверка заказа" : "",
    };
  const lines = (s?.source ?? source).lines.map((l) => {
    const shipped = (s?.deliveries ?? [])
      .filter((d) => !d.cancelled)
      .reduce((n, d) => n + (d.items.find((i) => i.id === l.id)?.qty ?? 0), 0);
    return { ...l, remaining: l.qty - shipped };
  });
  const total = lines.reduce((n, l) => n + l.qty * l.priceMinor, 0);
  const paid = (s?.payments ?? []).reduce(
    (n, p) => n + (p.reversed ? 0 : p.amount),
    0,
  );
  return {
    ...base,
    approvedRevision: source.revision,
    lines,
    total,
    paid,
    balance: total - paid,
    ...(s?.brief ? { workshop: s.brief.workshop, office: s.brief.office } : {}),
    recommendation: s?.recommendation,
    decision: s?.decision,
    mode: s?.mode,
    collector: s?.collector,
    due: s?.due,
    dueNow: Boolean(s?.due && s.due <= today && total > paid),
    deliveries: s?.deliveries ?? [],
    payments: s?.payments ?? [],
  };
}
export function canExecuteSale(role: string, action: unknown) {
  switch (action) {
    case "handoff":
    case "start":
    case "rebase":
    case "assign":
    case "ship":
      return ["god", "director", "seller"].includes(role);
    case "book":
      return role === "accountant";
    case "payment":
    case "reverse":
    case "cancel":
      return ["god", "accountant"].includes(role);
    case "routing":
      return role === "director" || role === "accountant";
    case "cluster":
      return ["god", "production"].includes(role);
    case "deadline":
      return ["god", "director", "seller", "accountant"].includes(role);
    default:
      return false;
  }
}
export function changeSale(
  old: Sale | null,
  source: Source,
  role: string,
  c: any,
  id: string,
  today: string,
): Sale {
  check(canExecuteSale(role, c.action), "Действие недоступно");
  const sales = ["god", "director", "seller"].includes(role);
  const finance = ["god", "accountant"].includes(role);
  const technical = ["god", "production"].includes(role);
  check(
    c.expectedVersion === (old?.version ?? 0) &&
      (role === "production" || c.sourceHash === source.hash),
    "Заказ изменился. Обновите карточку",
  );
  // Corrections only void existing records on the frozen sale. Never add movements on drift.
  const correction = c.action === "reverse" || c.action === "cancel";
  check(
    correction || !source.blocked,
    role === "production" ? "Требуется сверка заказа" : source.blocked,
  );
  if (c.action === "handoff") {
    check(!old && c.confirm === true, "Подтвердите новый заказ и состав");
    const initial = changeSale(
      null,
      source,
      role,
      { ...c, action: "start", mode: c.mode },
      id,
      today,
    );
    return { ...initial, brief: parseBrief(c, source) };
  }
  if (c.action === "start") {
    check(
      sales &&
        !old &&
        ["local", "later"].includes(c.mode) &&
        c.confirm === true,
      "Подтвердите состав и режим продажи",
    );
    check(
      source.lines.length &&
        new Set(source.lines.map((l) => l.id)).size === source.lines.length &&
        source.lines.every(
          (l) =>
            l.id &&
            Number.isSafeInteger(l.qty) &&
            l.qty > 0 &&
            Number.isSafeInteger(l.priceMinor) &&
            l.priceMinor > 0,
        ) &&
        Number.isSafeInteger(
          source.lines.reduce((a, l) => a + l.priceMinor * l.qty, 0),
        ),
      "Проверьте количество и цены",
    );
    return {
      source,
      mode: "later",
      recommendation: c.mode === "local" ? note(c.recommendation) : undefined,
      due: c.due ? date(c.due) : "",
      cluster: "",
      version: 1,
      deliveries: [],
      payments: [],
    };
  }
  check(old, "Сначала сохраните продажу");
  const s = structuredClone(old);
  s.version++;
  if (c.action === "rebase") {
    check(
      sales &&
        c.confirm === true &&
        !s.payments.length &&
        !s.deliveries.length &&
        !s.cluster &&
        !s.brief,
      "Изменение требует сверки с бухгалтерией и производством",
    );
    return {
      ...changeSale(
        null,
        source,
        role,
        {
          ...c,
          action: "start",
          mode: "later",
          due: s.due,
          expectedVersion: 0,
        },
        id,
        today,
      ),
      collector: s.collector,
      mode: s.mode,
      decision: s.decision,
      recommendation: s.recommendation,
      version: s.version,
    };
  }
  check(
    correction || old.source.hash === source.hash,
    "Состав изменился. Сверьте продажу и подтверждённую редакцию",
  );
  const view = saleView(s, source, false, today);
  if (c.action === "routing") {
    check(
      c.confirm === true &&
        ["local", "prepare"].includes(c.mode) &&
        c.mode !== s.mode,
      "Проверьте решение по 1С",
    );
    const reason = note(c.reason);
    s.decision = { role, reason };
    s.mode = c.mode;
    for (const d of s.deliveries)
      if (!d.cancelled) d.status = c.mode === "local" ? "local" : "waiting";
  } else if (c.action === "book") {
    check(
      s.brief && !s.brief.office.reviewed && c.confirm === true,
      "Проверьте данные бухгалтерии",
    );
    s.brief.office.reviewed = {
      issuer: s.brief.office.seller,
      tax: note(c.tax),
      vat: note(c.vat),
    };
  } else if (c.action === "assign") {
    check(
      sales && typeof c.collector === "string" && c.collector.length > 0,
      "Выберите ответственного",
    );
    s.collector = c.collector;
  } else if (c.action === "cluster") {
    check(technical && !s.cluster, "Передача недоступна или уже отмечена");
    s.cluster = note(c.reference);
  } else if (c.action === "ship") {
    check(
      sales &&
        c.confirm === true &&
        Array.isArray(c.items) &&
        c.items.length > 0 &&
        c.items.length <= source.lines.length,
      "Подтвердите переданные позиции",
    );
    const reference = note(c.reference);
    check(
      !s.deliveries.some((d) => d.reference === reference),
      "Это основание уже использовано",
    );
    const seen = new Set<string>();
    const items = c.items.map((row: any) => {
      const line = "lines" in view && view.lines.find((l) => l.id === row?.id);
      check(
        line &&
          !seen.has(line.id) &&
          Number.isSafeInteger(row.qty) &&
          row.qty > 0 &&
          row.qty <= line.remaining,
        "Проверьте остаток по строке",
      );
      seen.add(line.id);
      return { id: line.id, qty: row.qty };
    });
    check(date(c.date) <= today, "Дата передачи ещё не наступила");
    s.deliveries.push({
      id,
      date: c.date,
      reference,
      items,
      status: s.mode === "prepare" ? "waiting" : s.mode,
    });
  } else if (c.action === "cancel") {
    const d = s.deliveries.find((row) => row.id === c.deliveryId);
    check(
      finance && d && !d.cancelled && c.confirm === true,
      "Подтвердите отмену передачи",
    );
    d.cancelled = note(c.reason);
  } else if (c.action === "payment") {
    const reference = note(c.reference);
    check(
      finance &&
        Number.isSafeInteger(c.amount) &&
        c.amount > 0 &&
        "balance" in view &&
        c.amount <= view.balance,
      "Проверьте сумму и права на регистрацию платежа",
    );
    check(
      !s.payments.some((p) => p.reference === reference),
      "Такой платёж уже внесён",
    );
    check(date(c.date) <= today, "Дата платежа ещё не наступила");
    s.payments.push({ reference, date: c.date, amount: c.amount });
  } else if (c.action === "reverse") {
    const p = s.payments.find((p) => p.reference === c.reference);
    check(finance && p && !p.reversed, "Платёж недоступен для отмены");
    p.reversed = note(c.reason);
  } else if (c.action === "deadline") {
    check(sales || finance, "Нет доступа к срокам оплаты");
    s.due = date(c.due);
  } else throw new SaleError("Неизвестная операция продажи");
  return s;
}
