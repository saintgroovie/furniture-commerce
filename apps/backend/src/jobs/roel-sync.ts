import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import type { Sql } from "../lib/woodright-desk/commands";
import { background, serverReader } from "../lib/woodright-desk/roel-source";
import { syncRoel } from "../lib/woodright-desk/roel-sync";

export default async function roelSync(container: MedusaContainer) {
  if (!background() || process.env.ROEL_LIVE_READ !== "1") return;
  try {
    await serverReader();
    const db = container.resolve(ContainerRegistrationKeys.PG_CONNECTION) as Sql;
    const check = await db.raw("select current_database()='woodright_public_production' as ok");
    if (check.rows[0]?.ok !== true) throw new Error();
    await syncRoel(db);
  } catch {
    // No DB driver errors, URLs, financial documents or secrets in workflow history.
    throw new Error("ROEL_BACKGROUND_UNAVAILABLE");
  }
}
export const config = { name: "woodright-roel-sync", schedule: "* * * * *" };
