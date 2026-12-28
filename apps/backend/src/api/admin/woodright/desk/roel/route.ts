import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { deskContext, deskFailure } from "../../../../../lib/woodright-desk/http";
import { identifier } from "../../../../../lib/woodright-desk/commands";
import { denied } from "../../../../../lib/woodright-desk/operating-scope";
import { roelOrder } from "../../../../../lib/woodright-desk/roel-order";
import { background, serverReader } from "../../../../../lib/woodright-desk/roel-source";
import { badges, savedReport } from "../../../../../lib/woodright-desk/roel-sync";

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  try {
    const { sql, access } = await deskContext(req);
    if (!access.enabled || access.role !== "god") denied();
    const batch = req.query.batch;
    if (batch !== undefined && (Object.keys(req.query).length !== 1 || typeof batch !== "string" ||
        !/^[a-zA-Z0-9_-]{1,160}:[1-9]\d{0,9}(,[a-zA-Z0-9_-]{1,160}:[1-9]\d{0,9}){0,19}$/.test(batch))) denied();
    const enabled = background() && process.env.ROEL_LIVE_READ === "1";
    const reader = enabled ? await serverReader() : null;
    const current = await sql.transaction(async (db) => {
      await db.raw("set transaction isolation level repeatable read, read only");
      if (reader && (await db.raw("select current_database()='woodright_public_production' as ok")).rows[0]?.ok !== true) denied();
      if (typeof batch === "string") return reader ? badges(db,batch,reader) : { enabled:false, rows:[] };
      const invoice = req.query.invoice === undefined ? null : identifier(req.query.invoice);
      const s = await roelOrder(db,identifier(req.query.id),invoice);
      return reader ? { ...s, background:await savedReport(db,s,reader) } : s;
    });
    res.json(current);
  } catch (error) {
    deskFailure(res, error);
  }
}
