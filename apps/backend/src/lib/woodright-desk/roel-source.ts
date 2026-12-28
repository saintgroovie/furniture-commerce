import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { roelOrder } from "./roel-order";

export type Order = Awaited<ReturnType<typeof roelOrder>>;
export type Reader = {
  key: (s: Order) => string | null;
  read: (s: Order, signal: AbortSignal) => Promise<Record<string, unknown> | null>;
};
export const background = () => process.env.ROEL_BACKGROUND === "1";

// The backend image packages scripts/ separately from the Next application.
// Actual server credentials never go into the OS ledger or the workflow output.
export async function serverReader(env: NodeJS.ProcessEnv = process.env, transport = fetch): Promise<Reader> {
  const invalid = () => { throw new Error("ROEL_CONFIG"); };
  if (env.WOODRIGHT_RUNTIME_ROLE !== "public_production" ||
      env.WOODRIGHT_DATABASE_IDENTITY_ALIAS !== "public_production_db" ||
      env.WOODRIGHT_WORKSPACE_RUNTIME !== "hosted" || env.ROEL_BACKGROUND !== "1" ||
      env.WOODRIGHT_DESK_FEATURES !== "1" || env.WOODRIGHT_OS_SALES !== "1") return invalid();
  const engine = await import("../../../scripts/roel-engine.mjs");
  const cfg = engine.source(env);
  if (!cfg?.live || !cfg.user || !cfg.pass) return invalid();
  // For large registries use a server-mounted secret, never a request-supplied path.
  const file = env.ROEL_LIVE_BINDINGS_FILE;
  if (file && (cfg.registry || file !== "/run/secrets/roel-bindings.json")) return invalid();
  const rows = JSON.parse(file ? await readFile(file, "utf8") : cfg.registry);
  if (!Array.isArray(rows) || !rows.length) return invalid();
  const byId = new Map<string,string>(), orders = new Set(), bills = new Set();
  for (const b of rows) {
    if (typeof b?.bill !== "string" || typeof b.invoice !== "string" || typeof b.order !== "string" ||
        typeof b.org !== "string" || typeof b.rub !== "string" || b.base !== cfg.base ||
        b.org !== rows[0].org || b.rub !== rows[0].rub || b.copy !== "roel-live" ||
        byId.has(b.invoice) || orders.has(b.order) || bills.has(b.bill.toLowerCase())) return invalid();
    byId.set(b.invoice, JSON.stringify([b]));
    orders.add(b.order);
    bills.add(b.bill.toLowerCase());
  }
  // Single-pair engine calls after global uniqueness and scope validation; no first-page cap.
  const pair = (s: Order) => {
    if (!s.approved || s.mode !== "prepare" || !s.invoice) return null;
    const registry = byId.get(s.invoice.id);
    if (!registry) return null;
    try {
      engine.binding(s, { ...cfg, registry });
      return registry;
    } catch { return null; }
  };
  return {
    key(s) {
      const match = pair(s);
      return match && createHash("sha256").update(JSON.stringify([s, match])).digest("hex");
    },
    async read(s, signal) {
      const match = pair(s);
      if (!match) return null;
      const result = await engine.preview(s, { ...env, ROEL_LIVE_BINDINGS: match }, transport, signal);
      return result.state === "snapshot" && result.source === "roel-live" ? result.report ?? null : null;
    }
  };
}
