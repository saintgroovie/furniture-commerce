import { audit, DeskError, entity, identifier, operation, requireEntity, type Sql } from "./commands";
import { company, denied, stale, type Company } from "./operating-scope";
import { parseStaffAccess, type StaffAccess } from "./staff-access";

function conflict(message:string):never {
  throw new DeskError(409,"SCOPE_CONFLICT",message);
}

// The command route locks and revalidates the actor before operation replay.
// Classification is a separate, one-way decision. Never rewrite a seller, a CRM link or a job.
export async function classifyRecord(sql:Sql, actor:StaffAccess, c:any) {
  if (!actor.enabled || actor.role !== "god") denied();
  const type=entity(c.entityType), id=identifier(c.id);
  if (type==="invoice" || !company(c.organization) ||
      !Number.isSafeInteger(c.expectedVersion) || c.expectedVersion < 0 ||
      Object.keys(c).some(k=>!["type","id","entityType","organization","expectedVersion","key"].includes(k)))
    throw new DeskError(400,"INVALID_SCOPE","Выберите организацию и обновите карточку");
  const org:Company=c.organization;
  return operation(sql,actor.actorId,c.key,{
    type:"record.classify",entityType:type,id,organization:org,expectedVersion:c.expectedVersion,
  },async trx=>{
    await trx.raw("select pg_advisory_xact_lock(hashtext(?))",["desk-record:"+type+":"+id]);
    await requireEntity(trx,type,id);
    const [old]=(await trx.raw(
      "select * from woodright_desk_record where entity_type=? and entity_id=? for update",[type,id])).rows;
    if ((old?.version ?? 0)!==c.expectedVersion || old?.operating_org!=null) stale();
    const parent=async (kind:"person"|"request"|"company",ref:unknown)=>{
      if (ref==null) return;
      const value=identifier(ref);
      await requireEntity(trx,kind,value);
      const [r]=(await trx.raw(
        "select operating_org from woodright_desk_record where entity_type=? and entity_id=? for share",
        [kind,value])).rows;
      if (r?.operating_org!==org)
        conflict("Проверьте организацию связанной карточки. Сначала укажите её у контрагента, контакта и заявки.");
    };
    await parent("company",old?.company_id);
    if (type==="request") {
      const [request]=(await trx.raw("select lead_id from bespoke_request where id=? for share",[id])).rows;
      await parent("person",request.lead_id);
    }
    if (type==="order") {
      const [order]=(await trx.raw('select metadata from "order" where id=? for share',[id])).rows;
      const source=order.metadata?.woodright_os;
      await parent("request",source?.request_id);
      await parent("person",source?.person_id);
      await parent("company",source?.company_id);
      if ((await trx.raw("select 1 from woodright_work_job where order_id=? for share",[id])).rows.length)
        conflict("Заказ уже передан. Требуется сверка задания.");
      const [sale]=(await trx.raw("select body from woodright_os_sale where order_id=? for share",[id])).rows;
      if (sale?.body?.cluster || sale?.body?.collector)
        conflict("Сначала сверьте прежнюю передачу и ответственность за оплату.");
      if (old?.assignee_id) {
        const [user]=(await trx.raw('select id,metadata from "user" where id=? and deleted_at is null for share',
          [old.assignee_id])).rows;
        let seller;
        try { seller=parseStaffAccess(user); } catch { conflict("Проверьте доступ продавца."); }
        if (seller.role!=="seller" || !seller.organizations?.includes(org))
          conflict("Назначенный продавец должен иметь доступ к этой организации.");
      }
    }
    const [record]=(await trx.raw(old
      ? "update woodright_desk_record set operating_org=?,version=version+1,updated_at=now() where entity_type=? and entity_id=? and version=? and operating_org is null returning version"
      : "insert into woodright_desk_record(entity_type,entity_id,operating_org) values (?,?,?) on conflict do nothing returning version",
      old?[org,type,id,c.expectedVersion]:[type,id,org])).rows;
    if (!record) stale();
    await audit(trx,actor.actorId,type,id,"record.classified",{from:null,to:org,version:record.version});
    return {organization:org,version:record.version};
  });
}
