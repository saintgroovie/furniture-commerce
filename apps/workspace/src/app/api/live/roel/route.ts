import { NextResponse } from "next/server";
import { staff, verifiedBackend, upstream, NO_STORE, LiveError } from "@/server/live.mjs";
import { preview } from "@/server/roel.mjs";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    if (request.headers.get("x-woodright-view") !== "roel" ||
        (request.headers.has("sec-fetch-site") && request.headers.get("sec-fetch-site") !== "same-origin"))
      throw new LiveError(403, "Недоступно");
    const session = await staff();
    await verifiedBackend();
    const access = await upstream("/admin/woodright/desk/access", { session });
    if (access.role !== "god" || access.enabled !== true) throw new LiveError(403, "Недоступно");
    const q = new URL(request.url).searchParams;
    const id = q.get("id") || "";
    if (!/^[A-Za-z0-9_-]{1,160}$/.test(id) || Array.from(q.keys()).some(k =>
        !["id","version","hash","invoice","revision"].includes(k) || q.getAll(k).length !== 1))
      throw new LiveError(400, "Запрос отклонён");
    const invoice = q.get("invoice");
    const saleQuery = q.has("hash") || q.has("version");
    if ((invoice === null && (!saleQuery || q.has("revision"))) ||
        (invoice !== null && (!/^[A-Za-z0-9_-]{1,160}$/.test(invoice) || !q.has("revision"))))
      throw new LiveError(400, "Запрос отклонён");
    const path = "/admin/woodright/desk/roel?id=" + encodeURIComponent(id) +
      (invoice ? "&invoice=" + encodeURIComponent(invoice) : "");
    const read = () => upstream(path, { session });
    const s = await read();
    if (s.id !== id || !s.hash ||
        (saleQuery && (s.hash !== q.get("hash") || String(s.version) !== q.get("version"))) ||
        ((q.has("invoice") || q.has("revision")) && (!s.invoice || s.invoice.id !== q.get("invoice")
        || String(s.invoice.version) !== q.get("revision"))))
      throw new LiveError(409, "Обновите карточку");
    const result = await preview(s, process.env, fetch, request.signal);
    if (request.signal.aborted || JSON.stringify(await read()) !== JSON.stringify(s))
      throw new LiveError(409, "Обновите карточку");
    return NextResponse.json(result, { headers: NO_STORE });
  } catch (e) {
    const status = e instanceof LiveError && [400,401,403,409].includes(e.status) ? e.status : 503;
    return NextResponse.json({ message: "Сверка недоступна. Обновите карточку и проверьте организацию и привязку счёта." },
      { status, headers: NO_STORE });
  }
}
