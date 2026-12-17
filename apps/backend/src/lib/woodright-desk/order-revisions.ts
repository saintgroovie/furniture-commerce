import { createHash, randomUUID } from "node:crypto";
import { audit, DeskError, identifier, operation, type Sql } from "./commands";
import { assertEntityAccess, type StaffAccess } from "./staff-access";
import { orderInput } from "./orders";
import { revisionItems } from "./order-lines";
import { productionOrderLine, lineSpecificationView } from "./order-specification";

const deny = (code: string, message: string, status = 409): never => { throw new DeskError(status, code, message); };
function known(raw: any, keys: string[]) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || Object.keys(raw).some((k) => !keys.includes(k)))
    deny("REVISION_INVALID", "В редакции есть неподдерживаемые поля", 400);
}
function bounded(value: unknown, max: number) {
  if (typeof value !== "string" || !value.trim() || value.length > max)
    deny("REVISION_INVALID", "Заполните обоснование или примечание и проверьте длину", 400);
  return (value as string).trim();
}
// Stable across jsonb key ordering; arrays retain their deliberate line order.
function canonical(value: any): any {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).sort().map((k) => [k, canonical(value[k])]));
  return value;
}
export const revisionHash = (value: any): string => createHash("sha256").update(JSON.stringify(canonical(value))).digest("hex");
export async function revisionsInstalled(sql: Sql) {
  const row = (await sql.raw("select to_regclass('woodright_order_revision') as revision, to_regclass('woodright_order_revision_head') as head")).rows[0];
  return Boolean(row?.revision && row?.head);
}

/** Lock the actual native snapshot, never update native commerce here. Parent FOR UPDATE
 * also blocks new FK-linked order items; explicit line/detail locks cover direct native edits.
 */
async function nativeSnapshot(sql: Sql, id: string) {
  const order = (await sql.raw('select id,version,status,is_draft_order,currency_code,metadata,updated_at from "order" where id=? and deleted_at is null for update', [id])).rows[0];
  if (!order) deny("ORDER_NOT_FOUND", "Заказ не найден", 404);
  const items = (await sql.raw(`select li.id,li.title,li.product_id,li.variant_id,li.variant_title,li.variant_sku,
    oi.quantity,coalesce(oi.unit_price,li.unit_price) as unit_price,li.metadata
    from order_item oi join order_line_item li on li.id=oi.item_id
    where oi.order_id=? and oi.version=? and oi.deleted_at is null and li.deleted_at is null
    order by li.id for share of oi,li`, [id, order.version])).rows;
  if (!items.length || items.length > 100 || order.currency_code !== "rub")
    deny("ORDER_MANUAL_COORDINATION", "Состав или валюта заказа требуют ручной проверки");
  return { ...order, metadata: order.metadata, updated_at: order.updated_at, items };
}
export function nativeFacts(order: any) {
  return {
    version: order.version, status: order.status, currency: order.currency_code,
    notes: order.metadata?.woodright_os?.notes || "",
    requestId: order.metadata?.woodright_os?.request_id || null,
    items: order.items.map((i: any) => ({
      id: i.id, productId: i.product_id, variantId: i.variant_id,
      title: i.title, variantTitle: i.variant_title, sku: i.variant_sku,
      quantity: String(i.quantity), unitPrice: String(i.unit_price), metadata: i.metadata,
    })),
  };
}
// Called under transaction table/row locks at approval, and without locks only for explanatory read UI.
export function revisionHold(order: any, process: any, issued: boolean): string | null {
  if (issued) return "Есть зарегистрированный счёт. Изменения требуют ручного согласования с бухгалтерией.";
  if (!["draft", "pending"].includes(order.status)) return "Статус заказа требует ручного согласования.";
  const early = ["new", "needs_confirmation", "specification_in_progress", "awaiting_customer_approval", "confirmed"];
  if (process && (!early.includes(process.current_stage) &&
      !(process.current_stage === "on_hold" && early.includes(process.previous_stage))))
    return "Производство начато или этап не подтверждён. Требуется ручное согласование.";
  return null;
}
async function holds(sql: Sql, order: any) {
  const requestId = order.metadata?.woodright_os?.request_id;
  if (!requestId) return "Связь с обращением требует ручной проверки.";
  const request = (await sql.raw("select status from bespoke_request where id=? and deleted_at is null for share", [requestId])).rows[0];
  if (!request || ["in_production", "completed"].includes(request.status))
    return "Работа по обращению уже передана в производство или её состояние недоступно. Требуется ручное согласование.";
  const process = (await sql.raw("select current_stage,previous_stage from woodright_order_process where order_id=? and deleted_at is null", [order.id])).rows[0];
  // Includes historical registered invoices even if later archived/soft-removed.
  const invoice = (await sql.raw("select id from woodright_invoice where ((source_type='order' and source_id=?) or (source_type='request' and source_id=?)) and (registered_at is not null or accounting_number is not null) limit 1", [order.id, requestId])).rows[0];
  return revisionHold(order, process, Boolean(invoice));
}
function version(input: unknown) {
  if (!Number.isSafeInteger(input) || Number(input) < 0) deny("VERSION_REQUIRED", "Обновите редакцию перед сохранением", 428);
  return Number(input);
}
async function updateHead(sql: Sql, id: string, expected: number, pending: string | null, approved?: string) {
  const result = approved === undefined
    ? await sql.raw("update woodright_order_revision_head set pending_id=?,version=version+1 where order_id=? and version=? returning *", [pending, id, expected])
    : await sql.raw("update woodright_order_revision_head set pending_id=null,approved_id=?,version=version+1 where order_id=? and version=? returning *", [approved, id, expected]);
  if (result.rows.length !== 1) deny("STALE_REVISION", "Коллега изменил редакцию. Обновите карточку.");
  return result.rows[0];
}

export async function executeOrderRevision(sql: Sql, access: StaffAccess, c: any, products: () => Promise<any[]>) {
  // Defense in depth, in addition to the fresh staff authorization in the command transaction.
  if (!access.enabled || !["seller", "director", "god"].includes(access.role))
    deny("ROLE_FORBIDDEN", "Редакции подтверждает продавец или руководитель", 403);
  const propose = c.type === "order.revision.propose", approve = c.type === "order.revision.approve", discard = c.type === "order.revision.discard";
  if (!propose && !approve && !discard) deny("REVISION_INVALID", "Неизвестное действие редакции", 400);
  known(c, ["id", "key", "type", "orderId", "expectedVersion", ...(propose ? ["lines", "notes", "reason"] : ["revisionId", ...(approve ? ["revisionHash", "confirm", "clientAgreementConfirmed"] : [])])]);
  const orderId = identifier(c.orderId), expected = version(c.expectedVersion);
  // Establish transaction-local limits before operation() takes its replay lock,
  // including callers that invoke this service inside their own transaction.
  return sql.transaction(async (boundedSql) => {
    await boundedSql.raw("set local lock_timeout = '3s'");
    await assertEntityAccess(boundedSql, access, "order", orderId);
    if (!(await revisionsInstalled(boundedSql))) deny("REVISION_SCHEMA_REQUIRED", "Редакции ещё не установлены в базе", 503);
    return operation(boundedSql, access.actorId, c.key, { type: c.type, orderId, expected, ...Object.fromEntries(Object.entries(c).filter(([k]) => !["key", "id"].includes(k))) }, async (trx) => {
    await trx.raw("select pg_advisory_xact_lock(hashtext(?))", [`order-revision:${orderId}`]);
    const native = await nativeSnapshot(trx, orderId);
    let head = (await trx.raw("select * from woodright_order_revision_head where order_id=? for update", [orderId])).rows[0];
    if ((head?.version ?? 0) !== expected) deny("STALE_REVISION", "Коллега изменил редакцию. Обновите карточку.");
    const nativeHash = revisionHash(nativeFacts(native));
    if (head && head.native_hash !== nativeHash) deny("ORDER_SOURCE_CHANGED", "Исходный заказ изменён вне редакций. Требуется ручная сверка; согласованная версия сохранена.");
    if (propose) {
      const reason = bounded(c.reason, 2000);
      const requestId = native.metadata?.woodright_os?.request_id;
      if (!requestId) deny("ORDER_SOURCE_REQUIRED", "Для редакции нужна связь заказа с обращением");
      const normalized = orderInput({ requestId, expectedUpdatedAt: new Date(native.updated_at).toISOString(), notes: c.notes, lines: c.lines });
      // The date supplies parser context only; no request update/create or order workflow runs here.
      const content = { notes: normalized.notes, lines: normalized.lines, items: revisionItems(normalized, await products(), access.actorId), requestId, currency: "rub" };
      const hash = revisionHash(content);
      if (!head) {
        const baselineId = `orv_${randomUUID().replaceAll("-", "")}`;
        const baseline = { notes: native.metadata?.woodright_os?.notes || "", items: native.items, currency: "rub", requestId };
        await trx.raw("insert into woodright_order_revision(id,order_id,number,kind,content,content_hash,reason,created_by) values(?,?,0,'baseline',?::jsonb,?,'Исходный сохранённый состав',?)", [baselineId, orderId, JSON.stringify(baseline), revisionHash(baseline), access.actorId]);
        head = (await trx.raw("insert into woodright_order_revision_head(order_id,baseline_id,native_hash) values(?,?,?) returning *", [orderId, baselineId, nativeHash])).rows[0];
      }
      const id = `orv_${randomUUID().replaceAll("-", "")}`;
      const number = Number((await trx.raw("select coalesce(max(number),0)+1 as next from woodright_order_revision where order_id=?", [orderId])).rows[0].next);
      await trx.raw("insert into woodright_order_revision(id,order_id,number,kind,content,content_hash,reason,created_by) values(?,?,?,'proposal',?::jsonb,?,?,?)", [id, orderId, number, JSON.stringify(content), hash, reason, access.actorId]);
      const next = await updateHead(trx, orderId, expected, id);
      await audit(trx, access.actorId, "order", orderId, "order.revision.proposed", { revisionId: id, revisionHash: hash, supersededPendingId: head.pending_id || null, version: next.version });
      return { revision: { id, hash, version: next.version, pending: true } };
    }
    const revisionId = identifier(c.revisionId);
    if (!head || head.pending_id !== revisionId) deny("REVISION_NOT_PENDING", "Эта редакция больше не ожидает подтверждения");
    const row = (await trx.raw("select * from woodright_order_revision where id=? and order_id=? for update", [revisionId, orderId])).rows[0];
    if (!row || row.kind !== "proposal" || row.approved_at || revisionHash(row.content) !== row.content_hash)
      deny("REVISION_INVALID", "Не удалось подтвердить сохранённую редакцию");
    if (discard) {
      const next = await updateHead(trx, orderId, expected, null);
      await audit(trx, access.actorId, "order", orderId, "order.revision.discarded", { revisionId, revisionHash: row.content_hash, version: next.version });
      return { revision: { id: revisionId, version: next.version, discarded: true } };
    }
    if (c.confirm !== true || c.clientAgreementConfirmed !== true || c.revisionHash !== row.content_hash)
      deny("REVISION_CONFIRM_REQUIRED", "Подтвердите согласование с клиентом именно этой сохранённой редакции", 400);
    // Prevent phantom process/invoice registration and concurrent native edits during approval.
    // These brief conservative table locks cover existing writers without adding new lifecycle rules.
    await trx.raw("lock table woodright_order_process, woodright_invoice in share mode");
    const hold = await holds(trx, native);
    if (hold) deny("ORDER_MANUAL_COORDINATION", hold);
    const approved = (await trx.raw("update woodright_order_revision set approved_by=?,approved_at=now() where id=? and order_id=? and approved_at is null returning id", [access.actorId, revisionId, orderId])).rows;
    if (approved.length !== 1) deny("STALE_REVISION", "Согласование уже изменено. Обновите карточку.");
    const next = await updateHead(trx, orderId, expected, null, revisionId);
    await audit(trx, access.actorId, "order", orderId, "order.revision.approved", { revisionId, revisionHash: row.content_hash, previousApprovedId: head.approved_id || null, version: next.version, clientAgreementAttested: true });
    return { revision: { id: revisionId, version: next.version, approved: true } };
    });
  });
}

/** Batch read only baseline/last approved/pending, never let a history LIMIT hide active snapshots. */
export async function orderRevisionViews(sql: Sql, role: string, orders: any[]) {
  const result = new Map<string, any>();
  if (!(await revisionsInstalled(sql))) return result;
  const ids = orders.map((o) => o.id);
  if (!ids.length) return result;
  const heads = (await sql.raw("select * from woodright_order_revision_head where order_id = any(?::text[])", [ids])).rows;
  const rows = (await sql.raw(`select r.* from woodright_order_revision r join woodright_order_revision_head h on h.order_id=r.order_id
    where h.order_id = any(?::text[]) and (r.id=h.baseline_id or r.id=h.approved_id or r.id=h.pending_id)`, [ids])).rows;
  for (const order of orders) {
    const head = heads.find((h: any) => h.order_id === order.id);
    const row = (id: string) => rows.find((r: any) => r.order_id === order.id && r.id === id);
    if (head?.approved_id && (!row(head.approved_id)?.approved_at || row(head.approved_id)?.kind !== "proposal"))
      deny("REVISION_INVALID", "Не удалось подтвердить утверждённую редакцию");
    if (head?.pending_id && (!row(head.pending_id) || row(head.pending_id)?.approved_at))
      deny("REVISION_INVALID", "Не удалось подтвердить ожидающую редакцию");
    const display = (r: any, technical: boolean) => {
      if (!r) return null;
      if (revisionHash(r.content) !== r.content_hash) deny("REVISION_INVALID", "Не удалось подтвердить сохранённый состав");
      return {
        id: r.id, number: r.number, notes: r.content.notes,
        ...(technical ? {} : { hash: r.content_hash, lines: r.content.lines || null, reason: r.reason, createdBy: r.created_by, createdAt: r.created_at, approvedBy: r.approved_by, approvedAt: r.approved_at }),
        items: (r.content.items || []).map((i: any) => technical
          ? productionOrderLine(i, r.content.notes, r.content.currency)
          : ({ ...i, ...lineSpecificationView(i, r.content.notes, r.content.currency),
              ...(r.kind === "proposal" && !r.approved_at ? { specification_status: "needs_confirmation" } : {}),
            })),
      };
    };
    if (role === "production") {
      result.set(order.id, { installed: true, approved: display(row(head?.approved_id), true), pendingChange: Boolean(head?.pending_id) });
    } else {
      result.set(order.id, { installed: true, version: head?.version ?? 0,
        baseline: display(row(head?.baseline_id), false), approved: display(row(head?.approved_id), false), pending: display(row(head?.pending_id), false),
        manualHold: await holds(sql, order),
      });
    }
  }
  return result;
}
