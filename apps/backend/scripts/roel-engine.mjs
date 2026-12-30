// Next server only. No write transport or client-selected destination.
import { createHash } from "node:crypto";
const invoice = "Document_СчетНаОплатуПокупателю";
const shipment = "Document_РеализацияТоваровУслуг";
const sources = ["Document_ПоступлениеНаРасчетныйСчет", "Document_ПриходныйКассовыйОрдер"];
const header = "Ref_Key,DataVersion,Posted,DeletionMark,Организация_Key,ВалютаДокумента_Key";
const billFields = header + ",Контрагент_Key,Number,Date,СуммаДокумента";
const link = "СчетНаОплатуПокупателю_Key";
const positive = n => Number.isSafeInteger(n) && n > 0;
function check(ok) {
  if (!ok) throw new Error("reconcile");
}
function guid(value) {
  check(typeof value === "string" && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value)
    && !/^0{8}-(0{4}-){3}0{12}$/.test(value));
  return value.toLowerCase();
}
function amount(value, allowZero = false) {
  check(["number","string"].includes(typeof value));
  const m = /^(0|[1-9]\d{0,10})(?:\.(\d{1,2})0*)?$/.exec(String(value));
  check(m);
  const n = Number(m[1]) * 100 + Number((m[2] || "").padEnd(2, "0"));
  check(positive(n) || (allowZero && n === 0));
  return n;
}
function stamp(x) {
  check(typeof x === "string" && x.length > 0 && x.length <= 120);
  return x;
}
function drafts(s, products) {
  if (!s.approved || s.mode !== "prepare") return [];
  const rows = new Map(), used = new Set();
  let total = 0;
  for (const l of s.lines) {
    check(l.id && !rows.has(l.id) && positive(l.qty) && positive(l.price));
    total += l.price * l.qty;
    rows.set(l.id, { ...l });
  }
  check(positive(total) && total === s.total);
  return s.deliveries.map(d => {
    check(d.id && !used.has(d.id) && d.status === "waiting" && d.items.length);
    used.add(d.id);
    const seen = new Set();
    const items = d.items.map(i => {
      const l = rows.get(i.id);
      check(l && !seen.has(i.id) && positive(i.qty) && i.qty <= l.qty);
      l.qty -= i.qty;
      seen.add(i.id);
      const key = l.variant && products && Object.hasOwn(products, l.variant) && products[l.variant];
      const mapped = !!(key && guid(key.product) && guid(key.unit));
      return { name: l.name, qty: i.qty, sum: l.price * i.qty, mapped };
    });
    return { id: d.id, date: d.date, items, sum: items.reduce((n,i) => n + i.sum, 0) };
  });
}

// Pin the literal root. A copy remains excluded across both hosts and slash spellings.
const freshOrigins = ["https://1cfresh.com", "https://msk1.1cfresh.com"];
function liveRoot(base, allowMsk1) {
  check(typeof base === "string");
  const m = /^(https:\/\/(?:msk1\.)?1cfresh\.com)(\/a\/ea\/[1-9]\d{0,12}\/odata\/standard\.odata)\/?$/.exec(base);
  check(m && m[0] === base && (m[1] === freshOrigins[0] || (allowMsk1 && m[1] === freshOrigins[1])));
  return m[2];
}
function checkLiveRoot(env, base, allowMsk1) {
  const path = liveRoot(base, allowMsk1);
  const digest = value => createHash("sha256").update(value).digest("hex");
  const excluded = env.ROEL_LIVE_EXCLUDED_COPY_SHA256;
  check(typeof excluded === "string" && /^[a-f0-9]{64}$/.test(excluded) &&
    digest(base) === env.ROEL_LIVE_BASE_SHA256);
  for (const origin of freshOrigins) {
    check(digest(origin + path) !== excluded && digest(origin + path + "/") !== excluded);
  }
}

function source(env) {
  const live = env.WOODRIGHT_WORKSPACE_RUNTIME === "hosted";
  const prefix = live ? "ROEL_LIVE_" : "ROEL_TEST_";
  if (env[prefix + "READ"] !== "1") return null;
  const base = env[prefix + "BASE"];
  const allowMsk1 = live && env.ROEL_LIVE_ALLOW_MSK1 === "1";
  if (live) {
    check(env.WOODRIGHT_WORKSPACE_ORIGIN === "https://os.woodright.ru" &&
      !Object.keys(env).some(k => k.startsWith("ROEL_TEST_")) &&
      env.ROEL_LIVE_READONLY_CONFIRMED === "1");
    checkLiveRoot(env, base, allowMsk1);
  } else {
    const loopback = /^http:\/\/127\.0\.0\.1:[0-9]{1,5}$/;
    check(env.WOODRIGHT_WORKSPACE_RUNTIME === "local-private" &&
      !Object.keys(env).some(k => k.startsWith("ROEL_LIVE_")) &&
      loopback.test(env.WOODRIGHT_WORKSPACE_ORIGIN || "") &&
      loopback.test(env.MEDUSA_BACKEND_INTERNAL_URL || env.MEDUSA_BACKEND_URL || ""));
  }
  return { live, base, allowMsk1, copy: live ? "roel-live" : "roel-test",
    registry: env[prefix + "BINDINGS"], user: env[prefix + "USER"], pass: env[prefix + "PASSWORD"] };
}
function binding(s, source) {
  const registry = JSON.parse(source.registry);
  check(Array.isArray(registry) && registry.length > 0 && registry.length <= 500);
  const ids = new Set(), orders = new Set(), bills = new Set();
  for (const b of registry) {
    check(b.copy === source.copy && b.base === source.base && typeof b.base === "string");
    if (source.live) liveRoot(b.base, source.allowMsk1 === true);
    else check(/^https:\/\/1cfresh\.com\/a\/ea\/[1-9]\d{0,12}\/odata\/standard\.odata\/$/.test(b.base));
    for (const k of ["org","buyer","rub","bill"]) b[k] = guid(b[k]);
    check(b.org === registry[0].org && b.rub === registry[0].rub &&
      Array.isArray(b.operations) && b.operations.length === 2);
    b.operations.forEach(stamp);
    check(stamp(b.hash) && positive(b.version) && (b.company === null || stamp(b.company)));
    check(!ids.has(stamp(b.invoice)) && !orders.has(stamp(b.order)) && !bills.has(b.bill));
    ids.add(b.invoice);
    orders.add(b.order);
    bills.add(b.bill);
  }
  const b = registry.find(x => x.invoice === s.invoice.id);
  check(b && b.order === s.id && b.hash === s.hash &&
    b.version === s.invoice.version && b.company === s.invoice.company);
  if (s.invoice.ref) check(guid(s.invoice.ref) === b.bill);
  return b;
}

// A bounded collection query, no arbitrary links, no following continuations or redirects.
function reader(b, source, transport, parent) {
  const user = stamp(source.user), pass = stamp(source.pass);
  check(!user.includes(":") && !/[\r\n]/.test(user + pass));
  const authorization = "Basic " + Buffer.from(user + ":" + pass).toString("base64");
  const timeout = AbortSignal.timeout(12000);
  const signal = parent ? AbortSignal.any([timeout, parent]) : timeout;
  let calls = 0;
  let budget = 1024 * 1024;
  return async (name, select, field, ref, max = 50) => {
    check(!signal.aborted && ++calls <= 64);
    const url = new URL(name, b.base.endsWith("/") ? b.base : b.base + "/");
    const filter = name === register
      ? "СчетНаОплату eq cast(guid'" + guid(ref) + "', '" + invoice + "') and Организация_Key eq guid'" + b.org + "' and Active eq true"
      : field + " eq guid'" + guid(ref) + "'" +
        (field === "Ref_Key" && name.endsWith("_РасшифровкаПлатежа") ? " and СчетНаОплату_Key eq guid'" + b.bill + "'" : "");
    url.search = new URLSearchParams({ $format: "json", $select: select,
      $filter: filter, $top: String(max + 1) }).toString();
    const response = await transport(url, { method: "GET", cache: "no-store", credentials: "omit",
      headers: { authorization, accept: "application/json" }, redirect: "error", signal });
    check(response.status === 200 && !response.redirected &&
      /^application\/json\b/i.test(response.headers.get("content-type") || ""));
    const chunks = [];
    for await (const chunk of response.body) {
      budget -= chunk.byteLength;
      check(budget >= 0);
      chunks.push(chunk);
    }
    const data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    check(!signal.aborted && Array.isArray(data.value) && data.value.length <= max &&
      !Object.keys(data).some(k => /next|continuation|error/i.test(k)));
    return data.value;
  };
}
function common(row, b) {
  check(row.DeletionMark === false && typeof row.Posted === "boolean" &&
    guid(row.Организация_Key) === b.org && guid(row.ВалютаДокумента_Key) === b.rub);
  return stamp(row.DataVersion);
}
async function invoiceVersion(read, b, s) {
  const [r] = await read(invoice, billFields, "Ref_Key", b.bill, 1);
  check(guid(r.Ref_Key) === b.bill && guid(r.Контрагент_Key) === b.buyer &&
    r.Posted === true && r.Number === s.invoice.number && r.Date.slice(0,10) === s.invoice.day &&
    amount(r.СуммаДокумента) === s.total);
  return common(r,b);
}
export async function preview(s, env = process.env, transport = fetch, parent) {
  check(positive(s.total) && Number.isSafeInteger(s.paid) && s.paid >= 0);
  const result = { total: s.total, paid: s.paid, drafts: drafts(s,null) };
  if (!s.approved || s.mode !== "prepare") return { ...result, state: "decision" };
  if (!s.invoice) return { ...result, state: "invoice" };
  try {
    const config = source(env);
    if (!config) return { ...result, state: "offline" };
    const b = binding(s,config);
    const mapped = drafts(s,b.products);
    const report = await survey(reader(b,config,transport,parent),b,s);
    return { ...result, drafts: mapped, state: "snapshot", source: config.copy, checkedAt: new Date().toISOString(), report };
  } catch {
    return { ...result, state: "unverified" };
  }
}

const register = "AccumulationRegister_ОплатаСчетов_RecordType";
const empty = "00000000-0000-0000-0000-000000000000";
const lineKey = row => {
  check(/^[1-9]\d*$/.test(String(row.LineNumber)) && positive(Number(row.LineNumber)));
  return guid(row.Ref_Key) + ":" + row.LineNumber;
};
function add(map, key, n) {
  const total = (map.get(key) || 0) + n;
  check(positive(total));
  map.set(key, total);
}
function equalMaps(a,b) {
  check(a.size === b.size);
  for (const [key, value] of a) check(b.get(key) === value);
}
function allocations(rows,b) {
  const indexed = new Map();
  for (const r of rows) {
    const k = lineKey(r), n = amount(r.СуммаПлатежа);
    check(guid(r.СчетНаОплату_Key) === b.bill && !indexed.has(k) &&
      n === amount(r.СуммаВзаиморасчетов));
    indexed.set(k,n);
  }
  return indexed;
}
async function payments(read,b,kind,expected,verify) {
  const name = sources[kind];
  const lines = () => read(name + "_РасшифровкаПлатежа",
    "Ref_Key,LineNumber,СчетНаОплату_Key,СуммаПлатежа,СуммаВзаиморасчетов", "СчетНаОплату_Key", b.bill);
  const rows = await lines(), index = allocations(rows,b);
  const refs = new Set(rows.map(r => guid(r.Ref_Key)));
  check(refs.size <= 6);
  let total = 0;
  for (const ref of refs) {
    const get = async () => {
      const [h] = await read(name, header + ",ВидОперации", "Ref_Key", ref, 1);
      check(guid(h.Ref_Key) === ref && h.Posted === true && h.ВидОперации === b.operations[kind]);
      return common(h,b);
    };
    const version = await get();
    const entries = await read(name + "_РасшифровкаПлатежа",
      "Ref_Key,LineNumber,СчетНаОплату_Key,СуммаПлатежа,СуммаВзаиморасчетов", "Ref_Key", ref);
    check(entries.every(r => guid(r.Ref_Key) === ref));
    const detail = allocations(entries,b);
    equalMaps(detail, new Map([...index].filter(([k]) => k.startsWith(ref + ":"))));
    verify.push(async () => check(version === await get()));
    for (const n of detail.values()) {
      add(expected, name + ":" + ref, n);
      total += n;
    }
  }
  equalMaps(index,allocations(await lines(),b));
  return total;
}
function isType(value, expected) {
  return value === expected || value === "StandardODATA." + expected;
}
async function confirmRegister(read,b,expected) {
  const rows = await read(register,
    "Recorder,Recorder_Type,LineNumber,Active,СчетНаОплату,СчетНаОплату_Type,Сумма,Организация_Key,Валюта_Key",
    "СчетНаОплату", b.bill);
  const totals = new Map(), seen = new Set();
  for (const r of rows) {
    const name = sources.find(x => isType(r.Recorder_Type,x));
    check(name && r.Active === true && isType(r.СчетНаОплату_Type,invoice) &&
      guid(r.СчетНаОплату) === b.bill && guid(r.Организация_Key) === b.org && guid(r.Валюта_Key) === b.rub);
    const key = name + ":" + lineKey({ Ref_Key:r.Recorder, LineNumber:r.LineNumber });
    check(!seen.has(key));
    seen.add(key);
    add(totals, name + ":" + guid(r.Recorder), amount(r.Сумма));
  }
  equalMaps(expected,totals);
}
const parts = ["Товары","Услуги"];
async function shipmentIndex(read,b) {
  const index = new Map();
  for (const kind of ["",...parts]) {
    const name = kind ? shipment + "_" + kind : shipment;
    const rows = await read(name, (kind ? "Ref_Key,LineNumber," : "Ref_Key,") + link, link, b.bill);
    for (const r of rows) {
      const key = kind + ":" + (kind ? lineKey(r) : guid(r.Ref_Key));
      check(!index.has(key) && guid(r[link]) === b.bill);
      index.set(key,guid(r.Ref_Key));
    }
  }
  return index;
}
function calendar(value) {
  const day = stamp(value).slice(0,10);
  check(/^\d{4}-\d{2}-\d{2}$/.test(day) && new Date(day).toISOString().slice(0,10) === day);
  return day;
}
async function deliveries(read,b,verify) {
  const index = await shipmentIndex(read,b), refs = new Set(index.values());
  check(refs.size <= 4);
  const shipments = [];
  let shipped = 0, unposted = 0;
  for (const ref of refs) {
    const get = async () => {
      const [doc] = await read(shipment, header + ",Контрагент_Key,Date,СуммаДокумента,СуммаВключаетНДС,ДокументБезНДС," + link, "Ref_Key", ref, 1);
      common(doc,b);
      check(guid(doc.Ref_Key) === ref && guid(doc.Контрагент_Key) === b.buyer);
      check(doc[link] === empty || guid(doc[link]) === b.bill);
      return doc;
    };
    const doc = await get(), attached = doc[link] !== empty;
    check(attached === index.has(":" + ref));
    const checked = new Set();
    let subtotal = 0;
    check(typeof doc.СуммаВключаетНДС === "boolean" && typeof doc.ДокументБезНДС === "boolean");
    for (const kind of parts) {
      const rows = await read(shipment + "_" + kind, "Ref_Key,LineNumber," + link + ",Сумма,СуммаНДС", "Ref_Key", ref);
      for (const row of rows) {
        const key = kind + ":" + lineKey(row);
        check(guid(row.Ref_Key) === ref && !checked.has(key));
        checked.add(key);
        const explicit = row[link] !== empty;
        check(explicit ? guid(row[link]) === b.bill : attached);
        check(explicit === index.has(key));
        const vat = amount(row.СуммаНДС,true);
        check(!doc.ДокументБезНДС || vat === 0);
        subtotal += amount(row.Сумма,true) + (doc.СуммаВключаетНДС ? 0 : vat);
      }
    }
    check(checked.size > 0);
    for (const [key, owner] of index) {
      if (owner === ref && key !== ":" + ref) check(checked.has(key));
    }
    verify.push(async () => {
      const after = await get();
      check(after.DataVersion === doc.DataVersion && after.Posted === doc.Posted);
    });
    if (!doc.Posted) { unposted++; continue; }
    const sum = amount(doc.СуммаДокумента);
    check(subtotal === sum);
    shipped += sum;
    check(positive(shipped));
    shipments.push({ date: calendar(doc.Date), sum });
  }
  equalMaps(index, await shipmentIndex(read,b));
  shipments.sort((a,b) => a.date.localeCompare(b.date) || a.sum - b.sum);
  return { shipments, shipped, posted: shipments.length, unposted };
}
async function survey(read,b,s) {
  const version = await invoiceVersion(read,b,s);
  const expected = new Map(), verify = [];
  const bank = await payments(read,b,0,expected,verify), cash = await payments(read,b,1,expected,verify);
  const sales = await deliveries(read,b,verify);
  await confirmRegister(read,b,expected);
  for (const recheck of verify) await recheck();
  check(version === await invoiceVersion(read,b,s));
  const incoming = bank + cash;
  check(Number.isSafeInteger(incoming));
  const difference = s.total - incoming;
  const status = incoming === 0 ? "none" : difference > 0 ? "partial" : difference < 0 ? "excess" : "paid";
  return { bank, cash, incoming, difference, status, mismatch: incoming !== s.paid, ...sales };
}

export { source, binding };
