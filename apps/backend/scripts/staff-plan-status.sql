-- Catalogs and migration journal only. No reads of individual profiles or access plans.
with objects as (
  select to_regclass('public.woodright_staff_plan') as target,
         to_regclass('public.woodright_staff_profile') as profile,
         to_regclass('public.woodright_staff_plan_pkey') as pk
), expected(rel, names, types) as (
  values
  ('woodright_staff_profile', 'id version organization status user_id', 'text int4 text text text'),
  ('woodright_desk_operation', 'id actor_id fingerprint result created_at', 'text text text jsonb timestamptz'),
  ('woodright_desk_event', 'id actor_id entity_type entity_id action details created_at', 'text text text text text jsonb timestamptz')
), ledger as (
  select name from public.mikro_orm_migrations
   where regexp_replace(name,'[.][jt]s$','')='Migration20261218160000'
)
select
  (select count(*)::int from ledger) as receipts,
  (select count(*)=1 from ledger where name='Migration20261218160000') as recorded,
  (not exists(
    select 1 from expected e
    cross join lateral unnest(string_to_array(e.names,' '),string_to_array(e.types,' ')) f(col,typ)
    where not exists (
      select from pg_class c join pg_attribute a on a.attrelid=c.oid
      where c.oid=to_regclass('public.'||e.rel) and c.relkind='r' and c.relpersistence='p'
        and a.attname=f.col and not a.attisdropped and a.atttypid=to_regtype('pg_catalog.'||f.typ)
    )
  ) and (select count(*)=3 from expected e join pg_constraint c on c.conrelid=to_regclass('public.'||e.rel)
     where c.contype='p' and c.convalidated and pg_get_constraintdef(c.oid)='PRIMARY KEY (id)')) as parents,
  (target is null and pk is null and to_regtype('public.woodright_staff_plan') is null) as clear,
  (exists(select from pg_class where oid=target and relkind='r' and relpersistence='p'
     and not relrowsecurity and not relispartition)
   and not exists(select from pg_trigger where tgrelid=target and not tgisinternal)
   and not exists(select from pg_rewrite where ev_class=target)
   and (select array_agg(attname::text order by attnum)=array['profile_id','profile_version','version','plan','updated_at']
     and array_agg(atttypid::regtype::text order by attnum)=array['text','integer','integer','jsonb','timestamp with time zone']
     and array_agg(attnotnull order by attnum)=array[true,true,true,false,true]
     and array_agg(atthasdef order by attnum)=array[false,false,false,false,true]
     and bool_and(not attisdropped and attidentity='' and attgenerated='')
     from pg_attribute where attrelid=target and attnum>0)
   and exists(select from pg_attrdef where adrelid=target and adnum=5 and pg_get_expr(adbin,adrelid)='now()')
  ) as shape,
  (select count(*)=5 and bool_and(convalidated and not condeferrable)
     and count(*) filter(where contype='p' and conindid=pk and conkey=array[1]::smallint[])=1
     and count(*) filter(where contype='f' and confrelid=profile and conkey=array[1]::smallint[]
       and confkey=array[(select attnum from pg_attribute where attrelid=profile and attname='id')]
       and confdeltype='a' and confupdtype='a'
       and (select count(*)=4 and bool_and(tgenabled in ('O','A')) from pg_trigger where tgconstraint=c.oid))=1
     and count(*) filter(where contype='c' and pg_get_constraintdef(oid)='CHECK ((profile_version > 0))')=1
     and count(*) filter(where contype='c' and pg_get_constraintdef(oid)='CHECK ((version > 0))')=1
     and count(*) filter(where contype='c' and pg_get_constraintdef(oid)=
       'CHECK (((plan IS NULL) OR (jsonb_typeof(plan) = ''object''::text)))')=1
   from pg_constraint c where conrelid=target and contype <> 'n') as constraints_ready,
  (select count(*)=1 and bool_and(indexrelid=pk and indisprimary and indisvalid and indisready and indpred is null)
   from pg_index where indrelid=target) as index_ready
from objects
