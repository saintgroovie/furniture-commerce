import { saveRecord } from "./team";
import { randomUUID } from "node:crypto";
import { audit, DeskError, identifier, operation, type Sql } from "./commands";
import {
  parseStaffAccess,
  assertEntityAccess,
  type StaffAccess,
} from "./staff-access";
import {
  nativeFacts,
  revisionHash,
  revisionsInstalled,
} from "./order-revisions";
import { lineSpecificationView } from "./order-specification";
import {
  canExecuteSale,
  changeSale,
  saleView,
  SaleError,
  type Sale,
  type Source,
} from "./sale-state";

export async function salesInstalled(sql: Sql) {
  if (
    process.env.WOODRIGHT_OS_SALES !== "1" ||
    !(await revisionsInstalled(sql))
  )
    return false;
  const [r] = (
    await sql.raw(
      "select to_regclass('woodright_os_sale') as sales,to_regclass('woodright_os_sale_log') as log",
    )
  ).rows;
  return Boolean(r.sales && r.log);
}
const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Moscow" }).format(
    new Date(),
  );
async function loadSales(sql: Sql, ids: string[]) {
  const result = new Map<string, { source: Source; sale: Sale | null }>();
  if (!ids.length) return result;
  const rows = (
    await sql.raw(
      `select o.id,o.version,o.status,o.currency_code,o.metadata->'woodright_os' as os,h.native_hash,
      h.pending_id,h.approved_id,r.content,r.content_hash,r.approved_at,s.body,
      (select jsonb_agg(jsonb_build_object('id',li.id,'title',li.title,'variant_id',li.variant_id,
        'product_id',li.product_id,'variant_title',li.variant_title,'variant_sku',li.variant_sku,
        'metadata',li.metadata,'quantity',oi.quantity::text,'unit_price',coalesce(oi.unit_price,li.unit_price)::text)
        order by li.id) from order_item oi join order_line_item li on li.id=oi.item_id
        where oi.order_id=o.id and oi.version=o.version and oi.deleted_at is null and li.deleted_at is null) as native
    from "order" o left join woodright_order_revision_head h on h.order_id=o.id
    left join woodright_order_revision r on r.id=h.approved_id and r.order_id=o.id
    left join woodright_os_sale s on s.order_id=o.id
    where o.id=any(?::text[]) and o.deleted_at is null`,
      [ids],
    )
  ).rows;
  for (const row of rows) {
    const approved = row.approved_id;
    const items = approved ? row.content?.items : row.native;
    const notes = approved ? row.content?.notes : (row.os?.notes ?? null);
    let blocked = "";
    if (
      !["pending", "draft", "completed"].includes(row.status) ||
      row.currency_code !== "rub"
    )
      blocked = "Проверьте статус и валюту заказа";
    else if (
      row.native_hash &&
      row.native_hash !==
        revisionHash(
          nativeFacts({
            ...row,
            metadata: { woodright_os: row.os },
            items: row.native ?? [],
          }),
        )
    )
      blocked = "Исходный заказ изменён вне редакций. Нужна сверка";
    else if (row.pending_id)
      blocked = "Сначала разберите предложенную редакцию";
    else if (
      approved &&
      (!row.approved_at || revisionHash(row.content) !== row.content_hash)
    )
      blocked = "Проверьте согласованную редакцию";
    else if (!Array.isArray(items) || !items.length || items.length > 100)
      blocked = "Проверьте состав заказа";
    const lines = (Array.isArray(items) ? items : []).map((i: any) => {
      if (
        lineSpecificationView(i, notes || "", row.currency_code)
          .specification_status === "needs_confirmation"
      )
        blocked = "Сначала подтвердите спецификацию";
      const price = Number(i.unit_price);
      if (
        !Number.isFinite(price) ||
        Math.abs(price * 100 - Math.round(price * 100)) > 0.00001
      )
        blocked = "Сверьте цену изделия";
      return {
        id: i.id,
        name: i.title,
        variant: i.variant_title || "",
        sku: i.variant_sku || "",
        qty: Number(i.quantity),
        priceMinor: Math.round(price * 100),
        variantId: i.variant_id,
        productId: i.product_id,
        specification: lineSpecificationView(i, notes || "", row.currency_code)
          .specification,
      };
    });
    const hash = revisionHash({
      order: row.id,
      version: row.version,
      approved,
      items,
      notes,
    });
    result.set(row.id, {
      source: { hash, lines, blocked, revision: approved || "" },
      sale: row.body,
    });
  }
  return result;
}
export async function saleViews(sql: Sql, role: string, orders: any[]) {
  const result = new Map<string, any>();
  if (!orders.length || !(await salesInstalled(sql))) return result;
  const rows = await loadSales(
    sql,
    orders.map((o) => o.id),
  );
  const day = today();
  for (const [id, row] of rows)
    result.set(id, saleView(row.sale, row.source, role === "production", day));
  return result;
}

export async function executeSale(sql: Sql, access: StaffAccess, c: any) {
  const orderId = identifier(c.orderId);
  if (!access.enabled || !canExecuteSale(access.role, c.action))
    throw new DeskError(403, "SALE_DENIED", "Действие недоступно");
  await assertEntityAccess(sql, access, "order", orderId);
  if (!(await salesInstalled(sql)))
    throw new DeskError(503, "SALE_DISABLED", "Продажи OS ещё не подключены");
  const { key, id: ignored, ...input } = c;
  return operation(sql, access.actorId, key, input, async (trx) => {
    await trx.raw("select pg_advisory_xact_lock(hashtext(?))", [
      "order-revision:" + orderId,
    ]);
    await trx.raw('select id from "order" where id=? for update', [orderId]);
    await trx.raw(
      `select li.id from order_item oi join order_line_item li on li.id=oi.item_id
      join "order" o on o.id=oi.order_id and oi.version=o.version
      where o.id=? order by li.id for share of oi,li`,
      [orderId],
    );
    const row = (await loadSales(trx, [orderId])).get(orderId);
    if (!row) throw new DeskError(404, "SALE_MISSING", "Заказ недоступен");
    const eventId = randomUUID();
    let sale: Sale;
    try {
      sale = changeSale(row.sale, row.source, access.role, c, eventId, today());
    } catch (e) {
      if (e instanceof SaleError)
        throw new DeskError(409, "SALE_INVALID", e.message);
      throw e;
    }
    if (c.action === "handoff") {
      const target = identifier(c.assigneeId);
      const clerk = (
        await trx.raw(
          'select id,metadata from "user" where id=? and deleted_at is null for share',
          [target],
        )
      ).rows[0];
      if (parseStaffAccess(clerk).role !== "production")
        throw new DeskError(
          403,
          "WORKSHOP_REQUIRED",
          "Назначьте действующего сотрудника производства",
        );
      const record = (
        await trx.raw(
          "select company_id from woodright_desk_record where entity_type='order' and entity_id=?",
          [orderId],
        )
      ).rows[0];
      if (!record)
        throw new DeskError(
          409,
          "ASSIGNMENT_REQUIRED",
          "Сначала завершите назначение заказа",
        );
      await saveRecord(
        trx,
        access.actorId,
        "order",
        orderId,
        { assigneeId: target, companyId: record.company_id },
        c.assignmentVersion,
      );
      sale.collector = access.actorId;
    }
    if (c.action === "assign") {
      const user = (
        await trx.raw(
          'select id,metadata from "user" where id=? and deleted_at is null for share',
          [identifier(c.collector)],
        )
      ).rows[0];
      let target: StaffAccess | undefined;
      try {
        target = parseStaffAccess(user);
      } catch (error) {
        if (!(error instanceof DeskError)) throw error;
      }
      if (
        !target?.enabled ||
        !["seller", "director", "god", "accountant"].includes(target.role)
      )
        throw new DeskError(
          403,
          "SALE_ASSIGNMENT",
          "Выберите действующего сотрудника с финансовым доступом",
        );
    }
    const body = JSON.stringify(sale);
    await trx.raw(
      `insert into woodright_os_sale(order_id,body) values (?,?::jsonb)
      on conflict(order_id) do update set body=excluded.body,updated_at=now()`,
      [orderId, body],
    );
    await trx.raw(
      `insert into woodright_os_sale_log(id,order_id,actor_id,version,action,snapshot)
      values (?,?,?,?,?,?::jsonb)`,
      [eventId, orderId, access.actorId, sale.version, c.action, body],
    );
    await audit(trx, access.actorId, "order", orderId, "order.sale.updated", {
      eventId,
    });
    return { saved: true };
  });
}
