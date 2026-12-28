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
    const hosted = process.env.WOODRIGHT_WORKSPACE_RUNTIME === "hosted" &&
      process.env.WOODRIGHT_WORKSPACE_ORIGIN === "https://os.woodright.ru" &&
      !Object.keys(process.env).some(k => k.startsWith("ROEL_TEST_"));
    const batch = q.get("batch");
    if (batch !== null) {
      if (!hosted || Array.from(q.keys()).length !== 1 ||
          !/^[a-zA-Z0-9_-]{1,160}:[1-9]\d{0,9}(,[a-zA-Z0-9_-]{1,160}:[1-9]\d{0,9}){0,19}$/.test(batch))
        throw new LiveError(400, "Запрос отклонён");
      const list = await upstream("/admin/woodright/desk/roel?batch=" + encodeURIComponent(batch), { session });
      return NextResponse.json(list,{headers:NO_STORE});
    }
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
    // A hosted GET never falls through to a second 1C request, even on a mixed-version rollout.
    const local = process.env.WOODRIGHT_WORKSPACE_RUNTIME === "local-private";
    const base = await preview(s, local && !s.background ? process.env : { NODE_ENV: process.env.NODE_ENV }, fetch, request.signal);
    if (s.background && !hosted) throw new LiveError(403, "Недоступно");
    const result = s.background ? { ...base, ...s.background, background:true } : base;
    if (request.signal.aborted || JSON.stringify(await read()) !== JSON.stringify(s))
      throw new LiveError(409, "Обновите карточку");
    return NextResponse.json(result, { headers: NO_STORE });
  } catch (e) {
    const status = e instanceof LiveError && [400,401,403,409].includes(e.status) ? e.status : 503;
    return NextResponse.json({ message: "Сверка недоступна. Обновите карточку и проверьте организацию и привязку счёта." },
      { status, headers: NO_STORE });
  }
}
