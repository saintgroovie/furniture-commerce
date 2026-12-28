-- Schema and migration history only. No accounting data.
with objects as (
  select to_regclass('public.woodright_roel_sync') as sync,
         to_regclass('public.woodright_roel_runner') as runner,
         to_regclass('public.woodright_invoice') as invoice
), ledger as (
  select name from public.mikro_orm_migrations
  where regexp_replace(name,'[.][jt]s$','')='Migration20261228160000'
), shapes as (
  select attrelid, string_agg(attname::text,' ' order by attnum) as cols,
    string_agg(atttypid::regtype::text,',' order by attnum) as types,
    array_agg(attnotnull order by attnum) as required,
    bool_and(not attisdropped and attidentity='' and attgenerated='') as valid
  from pg_attribute,objects where attrelid in (sync,runner) and attnum>0 group by attrelid
)
select
  (select count(*)::int from ledger) as receipts,
  (select count(*)=1 from ledger where name='Migration20261228160000') as recorded,
  invoice is not null and to_regclass('public.woodright_os_sale') is not null and
    (select count(*)=1 from public.mikro_orm_migrations where name='Migration20261214130000') as parents,
  sync is null and runner is null and to_regtype('public.woodright_roel_sync') is null
    and to_regtype('public.woodright_roel_runner') is null
    and to_regclass('public.woodright_roel_sync_pkey') is null
    and to_regclass('public.woodright_roel_runner_pkey') is null as clear,
  (select count(*)=2 from pg_class where oid in (sync,runner) and relkind='r'
     and relpersistence='p' and not relrowsecurity and not relispartition)
    and not exists(select from pg_trigger where tgrelid in (sync,runner) and not tgisinternal)
    and not exists(select from pg_rewrite where ev_class in (sync,runner))
    and exists(select from shapes where attrelid=sync and valid
      and cols='invoice_id attempted_at due_at failures state scope_key checked_at report'
      and types='text,timestamp with time zone,timestamp with time zone,integer,text,text,timestamp with time zone,jsonb'
      and required=array[true,true,true,true,true,false,false,false])
    and exists(select from shapes where attrelid=runner and valid
      and cols='id token until_at cursor_id' and types='integer,uuid,timestamp with time zone,text'
      and required=array[true,true,true,true]) as shape,
  (select count(*)=7 and bool_and(convalidated and not condeferrable)
    and count(*) filter(where contype='p' and conkey=array[1]::smallint[])=2
    and count(*) filter(where conrelid=sync and contype='f' and confrelid=invoice
      and conkey=array[1]::smallint[] and confdeltype='c')=1
    and count(*) filter(where conrelid=sync and contype='c')=3
    and count(*) filter(where conrelid=runner and contype='c')=1
    from pg_constraint where conrelid in (sync,runner) and contype<>'n') as constraints_ready,
  (select count(*)=2 and bool_and(indisprimary and indisvalid and indisready and indpred is null)
     from pg_index where indrelid in (sync,runner)) as index_ready
from objects
