import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { deskContext, deskFailure } from "../../../../../lib/woodright-desk/http";
import { readStaffPlan, writeStaffPlan } from "../../../../../lib/woodright-desk/staff-plan";

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const { sql, access } = await deskContext(req);
    res.setHeader("Cache-Control", "private, no-store");
    res.json(await readStaffPlan(sql, access, req.query.id));
  } catch (error) {
    deskFailure(res, error);
  }
}
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    const { sql, access } = await deskContext(req);
    res.setHeader("Cache-Control", "private, no-store");
    res.json(await writeStaffPlan(sql, access, req.body));
  } catch (error) {
    deskFailure(res, error);
  }
}
