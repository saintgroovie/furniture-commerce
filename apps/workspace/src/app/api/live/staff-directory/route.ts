import { NextResponse } from "next/server";
import {
  staff,
  sameOrigin,
  verifiedBackend,
  upstream,
  readPaged,
  NO_STORE,
  LiveError,
} from "@/server/live.mjs";
import { readJsonBounded } from "@/server/request-policy.mjs";
export const dynamic = "force-dynamic";
async function context(write = false) {
  const session = await staff();
  await verifiedBackend();
  const access = await upstream("/admin/woodright/desk/access", { session });
  if (
    write ? access.role !== "god" : !["god", "director"].includes(access.role)
  )
    throw new LiveError(403, "Недостаточно прав для справочника сотрудников");
  if (write && process.env.WOODRIGHT_LIVE_WRITES !== "1")
    throw new LiveError(403, "Редактирование ещё не включено");
  return { session, role: access.role };
}
function failure(e: unknown) {
  return NextResponse.json(
    {
      message:
        e instanceof LiveError
          ? e.message
          : "Справочник сотрудников недоступен",
    },
    { status: e instanceof LiveError ? e.status : 503, headers: NO_STORE },
  );
}
export async function GET() {
  try {
    const { session, role } = await context();
    const result = await readPaged(
      "/admin/woodright/desk/staff-directory",
      "profiles",
      session,
    );
    return NextResponse.json(
      {
        ...result,
        canEdit: role === "god" && process.env.WOODRIGHT_LIVE_WRITES === "1",
      },
      { headers: NO_STORE },
    );
  } catch (e) {
    return failure(e);
  }
}
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const { session } = await context(true);
    const body = await readJsonBounded(request, 8192);
    return NextResponse.json(
      await upstream("/admin/woodright/desk/staff-directory", {
        session,
        method: "POST",
        body,
      }),
      { headers: NO_STORE },
    );
  } catch (e) {
    return failure(e);
  }
}
