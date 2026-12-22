import { audit, DeskError, identifier, operation, type Sql } from "./commands";
import { parseStaffAccess, type StaffAccess } from "./staff-access";
import { plannedScope, type PlannedScope } from "./staff-plan-policy";

function invalid(): never {
  throw new DeskError(400, "INVALID_PLAN", "Проверьте поля плана");
}
function conflict(): never {
  throw new DeskError(409, "STALE_PLAN", "Профиль или план изменён. Обновите справочник");
}
function version(v: unknown, min: number) {
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < min) return invalid();
  return v;
}
function owner(access: StaffAccess) {
  if (access.role !== "god" || !access.enabled)
    throw new DeskError(403, "ROLE_FORBIDDEN", "План доступен только полному администратору");
}

// These are proposed actions only. Never merge into metadata.woodright_access.
function snapshot(scope: PlannedScope) {
  const proposed = {
    seller: ["showroom.receive_goods", "customer_order.receive", "customer_order.create",
      "cash.record_received", "draft_invoice.line_discount_percent", "draft_invoice.line_discount_rub",
      "draft_invoice.total_discount_percent", "draft_invoice.total_discount_rub"],
    logistics: ["work.dispatch", "work.track_stages", "shipping.coordinate"],
    production: ["assigned_job.work"],
    director: ["own_company.direct"],
    accountant: ["own_company.accounting"],
  };
  return { ...scope, format: 1, proposed: proposed[scope.role] };
}

async function locked<T>(
  sql: Sql, access: StaffAccess, id: string,
  work: (trx: Sql, profile: Record<string, any>, row: Record<string, any> | undefined) => Promise<T>,
) {
  owner(access);
  return sql.transaction(async trx => {
    await trx.raw("select pg_advisory_xact_lock(hashtext('woodright-staff-access'))");
    const actor = (await trx.raw(
      'select id, metadata from "user" where id=? and deleted_at is null for share',
      [access.actorId],
    )).rows[0];
    // Reauthorize before reading a previous operation result as well as before saving.
    owner(parseStaffAccess(actor));
    const profile = (await trx.raw(
      "select version,organization,status from woodright_staff_profile where id=? for update", [id],
    )).rows[0];
    if (!profile || profile.status !== "active")
      throw new DeskError(404, "PROFILE_REQUIRED", "Выберите действующий профиль");
    const row = (await trx.raw(
      "select version,profile_version,plan from woodright_staff_plan where profile_id=? for update", [id],
    )).rows[0];
    return work(trx, profile, row);
  });
}

export function readStaffPlan(sql: Sql, access: StaffAccess, rawId: unknown) {
  return locked(sql, access, identifier(rawId), async (_trx, profile, row) => {
    const stale = !!row?.plan && row.profile_version !== profile.version;
    return {
      version: row?.version ?? 0, profileVersion: profile.version, stale,
      // A changed employer or newly linked login never inherits a prior plan.
      previousPlan: stale ? {
        role: row?.plan.role, organizations: row?.plan.organizations,
      } : null,
      plan: !stale && row?.plan ? {
        ...plannedScope({role: row.plan.role, organizations: row.plan.organizations}, profile.organization),
        proposed: row.plan.proposed,
      } : null,
    };
  });
}

export function writeStaffPlan(sql: Sql, access: StaffAccess, raw: unknown) {
  owner(access);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return invalid();
  const body = raw as Record<string, unknown>;
  const keys = ["id", "key", "intent", "expectedVersion", "profileVersion", "plan"];
  if (Object.keys(body).length !== keys.length || !keys.every(k => Object.hasOwn(body, k))) return invalid();
  const id = identifier(body.id);
  const expectedVersion = version(body.expectedVersion, 0);
  const profileVersion = version(body.profileVersion, 1);
  const intent = body.intent;
  if (intent !== "plan.save" && intent !== "plan.clear") return invalid();
  if (intent === "plan.clear" && body.plan !== null) return invalid();
  return locked(sql, access, id, async (trx, profile, row) => {
    if (profile.version !== profileVersion) return conflict();
    const plan = intent === "plan.clear" ? null : snapshot(plannedScope(body.plan, profile.organization));
    return operation(trx, access.actorId, body.key, {
      type: intent, id, profileVersion, expectedVersion, plan,
    }, async tx => {
      if ((row?.version ?? 0) !== expectedVersion) return conflict();
      if (plan === null && !row?.plan) return invalid();
      // Keep a versioned tombstone so a stale first write cannot resurrect a cleared plan.
      const data = plan === null ? null : JSON.stringify(plan);
      const result = row
        ? await tx.raw(`update woodright_staff_plan set plan=?::jsonb,profile_version=?,
            version=version+1,updated_at=now() where profile_id=? and version=? returning version`,
          [data, profileVersion, id, expectedVersion])
        : await tx.raw(`insert into woodright_staff_plan(profile_id,profile_version,version,plan)
            values(?,?,1,?::jsonb) on conflict do nothing returning version`, [id, profileVersion, data]);
      const saved = result.rows[0];
      if (!saved) return conflict();
      await audit(tx, access.actorId, "staff_profile", id, intent, { version: saved.version, profileVersion });
      return { version: saved.version };
    });
  });
}
