import { DeskError, identifier, type Sql } from "./commands";
import type { StaffAccess } from "./staff-access";

export const companies = { roel: "ООО «РОЭЛ Техник»", cluster: "Кластер" } as const;
export type Company = keyof typeof companies;
export function company(value: unknown): value is Company {
  return typeof value === "string" && Object.hasOwn(companies, value);
}
export function grants(value: unknown): Company[] {
  if (!Array.isArray(value) || !value.every(company) || new Set(value).size !== value.length) return [];
  return [...value];
}
export function permits(a: StaffAccess, org: unknown) {
  return a.enabled && (a.role === "god" || (company(org) && a.organizations?.includes(org) === true));
}
export function denied(): never {
  throw new DeskError(403,"SCOPE_REQUIRED","Запись недоступна");
}
export function stale(): never {
  throw new DeskError(409,"STALE_ASSIGNMENT","Назначение изменилось. Обновите карточку");
}
export async function sourceRecord(sql: Sql, a: StaffAccess, type: string, id: string) {
  if (!a.enabled || a.role === "production") denied();
  const [r] = (await sql.raw(
    "select * from woodright_desk_record where entity_type=? and entity_id=? for share",
    [type,identifier(id)])).rows;
  if (!permits(a,r?.operating_org)) denied();
  if (a.role !== "god" && type === "order" &&
      !(await sql.raw("select 1 "+classifiedOrder+" and o.id=?",
        [a.organizations || [],id])).rows.length) denied();
  return r;
}
export async function assignedJob(sql: Sql, a: StaffAccess, orderId: string) {
  if (!a.enabled || a.role !== "production") denied();
  const [job] = (await sql.raw(
    "select version from woodright_work_job where order_id=? and worker_id=? and receiver=any(?::text[]) for share",
    [identifier(orderId),a.actorId,a.organizations || []])).rows;
  if (!job) denied();
  return job;
}

// An order linked to unclassified or foreign data is not a way into that data.
export const classifiedOrder = `
  from "order" o join woodright_desk_record r on r.entity_type='order' and r.entity_id=o.id
  where o.deleted_at is null and r.operating_org=any(?::text[])
  and not exists (
    select 1 from (values ('request',o.metadata->'woodright_os'->>'request_id'),
                         ('person',o.metadata->'woodright_os'->>'person_id'),
                         ('company',r.company_id),('company',o.metadata->'woodright_os'->>'company_id')) x(kind,id)
    where x.id is not null and not exists (
      select 1 from woodright_desk_record rel where rel.entity_type=x.kind and rel.entity_id=x.id
      and rel.operating_org=r.operating_org))`;
