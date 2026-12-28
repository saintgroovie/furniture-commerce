import type { Sql } from "./commands";
import { classifiedOrder, companies, denied } from "./operating-scope";
import { saleViews } from "./sales";

// Called in one repeatable-read transaction. No session or role is fabricated for the job.
export async function orderReader(db: Sql, ids: string[]) {
  const orders = await db.raw("select o.id, r.version, r.company_id, o.metadata->'woodright_os'->>'company_id' as linked_company " +
    classifiedOrder + " and o.id=any(?::text[])", [["roel"], ids]);
  const sales = await saleViews(db,"roel-reconciliation",orders.rows);
  const { rows } = await db.raw(`select i.source_id, i.id, i.version, i.company_id, i.total_minor, i.currency,
    i.accounting_number, to_char(i.accounting_date, 'YYYY-MM-DD') as day, i.accounting_ref,
    (i.company_id is null or exists (select 1 from woodright_desk_record c
      where c.entity_type='company' and c.entity_id=i.company_id and c.operating_org='roel')) as permitted
    from woodright_invoice i where i.source_type='order' and i.source_id=any(?::text[])
    and i.deleted_at is null and i.status='registered' `, [orders.rows.map(o=>o.id)]);
  return (id:string, invoice:string|null) => assemble(id, invoice,
    orders.rows.filter(o=>o.id === id), sales.get(id), rows.filter(i=>i.source_id === id));
}

export async function roelOrder(db: Sql, id: string, invoice: string | null) {
  return (await orderReader(db,[id]))(id,invoice);
}

function assemble(id:string, invoice:string|null, orders:Record<string,any>[], sale:any, rows:Record<string,any>[]) {
  if (orders.length !== 1) denied();
  if (!sale?.active || sale.blocked || sale.changed) denied();
  const office = sale.office;
  if (office && office.seller !== companies.roel) denied();
  const approved = sale.mode === "prepare" &&
    ["accountant","director"].includes(sale.decision?.role) &&
    office?.reviewed?.issuer === companies.roel && !!office.reviewed.tax && !!office.reviewed.vat;
  const bill = rows[0];
  if (invoice && bill?.id !== invoice) denied();
  const order = orders[0];
  const companiesOnRecord = [order.company_id, order.linked_company, bill?.company_id]
    .filter(x => x != null);
  if (new Set(companiesOnRecord).size > 1) denied();
  if (rows.length > 1 || (bill && (!bill.permitted || bill.currency !== "RUB" ||
    Number(bill.total_minor) !== sale.total))) denied();
  return {
    id, recordVersion: orders[0].version, version: sale.version, hash: sale.sourceHash,
    total: sale.total, paid: sale.paid, approved, mode: sale.mode,
    invoice: bill ? { id: bill.id, company: bill.company_id, version: bill.version, number: bill.accounting_number,
      day: bill.day, ref: bill.accounting_ref } : null,
    lines: approved ? sale.lines.map((l: any) => ({
      id: l.id, variant: l.variantId, name: l.name, price: l.priceMinor, qty: l.qty,
    })) : [],
    deliveries: approved ? sale.deliveries.filter((d: any) => !d.cancelled)
      .map((d: any) => ({ id: d.id, date: d.date, status: d.status,
        items: d.items.map((i: any) => ({ id: i.id, qty: i.qty })) })) : [],
  };
}
