-- Metadata and the migration ledger only. A mixed state cannot qualify as clean.
with objects as (
  select to_regclass('public.woodright_desk_record') rec,
         to_regclass('public.woodright_work_job') job,
         to_regprocedure('public.woodright_guard_work()') guard
), ledger as (
  select name, regexp_replace(name,'[.][jt]s$','') as canonical
    from public.mikro_orm_migrations
), prerequisites as (
  select bool_and((select count(*)=1 and bool_and(name=p)
                   from ledger where canonical=p)) as ready
    from unnest(array['Migration20261104130000','Migration20261210130000',
                      'Migration20261214130000']) p
), checks as (
 select current_database() as database,
   (select ready from prerequisites) as prior_once,
   (select count(*)::int from ledger where canonical='Migration20261218130000') as receipts,
   (select count(*)=1 from ledger where name='Migration20261218130000') as recorded,
   (select count(*)=7 from pg_class c where c.relkind='r' and c.oid in (
     rec, to_regclass('public."order"'), to_regclass('public.woodright_staff_profile'),
     to_regclass('public.woodright_order_revision'),to_regclass('public.woodright_order_revision_head'),
     to_regclass('public.woodright_os_sale'),to_regclass('public.woodright_os_sale_log'))) as prior_tables,
   (select count(*)=2 from pg_trigger t where not t.tgisinternal and t.tgenabled in ('O','A') and (
     (tgrelid=to_regclass('public.woodright_order_revision') and tgname='wr_order_revision_immutable'
       and tgfoid=to_regprocedure('public.woodright_order_revision_immutable()') and tgtype=27)
     or (tgrelid=to_regclass('public.woodright_os_sale_log') and tgname='woodright_sale_log_guard'
       and tgfoid=to_regprocedure('public.woodright_sale_log_guard()') and tgtype=58))) as prior_guards,
   (select count(*)=3 from pg_constraint c where c.convalidated and (
     (c.conrelid=rec and c.contype='p' and pg_get_constraintdef(c.oid)='PRIMARY KEY (entity_type, entity_id)')
     or (c.conrelid=to_regclass('public.woodright_os_sale') and c.contype='f' and c.confrelid=to_regclass('public."order"'))
     or (c.conrelid=to_regclass('public.woodright_os_sale_log') and c.contype='f' and c.confrelid=to_regclass('public.woodright_os_sale')))) as prior_links,
   not exists(select 1 from pg_attribute where attrelid=rec and attname='operating_org' and not attisdropped)
     and not exists(select 1 from pg_constraint where conrelid=rec and conname='woodright_desk_record_operating_org_check')
     and job is null and guard is null and to_regtype('public.woodright_work_job') is null
     and to_regclass('public.woodright_record_scope') is null
     and to_regclass('public.woodright_worker_scope') is null
     and to_regclass('public.woodright_work_job_pkey') is null as clear,
   exists(select 1 from pg_attribute where attrelid=rec and attname='operating_org'
     and not attisdropped and not attnotnull and not atthasdef and atttypid='text'::regtype)
     and exists(select 1 from pg_constraint where conrelid=rec and convalidated and contype='c'
       and conname='woodright_desk_record_operating_org_check') as owner_column,
   exists(select 1 from pg_class where oid=job and relkind='r')
     and (select array_agg(attname::text order by attnum)=array[
       'order_id','owner_org','seller_id','initiator_id','receiver','worker_id','version',
       'accepted_revision','accepted_hash','package','created_at'] and bool_and(attnotnull)
       and array_agg(atttypid::regtype::text order by attnum)=array[
         'text','text','text','text','text','text','integer','text','text','jsonb','timestamp with time zone']
       from pg_attribute where attrelid=job and attnum>0 and not attisdropped)
     and (select count(*)=3 from pg_constraint where conrelid=job and contype='c' and convalidated
       and conname in ('woodright_work_job_owner_org_check','woodright_work_job_receiver_check','woodright_work_job_version_check'))
     and (select count(*)=2 from pg_constraint c where conrelid=job and convalidated and
       ((contype='p' and pg_get_constraintdef(c.oid)='PRIMARY KEY (order_id)') or
       (contype='f' and confrelid=to_regclass('public."order"') and conkey=array[1]::smallint[])))
     as job_shape,
   (select count(*)=2 from pg_index i where indisvalid and indisready and indpred is null and (
      (indrelid=rec and indexrelid=to_regclass('public.woodright_record_scope')
        and pg_get_indexdef(indexrelid) like '% (operating_org, entity_type, entity_id)')
      or (indrelid=job and indexrelid=to_regclass('public.woodright_worker_scope')
        and pg_get_indexdef(indexrelid) like '% (worker_id, receiver, order_id)'))) as indexes_ready,
   (select count(*)=2 from pg_trigger where tgrelid=job and tgfoid=guard and not tgisinternal
     and tgenabled in ('O','A') and ((tgname='woodright_accepted_work' and tgtype=27)
     or (tgname='woodright_work_no_truncate' and tgtype=34))) as guards_ready
 from objects
)
select * from checks
