import { salesInstalled } from "../../../../../lib/woodright-desk/sales";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import {
  deskContext,
  deskFailure,
} from "../../../../../lib/woodright-desk/http";
import { PrivateFileStore } from "../../../../../lib/woodright-desk/private-files";
import { teamInstalled } from "../../../../../lib/woodright-desk/team";
import { roleCapabilities } from "../../../../../lib/woodright-desk/staff-access";
import { invoicesInstalled } from "../../../../../lib/woodright-desk/invoices";
import { revisionsInstalled } from "../../../../../lib/woodright-desk/order-revisions";
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const { sql, access } = await deskContext(req);
    const team = await teamInstalled(sql);
    const invoices = team && (await invoicesInstalled(sql));
    let attachments = false;
    if (process.env.WOODRIGHT_PRIVATE_FILES_ROOT) {
      await new PrivateFileStore(
        process.env.WOODRIGHT_PRIVATE_FILES_ROOT,
      ).directory();
      attachments = true;
    }
    res.setHeader("Cache-Control", "private, no-store");
    res.json({
      contract: "woodright-desk-v1",
      actor_id: access.actorId,
      maxAttachmentBytes: 8 * 1024 * 1024,
      ...roleCapabilities(access.role),
      sales: team && (await salesInstalled(sql)),
      orderCreate: team && roleCapabilities(access.role).orderCreate,
      orderRevisions: invoices && roleCapabilities(access.role).orderCreate && (await revisionsInstalled(sql)),
      companies: team && roleCapabilities(access.role).companies,
      assignments: team && roleCapabilities(access.role).assignments,
      invoiceRead: invoices && roleCapabilities(access.role).invoiceRead,
      invoiceDraft: invoices && roleCapabilities(access.role).invoiceDraft,
      invoiceRegister:
        invoices && roleCapabilities(access.role).invoiceRegister,
      fileVisibility: invoices,
      attachments,
      ...(access.role === "god" ? {} : {
        crmCreate:false, personUpdate:false, requestUpdate:false, orderCreate:false,
        companies:false, reminders:false, attachments:false, history:false, invoiceRead:false,
        invoiceDraft:false, invoiceRegister:false, fileVisibility:false,
        access:{...roleCapabilities(access.role).access, pages:["today","orders","profile"]},
      }),
    });
  } catch (e) {
    deskFailure(res, e);
  }
}
