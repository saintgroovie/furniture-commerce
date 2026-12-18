import { classifiedOrder } from "../../../../../lib/woodright-desk/operating-scope";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import {
  deskContext,
  deskFailure,
  page,
} from "../../../../../lib/woodright-desk/http";
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const { sql, access } = await deskContext(req),
      { limit, offset } = page(req.query);
    const where = access.role === "god" ? "" : access.role === "production" ? "where false"
      : "where entity_type='order' and entity_id in (select o.id "+classifiedOrder+")";
    const scopes = access.organizations || [];
    const bindings = where.includes("?") ? [scopes,scopes,limit,offset] : [limit,offset];
    const row = (
      await sql.raw(
        `select (select count(*)::int from woodright_desk_record ${where}) as count,
      coalesce((select jsonb_agg(r order by r.entity_type,r.entity_id) from (select * from woodright_desk_record ${where} order by entity_type,entity_id limit ? offset ?) r),'[]'::jsonb) as records`,
        bindings,
      )
    ).rows[0];
    res.setHeader("Cache-Control", "private, no-store");
    res.json({ ...row, limit, offset });
  } catch (e) {
    deskFailure(res, e);
  }
}
