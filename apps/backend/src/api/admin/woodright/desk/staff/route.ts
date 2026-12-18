import { parseStaffAccess } from "../../../../../lib/woodright-desk/staff-access";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import {
  deskContext,
  deskFailure,
  page,
} from "../../../../../lib/woodright-desk/http";
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const { sql, actorId, access } = await deskContext(req),
      { limit, offset } = page(req.query);
    if (access.role !== "god") {
      const rows = (await sql.raw('select id,first_name,last_name,metadata from "user" where deleted_at is null order by id')).rows;
      const visible = rows.flatMap(u=>{
        let other;
        try { other = parseStaffAccess(u); } catch { return []; }
        const self = u.id===actorId;
        const worker = other.role==="production" && ["director","seller"].includes(access.role);
        const organizations = (other.organizations || []).filter(o=>self || worker || access.organizations?.includes(o));
        if (!self && (access.role==="production" || !access.organizations?.length || !organizations.length)) return [];
        return [{id:u.id,first_name:u.first_name,last_name:u.last_name,
          access:{enabled:true,role:other.role,organizations}}];
      });
      res.setHeader("Cache-Control","private, no-store");
      res.json({staff:visible.slice(offset,offset+limit),count:visible.length,actor_id:actorId,limit,offset});
      return;
    }
    const row = (
      await sql.raw(
        `select (select count(*)::int from "user" where deleted_at is null) as count,
      coalesce((select jsonb_agg(u order by u.email,u.id) from (select id,email,first_name,last_name,metadata from "user" where deleted_at is null order by email,id limit ? offset ?) u),'[]'::jsonb) as staff`,
        [limit, offset],
      )
    ).rows[0];
    res.setHeader("Cache-Control", "private, no-store");
    res.json({
      ...row,
      staff: row.staff.map((u: any) => ({
        id: u.id,
        email: u.email,
        first_name: u.first_name,
        last_name: u.last_name,
        access: u.metadata?.woodright_access ?? null,
      })),
      actor_id: actorId,
      limit,
      offset,
    });
  } catch (e) {
    deskFailure(res, e);
  }
}
