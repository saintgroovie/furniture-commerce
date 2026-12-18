import { audit, DeskError, identifier, operation, type Sql } from "./commands";
import { parseStaffAccess, type StaffAccess } from "./staff-access";
import { companies, company, denied, permits, sourceRecord, stale } from "./operating-scope";
import type { Sale } from "./sale-state";

export async function checkTarget(sql: Sql, id: unknown, org: unknown, roles: string[]) {
  const [u] = (await sql.raw('select id,metadata from "user" where id=? and deleted_at is null for share',[identifier(id)])).rows;
  if (!company(org) || !u) denied();
  let a: StaffAccess;
  try { a = parseStaffAccess(u); } catch { return denied(); }
  if (!roles.includes(a.role) || !permits(a,org)) denied();
  return a.actorId;
}

// No source metadata, customer text, payment/office fields, pending revisions or implicit attachments.
function checked(value: unknown) {
  if (typeof value !== "string" || /@|https?:|www\.|(?:\d[\s()+-]*){10}|₽|руб(?:ля|лей|ль|\.)?|оплат|сч[её]т|цен[аыу]|телефон|звонок/iu.test(value))
    throw new DeskError(409,"REVIEW_REQUIRED","Уберите контакты, ссылки и суммы из производственной спецификации");
  return value;
}
export function technicalPackage(sale: Sale) {
  const brief = sale.brief?.workshop;
  if (!brief || !sale.source.revision) throw new DeskError(409,"REVIEW_REQUIRED","Сначала согласуйте редакцию заказа");
  return {
    items: sale.source.lines.map((l,i) => ({
      id: "line_"+(i+1), title: checked(l.name), quantity: l.qty, variant_title: checked(l.variant), variant_sku: checked(l.sku),
      specification: {
        dimensions: checked([l.specification?.dimensions,brief.lines[i].custom].filter(Boolean).join(" · ")),
        finish: checked([l.specification?.finish,brief.lines[i].color].filter(Boolean).join(" · ")),
        configuration: checked([l.specification?.configuration,brief.lines[i].painting].filter(Boolean).join(" · ")),
      },
    })),
    ready: brief.ready, files: [],
  };
}

export async function createWork(sql: Sql, a: StaffAccess, orderId: string, c: any, sale: Sale) {
  const r = await sourceRecord(sql,a,"order",orderId);
  const org: unknown = r?.operating_org, receiver: unknown = c.receiver;
  if (!company(org) || !r.assignee_id || !sale.brief) denied();
  if (c.assignmentVersion !== r.version || c.workVersion !== 0 || c.salesperson !== r.assignee_id) stale();
  if (!company(receiver) || c.technicalConfirmed !== true) denied();
  const seller = await checkTarget(sql,r.assignee_id,r.operating_org,["seller"]);
  const worker = await checkTarget(sql,c.workerId,receiver,["production"]);
  sale.collector = identifier(c.collector);
  sale.brief.office.seller = companies[org];
  sale.brief.office.executor = companies[receiver];
  const frozen = technicalPackage(sale);
  const inserted = await sql.raw(`insert into woodright_work_job
    (order_id,owner_org,seller_id,initiator_id,receiver,worker_id,version,accepted_revision,accepted_hash,package)
    values(?,?,?,?,?,?,1,?,?,?::jsonb) on conflict(order_id) do nothing returning version`,
    [orderId,r.operating_org,seller,a.actorId,c.receiver,worker,sale.source.revision,sale.source.hash,JSON.stringify(frozen)]);
  if (!inserted.rows.length) stale();
  await audit(sql,a.actorId,"order",orderId,"work.created",
    {seller,worker,receiver:c.receiver,collector:sale.collector,workVersion:1,revision:sale.source.revision});
}

// The receiving director may change only the assignee. No read of the commercial graph.
export async function reassignWork(sql: Sql, a: StaffAccess, c: any, orderId: string) {
  if (!a.enabled || !["god","director"].includes(a.role)) denied();
  const [job] = (await sql.raw(
    "select receiver,version,worker_id from woodright_work_job where order_id=? for update",[orderId])).rows;
  if (!job || !permits(a,job.receiver) || c.receiver !== job.receiver) denied();
  const worker = await checkTarget(sql,c.workerId,job.receiver,["production"]);
  const {key, ...input} = c;
  return operation(sql,a.actorId,key,input,async trx=>{
    if (c.workVersion !== job.version || job.worker_id === worker) stale();
    const result = await trx.raw(`update woodright_work_job set worker_id=?,version=version+1
      where order_id=? and version=? returning version`,[worker,orderId,c.workVersion]);
    if (result.rows.length !== 1) stale();
    await audit(trx,a.actorId,"order",orderId,"work.reassigned",
      {from:job.worker_id,worker,workVersion:result.rows[0].version});
    return {saved:true};
  });
}

export async function workload(sql: Sql, a: StaffAccess) {
  if (a.role !== "production" || !a.enabled) denied();
  const {rows} = await sql.raw(`
    select j.order_id,j.version,j.accepted_revision,j.package,j.created_at,o.display_id,
      s.body->>'cluster' as ref,(s.body->>'version')::int as sale_version,
      (h.pending_id is not null or h.approved_id is distinct from j.accepted_revision
       or s.body->'source'->>'hash' is distinct from j.accepted_hash) as hold
    from woodright_work_job j join "order" o on o.id=j.order_id and o.deleted_at is null
    join woodright_os_sale s on s.order_id=j.order_id
    left join woodright_order_revision_head h on h.order_id=j.order_id
    where j.worker_id=? and j.receiver=any(?::text[]) order by j.created_at desc,j.order_id`,
    [a.actorId,a.organizations || []]);
  return rows.map(r=>({
    id:r.order_id,display_id:r.display_id,created_at:r.created_at,
    items:r.package.items.map((i:any)=>({id:i.id,title:i.title,quantity:i.quantity,
      variant_title:i.variant_title,variant_sku:i.variant_sku,
      specification:{dimensions:i.specification.dimensions,finish:i.specification.finish,
        configuration:i.specification.configuration}})),
    sale:{active:true,version:r.sale_version,cluster:r.ref,workVersion:r.version,
      blocked:r.hold ? "Требуется сверка заказа" : "", changed:r.hold,
      workshop:{ready:r.package.ready,lines:[]}},
  }));
}
