import { NextResponse } from "next/server";
import { staff, sameOrigin, verifiedBackend, upstream, NO_STORE, LiveError } from "@/server/live.mjs";
import { readJsonBounded } from "@/server/request-policy.mjs";

export const dynamic = "force-dynamic";
const endpoint = "/admin/woodright/desk/staff-plan";
async function handle(request: Request, write: boolean) {
  try {
    if (write) sameOrigin(request);
    const session = await staff();
    await verifiedBackend();
    const access = await upstream("/admin/woodright/desk/access", { session });
    if (access.role !== "god" || (write && process.env.WOODRIGHT_LIVE_WRITES !== "1"))
      throw new LiveError(403, "Изменение планов недоступно");
    let result;
    if (write) {
      const body = await readJsonBounded(request, 4096);
      result = await upstream(endpoint, { session, method: "POST", body });
    } else {
      const ids = new URL(request.url).searchParams.getAll("id");
      if (ids.length !== 1 || !/^[A-Za-z0-9_-]{1,160}$/.test(ids[0]))
        throw new LiveError(400, "Выберите профиль");
      result = await upstream(endpoint + "?id=" + encodeURIComponent(ids[0]), { session });
    }
    return NextResponse.json(result, { headers: NO_STORE });
  } catch (e) {
    return NextResponse.json(
      { message: e instanceof LiveError ? e.message : "План сейчас недоступен" },
      { status: e instanceof LiveError ? e.status : 503, headers: NO_STORE },
    );
  }
}
export function GET(request: Request) { return handle(request, false); }
export function POST(request: Request) { return handle(request, true); }
