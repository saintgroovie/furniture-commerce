import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import {
  deskContext,
  deskFailure,
  page,
} from "../../../../../lib/woodright-desk/http";
import {
  listStaffProfiles,
  saveStaffProfile,
} from "../../../../../lib/woodright-desk/staff-directory";
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const { sql, access } = await deskContext(req);
    const { limit, offset } = page(req.query);
    res.setHeader("Cache-Control", "private, no-store");
    res.json(await listStaffProfiles(sql, access, limit, offset));
  } catch (e) {
    deskFailure(res, e);
  }
}
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    const { sql, access } = await deskContext(req);
    const result = await saveStaffProfile(sql, access, req.body);
    res.setHeader("Cache-Control", "private, no-store");
    res.json({ ok: true, result });
  } catch (e) {
    deskFailure(res, e);
  }
}
