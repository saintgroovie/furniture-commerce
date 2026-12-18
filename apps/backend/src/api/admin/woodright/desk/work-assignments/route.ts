import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { deskContext, deskFailure } from "../../../../../lib/woodright-desk/http";
import { denied } from "../../../../../lib/woodright-desk/operating-scope";

export async function GET(req: MedusaRequest,res: MedusaResponse) {
  try {
    const {sql,access} = await deskContext(req);
    if (!["director","god"].includes(access.role)) denied();
    const {rows} = await sql.raw(`
      select j.order_id,j.version,j.worker_id,j.receiver,o.display_id from woodright_work_job j
        join "order" o on o.id=j.order_id and o.deleted_at is null
        where j.receiver=any(?::text[]) order by j.created_at desc,j.order_id`,
      [access.role==="god"?["roel","cluster"]:access.organizations || []]);
    res.setHeader("Cache-Control","private, no-store");
    res.json({jobs:rows});
  } catch(error) { deskFailure(res,error); }
}
