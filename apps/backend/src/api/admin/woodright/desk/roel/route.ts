import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { deskContext, deskFailure } from "../../../../../lib/woodright-desk/http";
import { identifier } from "../../../../../lib/woodright-desk/commands";
import { classifiedOrder, companies, denied } from "../../../../../lib/woodright-desk/operating-scope";
import { saleViews } from "../../../../../lib/woodright-desk/sales";

// Read a single consistent OS snapshot. No network access and no accounting commands.
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  try {
    const { sql, access } = await deskContext(req);
    if (!access.enabled || access.role !== "god") denied();
    const invoice = req.query.invoice === undefined ? null : identifier(req.query.invoice);
    const requested = identifier(req.query.id);
    const current = await sql.transaction(async (db) => {
      await db.raw("set transaction isolation level repeatable read, read only");
      if (invoice) {
        const source = await db.raw(`select source_id from woodright_invoice
          where id=? and source_type='order' and status='registered' and deleted_at is null`, [invoice]);
        if (source.rows.length !== 1 || source.rows[0].source_id !== requested) denied();
      }
      const id = requested;
      const orders = await db.raw("select r.version, r.company_id, o.metadata->'woodright_os'->>'company_id' as linked_company " + classifiedOrder + " and o.id=?", [["roel"], id]);
      if (orders.rows.length !== 1) denied();
      const sale = (await saleViews(db, access.role, [{ id }])).get(id);
      if (!sale?.active || sale.blocked || sale.changed) denied();
      const office = sale.office;
      if (office && office.seller !== companies.roel) denied();
      const approved = sale.mode === "prepare" &&
        ["accountant","director"].includes(sale.decision?.role) &&
        office?.reviewed?.issuer === companies.roel && !!office.reviewed.tax && !!office.reviewed.vat;
      const { rows } = await db.raw(`select i.id, i.version, i.company_id, i.total_minor, i.currency,
        i.accounting_number, to_char(i.accounting_date, 'YYYY-MM-DD') as day, i.accounting_ref,
        (i.company_id is null or exists (select 1 from woodright_desk_record c
          where c.entity_type='company' and c.entity_id=i.company_id and c.operating_org='roel')) as permitted
        from woodright_invoice i where i.source_type='order' and i.source_id=?
        and i.deleted_at is null and i.status='registered' limit 2`, [id]);
      const bill = rows[0];
      if (invoice && bill?.id !== invoice) denied();
      const order = orders.rows[0];
      const companiesOnRecord = [order.company_id, order.linked_company, bill?.company_id]
        .filter(x => x != null);
      if (new Set(companiesOnRecord).size > 1) denied();
      if (rows.length > 1 || (bill && (!bill.permitted || bill.currency !== "RUB" ||
        Number(bill.total_minor) !== sale.total))) denied();
      return {
        id, recordVersion: orders.rows[0].version, version: sale.version, hash: sale.sourceHash,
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
    });
    res.json(current);
  } catch (error) {
    deskFailure(res, error);
  }
}
