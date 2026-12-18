import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { deskContext, deskFailure } from "../../../../../lib/woodright-desk/http";
import { denied } from "../../../../../lib/woodright-desk/operating-scope";
import { workload } from "../../../../../lib/woodright-desk/work-job";

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const { sql, access } = await deskContext(req);
    if (access.role !== "production") denied();
    const orders = await workload(sql,access);
    res.setHeader("Cache-Control","private, no-store");
    res.json({
      orders:{orders,count:orders.length}, requests:{bespoke_requests:[],count:0},
      processes:{order_processes:[],count:0}, companies:{companies:[],count:0},
    });
  } catch (error) { deskFailure(res,error); }
}
