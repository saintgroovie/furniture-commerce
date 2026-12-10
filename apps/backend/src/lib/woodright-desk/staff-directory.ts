import { randomUUID } from "node:crypto";
import { DeskError, identifier, operation, audit, type Sql } from "./commands";
import { parseStaffAccess, type StaffAccess } from "./staff-access";

export const STAFF_ORGANIZATIONS = {
  roel: "Роэл",
  cluster: "Кластер",
} as const;
export function directoryPermission(role: string, write = false) {
  if (write ? role !== "god" : !["god", "director"].includes(role))
    throw new DeskError(
      403,
      "ROLE_FORBIDDEN",
      write
        ? "Профили сотрудников изменяет полный администратор"
        : "Справочник сотрудников доступен руководству",
    );
}
function value(raw: unknown, max: number, required = false) {
  if (
    typeof raw !== "string" ||
    raw.length > max ||
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(raw) ||
    (required && !raw.trim())
  )
    throw new DeskError(
      400,
      "INVALID_STAFF_PROFILE",
      "Проверьте поля профиля сотрудника",
    );
  return raw.trim();
}
// Only bare mailboxes; URI/header syntax and encoded recipient separators are rejected.
function bareMailbox(email: string) {
  return /^[a-z0-9_+-]+(?:\.[a-z0-9_+-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(
    email,
  );
}
export function staffProfileInput(raw: unknown) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new DeskError(
      400,
      "INVALID_STAFF_PROFILE",
      "Заполните профиль сотрудника",
    );
  const p = raw as Record<string, unknown>;
  const allowed = [
    "name",
    "email",
    "emailVerified",
    "additionalEmails",
    "organization",
    "position",
    "status",
    "userId",
  ];
  if (Object.keys(p).some((k) => !allowed.includes(k)))
    throw new DeskError(
      400,
      "INVALID_STAFF_PROFILE",
      "Профиль не изменяет пароль или права входа",
    );
  const email = value(p.email ?? "", 254).toLowerCase();
  if (email && !bareMailbox(email))
    throw new DeskError(400, "INVALID_EMAIL", "Проверьте контактную почту");
  if (typeof p.emailVerified !== "boolean" || (!email && p.emailVerified))
    throw new DeskError(
      400,
      "INVALID_EMAIL_STATE",
      "Подтверждённая почта не может быть пустой",
    );
  const extra = p.additionalEmails ?? [];
  if (!Array.isArray(extra) || extra.length > 8)
    throw new DeskError(
      400,
      "INVALID_EMAIL",
      "Дополнительных адресов должно быть не больше восьми",
    );
  const additionalEmails = extra.map((e) => value(e, 254).toLowerCase());
  if (
    additionalEmails.some((e) => !bareMailbox(e)) ||
    new Set([email, ...additionalEmails].filter(Boolean)).size !==
      [email, ...additionalEmails].filter(Boolean).length
  )
    throw new DeskError(
      400,
      "INVALID_EMAIL",
      "Проверьте дополнительные адреса: повторы и пустые значения не нужны",
    );
  const organization =
    p.organization === "" || p.organization === null ? null : p.organization;
  if (
    organization !== null &&
    !Object.hasOwn(STAFF_ORGANIZATIONS, String(organization))
  )
    throw new DeskError(
      400,
      "INVALID_ORGANIZATION",
      "Выберите организацию сотрудника",
    );
  if (!["active", "archived"].includes(String(p.status)))
    throw new DeskError(400, "INVALID_STATUS", "Выберите состояние профиля");
  return {
    name: value(p.name, 200, true),
    email,
    emailVerified: p.emailVerified,
    additionalEmails,
    organization: organization as keyof typeof STAFF_ORGANIZATIONS | null,
    position: value(p.position, 200, true),
    status: p.status as "active" | "archived",
    userId: p.userId == null || p.userId === "" ? null : identifier(p.userId),
  };
}
export async function requireDirectory(sql: Sql) {
  if (
    !(
      await sql.raw(
        "select to_regclass('public.woodright_staff_profile') as directory",
      )
    ).rows[0]?.directory
  )
    throw new DeskError(
      503,
      "STAFF_DIRECTORY_REQUIRED",
      "Справочник сотрудников ещё не установлен",
    );
}
export async function listStaffProfiles(
  sql: Sql,
  access: StaffAccess,
  limit: number,
  offset: number,
) {
  directoryPermission(access.role);
  await requireDirectory(sql);
  return (
    await sql.raw(
      `select
    (select count(*)::int from woodright_staff_profile) as count,
    coalesce((select jsonb_agg(p order by p.organization, p.name, p.id) from (
      select p.*, u.email as login_email, u.metadata->'woodright_access' as access
      from woodright_staff_profile p left join "user" u on u.id=p.user_id and u.deleted_at is null
      order by p.organization, p.name, p.id limit ? offset ?
    ) p), '[]'::jsonb) as profiles`,
      [limit, offset],
    )
  ).rows[0];
}
export async function saveStaffProfile(
  sql: Sql,
  access: StaffAccess,
  raw: any,
) {
  directoryPermission(access.role, true);
  if (
    !raw ||
    typeof raw !== "object" ||
    !["profile.create", "profile.update"].includes(raw.intent)
  )
    throw new DeskError(
      400,
      "INVALID_PROFILE_COMMAND",
      "Выберите действие с профилем",
    );
  const profile = staffProfileInput(raw.profile);
  const create = raw.intent === "profile.create";
  const id = create ? `wsp_${randomUUID()}` : identifier(raw.id);
  if (
    !Number.isSafeInteger(raw.expectedVersion) ||
    (create ? raw.expectedVersion !== 0 : raw.expectedVersion < 1)
  )
    throw new DeskError(
      428,
      "VERSION_REQUIRED",
      "Обновите профиль перед сохранением",
    );
  await requireDirectory(sql);
  try {
    return await operation(
      sql,
      access.actorId,
      raw.key,
      {
        type: raw.intent,
        ...(create ? {} : { id }),
        profile,
        expectedVersion: raw.expectedVersion,
      },
      async (trx) => {
        // Same lock as access updates: revocation and directory writes cannot race.
        await trx.raw(
          "select pg_advisory_xact_lock(hashtext('woodright-staff-access'))",
        );
        const actor = (
          await trx.raw(
            'select id, metadata from "user" where id=? and deleted_at is null for share',
            [access.actorId],
          )
        ).rows[0];
        directoryPermission(parseStaffAccess(actor).role, true);
        const old = create
          ? null
          : (
              await trx.raw(
                "select * from woodright_staff_profile where id=? for update",
                [id],
              )
            ).rows[0];
        if (!create && !old)
          throw new DeskError(404, "NOT_FOUND", "Профиль сотрудника не найден");
        if ((old?.version ?? 0) !== raw.expectedVersion)
          throw new DeskError(
            409,
            "STALE_VERSION",
            "Профиль уже изменён. Обновите список и сверяйте правки",
          );
        if (profile.userId) {
          const user = (
            await trx.raw(
              'select id, metadata from "user" where id=? and deleted_at is null for share',
              [profile.userId],
            )
          ).rows[0];
          if (!user)
            throw new DeskError(
              400,
              "STAFF_ACCOUNT_NOT_FOUND",
              "Выбранный вход сотрудника больше не существует",
            );
          if (profile.status === "archived") {
            let active = false;
            try {
              parseStaffAccess(user);
              active = true;
            } catch {}
            if (active)
              throw new DeskError(
                409,
                "CLOSE_ACCESS_FIRST",
                "Сначала закройте доступ сотрудника, затем архивируйте профиль",
              );
          }
        }
        const args = [
          profile.name,
          profile.email,
          profile.emailVerified,
          profile.organization,
          profile.position,
          profile.status,
          profile.userId,
          JSON.stringify(profile.additionalEmails),
        ];
        const saved = create
          ? (
              await trx.raw(
                `insert into woodright_staff_profile (id,name,email,email_verified,organization,position,status,user_id,additional_emails)
              values (?,?,?,?,?,?,?,?,?::jsonb) returning *`,
                [id, ...args],
              )
            ).rows[0]
          : (
              await trx.raw(
                `update woodright_staff_profile set name=?,email=?,email_verified=?,organization=?,position=?,status=?,user_id=?,additional_emails=?::jsonb,
              version=version+1,updated_at=now() where id=? returning *`,
                [...args, id],
              )
            ).rows[0];
        await audit(
          trx,
          access.actorId,
          "staff_profile",
          id,
          create ? "staff.profile_created" : "staff.profile_updated",
          { version: saved.version },
        );
        return { profile: saved };
      },
    );
  } catch (e: any) {
    if (e?.code === "23505")
      throw new DeskError(
        409,
        "STAFF_ACCOUNT_ALREADY_LINKED",
        "Этот вход уже связан с другим профилем. Обновите справочник",
      );
    throw e;
  }
}
